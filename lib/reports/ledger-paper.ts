/**
 * Statement of one account on A4 (owner, 31 Dec 2026): the account at the start, our logo in the middle, the company of the account's branch
 * at the end with DR, CR, the balance and the dates under it; every column of the screen's table (each can be switched off), then the statement summary, and always the
 * company's signature and stamp. The same words and columns as the screen: lib/i18n/ui.ts (stm.*). Pure: it only arranges given figures.
 */
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import { esc } from "@/lib/bill-check/print-html";
import { dateText, DASH, mf, nf } from "@/lib/bill-check/sections";
import { t } from "@/lib/i18n/ui";

export type StatementLine = {
  date: string; serial: string; user: string; branch: string; book: string; bookNo: string; type: string; number: string; details: string[];
  debit: number; credit: number; balance: number; rate: number; drUsd: number; crUsd: number; balanceUsd: number;
};
export type StatementData = {
  company: { name: string; logo: string; address: string; phone: string; email: string }; branch: string;
  account: { name: string; code: string; manualNo: string; type: string; branch: string; country: string; currency: string; mobile: string; whatsapp: string; email: string };
  creditNormal: boolean; from: string; to: string; opening: number; debit: number; credit: number; closing: number; usd: { debit: number; credit: number; closing: number } | null;
  lines: StatementLine[]; /** filters chosen on the screen */ filter: string; printedBy: string; printedAt: string;
};
export type StatementColumn = { key: string; label: string; w: number; num?: boolean };
const tr = (lang: string) => (key: string, en: string) => t(lang as never, `stm.${key}` as never, en);

export function statementColumns(lang: string, usd: boolean): StatementColumn[] {
  const s = tr(lang);
  return [
    { key: "date", label: s("date", "Date"), w: 8 }, { key: "serial", label: s("serial", "Serial"), w: 7.5 }, { key: "user", label: s("user", "User"), w: 9.5 }, { key: "branch", label: s("branch", "Branch"), w: 8.5 }, { key: "book", label: s("book", "Roz."), w: 7 }, { key: "bookNo", label: s("book_no", "Roz. No."), w: 7.5 },
    { key: "type", label: s("type", "Type"), w: 8.5 }, { key: "number", label: s("number", "Number"), w: 8 }, { key: "details", label: s("details", "Details"), w: 23 }, { key: "debit", label: s("dr", "DR"), w: 9, num: true }, { key: "credit", label: s("cr", "CR"), w: 9, num: true }, { key: "balance", label: s("balance", "Balance"), w: 10.5, num: true },
    ...(usd ? [{ key: "rate", label: s("rate", "EX Rate"), w: 5.5, num: true }, { key: "drUsd", label: s("dr_usd", "DR USD"), w: 8, num: true }, { key: "crUsd", label: s("cr_usd", "CR USD"), w: 8, num: true }, { key: "balanceUsd", label: s("balance_usd", "Balance USD"), w: 9.5, num: true }] : []),
  ];
}
export const statementParts = (lang: string) => { const s = tr(lang); return [{ key: "head", label: s("p_head", "Account details") }, { key: "totals", label: s("p_totals", "Totals at the top") }, { key: "details", label: s("p_details", "Full details of entries") }, { key: "summary", label: s("summary", "Statement summary") }]; };
/** A balance is written without a sign, with the side it stands on. */
export function sideOf(v: number, creditNormal: boolean): "DR" | "CR" | "" { return Math.abs(v) < 0.005 ? "" : (v > 0) === creditNormal ? "CR" : "DR"; }
export const balanceText = (v: number, creditNormal: boolean) => `${mf(Math.abs(v))} ${sideOf(v, creditNormal)}`.trim();

