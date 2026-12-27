/**
 * The customer order in the ERP's own print templates (the same engine, designs and preview as invoices and bills): Print, PDF, paper,
 * language and design are chosen in the shared print preview. Values come from the order; one that is not on it is left out.
 */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, leaveOutParts, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign } from "@/lib/print-templates/form-design";
import { CUSTOMER_ORDER_FORM_KEY, CUSTOMER_ORDER_KIND } from "@/lib/print-templates/documents";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import { partName } from "@/features/clearing-agent/components/customer-order-transport-plan";
import { containerOf, transportPlan } from "@/lib/clearing/transport-plan";
import type { PrintColumn, PrintDocument, PrintOrientation } from "@/lib/print-templates/types";
import { orderShipRouteLabel, scenarioLabel } from "@/lib/clearing/customer-order-flows";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { currentFormDesign } from "@/features/office-studio/use-form-design";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";

type Rec = Record<string, any>;

const real = (v: unknown) => v !== null && v !== undefined && !["", "-", "—"].includes(String(v).trim());
const join = (...v: unknown[]) => v.filter(real).join(", ");
const figure = (v: number) => (v ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "—");
const day = (v: unknown) => { if (!real(v)) return ""; const d = new Date(String(v)); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const list = (v: unknown): Rec[] => { if (Array.isArray(v)) return v; try { const p = JSON.parse(String(v ?? "")); return Array.isArray(p) ? p : []; } catch { return []; } };

export type CustomerOrderPrintInput = { lang: SupportedLanguage; order: Rec; customer?: Rec | null; account?: Rec | null; branding: DocumentBranding | null; orientation?: PrintOrientation; design?: FormDesign | null };

export function customerOrderDocument({ lang, order: o, customer: c, account: a, branding: br }: CustomerOrderPrintInput): PrintDocument {
  const w = (key: string, en: string) => t(lang, `com.${key}` as never, en);
  const by = (m: unknown) => m === "by_sea" ? w("opt_sea_full", "By Sea") : m === "by_air" ? w("opt_air_full", "By Air") : m === "by_rail" ? w("opt_rail_full", "By Rail") : w("opt_road_full", "By Road");
  const lines = (rows: Array<[string, unknown]>) => rows.filter(([, v]) => real(v)).map(([k, v]) => `${k}: \u2068${v}\u2069`);
  const col = (key: string, label: string, width: number, align: PrintColumn["align"] = "start"): PrintColumn => ({ key, label, width, align });
  const stages = list(o.intermediate_stages);
  const goods = list(o.goods_items).filter((g) => real(g.goodsName || g.goods_name));
  const stuffed = goods.filter((g) => g.warehouseSourceType === "cross_stuffing" && g.crossStuffing);
  const n = (v: unknown) => Number(v) || 0;
  const sum = (pick: (g: Rec) => number) => goods.reduce((s, g) => s + pick(g), 0);
  const gross = (g: Rec) => n(g.grossWeight || g.totalKg), net = (g: Rec) => n(g.netWeight);
  const office = (external: unknown, agent: unknown, branch: unknown): string => String((external === "external_agent" ? agent : branch) || "—");
  const sent = (o.sent_to && typeof o.sent_to === "object" ? o.sent_to : {}) as Record<string, Rec | undefined>;
  const operation = String(o.operation_type || o.movement_type || "").replace(/^up_/, "").replace(/_/g, " ");

  const route = [
    { stop: w("loading_stop", "Loading"), country: join(o.loading_country_name, o.loading_place), entry: "—", exit: join(o.exit_border_port_name, o.loading_gate_name) || "—", on: day(o.loading_date) || "—", next: by(o.transport_mode),
      office: o.loading_customs_required === false ? "—" : office(o.loading_customs_handled_by, o.loading_customs_agent_account_name, o.loading_customs_branch_name) },
    ...stages.map((s) => ({ stop: s.operation === "re_export" ? w("reexport_short", "Import & Re-export") : s.operation === "import" ? w("opt_import", "Import") : w("transit_card_title", "Transit"), country: s.countryName || "—", entry: s.entryPoint || "—", exit: s.exitPoint || "—", on: day(s.arrivalDate) || "—",
      next: by(s.onwardMode), office: office(s.handledBy, s.agentAccountName, s.branchName) })),
    { stop: w("receiving", "Receiving"), country: join(o.receiving_country_name, o.receiving_place), entry: join(o.entry_border_port_name, o.receiving_gate_name) || "—", exit: "—", on: day(o.receiving_date) || "—", next: "—",
      office: o.receiving_customs_required === false ? "—" : office(o.receiving_customs_handled_by, o.receiving_customs_agent_account_name, o.receiving_customs_branch_name) }
  ];
  const city = [o.final_destination_city || o.destination_city, real(o.final_destination_city_code) ? `(${o.final_destination_city_code})` : ""].filter(Boolean).join(" ");
  const work = ([["truck", w("work_truck", "Truck & loading")], ["goods", w("work_goods", "Goods entry")], ["review", w("work_review", "Check & submit")]] as const).filter(([k]) => sent[k]?.userName);

  return {
    kind: CUSTOMER_ORDER_KIND, title: w("co_print_title", "Customer Order"), number: o.order_no || null, date: day(o.order_date || o.created_at || new Date().toISOString()),
    company: { name: br?.legalName || br?.entityName || "", address: br?.address ?? null, phone: br?.phone ?? null, email: br?.email ?? null, website: br?.website ?? null, taxNumber: br?.taxNumber ?? null, logoUrl: br?.logoUrl ?? null, stampUrl: br?.stampUrl ?? null },
    parties: [
      { role: w("customer", "Customer"), lines: [c?.customer_name || o.customer_name || "—", ...lines([[w("account_no", "Account No."), a?.code || c?.person_code], [w("company", "Company"), c?.company_name], [w("phone", "Phone"), c?.mobile || c?.phone || c?.whatsapp], [w("email", "Email"), c?.email], [w("address", "Address"), join(c?.address, c?.city_name, c?.country_name)]])] },
      { role: w("loading_stop", "Loading"), lines: [o.loading_country_name || "—", ...lines([[w("place_port", "Place / Port"), o.loading_place], [w("exit", "Exit"), o.exit_border_port_name], [w("loading_date", "Loading Date"), day(o.loading_date)]])] },
      { role: w("final_destination", "Final Destination"), lines: [o.receiving_country_name || "—", ...lines([[w("entry", "Entry"), o.entry_border_port_name], [w("city", "City"), city || o.receiving_place], [w("state", "State"), o.final_destination_state], [w("address", "Address"), o.final_destination_address || o.final_delivery_location], [w("receiving_date", "Receiving Date"), day(o.receiving_date)]])] }
    ],
    fields: [
      { label: w("operation_type_col", "Operation Type"), value: operation ? operation[0].toUpperCase() + operation.slice(1) : "" },
      { label: w("order_type", "Order Type"), value: o.movement_scenario ? scenarioLabel(lang, o.movement_scenario) : "" },
      { label: w("transport_mode_col", "Transport Mode"), value: orderShipRouteLabel(lang, { ...o, intermediate_stages: stages }) },
      { label: w("incoterms_col", "Incoterms"), value: o.incoterms },
      { label: w("country_serial", "Country Serial"), value: o.country_serial }, { label: w("branch_serial", "Branch Serial"), value: o.branch_serial }
    ].filter((f) => real(f.value)).map((f) => ({ label: f.label, value: String(f.value) })),
    columns: [col("sn", "#", 5, "center"), col("goods", w("goods", "Goods"), 33), col("hs", w("hs_code_col", "HS Code"), 13), col("qty", w("packages_col", "Packages"), 15, "end"), col("gross", w("gross_wt_kg_col", "Gross Weight (kg)"), 17, "end"), col("net", w("net_wt_kg_col", "Net Weight (kg)"), 17, "end")],
    rows: goods.map((g, i) => ({ sn: String(i + 1), goods: [g.goodsName || g.goods_name, join(g.brandQuality, g.size, g.originCountry)].filter(Boolean).join("\n"), hs: g.goodsChsCode || "—", qty: `${figure(n(g.quantity))} ${g.unit || ""}`.trim(), gross: figure(gross(g)), net: figure(net(g)) })),
    foot: goods.length ? { goods: w("total", "Total"), qty: figure(sum((g) => n(g.quantity))), gross: figure(sum(gross)), net: figure(sum(net)) } : undefined,
    sections: [
      { title: w("movement_route_journey_report", "Movement & Route Journey"), rows: route,
        columns: [col("stop", w("stage_lbl", "Stage"), 14), col("country", w("country", "Country"), 17), col("entry", w("entry", "Entry"), 19), col("exit", w("exit", "Exit"), 19), col("on", w("date", "Date"), 11), col("next", w("onward_by", "Onward"), 9), col("office", w("work_done_by", "Work Done By"), 16)] },
      { title: w("co_transport_title", "TRUCKS AND CONTAINERS"), columns: [col("n", "#", 5, "center"), col("part", w("part", "Part"), 17), col("way", w("route", "Route"), 32), col("truck", w("co_truck_driver", "Truck / Driver"), 22), col("box", w("container_seal_bl", "Container / Seal / BL"), 24)],
        rows: transportPlan(o).map((p, i) => { const box = p.way === "by_sea" ? p.carrier : containerOf(o, p); return { n: String(i + 1), part: partName(lang, p), way: `${p.from || "—"} → ${p.to || "—"}`, truck: p.way === "by_road" ? join(p.carrier.truckNumber, p.carrier.driverName, p.carrier.driverMobile) || "—" : join(p.carrier.vessel, p.carrier.carriageNo) || "—", box: (box ? join(box.containerNo, box.sealNo, box.blNo) : join(p.carrier.waybillNo)) || "—" }; }) },
      ...(stuffed.length ? [{ title: w("cross_stuffing", "Cross-Stuffing"), columns: [col("goods", w("goods", "Goods"), 16), col("side", w("side", "Side"), 13), col("vehicle", w("truck_no", "Truck No."), 21), col("container", w("container_no", "Container No."), 16), col("bl", w("bl_no", "BL No."), 14), col("driver", w("driver_name", "Driver Name"), 20)],
        rows: stuffed.flatMap((g) => (["from", "to"] as const).map((s) => { const v = g.crossStuffing[s]; return { goods: s === "from" ? String(g.goodsName || "—") : "", side: s === "from" ? w("unload_from", "Unload from") : w("load_into", "Load into"), vehicle: join(v.truckName, v.truckNumber) || "—", container: v.containerNumber || "—", bl: v.blNumber || "—", driver: join(v.driverName, v.driverMobile) || "—" }; })) }] : []),
      ...(work.length ? [{ title: w("work_with", "Who Has the Work"), columns: [col("work", w("work", "Work"), 25), col("user", w("user", "User"), 30), col("branch", w("branch", "Branch"), 25), col("at", w("date", "Date"), 20)],
        rows: work.map(([k, name]) => ({ work: name, user: sent[k]?.userName || "—", branch: sent[k]?.branchName || "—", at: sent[k]?.at || "—" })) }] : [])
    ],
    notes: real(o.remarks) ? { label: w("remarks", "Remarks"), text: String(o.remarks) } : null,
    signatures: [w("sign_prepared", "Prepared by"), w("sign_checked", "Checked by"), w("sign_approved", "Approved by")]
  };
}

export function renderCustomerOrder(i: CustomerOrderPrintInput): string {
  const chosen = cleanFormDesign(i.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
  return renderFlowDocument(leaveOutParts(customerOrderDocument(i), chosen), {
    ...defaultOptions(CUSTOMER_ORDER_KIND, i.lang), textSize: Math.round((88 * chosen.textSize) / 100), design: design.design, accent: design.accent ?? "", pageColour: design.pageColour, paper: design.paper,
    orientation: i.orientation ?? design.orientation ?? "portrait", customWidthMm: design.customWidthMm, customHeightMm: design.customHeightMm, marginMm: designMargin(design), showQr: false
  }, frameCss(design));
}

/** The letterhead of the branch the order was entered in; an order of the Super Admin has none, then the branch that books its bills. */
const brandingOf = (i: { lang: SupportedLanguage; order: Rec }) => { const bill = orderBills(i.order).find((b) => b.countryId); return resolveDocumentBranding(i.order.country_id || !bill ? { countryId: i.order.country_id ?? null, countryBranchId: i.order.country_branch_id ?? null, cityBranchId: i.order.city_branch_id ?? null } : { countryId: bill.countryId, cityBranchId: bill.branchId ?? null }, i.lang).catch(() => null); };
/** The order as it prints, in the design this form is kept with. */
export async function customerOrderHtml(i: Omit<CustomerOrderPrintInput, "branding" | "design">): Promise<string> { const [branding, design] = await Promise.all([brandingOf(i), currentFormDesign(CUSTOMER_ORDER_FORM_KEY)]); return renderCustomerOrder({ ...i, branding, design }); }

/** Opens the order in the shared print preview: print, PDF, language, paper and every template design. */
export async function openCustomerOrderPrint(i: Omit<CustomerOrderPrintInput, "branding" | "design">): Promise<void> {
  const branding = await brandingOf(i);
  const title = `${t(i.lang, "com.co_print_title" as never, "Customer Order")} — ${i.order.order_no || t(i.lang, "com.status_draft" as never, "Draft")}`;
  printStore.openPrint(renderCustomerOrder({ ...i, branding }), title, {
    lang: i.lang, formKey: CUSTOMER_ORDER_FORM_KEY, drawsDesign: true,
    rebuild: ({ lang, orientation, design }) => renderCustomerOrder({ ...i, branding, lang: lang as SupportedLanguage, orientation, design })
  });
}
