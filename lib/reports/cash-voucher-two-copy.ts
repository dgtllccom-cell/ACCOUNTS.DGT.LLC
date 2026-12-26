/**
 * Cash Entry (Roznamcha) voucher — two copies on one A4 sheet (owner 26-Dec-2026, approved design
 * "Cash-Entry-Voucher-Design"): the top half is the party's copy (the one who pays or receives), the bottom half the
 * office copy, with a cut line between. Money paid out prints as "PAYMENT VOUCHER / سند صرف · Paid to", money received
 * as "RECEIPT VOUCHER / سند قبض · Received from". Cash, bank and invoice entries each show their own lines. The company
 * on top is the entry's branch company; the group seal stands faint in the centre. Under the signatures sit the two
 * sides of the party's ID card (front and back) — the pictures when the entry carries them, else two empty boxes.
 * Every value comes from the entry; a value the entry does not carry prints as a dash. Paper only.
 */
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import { GROUP_SEAL_URL } from "@/lib/print-templates/group-seal";

export type CashVoucherKind = "cash" | "bank" | "cheque" | "invoice";

export type CashVoucherData = {
  voucherNo: string;
  date: string | null;
  /** true = money paid out (Payment voucher); false = money received (Receipt voucher) */
  paid: boolean;
  kind: CashVoucherKind;
  amount: number;
  currency: string;
  partyName: string;
  partyAccount?: string | null;
  partyMobile?: string | null;
  narration?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  transferType?: string | null;
  referenceNo?: string | null;
  chequeNo?: string | null;
  /** the name written on the cheque (pay to / drawer) */
  chequeName?: string | null;
  /** the date of the transfer or cheque payment */
  paymentDate?: string | null;
  /** cash: the person who hands over or takes the money */
  receiverName?: string | null;
  receiverMobile?: string | null;
  receiverIdNo?: string | null;
  invoiceNo?: string | null;
  invoiceInfo?: string | null;
  branchName?: string | null;
  countryIso2?: string | null;
  preparedBy?: string | null;
  printedAt?: string | null;
  idFrontUrl?: string | null;
  idBackUrl?: string | null;
};