const CSS = `
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;background:#fff}body{font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif;color:#17233a;font-variant-numeric:tabular-nums}
.st{display:grid;gap:10px;padding:14px 16px;line-height:1.42}.st :is(h1,h2,p){margin:0}.top{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:18px;align-items:start;padding-bottom:10px;border-bottom:3px solid #1b2660}.top h2{font-size:1.4em;line-height:1.3;color:#0f1b33;overflow-wrap:anywhere}
.ln{display:grid;grid-template-columns:7.6em minmax(0,1fr);gap:8px;padding:1px 0}.ln span{color:#45536b}.ln b{font-weight:600;color:#0f1b33;overflow-wrap:anywhere}.mid{min-width:13em;text-align:center}.mid img{display:block;max-height:112px;max-width:190px;margin:0 auto 5px}.mid h1{font-size:1.3em;line-height:1.35;color:#1b2660}.mid p{color:#45536b}.mid p b{color:#0f1b33}
.end{justify-self:end;width:min(100%,27em)}.end p{color:#33425c}.sums{margin-top:6px;border-top:2px solid #1b2660}.sums .ln{grid-template-columns:auto minmax(0,1fr);padding:2px 0;border-bottom:1px solid #e5eaf2}.sums .ln b{text-align:end}.sums .ln:last-child{padding:3px 7px;border:0;border-radius:5px;background:#eaf0fe}.per{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 14px;margin-top:4px;padding-top:4px;border-top:1px solid #b4c0d0;color:#45536b}.per b{color:#0f1b33;white-space:nowrap}.dr{color:#b01e16!important}.cr{color:#0d6b37!important}
.box{border:1px solid #8fa0b8;border-radius:5px;overflow:hidden}table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;overflow-wrap:break-word}th{padding:.5em .42em;background:#1b2f7a;color:#fff;font-weight:700;text-align:start;border-inline-end:1px solid rgba(255,255,255,.4)}td{padding:.5em .42em;vertical-align:top;border-top:1px solid #b4c0d0;border-inline-end:1px solid #b4c0d0}:is(th,td):last-child{border-inline-end:0}.num{text-align:end;white-space:nowrap}td.num,td b{font-weight:600}td small{display:block;font-size:1em;color:#33425c}thead{display:table-header-group}tr{break-inside:avoid}.none{padding:12px;text-align:center;color:#45536b}
.sum{border:1px solid #8fa0b8;border-radius:6px;overflow:hidden;break-inside:avoid}.sum h2{padding:4px 11px;background:#1b2660;color:#fff;font-size:1.05em}.sum div{display:grid;grid-template-columns:repeat(3,1fr)}.sum div p{display:flex;justify-content:space-between;gap:10px;padding:5px 11px;border-bottom:1px solid #dfe6ef;border-inline-end:1px solid #dfe6ef}.sum div p:nth-child(3n){border-inline-end:0}.sum span{color:#45536b}.sum b{font-weight:600}.sum>p{padding:6px 11px;background:#eef2fb}
.csg{display:grid;grid-template-columns:1fr 118px 1fr;gap:34px;align-items:end;margin-top:20px;text-align:center;break-inside:avoid}.csg i{display:block;height:44px;border-bottom:1px solid #55637a}.csg b{display:block;margin-top:5px;font-weight:600}.csg span{color:#45536b}.csg .stp{display:grid;place-items:center;height:96px;padding:8px;border:1px dashed #8fa0b8;border-radius:50%;color:#55637a}.ft{display:flex;justify-content:space-between;gap:12px;color:#55637a}`;

