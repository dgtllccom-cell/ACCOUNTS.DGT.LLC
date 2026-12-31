/**
 * Paper of one account (owner, 31 Dec 2026, after his profile form): account, companies, customer, bank accounts, warehouses, notes and
 * signatures. One content, four looks: blue panel, green top, simple lines, account opening form. A field the ERP does not hold is shown
 * as a dash, nothing is made up. Labels: lib/i18n/ui.ts (apr.*).
 */
import { esc } from "@/lib/bill-check/print-html";
import { dateText, DASH } from "@/lib/bill-check/sections";
import { t } from "@/lib/i18n/ui";
import { translateValue } from "@/lib/i18n/table-values";

export type AccountPaperData = {
  company: { name: string; logo: string; lines: string[] };
  account: { code: string; manualNo: string; name: string; type: string; category: string; currency: string; status: string; created: string; createdBy: string; country: string; branch: string; branchCode: string; mainBranch: string };
  customer: { name: string; father: string; mobile: string; whatsapp: string; email: string; address: string };
  companies: { name: string; code: string; country: string }[]; banks: { name: string; number: string; iban: string; swift: string; branch: string; currency: string }[]; warehouses: { name: string; code: string; address: string }[];
  /** SVG of the QR and barcode, ready made */ codes?: string;
};
export const ACCOUNT_LOOKS = ["profile", "blue", "green", "lines", "opening"] as const;
export type AccountLook = (typeof ACCOUNT_LOOKS)[number];
const say = (lang: string) => (key: string, en: string) => t(lang as never, `apr.${key}` as never, en);
export const lookName = (lang: string, l: AccountLook) => { const s = say(lang); return ({ profile: s("look_profile", "Customer Account Profile"), blue: s("look_blue", "Blue panel"), green: s("look_green", "Green top"), lines: s("look_lines", "Simple lines"), opening: s("look_opening", "Account opening form") })[l]; };
export function accountPaperParts(lang: string, look: AccountLook): { key: string; label: string; off?: boolean }[] {
  const s = say(lang);
  if (look === "profile") return [["photo", s("photo", "Photo, name and QR code")], ["account", s("account", "Account details")], ["customer", s("customer", "Customer / party information")], ["company", s("companies", "Company information")], ["banks", s("banks", "Bank accounts")], ["usage", s("usage", "Where this account is used")], ["documents", s("documents", "Attached documents")], ["remarks", s("remarks", "Remarks")], ["sign", s("signatures", "Signatures")], ["fields", s("fields", "Check list of filled fields")]].map(([key, label]) => ({ key, label, off: key === "fields" }));
  return [{ key: "account", label: s("account", "Account details") }, { key: "companies", label: s("companies", "Company information") }, { key: "customer", label: s("customer", "Customer / party information") }, { key: "banks", label: s("banks", "Bank accounts") }, { key: "warehouses", label: s("warehouses", "Warehouses") }, { key: "codes", label: s("codes", "QR and barcode") }, { key: "remarks", label: s("remarks", "Remarks") }, ...(look === "opening" ? [{ key: "declaration", label: s("declaration", "Declaration") }] : []), { key: "sign", label: s("signatures", "Signatures") }];
}

const CSS = `
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;background:#fff}body{font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif;color:#0f1b33}
.px{--n:#0b2a57;--g:#128a50;--m:#bfe8d3;display:grid;gap:11px;padding:16px 18px;line-height:1.42}.px :is(h1,h2,h3,p){margin:0}.hx{display:flex;align-items:center;gap:14px;padding-bottom:9px;border-bottom:2px solid var(--g)}.hx img{max-height:56px;max-width:140px}.hx b{flex:1;font-size:1.7em;line-height:1.25;color:var(--n)}.hx p{padding-inline-start:14px;border-inline-start:1.5px solid var(--n);max-width:45%}
.tp{display:flex;align-items:center;gap:16px;padding:12px 16px;border-radius:9px;background:var(--n);color:#fff}.tp>div:first-child{flex:1;min-width:0}.tp h1{font-size:1.2em}.tp h2{margin:3px 0;font-size:2em;line-height:1.25;overflow-wrap:anywhere}.cd{display:flex;align-items:center;gap:10px;flex:none}.cd svg{background:#fff;border-radius:5px;padding:5px}
.se{border:1.3px solid var(--n);border-radius:7px;overflow:hidden;break-inside:avoid}.se h3{padding:4px 10px;background:var(--n);color:#fff;font-size:1.15em}.kv{display:grid;grid-template-columns:1fr 1fr}.kv>div{display:grid;grid-template-columns:42% minmax(0,1fr);border-bottom:1px solid #cfd8e6}.kv>div:nth-child(odd){border-inline-end:1px solid #8fa0b8}.kv>div:nth-last-child(-n+2){border-bottom:0}.kv span{padding:4px 8px;background:#f2f7f6;font-weight:600}.kv b{padding:4px 8px;font-weight:500;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;table-layout:fixed}th{padding:4px 6px;background:var(--m);text-align:start;font-weight:700}td{padding:4px 6px;border-top:1px solid #cfd8e6;vertical-align:top;overflow-wrap:anywhere}:is(th,td)+:is(th,td){border-inline-start:1px solid #cfd8e6}.tx{padding:7px 10px;white-space:pre-line}.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;break-inside:avoid}.sg div{padding:7px 12px 6px;border:1.3px solid var(--n);border-radius:7px;text-align:center}.sg b{color:var(--n)}.sg i{display:block;height:30px;margin:0 18px 3px;border-bottom:1px solid #55637a}
.green{--n:#0c5a3b;--g:#0c7a4c;--m:#e2f0c9}:is(.lines,.opening){--n:#111827;--g:#111827;--m:#fff}:is(.lines,.opening) .tp{background:#fff;color:#111827;border:1.3px solid #111827}:is(.lines,.opening) .se h3{background:#fff;color:#111827;border-bottom:1.3px solid #111827}:is(.lines,.opening) .kv span{background:#fff}:is(.lines,.opening) :is(.se,.tp,.sg div){border-radius:0}.opening{--n:#1b2660}.opening .kv :is(span,b){padding-block:8px}.opening .tp,.opening .se h3{background:#eef2fb;color:#1b2660}`;

