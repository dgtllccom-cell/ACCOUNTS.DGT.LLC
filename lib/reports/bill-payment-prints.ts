/**
 * Bill payment prints (Advance / Remaining / Credit, Purchase and Sales): the A4 "Full payment print" (portrait, or landscape by choice) and the A4 portrait
 * "Entry voucher" (party side above, money side below, with a cut line). Display only: every figure comes from the bill payment
 * screen's own bill and entry rows; nothing is computed here that the screen does not already show.
 */
import { escapeReportHtml as e } from "@/lib/reports/report-shell";
import { advanceOf, divideTotalOf, type BillPaymentBill } from "@/lib/payments/bill-payment-model";
import { currencySignHtml } from "@/lib/payments/currency-sign";
import type { RecordCard } from "@/lib/reports/record-print";

export type Say = (key: string, fallback: string) => string;

/** Columns of the payment entries table, shared by the screen, its ⚙ Columns chooser and the print settings. */
export const ENTRY_COLUMNS = ["date", "user", "branch", "dr", "cr", "roz", "transfer", "rozno", "details", "amount", "rate", "final", "balance"] as const;
export type EntryColumn = (typeof ENTRY_COLUMNS)[number];

export const PRINT_SECTIONS = ["header", "branch", "bill", "pay", "goods", "entries", "signatures", "footer"] as const;
export type PrintSection = (typeof PRINT_SECTIONS)[number];

export type BillPrintSettings = {
  paper: "landscape" | "portrait";
  hideSections: PrintSection[];
  hideColumns: EntryColumn[];
  grid: boolean;
};
/** Columns that stay off until the user turns them on: the party account and the balance are already in the cards above the table. */
export const hiddenAtFirst = (side: BillPaymentBill["side"]): EntryColumn[] => ["user", side === "sales" ? "cr" : "dr", "transfer", "balance"];
export const DEFAULT_PRINT_SETTINGS: BillPrintSettings = { paper: "portrait", hideSections: [], hideColumns: hiddenAtFirst("purchase"), grid: true };

export function cleanPrintSettings(value: unknown, side: BillPaymentBill["side"] = "purchase"): BillPrintSettings {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const list = <T extends string>(x: unknown, allowed: readonly T[]) => (Array.isArray(x) ? allowed.filter((k) => x.includes(k)) : []);
  return {
    paper: v.paper === "landscape" ? "landscape" : "portrait",
    hideSections: list(v.hideSections, PRINT_SECTIONS),
    hideColumns: Array.isArray(v.hideColumns) ? list(v.hideColumns, ENTRY_COLUMNS) : hiddenAtFirst(side),
    grid: v.grid !== false,
  };
}

/** One payment entry as the screen shows it (all text already in the screen's language). */
export type EntryView = {
  id: string; no: number; date: string; serial: string; userCode: string; userName: string;
  branch: string; branchTip: string;
  drNo: string; drName: string; crNo: string; crName: string;
  rozType: string; rozSub: string; transferNo: string; transferType: string; rozNo: string; details: string;
  /** the number written by hand (reference), the Roznamcha number without its branch code, what the payment is for and to whom */
  manualNo: string; rozShort: string; remarks: string[];
  amount: number; rate: string; final: number; balance: number;
};

export type PrintCompany = { name: string; logoUrl?: string | null; branchLine: string; contact: string };

export type BillPrintInput = {
  lang: string; dir: "rtl" | "ltr"; say: Say;
  company: PrintCompany;
  bill: BillPaymentBill;
  kindTitle: string;
  rateText: string;
  showBranch: boolean;
  entries: EntryView[];
  printedAt: string; printedBy: string;
  /** the cards exactly as the screen shows them */
  cards: { detail: RecordCard; accounts: readonly RecordCard[]; pay: RecordCard };
  settings: BillPrintSettings;
};

const money = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const dash = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? "—" : String(v));
const b = (v: unknown) => `<bdi>${e(dash(v))}</bdi>`;

const CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#0f172a;font-family:Inter,'Noto Naskh Arabic',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html[lang="ur"] body{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Inter,serif}
.sheet{margin:0 auto;background:#fff;display:flex;flex-direction:column;gap:3mm}
.sheet.land{width:297mm;min-height:210mm;padding:8mm 9mm;font-size:10px}
.sheet.port{width:210mm;min-height:297mm;padding:8mm 9mm;font-size:10.5px}
.ph{display:flex;justify-content:space-between;gap:12px;border-bottom:2.5px solid #1e3a8a;padding-bottom:3mm}
.co{display:flex;gap:10px;align-items:center}
.logo{width:15mm;height:15mm;border-radius:3mm;background:#1e3a8a;color:#fbbf24;display:grid;place-items:center;font-weight:900;font-size:17px;overflow:hidden}
.logo img{width:100%;height:100%;object-fit:contain;background:#fff}
.co h1{margin:0;font-size:16px;font-weight:900;color:#1e3a8a;letter-spacing:.3px}
.co p{margin:1px 0 0;color:#475569;font-size:9.5px}
.doc{text-align:end}
.doc h2{margin:0;font-size:15px;font-weight:900;color:#9a3412;text-transform:uppercase}
.doc p{margin:1px 0 0;font-size:9.5px;color:#334155}
.k3{display:grid;grid-template-columns:repeat(3,1fr);gap:2.5mm}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:2.5mm}
.box{border:1.2px solid #334155;overflow:hidden;break-inside:avoid}
.box h3{margin:0;background:#eff6ff;color:#1e3a8a;font-size:9.5px;font-weight:900;text-transform:uppercase;letter-spacing:.3px;padding:1.4mm 2.5mm;border-bottom:1px solid #334155}
.box dl{margin:0}
.box dl div{display:flex;justify-content:space-between;gap:6px;padding:1.1mm 2.5mm;border-bottom:1px solid #cbd5e1}
.box dl div:last-child{border-bottom:0}
.box dt{color:#64748b;border-inline-end:1px solid #cbd5e1;padding-inline-end:2mm;white-space:nowrap}
.box dd{margin:0;font-weight:700;text-align:end}
.box .free{display:block;padding:1.4mm 2.5mm;color:#0f172a}
dd.o{color:#9a3412} dd.g{color:#047857} dd.r{color:#b91c1c} dd.b{color:#1d4ed8}
table.t{width:100%;border-collapse:collapse;border:1.2px solid #334155}
.t th{background:#1e3a8a;color:#fff;font-size:8.2px;font-weight:800;padding:1.3mm;text-align:start;vertical-align:bottom;line-height:1.25;white-space:nowrap}
.t th small{display:block;color:#bfdbfe;font-size:7.4px;font-weight:700}
.t td{padding:1.2mm 1.3mm;font-size:8.8px;vertical-align:top;white-space:nowrap}
.t td small{display:block;color:#64748b;font-size:7.8px;font-weight:600}
.t th,.t td{border:1px solid #94a3b8}
.t .n{text-align:end;font-variant-numeric:tabular-nums}
.t td.wrap{white-space:normal;min-width:44mm;max-width:56mm}
.t tfoot td{background:#f1f5f9;font-weight:800;border-top:2px solid #94a3b8}
.t .gr{color:#047857} .t .rd{color:#b91c1c} .t .am{color:#b45309}
.en td{font-size:8px;padding:1.1mm 1mm}.en th{padding:1.2mm 1mm}.en td small{font-size:7.2px}.en td.wrap{min-width:40mm;max-width:50mm}
.nogrid .t th,.nogrid .t td{border-left:0;border-right:0}
.amt{border:2px solid #1e3a8a;padding:2.5mm 3mm;display:flex;justify-content:space-between;align-items:center;gap:8px;break-inside:avoid}
.amt b.big{font-size:13px;color:#1e3a8a}
.amt span{color:#475569}
.sig{margin-top:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding-top:8mm;break-inside:avoid}
.sig div{border-top:1px solid #475569;padding-top:1.2mm;text-align:center;color:#334155;font-weight:700}
.pf{display:flex;justify-content:space-between;color:#64748b;font-size:8.5px;border-top:1px solid #e2e8f0;padding-top:1.5mm}
.half{display:flex;flex-direction:column;gap:2.2mm;flex:1}
.ph2{padding-bottom:2mm;border-bottom-width:2px}
.ph2 .logo{width:11mm;height:11mm;font-size:13px}
.ph2 h1,.ph2 h2{font-size:13px}
.sig2{padding-top:7mm}
.cut{border-top:1.5px dashed #94a3b8;margin:2mm 0;position:relative;height:0}
.cut span{position:absolute;inset-inline-start:0;top:-8px;background:#fff;color:#64748b;font-size:12px;padding-inline-end:4px}
.sd{display:inline-block;padding:0 6px;border-radius:3px;color:#fff}
.sd-DR{background:#b91c1c} .sd-CR{background:#1d4ed8}
.band{display:flex;justify-content:space-between;align-items:center;gap:14px;background:#12325e;color:#fff;padding:3mm 3.5mm}
.band .co h1{color:#fff;font-size:17px;letter-spacing:0}.band .co p{color:#dbe6f5}
.band .logo{width:12mm;height:12mm;background:#fff;color:#12325e;font-size:14px}
.band .doc h2{color:#fff;text-transform:none;font-size:14px}.band .doc p{color:#dbe6f5}.band .doc p.st{color:#fde38a;font-weight:700}
.crd{border:1px solid #8a9ab2;break-inside:avoid;min-width:0}
.crd h3{margin:0;padding:1.1mm 2mm;color:#fff;background:#12325e;font-size:10.5px;font-weight:700}
.crd.dr h3{background:#1d4ed8}.crd.cr h3{background:#14743a}.crd.am h3{background:#954708}
.crd .m{padding:1.2mm 2mm}.crd .m b{display:block;font-size:11px}.crd .m span{color:#45536b;font-size:9.5px}
.crd dl{margin:0}.crd dl div{display:flex;justify-content:space-between;gap:6px;padding:.9mm 2mm;border-top:1px solid #c3cedd;font-size:9.8px}
.crd dt{color:#45536b;white-space:nowrap}.crd dd{margin:0;font-weight:650;text-align:end;overflow-wrap:anywhere;min-width:0}
.crd .pm{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:1.4mm 2mm}.crd .pm b{font-size:12.5px}.crd .pm span{color:#45536b}
.crd .pg{display:grid;grid-template-columns:repeat(4,1fr);overflow:hidden}
.crd .pg div{border-top:1px solid #c3cedd;border-inline-start:1px solid #c3cedd;margin-inline-start:-1px;padding:1mm 2mm;color:#45536b}.crd .pg b{display:block;color:#0f172a}
.hh{margin:0 0 1mm;font-size:11.5px;color:#12325e}
.t th{background:#12325e;font-weight:500;font-size:9.2px}.t td{font-size:9.4px}
.t .pr{display:flex;justify-content:space-between;gap:5px}.t .pr i{font-style:normal;color:#45536b}
.en td{font-size:9.2px}.en th{font-size:9px}.en td small{font-size:8.6px;font-weight:400}.en td.wrap{min-width:34mm;max-width:none}
@media print{.sheet{margin:0;width:auto!important;min-height:0!important;padding:0!important}}
`;

function head(i: BillPrintInput, title: string, lines: string[], compact = false) {
  if (i.settings.hideSections.includes("header")) return "";
  const c = i.company;
  const initials = (c.name || "—").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  return `<div class="ph${compact ? " ph2" : ""}"><div class="co"><div class="logo">${c.logoUrl ? `<img src="${e(c.logoUrl)}" alt="">` : e(initials || "—")}</div><div><h1>${b(c.name)}</h1><p>${b(c.branchLine)}</p>${c.contact ? `<p>${b(c.contact)}</p>` : ""}</div></div>`
    + `<div class="doc"><h2>${title}</h2>${lines.map((l) => `<p>${l}</p>`).join("")}</div></div>`;
}

function band(i: BillPrintInput, title: string) {
  if (i.settings.hideSections.includes("header")) return "";
  const c = i.company, s = i.say;
  const initials = (c.name || "—").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  return `<div class="band"><div class="co"><div class="logo">${c.logoUrl ? `<img src="${e(c.logoUrl)}" alt="">` : e(initials || "—")}</div><div><h1>${b(c.name)}</h1><p>${b(c.branchLine)}</p>${c.contact ? `<p>${b(c.contact)}</p>` : ""}</div></div>`
    + `<div class="doc"><h2>${title}</h2><p><bdi dir="ltr">${e(i.bill.billNo)}</bdi> · ${b(i.bill.paymentType)}</p><p>${e(s("printed", "Printed"))} ${b(i.printedAt)} · ${b(i.printedBy)}</p></div></div>`;
}
const infoCard = (c: RecordCard) => `<div class="crd ${c.c ?? ""}"><h3>${c.tag ? `${c.tag} · ` : ""}${e(c.title)}</h3><div class="m"><b>${b(c.main)}</b><span>${b(c.under)}</span></div><dl>${c.rows.map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${b(v)}</dd></div>`).join("")}</dl></div>`;
const payBox = (c: RecordCard) => `<div class="crd am"><h3>${e(c.title)}</h3><div class="pm"><b>${b(c.main)}</b><span>${b(c.under)}</span></div><div class="pg">${c.rows.map(([k, v]) => `<div>${e(k)}<b>${b(v)}</b></div>`).join("")}</div></div>`;

const dl = (rows: Array<[string, string, string?]>) => `<dl>${rows.map(([k, v, cls]) => `<div><dt>${e(k)}</dt><dd${cls ? ` class="${cls}"` : ""}>${b(v)}</dd></div>`).join("")}</dl>`;

function goodsTable(i: BillPrintInput) {
  const { say: s, bill } = i;
  const two = bill.billCurrency !== bill.finalCurrency;
  const divideHead = bill.goods.find((g) => g.divideType)?.divideType || s("divide", "Divide");
  const priceHead = bill.goods.find((g) => g.priceType)?.priceType || s("price", "Price");
  const kgs = s("kgs", "KGs");
  const rows = bill.goods.map((g, n) => `<tr><td>${n + 1}</td><td style="white-space:normal"><b>${b(g.name)}</b>${[[g.brand, g.size].filter(Boolean).join(", "), g.hsCode ? `HS ${g.hsCode}` : ""].filter(Boolean).map((x) => `<small>${b(x)}</small>`).join("")}</td><td>${b(g.origin)}</td>`
    + `<td class="n"><b>${plain(g.quantity)}</b><small>${e(g.qtyName || "")}</small></td><td><span class="pr"><i>${e(s("gw", "G.W"))}</i><b>${plain(g.gross)} ${e(kgs)}</b></span><span class="pr"><i>${e(s("nw", "N.W"))}</i><b>${plain(g.net)} ${e(kgs)}</b></span></td>`
    + `<td class="n"><b>${plain(divideTotalOf(g))}</b><small>${e((g.divideType || "").replace(/^D\//i, "") || "—")}</small></td>`
    + `<td class="n"><b>${g.price ? money(g.price) : "—"}</b><small>${e(g.priceType || g.per || "")}</small></td>`
    + `<td class="n"><b>${money(g.amount)} ${e(bill.billCurrency)}</b></td>${two ? `<td class="n"><b>${money(g.final)} ${e(bill.finalCurrency)}</b></td>` : ""}</tr>`).join("");
  return `<table class="t"><thead><tr><th>#</th><th>${e(s("goods_name", "Goods name"))}</th><th>${e(s("origin", "Origin"))}</th>`
    + `<th class="n">${e(s("quantity", "Quantity"))}</th><th class="n">${e(`${s("gw", "G.W")} / ${s("nw", "N.W")} ${kgs}`)}</th><th class="n">${e(divideHead)}</th><th class="n">${e(priceHead)}</th>`
    + `<th class="n">${e(bill.side === "sales" ? s("sales_amount", "Sales amount") : s("purchase_amount", "Purchase amount"))}</th>${two ? `<th class="n">${e(s("final_amount", "Final amount"))}</th>` : ""}</tr></thead>`
    + `<tbody>${rows || `<tr><td colspan="9">${e(s("no_goods", "No goods are saved on this bill."))}</td></tr>`}</tbody></table>`;
}

/** Header text of each entry column. */
export function entryColumnLabel(s: Say, bill: Pick<BillPaymentBill, "side" | "billCurrency" | "finalCurrency">, key: EntryColumn): { label: string; sub?: string; num?: boolean } {
  switch (key) {
    case "date": return { label: s("transfer_no", "Transfer no.") };
    case "user": return { label: s("user", "User") };
    case "branch": return { label: s("branch", "Branch") };
    case "dr": return { label: s("dr_account", "DR account") };
    case "cr": return { label: s("cr_account", "CR account") };
    case "roz": return { label: s("roznamcha", "Roznamcha") };
    case "transfer": return { label: s("n_bank", "Transfer number") };
    case "rozno": return { label: s("roznamcha_no", "Roznamcha no.") };
    case "details": return { label: s("s_remarks", "Remarks") };
    case "amount": return { label: s("amount", "Amount"), num: true };
    case "rate": return { label: s("rate_short", "Rate"), num: true };
    case "final": return { label: bill.side === "sales" ? "CR" : "DR", num: true };
    case "balance": return { label: s("balance", "Balance"), num: true };
  }
}

/** Columns that are shown: Branch only for roles that have it, Rate / Final only for a bill in two currencies. */
export function visibleEntryColumns(bill: Pick<BillPaymentBill, "billCurrency" | "finalCurrency">, showBranch: boolean, hidden: readonly string[]): EntryColumn[] {
  const two = bill.billCurrency !== bill.finalCurrency;
  return ENTRY_COLUMNS.filter((k) => !(k === "branch" && !showBranch) && !((k === "rate" || k === "final") && !two) && !hidden.includes(k));
}

function entryCell(v: EntryView, key: EntryColumn, bill: BillPaymentBill) {
  const bc = currencySignHtml(bill.billCurrency), fc = currencySignHtml(bill.finalCurrency);
  switch (key) {
    case "date": return `<td><b>${b(v.serial)}</b><small>${b(v.date)}</small></td>`;
    case "user": return `<td><b>${b(v.userCode)}</b><small>${b(v.userName)}</small></td>`;
    case "branch": return `<td><b>${b(v.branch)}</b></td>`;
    case "dr": return `<td><b>${b(v.drNo)}</b><small>${b(v.drName)}</small></td>`;
    case "cr": return `<td><b>${b(v.crNo)}</b><small>${b(v.crName)}</small></td>`;
    case "roz": return `<td><b>${b(v.rozType)}</b>${v.manualNo ? `<small>${b(v.manualNo)}</small>` : ""}</td>`;
    case "transfer": return `<td>${v.transferNo ? `<b>${b(v.transferNo)}</b>` : "—"}</td>`;
    case "rozno": return `<td>${b(v.rozShort)}</td>`;
    case "details": return `<td class="wrap">${v.remarks.length ? `<b>${b(v.remarks[0])}</b>${v.remarks.length > 1 ? `<small>${b(v.remarks.slice(1).join(", "))}</small>` : ""}` : "—"}</td>`;
    case "amount": return `<td class="n"><b><bdi dir="ltr">${bc} ${money(v.amount)}</bdi></b></td>`;
    case "rate": return `<td class="n">${b(v.rate)}</td>`;
    case "final": return `<td class="n"><b><bdi dir="ltr">${fc} ${money(v.final)}</bdi></b></td>`;
    case "balance": return `<td class="n rd"><b><bdi dir="ltr">${bc} ${money(v.balance)}</bdi></b></td>`;
  }
}

function entriesTable(i: BillPrintInput) {
  const cols = visibleEntryColumns(i.bill, i.showBranch, i.settings.hideColumns);
  const heads = cols.map((k) => { const h = entryColumnLabel(i.say, i.bill, k); return `<th${h.num ? ' class="n"' : ""}>${e(h.label)}${h.sub ? `<small>${e(h.sub)}</small>` : ""}</th>`; }).join("");
  const body = i.entries.map((v) => `<tr><td>${v.no}</td>${cols.map((k) => entryCell(v, k, i.bill)).join("")}</tr>`).join("");
  return `<table class="t en"><thead><tr><th>#</th>${heads}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length + 1}">${e(i.say("empty", "No payment has been entered for this bill yet."))}</td></tr>`}</tbody>` + `</table>`;
}

function documentHtml(i: BillPrintInput, title: string, paper: "landscape" | "portrait", body: string, paged = false) {
  return `<!doctype html><html lang="${e(i.lang)}" dir="${i.dir}" ${paged ? 'data-erp-paginate="true"' : 'data-voucher-portrait="true"'}><head><meta charset="utf-8"><title>${e(title)}</title>`
    + `<style>@page{size:A4 ${paper}}${CSS}</style></head><body class="${i.settings.grid ? "" : "nogrid"}">${body}</body></html>`;
}

/** A4: company band, bill and account cards, payment, goods, payment entries, signatures, footer. */
export function buildBillPaymentStatement(i: BillPrintInput): string {
  const s = i.say;
  const off = (x: PrintSection) => i.settings.hideSections.includes(x);
  const title = `${i.kindTitle}`;
  const info = [...(!off("branch") ? [i.cards.detail] : []), ...(!off("bill") ? i.cards.accounts : [])];
  const paper = i.settings.paper;
  const part = (heading: string, table: string) => `<div><h3 class="hh">${e(heading)}</h3>${table}</div>`;
  const body = `<div class="sheet ${paper === "portrait" ? "port" : "land"}">`
    + band(i, e(title))
    + (info.length ? `<div class="k3" style="grid-template-columns:repeat(${info.length},minmax(0,1fr))">${info.map(infoCard).join("")}</div>` : "")
    + (!off("pay") ? payBox(i.cards.pay) : "")
    + (!off("goods") ? part(s("goods", "Goods"), goodsTable(i)) : "")
    + (!off("entries") ? part(i.bill.side === "sales" ? s("payments_received", "Payments received") : s("payments_made", "Payments made"), entriesTable(i)) : "")
    + (!off("signatures") ? `<div class="sig"><div>${e(s("prepared_by", "Prepared by"))}</div><div>${e(s("checked_by", "Checked by"))}</div><div>${e(s("approved_by", "Approved by"))}</div></div>` : "")
    + (!off("footer") ? `<div class="pf"><span>${b(i.company.name)} · ${e(title)} · ${b(i.bill.billNo)}</span></div>` : "")
    + `</div>`;
  return documentHtml(i, `${title} · ${i.bill.billNo}`, paper, body, true);
}

/** A4 portrait, two halves: the party side above, the side the money moved through below, a ✂ line between. */
export function buildBillPaymentVoucher(i: BillPrintInput, index: number): string {
  const s = i.say;
  const { bill } = i;
  const v = i.entries[index];
  if (!v) return documentHtml(i, s("p_entry", "Entry voucher"), "portrait", `<div class="sheet port">${e(s("empty", "No payment has been entered for this bill yet."))}</div>`);
  const off = (x: PrintSection) => i.settings.hideSections.includes(x);
  const sales = bill.side === "sales";
  const two = bill.billCurrency !== bill.finalCurrency;
  const adv = advanceOf(bill);
  const balanceBefore = v.balance + v.amount;
  const paidBefore = Math.max(0, bill.total - balanceBefore);
  const advanceLeft = adv ? Math.max(0, adv.amount - paidBefore - v.amount) : null;
  // purchase: the supplier is DR and the bank / cash CR; sales: the customer is CR and the bank / cash DR
  const party = sales ? { side: "CR" as const, no: v.crNo, name: v.crName } : { side: "DR" as const, no: v.drNo, name: v.drName };
  const money_ = sales ? { side: "DR" as const, no: v.drNo, name: v.drName } : { side: "CR" as const, no: v.crNo, name: v.crName };
  const tno = v.transferNo || v.rozType;
  const cur = bill.billCurrency, fin = bill.finalCurrency;
  const voucherWord = sales ? s("receipt_voucher", "Receipt voucher") : s("payment_voucher", "Payment voucher");
  const docLine = `${e(s("serial", "Serial no."))} <b>${b(v.serial)}</b> · ${e(s("date", "Date"))} <b>${b(v.date)}</b> · ${e(s("roznamcha_no", "Roznamcha no."))} <b>${b(v.rozNo)}</b>`;
  const mini = (side: "DR" | "CR", sub: string) => head(i, `${e(voucherWord)} · <span class="sd sd-${side}">${side}</span>`, [e(sub), docLine], true);
  const branchLine = [v.branch, v.branchTip.split(" › ")[0]].filter((x, n, a) => x && a.indexOf(x) === n).join(" · ");
  const roz = [v.rozType, v.rozSub].filter(Boolean).join(" · ");
  const sig = (middle: string) => (!off("signatures") ? `<div class="sig sig2"><div>${e(s("prepared_by", "Prepared by"))}</div><div>${e(middle)}</div><div>${e(s("approved_by", "Approved by"))}</div></div>` : "");
  const detailsBox = `<div class="box"><h3>${e(s("details", "Details"))}</h3><span class="free">${b(v.details)}</span></div>`;
  const fx = (amount: number) => (two ? ` = ${money(amount)} ${fin}` : "");
  const top = `<section class="half">${mini(party.side, `${s("party_account", "Party account")} — ${s("bill", "bill")} ${bill.billNo}`)}`
    + `<div class="g2"><div class="box"><h3>${e(party.side === "DR" ? s("dr_account", "DR account") : s("cr_account", "CR account"))}</h3>${dl([[s("account_code", "Account code"), party.no], [s("account_name", "Account name"), party.name], [s("branch", "Branch"), branchLine], [s("user", "User"), [v.userCode, v.userName].filter((x) => x && x !== "—").join(" · ")]])}</div>`
    + `<div class="box"><h3>${e(s("bill_advance", "Bill and advance"))}</h3>${dl([
      [s("bill_no", "Bill no."), `${bill.billNo} · ${bill.paymentType}`],
      [sales ? s("total_sale", "Total sale") : s("total_purchase", "Total purchase"), `${money(bill.total)} ${cur}${fx(bill.totalFinal)}`, "o"],
      ...(adv ? [[`${s("advance_amount", "Advance amount")} (${adv.percent}%)`, `${money(adv.amount)} ${cur}${fx(adv.final)}`, "b"] as [string, string, string]] : []),
      [adv ? s("adv_before", "Advance paid before") : s("paid_before", "Paid before"), `${money(paidBefore)} ${cur}`, "g"],
    ])}</div></div>`
    + (!off("goods") ? goodsTable(i) : "")
    + `<table class="t"><thead><tr><th>${e(s("transfer_no", "Transfer no."))}</th><th>${e(s("roznamcha", "Roznamcha"))}</th><th class="n">${e(sales ? s("received_now", "Received now") : s("paid_now", "Paid now"))} (${e(cur)})</th>`
    + (two ? `<th class="n">${e(s("rate_short", "Rate"))}</th><th class="n">${e(s("final", "Final"))} (${e(fin)})</th>` : "")
    + (adv ? `<th class="n">${e(s("advance_left", "Advance left"))} (${e(cur)})</th>` : "") + `<th class="n">${e(s("bill_balance", "Bill balance"))} (${e(cur)})</th></tr></thead>`
    + `<tbody><tr><td><b>${b(tno)}</b></td><td>${b(roz)}</td><td class="n"><b>${money(v.amount)}</b></td>`
    + (two ? `<td class="n">${b(v.rate)}</td><td class="n gr"><b>${money(v.final)}</b></td>` : "")
    + (adv ? `<td class="n am"><b>${money(advanceLeft ?? 0)}</b></td>` : "") + `<td class="n rd"><b>${money(balanceBefore)} → ${money(v.balance)}</b></td></tr></tbody></table>`
    + `<div class="amt"><span><b style="color:#0f172a">${b(tno)}</b> ${e(s("against_bill", "against bill"))} ${b(bill.billNo)}</span><b class="big">${money(v.amount)} ${e(cur)}</b>`
    + `<span>${e(s("p_left", "Left"))}: ${adv ? `${e(s("p_advance", "advance"))} <b class="am" style="color:#b45309">${money(advanceLeft ?? 0)}</b> · ` : ""}${e(s("bill", "bill"))} <b style="color:#b91c1c">${money(v.balance)} ${e(cur)}</b></span></div>`
    + detailsBox + sig(sales ? s("paid_by_customer", "Paid by (customer)") : s("received_by_supplier", "Received by (supplier)")) + `</section>`;
  const bottom = `<section class="half">${mini(money_.side, sales ? s("receiving_account", "Receiving account") : s("paying_account", "Paying account"))}`
    + `<div class="g2"><div class="box"><h3>${e(sales ? s("dr_to", "DR account (money went to)") : s("cr_from", "CR account (money went from)"))}</h3>${dl([[s("account_code", "Account code"), money_.no], [s("account_name", "Account name"), money_.name], [s("roznamcha", "Roznamcha"), roz], [s("branch", "Branch"), branchLine]])}</div>`
    + `<div class="box"><h3>${e(s("transfer", "Transfer"))}</h3>${dl([[s("transfer_no", "Transfer no."), tno], [s("f_transfer", "Transfer type"), v.transferType || v.rozType], [sales ? s("received_from", "Received from") : s("paid_to", "Paid to"), `${party.no} · ${party.name}`], [s("for_bill", "For bill"), `${bill.billNo} · ${bill.paymentType}`]])}</div></div>`
    + `<table class="t"><thead><tr><th>${e(s("debit_credit", "Debit / Credit"))}</th><th>${e(s("account_code", "Account code"))}</th><th>${e(s("account_name", "Account name"))}</th><th class="n">${e(s("amount", "Amount"))} (${e(cur)})</th>`
    + (two ? `<th class="n">${e(s("rate_short", "Rate"))}</th><th class="n">${e(s("final", "Final"))} (${e(fin)})</th>` : "") + `</tr></thead><tbody>`
    + [["DR", s("debit_dr", "Debit (DR)"), v.drNo, v.drName], ["CR", s("credit_cr", "Credit (CR)"), v.crNo, v.crName]].map(([, label, no, name]) => `<tr><td>${e(label)}</td><td>${b(no)}</td><td><b>${b(name)}</b></td><td class="n">${money(v.amount)}</td>${two ? `<td class="n">${b(v.rate)}</td><td class="n">${money(v.final)}</td>` : ""}</tr>`).join("")
    + `</tbody></table>`
    + `<div class="amt"><span>${e(s("p_from", "From"))} <b style="color:#0f172a">${b(sales ? party.name : money_.name)}</b> · <b style="color:#0f172a">${b(tno)}</b></span><b class="big">${money(v.amount)} ${e(cur)}</b>${two ? `<span>=</span><b class="big" style="color:#047857">${money(v.final)} ${e(fin)}</b>` : ""}</div>`
    + detailsBox + sig(s("cashier_bank", "Cashier / Bank")) + `</section>`;
  const body = `<div class="sheet port">${top}<div class="cut"><span>✂</span></div>${bottom}`
    + (!off("footer") ? `<div class="pf"><span>${b(i.company.name)} · ${e(voucherWord)} · ${b(v.serial)}</span><span>${e(s("p_entry_n", "Entry"))} ${index + 1} / ${i.entries.length}</span></div>` : "")
    + `</div>`;
  return documentHtml(i, `${voucherWord} · ${v.serial}`, "portrait", body);
}