export type StatementOptions = { landscape: boolean; z: number; shows: (key: string) => boolean };
export function renderStatement(d: StatementData, lang: string, o: StatementOptions): string {
  const s = tr(lang), usd = d.usd !== null, b = (v: string | number) => `<bdi>${esc(v === "" ? DASH : v)}</bdi>`, ln = (k: string, v: string, c = "") => `<div class="ln"><span>${esc(k)}</span><b${c ? ` class="${c}"` : ""}>${b(v)}</b></div>`;
  const a = d.account, date = (v: string) => (v ? dateText(v, lang) : DASH), side = (v: number) => sideOf(v, d.creditNormal), cls = (v: number) => ({ DR: "dr", CR: "cr", "": "" })[side(v)], title = s("title", "Ledger Statement"), money = (v: number) => (v ? mf(v) : DASH);
  const cols = statementColumns(lang, usd).filter((c) => o.shows(`c_${c.key}`)), sum = cols.reduce((x, c) => x + c.w, 0);
  const cell = (l: StatementLine): Record<string, string> => ({
    date: esc(l.date || DASH), serial: b(l.serial), user: b(l.user), branch: b(l.branch), book: `<b>${b(l.book)}</b>`, bookNo: b(l.bookNo), type: b(l.type), number: `<b>${b(l.number)}</b>`,
    details: (o.shows("details") ? l.details : l.details.slice(0, 1)).map((x, i) => (i ? `<small>${b(x)}</small>` : `<b>${b(x)}</b>`)).join("") || DASH,
    debit: `<span class="${l.debit ? "dr" : ""}">${money(l.debit)}</span>`, credit: `<span class="${l.credit ? "cr" : ""}">${money(l.credit)}</span>`, balance: `${mf(Math.abs(l.balance))} <span class="${cls(l.balance)}">${side(l.balance)}</span>`,
    rate: l.rate ? nf(l.rate) : DASH, drUsd: money(l.drUsd), crUsd: money(l.crUsd), balanceUsd: `${mf(Math.abs(l.balanceUsd))} <span class="${cls(l.balanceUsd)}">${side(l.balanceUsd)}</span>`,
  });
  const sums = `<div class="sums">${ln(s("opening", "Opening"), balanceText(d.opening, d.creditNormal))}${ln(s("dr", "DR"), mf(d.debit), "dr")}${ln(s("cr", "CR"), mf(d.credit), "cr")}${ln(`${s("balance", "Balance")} ${a.currency}`, balanceText(d.closing, d.creditNormal), cls(d.closing))}</div>`;
  const mid = `<section class="mid">${d.company.logo ? `<img src="${esc(d.company.logo)}" alt="">` : ""}<h1 class="report-title-text">${esc(title)}</h1><p>${esc(s("entries", "Total entries"))}: <b>${d.lines.length}</b></p></section>`;
  const who = o.shows("head") ? `<section><h2>${b(a.name)}</h2>${ln(s("account_no", "Account No."), a.code)}${ln(s("manual_no", "Manual No."), a.manualNo)}${ln(s("account_type", "Account Type"), a.type)}${ln(s("branch", "Branch"), [a.branch, a.country].filter(Boolean).join(", "))}${ln(s("currency", "Currency"), a.currency)}${ln(s("mobile", "Mobile"), a.mobile)}${ln(s("whatsapp", "WhatsApp"), a.whatsapp)}${ln(s("email", "Email"), a.email)}</section>` : `<section><h2>${b(a.name)}</h2>${ln(s("account_no", "Account No."), a.code)}</section>`;
  const co = `<section class="end"><h2 class="brand-name">${b(d.company.name || d.branch)}</h2><p>${[d.branch, d.company.address, [d.company.phone, d.company.email].filter(Boolean).join(" · ")].filter((v) => v && v !== d.company.name).map(b).join("<br>")}</p>${o.shows("totals") ? sums : ""}<div class="per"><span>${esc(s("from", "From"))} <b>${date(d.from)}</b></span><span>${esc(s("to", "To"))} <b>${date(d.to)}</b></span></div></section>`;
  const facts: [string, string, string][] = [[s("opening_balance", "Opening balance"), balanceText(d.opening, d.creditNormal), cls(d.opening)], [s("total_dr", "Total DR (debit)"), mf(d.debit), "dr"], [s("total_cr", "Total CR (credit)"), mf(d.credit), "cr"], [s("entries", "Total entries"), String(d.lines.length), ""], [`${s("closing", "Closing balance")} ${a.currency}`, balanceText(d.closing, d.creditNormal), cls(d.closing)], ...(d.usd ? [[`${s("closing", "Closing balance")} USD`, balanceText(d.usd.closing, d.creditNormal), cls(d.usd.closing)] as [string, string, string]] : [])];
  const summary = o.shows("summary") ? `<section class="sum"><h2>${esc(s("summary", "Statement summary"))}</h2><div>${facts.map(([k, v, c]) => `<p><span>${esc(k)}</span><b class="${c}">${b(v)}</b></p>`).join("")}</div><p>${esc(s("closing_on", "Closing balance on"))} ${date(d.to)}: <b>${b(`${documentAmountInWords(Math.abs(d.closing), a.currency, lang)} ${side(d.closing)}`.trim())}</b></p></section>` : "";
  const size = (o.landscape ? 10.6 : 10) * o.z, fit = Math.min(1, (o.landscape ? 104 : 74) / Math.max(1, sum));
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(a.code)}</title><style>@page{size:A4 ${o.landscape ? "landscape" : "portrait"};margin:8mm}${CSS}.st{font-size:${size.toFixed(2)}px}</style></head><body><div class="st"><div class="top letterhead">${who}${mid}${co}</div>${d.filter ? `<p>${esc(s("only", "Only"))}: <b>${b(d.filter)}</b></p>` : ""}
<div class="box" style="font-size:${fit.toFixed(3)}em"><table><thead><tr>${cols.map((c) => `<th${c.num ? ' class="num"' : ""} style="width:${((c.w * 100) / sum).toFixed(2)}%">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${d.lines.length ? d.lines.map((l) => { const v = cell(l); return `<tr>${cols.map((c) => `<td${c.num ? ' class="num"' : ""}>${v[c.key]}</td>`).join("")}</tr>`; }).join("") : `<tr><td class="none" colspan="${Math.max(1, cols.length)}">${esc(s("none", "No entries in this period."))}</td></tr>`}</tbody></table></div>
${summary}<div class="csg"><div><i></i><b>${b(d.company.name || d.branch)}</b><span>${esc(s("company_sign", "Company signature"))}</span></div><div class="stp">${esc(s("company_stamp", "Company stamp"))}</div><div><i></i><b>${b(a.name)}</b><span>${esc(s("holder_sign", "Account holder's signature"))}</span></div></div>
<div class="ft"><span>${d.printedBy ? `${esc(s("printed_by", "Printed by"))} ${b(d.printedBy)}` : ""}</span><span dir="ltr">${esc(d.printedAt)}</span></div></div></body></html>`;
}
