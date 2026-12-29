/** An order's expense bill, and the order's General Expenses Bill, in the ERP's own print templates. */
import { billCurrency, billTotals, orderBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { cleanNumbers } from "@/lib/clearing/customs-numbers";
import { ENTRY_FIELDS, chargesOf, customsForm, type EntryField, type CustomsForm, type CustomsWork } from "@/lib/clearing/customs-entries";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { CUSTOMER_ORDER_KIND } from "@/lib/print-templates/documents";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, leaveOutParts, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign } from "@/lib/print-templates/form-design";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import type { PrintColumn, PrintDocument, PrintOrientation } from "@/lib/print-templates/types";
import { customerMessage, customerMessageHtml } from "@/lib/reports/customer-message";
import { currentFormDesign } from "@/features/office-studio/use-form-design";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";

type Rec = Record<string, any>;
/** The bills of an order that are made for its customer. */
const forCustomer = (b: OrderExpenseBill) => b.type === "invoice" || b.type === "customer";
const billFacts = (o: Rec, b: OrderExpenseBill) => ({ name: o.customer_name, number: b.serials?.entry, date: b.date, total: Number(b.amount) || 0, currency: billCurrency(b) });
const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const col = (key: string, label: string, width: number, align: PrintColumn["align"] = "start"): PrintColumn => ({ key, label, width, align });
const words = (lang: string) => (key: string, fallback: string) => t(lang as never, `com.${key}` as never, fallback);
const routeOf = (o: Rec) => [o.loading_country_name, ...((o.intermediate_stages || []) as Rec[]).map((s) => s.countryName), o.receiving_country_name].filter(Boolean).join(" → ");
const workOf = (lang: string, b: OrderExpenseBill) => { const w = words(lang); return `${{ loading: w("bill_loading", "Loading customs"), transit: w("bill_transit", "Transit customs"), re_export: w("bill_reexport", "Import and re-export customs"), import: w("bill_import", "Import customs"), receiving: w("bill_receiving", "Receiving customs"), truck: w("bill_truck", "Truck"), customer: w("bill_customer", "Customer order"), warehouse: w("bill_warehouse", "Warehouse"), cross_stuffing: w("cross_stuffing", "Cross-Stuffing"), other: w("bill_other", "Other expenses") }[b.work]}: ${b.place}`; };
const statusOf = (lang: string, b: OrderExpenseBill) => { const w = words(lang); return { draft: w("st_draft", "Draft"), with_admin: w("st_with_admin", "In Roznamcha, not posted"), returned: w("st_returned", "Returned"), posted: w("st_posted", "Posted") }[b.status ?? "draft"]; };
export const company = (br: DocumentBranding | null): PrintDocument["company"] => ({ name: br?.legalName || br?.entityName || "", address: br?.address ?? null, phone: br?.phone ?? null, email: br?.email ?? null, website: br?.website ?? null, taxNumber: br?.taxNumber ?? null, logoUrl: br?.logoUrl ?? null, stampUrl: br?.stampUrl ?? null });
const goodsSection = (lang: string, o: Rec) => { const w = words(lang); const goods = ((o.goods_items || []) as Rec[]).filter((g) => g.goodsName); return goods.length ? [{ title: w("goods", "Goods"), columns: [col("g", w("goods", "Goods"), 50), col("q", w("packages_col", "Packages"), 25, "end"), col("k", w("gross_wt_kg_col", "Gross Weight (kg)"), 25, "end")], rows: goods.map((g) => ({ g: String(g.goodsName), q: `${Number(g.quantity).toLocaleString("en-US")} ${g.unit || ""}`, k: (Number(g.grossWeight || g.totalKg) || 0).toLocaleString("en-US") })) }] : []; };