export type CashVoucherCompany = {
  name: string;
  nameLocal?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  taxLabel?: string | null;
  taxNumber?: string | null;
  logoUrl?: string | null;
};

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const real = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "" && String(v).trim() !== "-";
const dash = (v: unknown) => (real(v) ? esc(String(v).trim()) : "—");
const SAFE_IMG = /^(https?:\/\/|data:image\/|\/)/;
const dmy = (v: string | null | undefined) => {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return esc(v);
  return `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
};

/** second language of the paper: Arabic in the Gulf, Urdu in Pakistan */
function localWords(iso2: string | null | undefined) {
  const pk = String(iso2 || "").toUpperCase() === "PK";
  return pk
    ? { dir: "rtl", pay: "ادائیگی واؤچر", rec: "وصولی رسید", paidTo: "ادا کیا بنام", recFrom: "وصول کیا از", sum: "رقم الفاظ میں", cash: "نقد / چیک نمبر", bank: "بینک", being: "بابت", ref: "حوالہ نمبر", inv: "انوائس نمبر", prep: "تیار کنندہ", acc: "دستخط اکاؤنٹنٹ", recv: "دستخط وصول کنندہ", payer: "دستخط ادا کنندہ", idf: "شناختی کارڈ — سامنے", idb: "شناختی کارڈ — پیچھے", tname: "ٹرانسفر کا نام", tno: "ٹرانسفر نمبر", date: "تاریخ", chq: "چیک نمبر", chqn: "چیک پر نام", pdate: "ادائیگی کی تاریخ", rname: "وصول کنندہ کا نام", rmob: "موبائل نمبر", rid: "شناختی کارڈ نمبر" }
    : { dir: "rtl", pay: "سند صرف", rec: "سند قبض", paidTo: "يصرف إلى السيد / السادة", recFrom: "استلمنا من السيد / السادة", sum: "مبلغ وقدره", cash: "نقداً / شيك رقم", bank: "البنك", being: "وذلك عن", ref: "رقم المرجع", inv: "رقم الفاتورة", prep: "أعده", acc: "توقيع المحاسب", recv: "توقيع المستلم", payer: "توقيع الدافع", idf: "الهوية — الوجه", idb: "الهوية — الظهر", tname: "نوع التحويل", tno: "رقم التحويل", date: "التاريخ", chq: "رقم الشيك", chqn: "اسم الشيك", pdate: "تاريخ الدفع", rname: "اسم المستلم", rmob: "رقم الهاتف", rid: "رقم الهوية" };
}

export function buildCashVoucherHtml(d: CashVoucherData, co: CashVoucherCompany): string {
  const L = localWords(d.countryIso2);
  const cur = (d.currency || "").toUpperCase();
  const [whole, frac] = Math.abs(Number(d.amount) || 0).toFixed(2).split(".");
  const amountWords = documentAmountInWords(Math.abs(Number(d.amount) || 0), cur, "en").trim();
  const logo = real(co.logoUrl) && SAFE_IMG.test(String(co.logoUrl)) ? `<img class="logo" src="${esc(co.logoUrl)}" alt=""/>` : "";
  const contact = [co.address, co.phone, co.email].filter(real).map(esc).join(" · ");
  const row = (en: string, val: string, local: string) => `<div class="row"><span>${esc(en)}</span><span class="val">${val}</span><span class="loc">${esc(local)}</span></div>`;
  const party = `${dash(d.partyName)}${real(d.partyAccount) ? ` &nbsp;·&nbsp; A/C ${esc(d.partyAccount)}` : ""}${real(d.partyMobile) ? ` &nbsp;·&nbsp; ${esc(d.partyMobile)}` : ""}`;

  // each kind of entry prints its own lines (owner 26-Dec-2026)
  const two = (x: string, y: string) => `<div class="two">${x}${y}</div>`;
  let middle = "";
  if (d.kind === "bank") {
    middle = two(row("Bank Name", `${dash(d.bankName)}${real(d.bankAccount) ? ` · A/C ${esc(d.bankAccount)}` : ""}`, L.bank), row("Transfer Name", dash(d.transferType), L.tname))
      + two(row("Transfer No.", dash(d.referenceNo), L.tno), row("Date", dmy(d.paymentDate || d.date), L.date));
  } else if (d.kind === "cheque") {
    middle = two(row("Bank Name", dash(d.bankName), L.bank), row("Cheque Name", dash(d.chequeName || d.partyName), L.chqn))
      + two(row("Cheque No.", dash(d.chequeNo || d.referenceNo), L.chq), row("Payment Date", dmy(d.paymentDate || d.date), L.pdate));
  } else if (d.kind === "invoice") {
    middle = two(row("Invoice No.", dash(d.invoiceNo || d.referenceNo), L.inv), row("Invoice", dash(d.invoiceInfo), L.ref));
  } else {
    middle = two(row(d.paid ? "Receiver Name" : "Paid by (Name)", dash(d.receiverName || d.partyName), L.rname), row("Mobile No.", dash(d.receiverMobile || d.partyMobile), L.rmob))
      + two(row("ID Card No.", dash(d.receiverIdNo), L.rid), row("Cash", "Cash", L.cash));
  }

  const idBox = (url: string | null | undefined, en: string, local: string) =>
    `<div class="idbox">${real(url) && SAFE_IMG.test(String(url)) ? `<img src="${esc(url)}" alt=""/>` : ""}<span>${esc(en)} · ${esc(local)}</span></div>`;

  // the group seal in the centre of each copy (class name keeps the shared print preview from adding a second one)
  const copy = (label: string, cut: boolean) => `<section class="v">${cut ? `<span class="cut">✂</span>` : ""}<img class="grp-watermark-copy" src="${GROUP_SEAL_URL}" alt="" aria-hidden="true"/>
    <div class="hd"><div class="en"><b>${esc(co.name)}</b><span>${contact}${real(co.taxNumber) ? `<br/>${esc(co.taxLabel || "TRN")} ${esc(co.taxNumber)}` : ""}</span></div>
      <div class="lg">${logo}</div>
      <div class="ar"><b>${dash(co.nameLocal || co.name)}</b><span>${dash(d.branchName)}</span></div></div>
    <div class="mid"><div class="amt"><div class="h"><span>${esc(cur)}</span><span>${esc(L.sum)}</span></div><div class="ab"><div>${esc(Number(whole).toLocaleString("en-US"))}</div><div>${esc(frac)}</div></div></div>
      <div class="title"><div class="a">${esc(d.paid ? L.pay : L.rec)}</div><div class="e">${d.paid ? "PAYMENT VOUCHER" : "RECEIPT VOUCHER"}</div><br/><span class="copy">${esc(label)}</span><span class="kind">${esc({ cash: "CASH", bank: "BANK TRANSFER", cheque: "CHEQUE", invoice: "INVOICE" }[d.kind])}</span></div>
      <div class="no">No. <b>${dash(d.voucherNo)}</b><br/>Date: <b class="dt">${dmy(d.date)}</b></div></div>
    ${row(d.paid ? "Paid to Mr./M/s." : "Received from Mr./M/s.", party, d.paid ? L.paidTo : L.recFrom)}
    ${row(`The Sum of ${cur}`, real(amountWords) ? esc(amountWords) : "—", L.sum)}
    ${middle}
    ${row("Being", dash(d.narration), L.being)}
    <div class="sig"><div>Prepared By<i>${esc(L.prep)}</i>${dash(d.preparedBy)}</div><div>Accountant's Signature<i>${esc(L.acc)}</i></div><div>${d.paid ? "Receiver's Signature" : "Payer's Signature"}<i>${esc(d.paid ? L.recv : L.payer)}</i></div></div>
    ${d.kind === "cash" || d.kind === "cheque" ? `<div class="ids">${idBox(d.idFrontUrl, "ID card — front", L.idf)}${idBox(d.idBackUrl, "ID card — back", L.idb)}</div>` : `<div class="grow"></div>`}
    <div class="foot"><span>Roznamcha ${dash(d.voucherNo)} · ${dash(d.branchName)}${real(d.printedAt) ? ` · printed ${esc(d.printedAt)}` : ""}</span><span>${esc(label)}</span></div>
  </section>`;

  const html = `<!doctype html><html lang="en" dir="ltr" data-voucher-portrait="true"><head><meta charset="utf-8"/><title>${esc(d.paid ? "Payment Voucher" : "Receipt Voucher")} — ${esc(d.voucherNo)}</title>
<style>
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}html,body{margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif}
.sheet{width:210mm;height:296mm;margin:0 auto;display:flex;flex-direction:column;background:#fff}
.v{height:148mm;padding:6mm 10mm 5mm;position:relative;color:#1e3a8a;overflow:hidden;display:flex;flex-direction:column}
.v+.v{border-top:1.5px dashed #64748b}
.grp-watermark-copy{position:absolute;left:50%;top:56%;width:70mm;transform:translate(-50%,-50%);opacity:.09;pointer-events:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.v>*:not(.grp-watermark-copy){position:relative}
.v>.cut{position:absolute}
.cut{position:absolute;left:3mm;top:-3.2mm;background:#fff;color:#64748b;font-size:10pt;padding:0 1mm}
.hd{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;border-bottom:2px solid #1e3a8a;padding-bottom:1.5mm}
.en b{display:block;font:900 13pt Arial}.en span{display:block;font-size:7.5pt;line-height:1.35;color:#334155}
.ar{text-align:right;direction:rtl}.ar b{display:block;font:900 13pt Arial}.ar span{display:block;font-size:7.5pt;color:#334155}
.lg{margin:0 4mm}.logo{width:17mm;height:17mm;object-fit:contain}
.mid{display:grid;grid-template-columns:42mm 1fr 46mm;align-items:center;margin-top:2.5mm}
.amt{border:1.5px solid #1e3a8a;width:40mm}.amt .h{display:flex;justify-content:space-between;font-size:7.5pt;padding:.8mm 2mm;border-bottom:1px solid #1e3a8a}
.ab{display:grid;grid-template-columns:1fr 11mm}.ab div{padding:1.8mm 2mm;font:800 11.5pt Arial;color:#0f172a;border-right:1px solid #1e3a8a}.ab div:last-child{border:0}
.title{text-align:center}.title .a{font:900 14pt Arial;direction:rtl}.title .e{display:inline-block;font:800 10.5pt Arial;border:1.5px solid #1e3a8a;border-radius:2mm;padding:.8mm 4mm;margin-top:.8mm;background:#eff6ff}
.copy{display:inline-block;margin-top:1.2mm;font:800 7.5pt Arial;color:#fff;background:#1e3a8a;border-radius:1mm;padding:.8mm 2mm}
.kind{display:inline-block;margin:1.2mm 0 0 1.5mm;font:800 7.5pt Arial;color:#1e3a8a;border:1px solid #1e3a8a;border-radius:1mm;padding:.6mm 2mm}
.no{text-align:right;font-size:9.5pt}.no b{font:700 12pt 'Courier New',monospace;color:#c2410c;word-break:break-all}.no b.dt{font:700 10.5pt Arial;color:#0f172a}
.row{display:grid;grid-template-columns:auto 1fr auto;gap:2mm;align-items:end;margin-top:2.6mm;font-size:9pt}
.row .val{border-bottom:1px dotted #1e3a8a;min-height:5mm;font:700 10pt Arial;color:#0f172a;padding:0 2mm;overflow-wrap:anywhere}
.row .loc{direction:rtl;font-size:9pt}
.two{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.sig{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6mm;margin-top:7mm;font-size:8pt;text-align:center}
.sig div{border-top:1px solid #1e3a8a;padding-top:.8mm}.sig i{display:block;font-style:normal;direction:rtl}
.ids{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:2.5mm;flex:1 1 auto;min-height:0}
.idbox{border:1px dashed #94a3b8;border-radius:2mm;position:relative;display:flex;align-items:center;justify-content:center;min-height:20mm;overflow:hidden}
.idbox img{max-width:100%;max-height:100%;object-fit:contain}
.idbox span{position:absolute;bottom:.8mm;left:0;right:0;text-align:center;font-size:7pt;color:#64748b}
.grow{flex:1 1 auto}
.foot{display:flex;justify-content:space-between;font-size:6.8pt;color:#64748b;margin-top:1.5mm}
@media print{.sheet{margin:0}}
</style></head><body><div class="sheet">${copy("ORIGINAL — PARTY COPY", false)}${copy("OFFICE COPY", true)}</div></body></html>`;
  return html;
}

/** The details the entry form writes into the narration ("Bank Details: Bank: X | Receipt #: Y ..."), read back for the voucher. */
export function readEntryDetails(narration: string | null | undefined): Partial<CashVoucherData> & { kind?: CashVoucherKind; rest?: string } {
  const text = String(narration || "");
  const out: Partial<CashVoucherData> & { kind?: CashVoucherKind; rest?: string } = {};
  const m = text.match(/(Bank Details|Cash Details|Invoice\/Business Details|Transfer Details):\s*([^\n]*)/i);
  if (m) {
    const head = m[1].toLowerCase();
    out.kind = head.startsWith("bank") ? "bank" : head.startsWith("invoice") ? "invoice" : "cash";
  }
  // Fields come either after a "… Details:" heading or inline as "Key: value | Key: value" (payment-option postings).
  const parts = (m ? m[2] : text).split(/\s*\|\s*/);
  const used = new Set<string>();
  for (const part of parts) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (!v || v === "-") continue;
    let hit = true;
    if (k === "bank") { const a = v.match(/^(.*?)\s*\(A\/C:\s*(.*?)\)$/); out.bankName = a ? a[1].trim() : v; if (a) out.bankAccount = a[2].trim(); }
    else if (k === "transfer" || k === "transfer type" || k === "method") { out.transferType = v; if (/cheque|check/i.test(v)) out.kind = "cheque"; else if (/bank|transfer|tt/i.test(v)) out.kind = out.kind ?? "bank"; }
    else if (k === "receipt #" || k === "transfer number" || k === "transfer no" || k === "no" || k === "ref" || k === "reference") out.referenceNo = v;
    else if (k === "mobile") { out.partyMobile = v; out.receiverMobile = v; }
    else if (k === "receiver" || k === "receiver/sender" || (m && k === "party")) out.receiverName = v;
    else if (k === "id" || k === "id card" || k === "id no") out.receiverIdNo = v;
    else if (k === "cheque #" || k === "cheque no" || k === "cheque number") { out.chequeNo = v; out.kind = "cheque"; }
    else if (k === "date") out.paymentDate = v.includes("/") ? v.split("/").reverse().join("-") : v;
    else if (k === "invoice #" || k === "invoice number") out.invoiceNo = v;
    else if (k === "invoice") out.invoiceInfo = v;
    // repeated bookkeeping detail that the voucher already shows (amount, currency, branch) is left out of "Being"
    else if (["country", "branch", "payment currency", "exchange rate", "paid amount", "system bill", "manual bill", "party", "gross wt", "net wt"].includes(k)) hit = true;
    else hit = false;
    if (hit) used.add(part);
  }
  if (out.bankName && !out.kind) out.kind = "bank";
  out.rest = (m ? text.replace(m[0], "") : parts.filter((p) => !used.has(p)).join(" | ")).replace(/\s*\|\s*$/, "").trim();
  return out;
}
