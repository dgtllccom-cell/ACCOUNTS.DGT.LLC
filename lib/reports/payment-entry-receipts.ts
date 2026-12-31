/**
 * The small receipt of one payment entry (owner, 31-Dec-2026): a click on a payment opens it, in five papers to choose from, for both
 * accounts or for the DR or the CR account alone. Display only: every figure is the one the payments table of the bill shows.
 */
import { escapeReportHtml as e } from "@/lib/reports/report-shell";
import type { BillPaymentBill } from "@/lib/payments/bill-payment-model";
import { buildCashVoucherHtml, type CashVoucherCompany } from "@/lib/reports/cash-voucher-two-copy";
import type { EntryView, PrintCompany, Say } from "@/lib/reports/bill-payment-prints";

export const RECEIPT_TEMPLATES = ["roznamcha", "classic", "modern", "two", "slip"] as const;
export type ReceiptTemplate = (typeof RECEIPT_TEMPLATES)[number];
export const isReceiptTemplate = (x: unknown): x is ReceiptTemplate => (RECEIPT_TEMPLATES as readonly unknown[]).includes(x);

export const RECEIPT_SIDES = ["dr", "cr", "both"] as const;
export type ReceiptSide = (typeof RECEIPT_SIDES)[number];

export type ReceiptInput = {
  lang: string; dir: "rtl" | "ltr"; say: Say; company: PrintCompany; bill: BillPaymentBill; entry: EntryView;
  kindTitle: string; amountWords: string; printedAt: string; printedBy: string;
  side: ReceiptSide;
  /** an upright small sheet: one fact in a line */
  narrow?: boolean;
  voucherCompany: CashVoucherCompany; countryIso2?: string | null;
};

const money = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const b = (v: unknown) => `<bdi>${e(v == null || String(v).trim() === "" ? "—" : String(v))}</bdi>`;
const num = (v: string) => `<bdi dir="ltr">${e(v)}</bdi>`;

const CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#0f172a;font-family:Inter,'Noto Naskh Arabic',Arial,sans-serif;font-size:11px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html[lang="ur"] body{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Inter,serif;line-height:1.8}
.sheet{width:210mm;min-height:297mm;margin:0 auto;padding:8mm 9mm;background:#fff}
.v{border:1px solid #8a9ab2;break-inside:avoid;background:#fff}
.hd{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:3mm 3.5mm;border-bottom:2px solid #12325e}
.co{display:flex;align-items:center;gap:9px;min-width:0}.co b{display:block;font-size:14.5px;color:#12325e}.co span{color:#45536b;font-size:9.5px}
.lg{flex:none;width:11mm;height:11mm;border-radius:2mm;background:#12325e;color:#fff;display:grid;place-items:center;font-weight:800;overflow:hidden}.lg img{width:100%;height:100%;object-fit:contain;background:#fff}
.tt{text-align:end}.tt b{display:block;font-size:13.5px}.tt span{display:block;color:#45536b;font-size:9.5px}
.g{display:grid;grid-template-columns:1fr 1fr}
.g>div{display:flex;justify-content:space-between;gap:8px;padding:1.1mm 3.5mm;border-bottom:1px solid #c3cedd}.g>div:nth-child(odd){border-inline-end:1px solid #c3cedd}
.g span{white-space:nowrap}.tt span{white-space:nowrap}.nar .tt span{white-space:normal}
.g span,.w span,.am span{color:#45536b}.g b{font-weight:650;text-align:end;overflow-wrap:anywhere}
.w{padding:1.4mm 3.5mm;border-bottom:1px solid #c3cedd}.w b{font-weight:600}
.am{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));grid-auto-flow:column;background:#eef3fa;border-bottom:1px solid #c3cedd}.am>div{padding:1.6mm 3.5mm;border-inline-start:1px solid #c3cedd}.am>div:first-child{border-inline-start:0}.am b{white-space:nowrap;display:block;font-size:13.5px}
.nar .g{grid-template-columns:minmax(0,1fr)}.nar .g>div:nth-child(odd){border-inline-end:0}.nar .am{grid-auto-flow:row;grid-template-columns:1fr 1fr}.nar .sg{gap:4mm;padding-inline:3mm}.nar .m .two{grid-template-columns:minmax(0,1fr)}
.one{background:#eef3fa}.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:9mm;padding:11mm 5mm 2.5mm}.sg div{border-top:1px solid #475569;padding-top:1mm;text-align:center;color:#334155}
.ft{display:flex;justify-content:space-between;gap:10px;padding:1mm 3.5mm;color:#64748b;font-size:9px;border-top:1px solid #dbe3ee}
.cut{border-top:1.5px dashed #94a3b8;margin:5mm 0;position:relative}.cut span{position:absolute;top:-9px;inset-inline-start:0;background:#fff;padding-inline-end:5px;color:#64748b;font-size:13px}
.m .hd{background:#12325e;border:0}.m .co b,.m .tt b{color:#fff}.m .co span,.m .tt span{color:#dbe6f5}.m .lg{background:#fff;color:#12325e}
.m .big{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:3mm 3.5mm;background:#e8f5ed;border-bottom:1px solid #c3cedd}.m .big b{font-size:21px;color:#0f5a2c}.m .big span{color:#334155}.m .big div:last-child{text-align:end}
.m .two{display:grid;grid-template-columns:1fr 1fr;gap:3mm;padding:3mm 3.5mm}.m .cd{border:1px solid #c3cedd}.m .cd h4{margin:0;padding:1mm 2.5mm;color:#fff;font-size:10.5px}.m .cd.dr h4{background:#1d4ed8}.m .cd.cr h4{background:#14743a}.m .cd p{margin:0;padding:1.4mm 2.5mm}.m .cd p b{display:block;font-size:12px}.m .cd p span{color:#45536b}
.m .g{border-top:1px solid #c3cedd}
.s{width:80mm;margin:0 auto;padding:4mm;border:1px dashed #94a3b8;text-align:center;font-size:10.5px}
.s .lg{margin:0 auto 1.5mm}.s h1{margin:0;font-size:13.5px}.s p{margin:0;color:#45536b}.s h2{margin:2.5mm 0 1mm;font-size:12.5px;border-block:1px solid #0f172a;padding:1mm 0}
.s dl{margin:0}.s dl div{display:flex;justify-content:space-between;gap:8px;padding:.8mm 0;border-bottom:1px dotted #94a3b8;text-align:start}.s dt{color:#45536b;flex:none}.s dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere;min-width:0}
.s .tot{margin:2mm 0;padding:2mm;background:#0f172a;color:#fff}.s .tot b{display:block;font-size:17px}.s .sgn{margin-top:12mm;border-top:1px solid #475569;padding-top:1mm;color:#334155}
.roll .s{border:0;width:auto;padding:0}
@media print{.sheet{margin:0;width:auto!important;min-height:0!important;padding:0!important}}
`;

function parts(i: ReceiptInput) {
  const { say: s, bill, entry: v } = i, sales = bill.side === "sales", two = bill.billCurrency !== bill.finalCurrency;
  // purchase: the supplier is DR and the bank or cash CR; sale: the customer is CR and the bank or cash DR
  const dr = { no: v.drNo, name: v.drName }, cr = { no: v.crNo, name: v.crName };
  const initials = (i.company.name || "—").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  return {
    s, bill, v, sales, two, dr, cr, party: sales ? cr : dr, till: sales ? dr : cr,
    title: sales ? s("receipt_voucher", "Receipt voucher") : s("payment_voucher", "Payment voucher"),
    partyWord: sales ? s("received_from", "Received from") : s("paid_to", "Paid to"), tillWord: sales ? s("receiving_account", "Receiving account") : s("paying_account", "Paying account"),
    logo: `<div class="lg">${i.company.logoUrl ? `<img src="${e(i.company.logoUrl)}" alt="">` : e(initials)}</div>`,
    amount: `${money(v.amount)} ${bill.billCurrency}`, final: `${money(v.final)} ${bill.finalCurrency}`, left: `${money(v.balance)} ${bill.billCurrency}`,
    roz: [v.rozType, v.rozSub].filter(Boolean).join(" · "), remarks: v.remarks.join(", "),
    signs: [s("prepared_by", "Prepared by"), sales ? s("paid_by_customer", "Paid by (customer)") : s("received_by_supplier", "Received by (supplier)"), s("approved_by", "Approved by")],
  };
}
type P = ReturnType<typeof parts>;
const head = (i: ReceiptInput, p: P, copy: string) => `<div class="hd"><div class="co">${p.logo}<div><b>${b(i.company.name)}</b><span>${b([i.company.branchLine, i.company.contact].filter(Boolean).join(" · "))}</span></div></div>`
  + `<div class="tt"><b>${e(p.title)}</b><span>${e(i.kindTitle)} · ${num(p.bill.billNo)}</span>${copy ? `<span>${e(copy)}</span>` : ""}</div></div>`;
const row = (k: string, v: string) => `<div><span>${e(k)}</span><b>${v}</b></div>`;
const signs = (p: P) => `<div class="sg">${p.signs.map((x) => `<div>${e(x)}</div>`).join("")}</div>`;
const foot = (i: ReceiptInput, p: P) => `<div class="ft"><span>${e(p.s("user", "User"))}: ${b(p.v.userName)}</span><span>${e(p.s("printed", "Printed"))} ${b(i.printedAt)} · ${b(i.printedBy)}</span></div>`;

const sideWord = (i: ReceiptInput) => (i.side === "dr" ? `DR · ${e(i.say("debit", "Debit"))}` : `CR · ${e(i.say("credit", "Credit"))}`);

function classic(i: ReceiptInput, copy = "") {
  const p = parts(i), { s, v } = p;
  return `<section class="v">${head(i, p, copy)}<div class="g">`
    + row(s("serial", "Serial no."), num(v.serial)) + row(s("date", "Date"), num(v.date))
    + row(s("roznamcha", "Roznamcha"), b(p.roz)) + row(s("roznamcha_no", "Roznamcha no."), num(v.rozNo))
    + row(s("bill_no", "Bill no."), num(p.bill.billNo)) + row(s("ref_voucher", "Reference / Voucher No."), b(v.manualNo))
    + (i.side !== "cr" ? row(s("dr_account", "DR account"), `${num(p.dr.no)} · ${b(p.dr.name)}`) : "") + (i.side !== "dr" ? row(s("cr_account", "CR account"), `${num(p.cr.no)} · ${b(p.cr.name)}`) : "")
    + (i.side !== "both" ? row(s("posting_side", "Posting side"), sideWord(i)) : "")
    + `</div><div class="w"><span>${e(s("s_remarks", "Remarks"))}: </span><b>${b(p.remarks)}</b></div>`
    + `<div class="am"><div><span>${e(s("amount", "Amount"))}</span><b>${num(p.amount)}</b></div>${p.two ? `<div><span>${e(s("rate_short", "Rate"))}</span><b>${num(v.rate)}</b></div><div><span>${e(s("final_amount", "Final amount"))}</span><b>${num(p.final)}</b></div>` : ""}<div><span>${e(s("balance_left", "Balance left"))}</span><b>${num(p.left)}</b></div></div>`
    + `<div class="w"><span>${e(s("amount_words", "Amount in words"))}: </span><b>${b(i.amountWords)}</b></div>${signs(p)}${foot(i, p)}</section>`;
}
function modern(i: ReceiptInput) {
  const p = parts(i), { s, v } = p;
  const card = (side: "DR" | "CR", word: string, a: { no: string; name: string }) => `<div class="cd ${side.toLowerCase()}"><h4>${side} · ${e(word)}</h4><p><b>${b(a.name)}</b><span>${num(a.no)}</span></p></div>`;
  return `<section class="v m">${head(i, p, "")}<div class="big"><div><span>${e(s("amount", "Amount"))}</span><b style="display:block">${num(p.amount)}</b></div><div>${p.two ? `<span>${num(v.rate)}</span><b style="display:block;font-size:15px">${num(p.final)}</b>` : ""}</div></div>`
    + `<div class="two">${i.side !== "cr" ? card("DR", p.sales ? p.tillWord : p.partyWord, p.dr) : ""}${i.side !== "dr" ? card("CR", p.sales ? p.partyWord : p.tillWord, p.cr) : ""}</div><div class="g">`
    + row(s("serial", "Serial no."), num(v.serial)) + row(s("date", "Date"), num(v.date)) + row(s("roznamcha", "Roznamcha"), b(p.roz)) + row(s("roznamcha_no", "Roznamcha no."), num(v.rozNo))
    + row(s("ref_voucher", "Reference / Voucher No."), b(v.manualNo)) + row(s("balance_left", "Balance left"), num(p.left))
    + `</div><div class="w"><span>${e(s("s_remarks", "Remarks"))}: </span><b>${b(p.remarks)}</b></div><div class="w"><span>${e(s("amount_words", "Amount in words"))}: </span><b>${b(i.amountWords)}</b></div>${signs(p)}${foot(i, p)}</section>`;
}
function slip(i: ReceiptInput) {
  const p = parts(i), { s, v } = p, line = (k: string, x: string) => `<div><dt>${e(k)}</dt><dd>${x}</dd></div>`;
  return `<section class="s">${p.logo}<h1>${b(i.company.name)}</h1><p>${b(i.company.branchLine)}</p><h2>${e(p.title)}</h2><dl>`
    + line(s("serial", "Serial no."), num(v.serial)) + line(s("date", "Date"), num(v.date)) + line(s("bill_no", "Bill no."), num(p.bill.billNo)) + (i.side !== "cr" ? line(s("dr_account", "DR account"), b(p.dr.name)) : "") + (i.side !== "dr" ? line(s("cr_account", "CR account"), b(p.cr.name)) : "")
    + line(s("roznamcha", "Roznamcha"), `${b(p.roz)} · ${num(v.rozShort)}`) + (v.manualNo ? line(s("ref_voucher", "Reference / Voucher No."), b(v.manualNo)) : "") + line(s("s_remarks", "Remarks"), b(p.remarks))
    + `</dl><div class="tot"><b>${num(p.amount)}</b>${p.two ? `<span>${num(v.rate)} = ${num(p.final)}</span>` : ""}</div><p>${b(i.amountWords)}</p><dl>${line(s("balance_left", "Balance left"), num(p.left))}</dl><div class="sgn">${e(p.signs[1])}</div><p style="margin-top:2mm;font-size:9px">${b(i.printedAt)} · ${b(i.printedBy)}</p></section>`;
}

/** The very paper the Cash Roznamcha prints for one entry: party copy and office copy on one A4. */
function roznamcha(i: ReceiptInput): string {
  const p = parts(i), { v } = p, entry = v.raw?.entry, who = i.side === "dr" ? p.dr : i.side === "cr" ? p.cr : p.party;
  const cheque = /che(que|ck)/i.test(entry?.transferType ?? "");
  return buildCashVoucherHtml({
    voucherNo: v.serial, date: v.raw?.date ?? null, paid: !p.sales, kind: v.raw?.category === "bank" ? (cheque ? "cheque" : "bank") : v.raw?.category === "business" ? "invoice" : "cash",
    amount: v.amount, currency: p.bill.billCurrency, partyName: who.name, partyAccount: `${who.no}${i.side === "both" ? "" : ` (${i.side.toUpperCase()})`}`,
    narration: [`${p.bill.billNo}`, ...v.remarks, p.two ? `${v.rate} = ${p.final}` : ""].filter(Boolean).join(", "), bankName: entry?.bankName, transferType: v.transferType, referenceNo: entry?.number || v.manualNo, chequeNo: cheque ? entry?.number : null, paymentDate: entry?.paymentDate,
    receiverName: entry?.receiverName, receiverMobile: entry?.receiverMobile, receiverIdNo: entry?.idNumber, invoiceNo: entry?.number, invoiceInfo: entry?.customerName, branchName: p.bill.branch, countryIso2: i.countryIso2, preparedBy: v.userName, printedAt: i.printedAt,
  }, i.voucherCompany);
}

export function buildEntryReceipt(i: ReceiptInput, template: ReceiptTemplate, roll = false): string {
  if (template === "roznamcha") return roznamcha(i);
  const s = i.say;
  const body = template === "modern" ? modern(i) : template === "slip" ? slip(i)
    : template === "two" ? `${classic(i, i.bill.side === "sales" ? s("copy_customer", "Customer copy") : s("copy_supplier", "Supplier copy"))}<div class="cut"><span>✂</span></div>${classic(i, s("copy_office", "Office copy"))}` : classic(i);
  return `<!doctype html><html lang="${e(i.lang)}" dir="${i.dir}" data-erp-paginate="true"><head><meta charset="utf-8"><title>${e(i.entry.serial)}</title><style>@page{size:A4 portrait}${CSS}</style></head><body class="${i.narrow ? "nar" : ""}${roll ? " roll" : ""}"><div class="sheet">${body}</div></body></html>`;
}