function billDocument(lang: SupportedLanguage, o: Rec, b: OrderExpenseBill, br: DocumentBranding | null): PrintDocument {
  const w = words(lang), base = billCurrency(b), lines = b.lines ?? [];
  const title = { invoice: w("kind_invoice", "Customer Bill"), customer: w("kind_customer_bill", "Customer Expenses Bill"), customs: w("kind_custom_bill", "Custom Bill"), truck: w("kind_truck_bill", "Truck Expenses Bill"), warehouse: w("kind_warehouse_bill", "Warehouse Expenses Bill"), other: w("kind_other_bill", "Other Expenses Bill") }[b.type];
  const heading = b.type === "truck" && b.hired ? w("kind_freight_bill", "Truck Freight / Rent Bill") : title;
  const account = (role: string, a: OrderExpenseBill["debit"]) => ({ role, lines: a ? [a.name, `${w("account_no", "Account No.")}: ${a.code}`] : ["—"] });
  return {
    kind: CUSTOMER_ORDER_KIND, title: heading, number: b.serials?.entry ?? null, date: b.date ?? "", company: company(br),
    parties: [{ role: w("customer", "Customer"), lines: [o.customer_name || "—", routeOf(o)].filter(Boolean) }, account(w("card_debit", "Debit Account (DR)"), b.debit), account(w("card_credit", "Credit Account (CR)"), b.credit)],
    fields: ([[w("serial_super", "Super Admin Serial"), b.serials?.superAdmin], [w("country_serial", "Country Serial"), b.serials?.country], [w("branch_serial", "Branch Serial"), b.serials?.branch], [w("order_no", "Order No."), o.order_no], [w("work", "Work"), workOf(lang, b)], [w("bill_for", "Bill For"), [b.partyName, b.userName || b.accountNo].filter(Boolean).join(", ")], [w("status", "Status"), statusOf(lang, b)], [w("voucher_no", "Voucher No."), b.voucherNo]] as Array<[string, string | undefined]>).filter(([, v]) => v).map(([label, value]) => ({ label, value: value! })),
    columns: [col("n", "#", 5, "center"), col("d", w("details", "Details"), 35), col("q", w("qty", "Qty"), 10, "end"), col("p", w("unit_price", "Unit Price"), 13, "end"), col("a", w("amount", "Amount"), 16, "end"), col("x", w("tax_amount", "Tax Amount"), 9, "end"), col("t", `${w("total", "Total")} (${base})`, 12, "end")],
    rows: lines.map((l, i) => ({ n: String(i + 1), d: l.details, q: Number(l.qty) ? Number(l.qty).toLocaleString("en-US") : "—", p: Number(l.unitPrice) ? money(Number(l.unitPrice)) : "—", a: `${money(Number(l.amount))} ${l.currency}`, x: l.tax ? money(l.tax) : "—", t: money(l.total) })),
    customerMessage: forCustomer(b) ? customerMessageHtml(lang, billFacts(o, b)) : undefined, foot: { d: w("grand_total", "Grand Total"), t: money(Number(b.amount) || 0) }, sections: goodsSection(lang, o),
    notes: b.remarks ? { label: w("remarks", "Remarks"), text: b.remarks } : null, signatures: [w("sign_prepared", "Prepared by"), w("sign_checked", "Checked by"), w("sign_approved", "Approved by")]
  };
}

function generalDocument(lang: SupportedLanguage, o: Rec, br: DocumentBranding | null): PrintDocument {
  const w = words(lang), bills = orderBills(o);
  return {
    kind: CUSTOMER_ORDER_KIND, title: w("general_bill", "General Expenses Bill"), number: o.order_no ?? null, date: String(o.created_at || "").slice(0, 10), company: company(br),
    parties: [{ role: w("customer", "Customer"), lines: [o.customer_name || "—"] }, { role: w("route", "Route"), lines: [routeOf(o) || "—"] }, { role: w("truck", "Truck"), lines: partsWithTruck(o).map((p) => [p.carrier.truckNumber, p.carrier.driverName].filter(Boolean).join(", ")).concat(partsWithTruck(o).length ? [] : ["—"]) }],
    columns: [col("n", "#", 5, "center"), col("s", w("bill_no", "Bill No."), 20), col("w", w("work", "Work"), 25), col("f", w("bill_for", "Bill For"), 20), col("t", w("status", "Status"), 16), col("a", w("amount", "Amount"), 14, "end")],
    rows: bills.map((b, i) => ({ n: String(i + 1), s: b.serials?.entry ?? "—", w: workOf(lang, b), f: [b.partyName, b.userName || b.accountNo].filter(Boolean).join(", "), t: statusOf(lang, b), a: Number(b.amount) > 0 ? `${money(Number(b.amount))} ${billCurrency(b)}` : "—" })),
    foot: { w: w("total", "Total"), a: billTotals(bills).map(([c, v]) => `${money(v)} ${c}`).join("\n") || "—" }, sections: goodsSection(lang, o),
    signatures: [w("sign_prepared", "Prepared by"), w("sign_checked", "Checked by"), w("sign_approved", "Approved by")]
  };
}