export function renderAccountPaper(d: AccountPaperData, lang: string, o: { look: AccountLook; landscape: boolean; z: number; notes: string; shows: (key: string) => boolean }): string {
  const s = say(lang), a = d.account, c = d.customer, b = (v: string | number) => `<bdi>${esc(v === "" ? DASH : v)}</bdi>`, v = (x: string) => (x ? translateValue(lang, x) : "");
  const kv = (rows: [string, string][]) => `<div class="kv">${rows.map(([k, x]) => `<div><span>${esc(k)}</span><b>${b(x)}</b></div>`).join("")}</div>`, se = (key: string, inner: string) => (o.shows(key) ? `<section class="se"><h3>${esc(accountPaperParts(lang, o.look).find((x) => x.key === key)!.label)}</h3>${inner}</section>` : "");
  const table = (cols: [string, number][], rows: string[][]) => `<table><thead><tr>${cols.map(([k, w]) => `<th style="width:${w}%">${esc(k)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((r, i) => `<tr><td>${i + 1}</td>${r.map((x) => `<td>${b(x)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${cols.length}">${esc(s("no_record", "No record saved."))}</td></tr>`}</tbody></table>`;
  const no: [string, number] = [s("no", "No."), 6], title = o.look === "opening" ? s("title_opening", "Account Opening Form") : s("title", "Account Profile");
  const signs = o.look === "opening" ? [s("holder", "Account holder"), s("verified", "Verified by"), s("approved", "Approved by")] : [s("prepared", "Prepared by"), s("verified", "Verified by"), s("approved", "Approved by")];
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(a.code)}</title><style>@page{size:A4 ${o.landscape ? "landscape" : "portrait"};margin:8mm}${CSS}.px{font-size:${(11 * o.z).toFixed(1)}px}</style></head><body><div class="px ${o.look}">
<header class="hx letterhead">${d.company.logo ? `<img src="${esc(d.company.logo)}" alt="">` : ""}<b class="brand-name">${b(d.company.name)}</b>${d.company.lines.length ? `<p>${d.company.lines.map(b).join("<br>")}</p>` : ""}</header>
<div class="tp"><div><h1 class="report-title-text">${esc(title)}</h1><h2>${b(a.name)}</h2><p>${[a.code, a.manualNo, v(a.type), a.currency].filter(Boolean).map(b).join(" · ")}</p></div>${o.shows("codes") && d.codes ? `<div class="cd">${d.codes}</div>` : ""}</div>
${se("account", kv([[s("account_no", "Account No."), a.code], [s("branch", "Branch"), a.branch], [s("manual_no", "Manual Account No."), a.manualNo], [s("branch_code", "Branch Code"), a.branchCode], [s("type", "Account Type"), v(a.type)], [s("main_branch", "Main Branch"), a.mainBranch], [s("category", "Category"), v(a.category)], [s("country", "Country"), v(a.country)], [s("currency", "Currency"), a.currency], [s("created", "Created date"), a.created ? dateText(a.created.slice(0, 10), lang) : ""], [s("status", "Status"), v(a.status)], [s("created_by", "Created by"), a.createdBy]]))}
${se("companies", table([no, [s("company_name", "Company Name"), 50], [s("code", "Code"), 22], [s("country", "Country"), 22]], d.companies.map((x) => [x.name, x.code, v(x.country)])))}
${se("customer", kv([[s("full_name", "Full Name"), c.name], [s("mobile", "Mobile"), c.mobile], [s("father", "Father's Name"), c.father], [s("whatsapp", "WhatsApp"), c.whatsapp], [s("address", "Address"), c.address], [s("email", "Email"), c.email]]))}
${se("banks", table([no, [s("bank_name", "Bank Name"), 22], [s("bank_account", "Account No."), 19], ["IBAN", 23], ["SWIFT", 11], [s("branch", "Branch"), 11], [s("currency", "Currency"), 8]], d.banks.map((x) => [x.name, x.number, x.iban, x.swift, x.branch, x.currency])))}
${se("warehouses", table([no, [s("warehouse_name", "Warehouse Name"), 34], [s("code", "Code"), 18], [s("address", "Address"), 42]], d.warehouses.map((x) => [x.name, x.code, x.address])))}
${se("remarks", `<p class="tx">${b(o.notes)}</p>`)}${o.look === "opening" ? se("declaration", `<p class="tx">${esc(s("declaration_text", "The details in this form are correct. The company will be told in writing when any of them changes."))}</p>`) : ""}
${o.shows("sign") ? `<div class="sg">${signs.map((x) => `<div><b>${esc(x)}</b><i></i>${esc(s("signature", "Signature"))}</div>`).join("")}</div>` : ""}</div></body></html>`;
}
