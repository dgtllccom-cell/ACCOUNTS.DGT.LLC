/** A BL, truck waybill, airway bill or rail waybill in the ERP's own print templates, like every other bill. */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { CUSTOMER_ORDER_KIND } from "@/lib/print-templates/documents";
import type { PrintDocument } from "@/lib/print-templates/types";
import { col, company, openPaper, sheet } from "@/lib/reports/order-bill-print";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import { CONTAINER_FIELDS, type EntryRoute } from "@/lib/shipping/entry-route";
import { MODES, statusWord, totalsOf, wayFields, type EntryForm, type EntryMode, type Word } from "@/lib/shipping/transport-entries";

export type TransportPaper = { lang: SupportedLanguage; mode: EntryMode; form: EntryForm; goods: readonly BlGoodsItem[]; route?: EntryRoute };
const formKey = (mode: EntryMode) => `shipping|transport-entry-${mode}`;
const at = (f: EntryForm) => (f.countryId ? { countryId: f.countryId, branchId: f.cityBranchId || undefined } : undefined);

export function transportDocument(lang: SupportedLanguage, { mode, form: f, goods, route }: Omit<TransportPaper, "lang">, br: DocumentBranding | null): PrintDocument {
  const word = (w: Word) => t(lang, w[0] as never, w[1]).replace(/\s*\*\s*$/, ""), m = MODES[mode], kg = (n: number) => (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 3 }), sum = totalsOf(goods), priced = sum.finalAmount > 0, money = (n: number) => (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shown = (x: ReturnType<typeof wayFields>[number]) => { const v = f[x.key], o = x.options?.find((y) => y.value === v); return o ? word(o.word) : v; }, c = CONTAINER_FIELDS[mode], boxed = Boolean(c) && goods.some((g) => g.containerNo || g.sealNo || g.containerType || g.containerSize);
  // the container stands on its own goods line, so it is not written a second time above
  const used = new Set<string>([...[m.doc, m.carrier, m.from, m.to].map((x) => x.key), ...(boxed && c ? [c.no, "sealNumber", ...(c.type ? ["containerType"] : [])] : [])]);
  const place = (x: { place: string; country: string } | undefined, own: string) => [own, x?.country].filter(Boolean).join(", ");
  const vehicle = m.fields.slice(0, 1).filter((x) => f[x.key]);
  return {
    kind: CUSTOMER_ORDER_KIND, title: word(m.formTitle), number: f.blNumber || null, date: f.issueDate || f.etd, company: company(br),
    parties: [
      { role: word(["ble.lbl_exporter", "Exporter"]), lines: [f.exporter || "—", f.loadingPort].filter(Boolean) },
      { role: word(["ble.lbl_importer", "Importer"]), lines: [f.importer || "—", f.dischargePort, f.notifyParty && `${word(["ble.lbl_notify_party", "Notify Party"])}: ${f.notifyParty}`].filter(Boolean) },
      { role: word(m.carrier.word), lines: [f.shippingLineName || "—", ...vehicle.map((x) => `${word(x.word)}: ${shown(x)}`)] }
    ],
    fields: ([[word(m.from.word), place(route?.loading, f.loadingPort)],
      ...(route?.transit ?? []).map((x, i) => [`${word(["com.opt_transit", "Transit"])} ${i + 1}`, [x.country, [x.entry, x.exit].filter(Boolean).join(" → "), [x.entryDate, x.exitDate].filter(Boolean).join(" → ")].filter(Boolean).join(", ")]),
      [word(m.to.word), place(route?.receiving, f.dischargePort)], ...wayFields(m).filter((x) => !used.has(x.key) && !vehicle.includes(x)).map((x) => [word(x.word), shown(x)]), [word(["bler.col_status", "Status"]), word(statusWord(f.shipmentStatus))], [word(["tent.order_no", "Order No."]), f.orderNo],
      [word(["ble.lbl_booking_no", "Booking No"]), f.bookingNo], [word(["ble.lbl_booking_company_name", "Booking Company Name"]), f.bookingCompanyName], [word(["ble.lbl_issue_serial", "Issue Serial No"]), f.issueSerial], [word(["ble.lbl_customer_account", "Customer Account No"]), f.customerAccountNo]] as Array<[string, string]>).filter(([, v]) => v).map(([label, value]) => ({ label, value })),
    columns: [col("n", "#", 5, "center"), ...(boxed ? [col("c", word(["ble.gt_container_no", "Container No"]), 18)] : []), col("g", word(["ble.gt_good_name", "Good Name"]), (priced ? 33 : 43) - (boxed ? 18 : 0)), col("h", word(["ble.lbl_hs_code", "HS Code"]), 12), col("q", word(["ble.gt_qty_no", "Qty No"]), 14, "end"), col("w", word(["ble.gt_total_gross_kg", "Total Gross KG"]), 13, "end"), col("e", word(["ble.gt_net_weight_kg", "Net Weight KG"]), 13, "end"), ...(priced ? [col("a", `${word(["ble.lbl_final_amount", "Final Amount"])} (${goods[0]?.currency2 || f.currencyCode})`, 14, "end")] : [])],
    rows: goods.map((g, i) => ({ n: String(i + 1), ...(boxed ? { c: [g.containerNo || "—", g.sealNo && `${word(["ble.lbl_seal_number", "Seal Number"])}: ${g.sealNo}`, [g.containerType, g.containerSize].filter(Boolean).join(", ")].filter(Boolean).join("\n") } : {}), g: [g.goodsName, [g.goodsBrand, g.goodsSize, g.goodsOrigin].filter(Boolean).join(", ")].filter(Boolean).join("\n"), h: g.hsCode || "—", q: `${kg(g.qtyNo)} ${g.qtyName}`.trim(), w: kg(g.totalGrossWeight), e: kg(g.netWeight), ...(priced ? { a: money(g.finalAmount) } : {}) })),
    foot: { g: t(lang, "com.total" as never, "Total"), w: kg(sum.totalKgs), e: kg(sum.netWeight), ...(priced ? { a: money(sum.finalAmount) } : {}) },
    notes: f.carrierRemarks ? { label: word(["ble.lbl_remarks", "Remarks"]), text: f.carrierRemarks } : null, signatures: [t(lang, "com.sign_prepared" as never, "Prepared by"), t(lang, "com.sign_checked" as never, "Checked by"), t(lang, "com.sign_approved" as never, "Approved by")]
  };
}
export const transportHtml = (p: TransportPaper) => sheet(p.lang, {}, formKey(p.mode), (l, br) => transportDocument(l, p, br), at(p.form));
export const openTransportPrint = (p: TransportPaper) => openPaper(p.lang, {}, `${t(p.lang, MODES[p.mode].formTitle[0] as never, MODES[p.mode].formTitle[1])} ${p.form.blNumber}`.trim(), formKey(p.mode), (l, br) => transportDocument(l, p, br), at(p.form));