type Build = (lang: SupportedLanguage, br: DocumentBranding | null) => PrintDocument;
type Office = { countryId?: string; branchId?: string };
/** The letterhead is the one of the branch that books the paper; an order entered by the Super Admin has no branch of its own. */
async function renderer(lang: SupportedLanguage, order: Rec, build: Build, at?: Office) {
  const scope = at?.countryId ? { countryId: at.countryId, cityBranchId: at.branchId ?? null } : { countryId: order.country_id ?? orderBills(order).find((b) => b.countryId)?.countryId ?? null, countryBranchId: order.country_branch_id ?? null, cityBranchId: order.city_branch_id ?? null };
  const br = await resolveDocumentBranding(scope, lang).catch(() => null);
  return (to: SupportedLanguage, orientation?: PrintOrientation, chosenDesign?: FormDesign | null) => {
    const chosen = cleanFormDesign(chosenDesign) ?? DEFAULT_FORM_DESIGN;
    const d = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
    return renderFlowDocument(leaveOutParts(build(to, br), chosen), { ...defaultOptions(CUSTOMER_ORDER_KIND, to), textSize: Math.round((88 * chosen.textSize) / 100), design: d.design, accent: d.accent ?? "", pageColour: d.pageColour, paper: d.paper, orientation: orientation ?? d.orientation ?? "portrait", customWidthMm: d.customWidthMm, customHeightMm: d.customHeightMm, marginMm: designMargin(d), showQr: false }, frameCss(d));
  };
}
export async function openPaper(lang: SupportedLanguage, order: Rec, title: string, formKey: string, build: Build, at?: Office, message?: (lang: string) => string) {
  const render = await renderer(lang, order, build, at);
  printStore.openPrint(render(lang), title, { lang, formKey, message, drawsDesign: true, rebuild: (r) => render(r.lang as SupportedLanguage, r.orientation, r.design) });
}

const BILL_FORM = "shipping|order-expense-bill", GENERAL_FORM = "shipping|order-general-bill", CUSTOMS_ENTRY_FORM = "shipping|customs-entry";
/** A paper as it prints, in the design its form is kept with. */
export async function sheet(lang: SupportedLanguage, order: Rec, formKey: string, build: Build, at?: Office) { const [render, design] = await Promise.all([renderer(lang, order, build, at), currentFormDesign(formKey)]); return render(lang, undefined, design); }
/** The bill as it prints, in the design this form is kept with, to look at before it is transferred or posted. */
export const orderBillHtml = async (lang: SupportedLanguage, order: Rec, bill: OrderExpenseBill) => sheet(lang, order, BILL_FORM, (l, br) => billDocument(l, order, bill, br), bill);
export const openOrderBillPrint = ({ lang, order, bill }: { lang: SupportedLanguage; order: Rec; bill: OrderExpenseBill }) => openPaper(lang, order, `${words(lang)("expense_bill", "Expense Bill")} ${bill.serials?.entry ?? ""}`, BILL_FORM, (l, br) => billDocument(l, order, bill, br), bill, forCustomer(bill) ? (l) => customerMessage(l, billFacts(order, bill)) : undefined);
export const openGeneralBillPrint = ({ lang, order }: { lang: SupportedLanguage; order: Rec }) => openPaper(lang, order, `${words(lang)("general_bill", "General Expenses Bill")} ${order.order_no ?? ""}`, GENERAL_FORM, (l, br) => generalDocument(l, order, br));

