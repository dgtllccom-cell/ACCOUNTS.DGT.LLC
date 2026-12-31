/**
 * The whole purchase bill on one document, in the DGT Office Studio template: three cards (purchase account, sales account, bill
 * details with its serials), the goods with both currencies, what is paid and what is left, every payment, every loading and the ledger
 * posting. The Transfer screen shows exactly this document and Print sends exactly this document.
 * Figures come from the transfer preview, the saved bill and its posted records; a value that is not saved is left out, never guessed.
 */
import { t } from "@/lib/i18n/ui";
import { printName } from "@/lib/i18n/print-documents";
import { localizeUom } from "@/lib/i18n/uom";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign, leaveOutParts } from "@/lib/print-templates/form-design";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import { PURCHASE_BILL_FORM_KEY, PURCHASE_TRANSFER_BILL_KIND } from "@/lib/print-templates/documents";
import type { PrintColumn, PrintDocument, PrintOrientation } from "@/lib/print-templates/types";
import { bookingGoods, goodsPlace, type AccountCard, type BookingMoney, type BookingTransferHistory, type GoodsPlace } from "@/lib/purchases/booking-position";
import { toBaseAmount } from "@/lib/purchases/fx-operator";
import type { LedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";

/** The name this document's design is kept under (Design panel in the print preview, Print Templates → this document). */
export { PURCHASE_BILL_FORM_KEY };

export const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const figure = (v: number) => (v ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "—");
export const day = (v: unknown) => { if (!v) return ""; const d = new Date(String(v)); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const real = (v: unknown): v is string | number => v !== null && v !== undefined && !["", "-", "—"].includes(String(v).trim());
const join = (...v: unknown[]) => v.filter(real).join(", ");

export type PurchaseBillInput = {
  lang: SupportedLanguage;
  order: Record<string, any>;
  preview: LedgerTransferPreview;
  history: BookingTransferHistory | null;
  bill: BookingMoney;
  finalCurrency: string;
  branding: DocumentBranding | null;
  orientation?: PrintOrientation;
  design?: FormDesign | null;
};

/** One short sentence: where the goods of this bill are now. */
export function placeSentence(lang: SupportedLanguage, place: GoodsPlace, n: { loadings: number; loaded: number; ordered: number; unit: string }): string {
  const w = (k: string, en: string) => t(lang, `btr.${k}` as never, en);
  const text: Record<GoodsPlace, string> = {
    process: w("pl_process", "In process, not loaded yet"), part_loaded: w("pl_part_loaded", "Loading is going on"), loaded: w("pl_loaded", "Fully loaded, not received yet"),
    part_received: w("pl_part_received", "Part of it is received"), received: w("pl_received", "Received, payment is left"), final: w("pl_final", "Final, everything is complete"),
  };
  const share = n.loadings ? ` (${n.loadings} ${w("loadings", "loadings")}${n.loaded ? `, \u2066${figure(n.loaded)}${n.ordered ? ` / ${figure(n.ordered)}` : ""}\u2069 ${n.unit}` : ""})` : "";
  return `${text[place]}${share}`.trim();
}

export function billPlace(order: Record<string, any>, bill: Pick<BookingMoney, "remaining" | "total">, loadings: BookingTransferHistory["loadings"]) {
  const goods = bookingGoods(order);
  const ordered = goods.reduce((s, g) => s + g.quantity, 0), loaded = loadings.reduce((s, l) => s + l.quantity, 0);
  return { ordered, loaded, loadings: loadings.length, unit: goods[0]?.unit ?? "", place: goodsPlace({ ordered, loaded, loadings: loadings.length, received: loadings.filter((l) => l.received).length, settled: bill.total > 0 && bill.remaining <= 0.01 }) };
}

export function purchaseBillDocument(i: PurchaseBillInput): PrintDocument {
  const { lang, order, preview: p, history: h, bill, finalCurrency: fc, branding: br } = i;
  const w = (k: string, en: string) => t(lang, `btr.${k}` as never, en);
  const form = order.form_data?.form ?? {};
  const pc = p.currency;
  const goods = bookingGoods(order);
  const base = (v: number) => toBaseAmount(v, p.rate, p.operator);
  const rate = `${p.operator === "/" ? "÷" : "×"} ${p.rate}`;
  const where = billPlace(order, bill, h?.loadings ?? []);
  const kind = (k: string) => ({ advance: w("advance", "Advance"), remaining: w("remaining", "Remaining"), credit: w("credit", "Credit") } as Record<string, string>)[k] ?? k;
  const condition = bill.condition === "credit" ? w("credit", "Credit") : bill.condition === "other" ? p.paymentType || "" : `${bill.condition === "endorsement" ? w("endorsement", "Endorsement") : w("advance", "Advance")}${bill.advancePercent ? ` ${bill.advancePercent}%` : ""}`;
  const labelled = (rows: Array<[string, unknown]>) => rows.filter(([, v]) => real(v)).map(([k, v]) => `${k}: \u2068${v}\u2069`);

  const account = (role: string, a: LedgerTransferPreview["debit"], c: AccountCard | null | undefined) => ({
    role,
    lines: [a?.name || "—", ...(real(a?.code) ? [String(a?.code)] : []), ...labelled([
      [w("account_number", "Account no."), c?.number !== a?.code ? c?.number : null], [w("reference", "Reference"), c?.reference], [w("category", "Category"), c?.category], [w("company", "Company"), c?.company],
      [w("phone", "Phone"), c?.phone], [w("email", "Email"), c?.email], [w("address", "Address"), c?.address], [w("branch", "Branch"), join(c?.branch, c?.city)], [w("serial_country", "Country"), c?.country], [w("currency", "Currency"), c?.currency],
    ])],
  });
  const systemNo = p.billNo || order.purchaseBookingOrderNumber || order.purchase_order_no || "";
  const manualNo = form.manualBillNumber || form.manual_bill_number || form.billNo;

  const col = (key: string, label: string, width: number, align: PrintColumn["align"] = "start"): PrintColumn => ({ key, label, width, align });
  const many = goods.length > 1;
  const lineTotal = (amount: number) => (amount || (!many ? p.originalAmount : 0));
  const serial = h?.posting ? [h.posting.superAdminSerial, h.posting.countrySerial, h.posting.branchSerial].filter(real).join(" / ") : "";
  const payments = h?.payments ?? [];

  return {
    kind: PURCHASE_TRANSFER_BILL_KIND,
    title: w("doc_title", "Purchase bill"), number: systemNo, date: day(form.purchaseDate || order.purchaseDate || order.created_at || order.createdAt),
    company: { name: br?.legalName || br?.entityName || "", address: br?.address ?? null, phone: br?.phone ?? null, email: br?.email ?? null, website: br?.website ?? null, taxNumber: br?.taxNumber ?? null, logoUrl: br?.logoUrl ?? null, stampUrl: br?.stampUrl ?? null },
    parties: [
      account(`DR  ${w("purchase_account", "Purchase account")}`, p.debit, h?.accounts.debit),
      account(`CR  ${w("sales_account", "Sales account")}`, p.credit, h?.accounts.credit),
    ],
    // The bill's own numbers sit with its No. at the top (no separate "Bill details" block): its 4 numbers, the
    // manual bill no., contract no. and payment condition.
    fields: [
      { label: w("four_numbers", "Bill numbers"), value: [systemNo, h?.billSerials.superAdmin, h?.billSerials.country, h?.billSerials.branch].filter(real).join(" · ") },
      { label: w("bill_no", "Bill no."), value: manualNo !== systemNo ? manualNo : "" },
      { label: w("contract_no", "Contract no."), value: form.purchaseContractNo || order.purchaseContractNo || order.purchase_contract_no },
      { label: w("payment", "Payment"), value: condition },
      { label: w("st_loading", "Loading"), value: join(form.loadingPort, form.loadingCountry) }, { label: w("loading_date", "Loading date"), value: day(form.loadingDate || form.expectedLoadingDate) },
      { label: w("receiving", "Receiving"), value: join(form.receivedPort || form.receivingPort, form.receivingCountry || form.receivedCountry) }, { label: w("receiving_date", "Receiving date"), value: day(form.receivingDate || form.receivedDate || form.arrivalDate) },
      { label: w("where", "Where is this bill now?"), value: h ? placeSentence(lang, where.place, { ...where, unit: localizeUom(lang, where.unit) }) : "" },
    ].filter((f) => real(f.value)),
    columns: [col("sn", "#", 4, "center"), col("goods", `${w("goods", "Goods")}\n${w("brand_size_origin", "Brand, size, origin")}`, 26), col("qty", w("quantity", "Quantity"), 11, "end"), col("weight", `${w("gross", "Gross")}\n${w("net_kg", "Net (KG)")}`, 12, "end"), col("amount", w("purchase_amount", "Purchase amount"), 17, "end"), col("rate", w("exchange_rate", "Exchange rate"), 12, "end"), col("final", w("final_amount", "Final amount"), 17, "end")],
    rows: goods.map((g, k) => ({ sn: String(k + 1), goods: [g.name || "—", join(g.brand, g.size, g.origin)].filter(Boolean).join("\n"), qty: `${figure(g.quantity)}\n${localizeUom(lang, g.unit)}`, weight: `${figure(g.gross)}\n${figure(g.net)}`, amount: `${money(lineTotal(g.amount))}\n${pc}`, rate, final: `${money(!many ? p.baseAmount : base(g.amount))}\n${fc}` })),
    foot: many ? { goods: w("total_bill", "Total bill"), qty: figure(where.ordered), weight: `${figure(goods.reduce((s, g) => s + g.gross, 0))}\n${figure(goods.reduce((s, g) => s + g.net, 0))}`, amount: `${money(p.originalAmount)}\n${pc}`, final: `${money(p.baseAmount)}\n${fc}` } : undefined,
    sections: [
      { title: w("payment_details", "Payment details"),
        columns: [col("k", w("payment", "Payment"), 40), col("p", `${w("purchase_amount", "Purchase amount")} (${pc})`, 30, "end"), col("f", `${w("final_amount", "Final amount")} (${fc})`, 30, "end")],
        rows: ([[w("total_bill", "Total bill"), bill.total], ...(bill.advancePercent ? [[`${w("advance", "Advance")} ${bill.advancePercent}%`, bill.advanceAgreed]] : []), [w("paid_so_far", "Paid so far"), bill.paid]] as Array<[string, number]>).map(([k, v]) => ({ k, p: money(v), f: money(base(v)) })),
        foot: { k: w("balance_left", "Balance left"), p: money(bill.remaining), f: money(base(bill.remaining)) } },
      { title: w("payment_entries", "Payment entries"), empty: h ? w("no_payments", "No payment has been made on this bill yet.") : w("history_failed", "The history could not be read."),
        columns: [col("n", "#", 5, "center"), col("on", w("date", "Date"), 14), col("kind", w("type", "Type"), 10), col("serial", w("serial_no", "Serial no."), 17), col("dr", t(lang, "fbill.dr_account" as never), 18), col("cr", t(lang, "fbill.cr_account" as never), 18), col("p", `${w("purchase_amount", "Purchase amount")} (${pc})`, 21, "end"), col("f", `${w("final_amount", "Final amount")} (${fc})`, 21, "end")],
        rows: payments.map((x, k) => ({ n: String(k + 1), on: day(x.on), kind: kind(x.kind), serial: x.serial ?? "—", dr: [x.debit, x.debitCode].filter(real).join("\n") || "—", cr: [x.credit, x.creditCode].filter(real).join("\n") || "—", p: x.applied == null ? "—" : money(x.applied), f: x.base == null ? "—" : money(x.base) })) },
      { title: w("loading_entries", "Loading entries"), empty: h ? w("no_loadings", "Nothing is loaded on this bill yet.") : w("history_failed", "The history could not be read."),
        columns: [col("n", "#", 5, "center"), col("no", w("loading_no", "Loading no."), 23), col("c", w("container", "Container"), 20), col("on", w("date", "Date"), 14), col("q", w("quantity", "Quantity"), 16, "end"), col("r", w("receiving", "Receiving"), 22)],
        rows: (h?.loadings ?? []).map((l, k) => ({ n: String(k + 1), no: l.no, c: l.container ?? "—", on: day(l.on), q: `${figure(l.quantity)} ${localizeUom(lang, where.unit)}`, r: l.received ? `${w("is_received", "Received")}${l.receivedOn ? `, ${day(l.receivedOn)}` : ""}` : w("is_waiting", "Waiting") })) },
      { title: w("ledger_posting", "Ledger posting"),
        columns: [col("s", w("side", "Side"), 8), col("a", w("account", "Account"), 38), col("n", w("serial_no", "Serial no."), 36), col("f", `${w("amount", "Amount")} (${fc})`, 18, "end")],
        rows: ([["DR", p.debit], ["CR", p.credit]] as const).map(([s, a]) => ({ s, a: [a?.name, a?.code].filter(real).join(", ") || "—", n: serial || (p.alreadyPosted ? "—" : w("after_transfer", "After transfer")), f: money(p.baseAmount) })) },
    ],
    signatures: [w("sign_prepared", "Prepared by"), w("sign_approved", "Approved by")],
  };
}

/**
 * Slim A4 for the formal bill (owner, 27-Dec): a narrow font, 9.5pt body and 8pt table cells, 0.5pt grid lines on every cell, so the
 * whole bill fits the paper without changing scale or margins in the print dialog. Scaled by the design's own text size; Arabic-script
 * languages keep their own fonts. Placed before the design's frame so a chosen template still wins.
 */
export function slimBillCss(textSize = 100): string {
  const k = Math.min(140, Math.max(70, textSize || 100)) / 100;
  return `
body{font-family:"Arial Narrow","Roboto Condensed","Liberation Sans Narrow",Arial,sans-serif;font-size:${(9.5 * k).toFixed(2)}pt;line-height:1.3}
html[lang=ar] body,html[lang=fa] body,html[lang=ps] body{font-size:${(9.5 * k).toFixed(2)}pt}
html[lang=ur] body{font-size:${(9 * k).toFixed(2)}pt}
.tb{table-layout:auto}.tb th,.tb td{font-size:${(8 * k).toFixed(2)}pt;padding:.3em .45em;border:.5pt solid #6b7280}
.tb thead{display:table-header-group}.tb tfoot{display:table-footer-group}.tb tr{break-inside:avoid}
.pty{border:.5pt solid #6b7280;padding:.45em .6em}.ti{font-size:1.5em}.bl{margin-bottom:.7em}.sg{padding-top:3.4em}`;
}

/**
 * The DGT look for the bill when no other template is chosen (owner, 31-Dec-2026: the printed bill looked plain and came out
 * sideways): navy and gold, a framed title, account cards marked DR / CR, navy table heads with light zebra rows and section
 * titles with a gold rule. Portrait A4 unless landscape is picked in the print window.
 */
export function dgtBillCss(): string {
  return `
.hd{border-bottom:2.2pt solid #c9a227;padding-bottom:.7em;margin-bottom:.9em}
.co b{color:#0b2a5c;font-size:1.45em;letter-spacing:.02em}
.ti{color:#fff;background:#0b2a5c;border-radius:1.2mm;padding:.15em .8em;display:inline-block;font-size:1.45em;box-shadow:inset 0 -2.4pt 0 #c9a227}
.no{color:#0b2a5c}.no div:first-child{font-weight:700}
.pts{gap:.8em}.pty{border:.7pt solid #c9a227!important;border-radius:1.6mm;padding:0!important;overflow:hidden;background:#fff}
.pty>b{background:#0b2a5c;color:#fff!important;padding:.35em .7em;font-size:.92em;letter-spacing:.02em}
.pty>b+div{padding:.4em .7em 0;color:#0b2a5c;font-size:1.08em}.pty>div{padding:0 .7em}.pty>div:last-child{padding-bottom:.45em}
.pts>.pty:nth-child(2)>b{background:#7a5c00}
.fd{border:.7pt solid #cbd5e1;border-radius:1.6mm;padding:.55em .7em;background:#f8fafc;gap:.35em 1em}.fd .lb{color:#64748b;font-size:.82em}
.tb{border:.7pt solid #0b2a5c}.tb thead th{background:#0b2a5c!important;color:#fff!important;border-color:#0b2a5c!important;font-weight:700}
.tb tbody tr:nth-child(even) td{background:#f4f7fc}.tb td{border-color:#cbd5e1!important}
.tb tfoot td{background:#fdf6dc!important;color:#0b2a5c;border-top:1.2pt solid #c9a227!important}
.sct{color:#0b2a5c;border-bottom:1.2pt solid #c9a227;padding-bottom:.15em;margin-top:.4em}
.sg>div{border-top:.8pt solid #0b2a5c;color:#0b2a5c;font-weight:600}`;
}

export function renderPurchaseBill(i: PurchaseBillInput): string {
  const chosen = cleanFormDesign(i.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
  const dgtLook = chosen.design === ORIGINAL_DESIGN || chosen.design === OFFICE_DEFAULT_DESIGN;
  return renderFlowDocument(leaveOutParts(purchaseBillDocument(i), chosen), {
    ...defaultOptions(PURCHASE_TRANSFER_BILL_KIND, i.lang), textSize: Math.round((86 * chosen.textSize) / 100), design: design.design, accent: design.accent ?? "", pageColour: design.pageColour, paper: design.paper, orientation: i.orientation ?? "portrait",
    customWidthMm: design.customWidthMm, customHeightMm: design.customHeightMm, marginMm: designMargin(design), showQr: false,
  }, slimBillCss(chosen.textSize) + (dgtLook ? dgtBillCss() : "") + frameCss(design));
}

/**
 * The same document with round sample figures, for Print Templates → "Purchase Booking — Transfer payment bill": the user sees
 * the real layout of the transfer window's bill while choosing its design. Nothing here can be mistaken for a record.
 */
export function samplePurchaseBillDocument(lang: SupportedLanguage, company: PrintDocument["company"]): PrintDocument {
  const person = printName("s", "person", lang), place = printName("s", "place", lang);
  const ledger = (id: string, code: string) => ({ id, code, name: person });
  const card = (number: string): AccountCard => ({ number, reference: null, category: null, company: null, phone: "+000 000 0000", email: null, address: place, branch: place, city: null, country: place, currency: "AED" } as AccountCard);
  const doc = purchaseBillDocument({
    lang, finalCurrency: "AED", branding: null,
    order: { purchaseBookingOrderNumber: "0001", form_data: { form: { purchaseDate: "2027-01-01", goodsName: `${printName("s", "goods", lang)} 1`, qtyNo: 100, qtyName: "Bags", grossWeight: 1040, netWeight: 1000, totalAmount: 1000, loadingPort: place, loadingDate: "2027-01-05", receivedPort: place, receivingDate: "2027-01-20" } } },
    preview: { billNo: "0001", paymentType: "Credit", currency: "USD", operator: "*", rate: 3.675, originalAmount: 1000, baseAmount: 3675, savedBase: 3675, debit: ledger("d", "A-001"), credit: ledger("c", "A-002"), alreadyPosted: false, postedEntryId: null, canPost: true, blockers: [] },
    history: { evidence: "none", createdAt: "2027-01-01", createdBy: person, editedAfterTransfer: false, posting: null, lastAdvanceOn: null, lastPaymentOn: null, loadings: [], payments: [], billSerials: { superAdmin: null, country: null, branch: null }, accounts: { debit: card("A-001"), credit: card("A-002") }, expenseBills: 0 },
    bill: { condition: "credit", advancePercent: 0, total: 1000, advanceAgreed: 0, paid: 0, remaining: 1000 },
  });
  return { ...doc, company };
}