const formWord = (lang: string, f: CustomsForm) => { const x = customsForm(f); return words(lang)(x.key, x.name); };
/** One customs entry of the Clearing Agent, with everything the agent wrote. */
export function customsDocument(lang: SupportedLanguage, o: Rec, x: CustomsWork, values: Record<string, string>, br: DocumentBranding | null, all: EntryField[] = ENTRY_FIELDS[x.form]): PrintDocument {
  const w = words(lang), serials = x.entry?.form === x.form ? x.entry.serials : undefined, c = x.carrier, numbers = cleanNumbers(values.numbers), skip = numbers.length ? ["declarationNo", "declarationDate", "manifestNo", "gatePassNo", "permitNo"].filter((k) => k === "declarationDate" || numbers.some((n) => n.no === values[k])) : [], name = (f: EntryField) => (f.word ? w(f.word, f.name) : f.name), cur = values.currency || "", fee = all.filter((f) => f.group === "charges");
  const state = x.done ? "cleared" : x.entry?.status, status = state ? w(`ce_${state}`, { submitted: "Submitted", under_inspection: "Under inspection", rejected: "Rejected", cleared: "Cleared" }[state]) : "";
  return {
    kind: CUSTOMER_ORDER_KIND, title: formWord(lang, x.form), number: serials?.entry ?? null, date: values.declarationDate || String(x.entry?.savedAt ?? "").slice(0, 10), company: company(br),
    parties: [
      { role: w("customer", "Customer"), lines: [o.customer_name || "—", o.customer_phone, routeOf(o)].filter(Boolean) },
      { role: w("ce_place", "Customs Place"), lines: [x.place, [...new Set([x.from, x.to].filter(Boolean))].join(" → ")].filter(Boolean) },
      { role: w("ce_with", "Work With"), lines: [...new Set([x.userName, x.officeName].filter(Boolean))] }
    ],
    fields: ([[w("serial_super", "Super Admin Serial"), serials?.superAdmin], [w("country_serial", "Country Serial"), serials?.country], [w("branch_serial", "Branch Serial"), serials?.branch], [w("order_no", "Order No."), o.order_no], [w("status", "Status"), status],
      [w("truck", "Truck"), partsWithTruck(o).map((p) => p.carrier.truckNumber).join(", ")], ...numbers.map((n) => [n.name, [n.no, n.date].filter(Boolean).join(", ")]), ...all.filter((f) => f.group !== "charges" && !skip.includes(f.key)).map((f) => [name(f), f.type === "number" && f.word && values[f.key] ? `${money(Number(values[f.key]))} ${cur}` : values[f.key]]),
      ...(!all.some((f) => f.key === "containerNo") ? [[w("ce_container", "Container No."), c.containerNo]] : [])] as Array<[string, string | undefined]>).filter(([, v]) => v).map(([label, value]) => ({ label, value: value! })),
    columns: [col("n", "#", 8, "center"), col("d", w("ce_group_charges", "Duty and Charges"), 62), col("a", `${w("amount", "Amount")}${cur ? ` (${cur})` : ""}`, 30, "end")],
    rows: fee.map((f, i) => ({ n: String(i + 1), d: name(f), a: Number(values[f.key]) ? money(Number(values[f.key])) : "—" })), foot: { d: w("total", "Total"), a: money(chargesOf(x.form, values, all)) }, sections: goodsSection(lang, o),
    notes: values.remarks ? { label: w("remarks", "Remarks"), text: values.remarks } : null, signatures: [w("sign_prepared", "Prepared by"), w("sign_checked", "Checked by"), w("sign_approved", "Approved by")]
  };
}
export const openCustomsPrint = ({ lang, order, work, values, at, fields }: { lang: SupportedLanguage; order: Rec; work: CustomsWork; values: Record<string, string>; at?: Office; /** as set in the Agent Entry Master Form */ fields?: EntryField[] }) => openPaper(lang, order, `${formWord(lang, work.form)} ${(work.entry?.form === work.form && work.entry.serials?.entry) || order.order_no || ""}`, CUSTOMS_ENTRY_FORM, (l, br) => customsDocument(l, order, work, values, br, fields), at);
export const customsHtml = ({ lang, order, work, values, at, fields }: { lang: SupportedLanguage; order: Rec; work: CustomsWork; values: Record<string, string>; at?: Office; fields?: EntryField[] }) => sheet(lang, order, CUSTOMS_ENTRY_FORM, (l, br) => customsDocument(l, order, work, values, br, fields), at);
