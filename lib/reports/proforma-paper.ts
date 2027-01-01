/**
 * Proforma Invoice (owner, 31 Dec 2026, after his own sample): company at the top, the party and the references side by side, the goods
 * table down the page, amount in words, bank and tax boxes, terms and the authorised signatory. One paper for every purchase and sales
 * bill. It only arranges given figures: what a bill does not hold is a dash, never a made-up value. Labels: lib/i18n/ui.ts (pfi.*).
 */
import { esc } from "@/lib/bill-check/print-html";
import { dateText, DASH, mf, nf } from "@/lib/bill-check/sections";
import { translateValue } from "@/lib/i18n/table-values";
import { t } from "@/lib/i18n/ui";
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

export type ProformaLine = { name: string; sub?: string; hs: string; qty: number | null; unit: string; rate: number | null; taxable: number | null; vat: number | null };
export type ProformaData = {
  company: { name: string; logo: string; address: string; tel: string; web: string; email: string; taxNo: string };
  title: string; no: string; date: string; refNo: string; refDate: string;
  /** null on a local bill: no ship mode, import / export or countries */ trade: { mode: string; transport: string; side: "import" | "export"; bl: string; from: string; to: string } | null;
  party: { name: string; address: string; phone: string; taxNo: string; place: string };
  lines: ProformaLine[]; currency: string; taxWord: string; taxIdWord: string; total?: number | null;
  bank: { text?: string; name: string; branch: string; account: string; iban: string; swift: string };
  terms: string[]; paymentTerms: string; dueDate: string; qr?: string;
};
export type ProformaPart = { key: string; label: string; off?: boolean };
const say = (lang: string) => (key: string, en: string) => t(lang as never, `pfi.${key}` as never, en);

export function proformaColumns(lang: string, cur = "", tax = "VAT") {
  const s = say(lang), c = cur ? ` (${cur})` : "";
  return [{ key: "no", label: s("sr", "Sr. No."), w: 5 }, { key: "name", label: s("product", "Name of Product / Service"), w: 28 }, { key: "hs", label: s("hs", "HS Code (HSN/SAC)"), w: 10 }, { key: "qty", label: s("qty", "Qty"), w: 9, num: true }, { key: "rate", label: `${s("rate", "Rate")}${c}`, w: 9, num: true }, { key: "taxable", label: `${s("taxable", "Taxable Value")}${c}`, w: 12, num: true }, { key: "vatp", label: `${tax} %`, w: 6, num: true }, { key: "vat", label: `${tax} ${s("amount", "Amount")}${c}`, w: 9, num: true }, { key: "total", label: `${s("total", "Total")}${c}`, w: 12, num: true }];
}
export function proformaParts(lang: string): { top: ProformaPart[]; low: ProformaPart[] } {
  const s = say(lang);
  return { top: [{ key: "logo", label: s("logo", "Logo") }, { key: "party", label: s("party", "Customer / supplier details") }, { key: "refs", label: s("refs", "Numbers and dates") }, { key: "route", label: s("route", "Loading and receiving country") }],
    low: [{ key: "words", label: s("words", "Amount in Words") }, { key: "bank", label: s("bank", "Bank details") }, { key: "taxbox", label: s("taxbox", "Tax and total box") }, { key: "terms", label: s("terms", "Terms & Conditions") }, { key: "sign", label: s("sign", "Authorised Signatory") }] };
}

const CSS = `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;background:#fff}body{font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif;color:#111827}
.pf{--n:#0b1f7a;--l:#dbe8fb;display:flex;flex-direction:column;border:1.4px solid #111827;border-radius:5px;line-height:1.45}.pf p{margin:0}.pf>*+*{border-top:1px solid #111827}.pf b{font-weight:600}
.h{display:flex;justify-content:space-between;gap:20px;padding:8px 14px 10px}.h>div:first-child{flex:1;min-width:0}.h .cn{font-size:2.3em;line-height:1.25;font-weight:700;color:var(--n);overflow-wrap:anywhere}.h .tg{font-size:1.12em;font-weight:700}.h .ad{max-width:31em}.h .lg{display:flex;flex-direction:column;align-items:flex-end;gap:4px;max-width:42%}.h .lg img{max-height:74px;max-width:190px}
.m{position:relative;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:8px 20px;padding:9px 12px}.m h1{grid-column:1/-1;justify-self:center;margin:0;padding:3px 26px;border-radius:6px;background:var(--l);color:var(--n);font-size:1.75em;line-height:1.4}.kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2.5px 12px;align-content:start}.kv span{font-weight:600}.kv i{font-style:normal;overflow-wrap:anywhere}.kv i::before{content:": "}.bl{padding:6px 11px;border-radius:5px;background:var(--l)}.bl+.bl{margin-top:7px}.bl span{color:#0b1f4d}.bl mark{padding:0 5px;border-radius:4px;background:#fdf3a7;color:inherit}
.g{flex:1 1 auto;display:flex;flex-direction:column}.g table{flex:1 1 auto;width:100%;height:100%;border-collapse:collapse;table-layout:fixed}.g th{padding:6px 5px;background:var(--l);color:#0b1f4d;font-weight:700;border-bottom:1px solid #111827;vertical-align:middle}.g td{padding:5px 6px;vertical-align:top;border-bottom:1px solid #d3dae6;overflow-wrap:anywhere}.g :is(th,td)+:is(th,td){border-inline-start:1px solid #111827}.g .num{text-align:end}.g td.num{white-space:nowrap}.g td.c{text-align:center}.g small{display:block;font-size:.92em;color:#44506a}.g tr.fill td{height:100%;border-bottom:0}.g tr{break-inside:avoid}.g thead{display:table-header-group}
.tt{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.35fr)}.tt div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 8px;padding:5px 8px}.tt div+div{border-inline-start:1px solid #111827}.tt b{white-space:nowrap}
.w{padding:6px 14px 9px;border-top:1px solid #111827}.w span{color:#1020c8;font-weight:700;font-size:1.08em}.w p{margin-top:3px;padding:5px 12px;border-radius:4px;background:#c9defc;font-size:1.25em;font-weight:700;font-style:italic}
.bb{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:10px;padding:8px 0 8px}.bb.one{grid-template-columns:1fr}.bb>div{padding:7px 14px;border:1px solid #111827;border-radius:6px}.bb .tx{background:var(--l)}.bb .tx p{display:flex;justify-content:space-between;gap:10px;padding:3px 0;color:#0b1f4d;font-weight:600}.bb .tx p+p{border-top:1px solid #a9c1e8}.bb .tx p:last-child{font-size:1.1em;font-weight:700}
.te{padding:7px 14px 9px}.te h2{margin:0 0 3px;font-size:1.25em;color:#1020c8}.te ol{margin:0;padding-inline-start:22px}.sg{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;padding:9px 12px 12px}.pf>.sg{border-top:0}.sg b{color:var(--n);font-weight:700;font-size:1.05em}.sg div{width:40%;min-height:52px;padding:6px;border:1px solid #111827;border-radius:5px;text-align:center;font-weight:600}
@media screen{.pf{margin:14px 16px}}`;

export function renderProforma(d: ProformaData, lang: string, o: { landscape: boolean; z: number; shows: (key: string) => boolean; widen?: (key: string) => number }): string {
  const s = say(lang), w = (v: string) => (v ? translateValue(lang, v) : ""), b = (v: unknown) => `<bdi>${esc(v === "" || v === null || v === undefined ? DASH : String(v))}</bdi>`, cur = d.currency, on = o.shows, date = (v: string) => (v ? dateText(v.slice(0, 10), lang) : "");
  const kv = (rows: [string, string, boolean?][]) => `<div class="kv">${rows.map(([k, v, mark]) => `<span>${esc(k)}</span><i>${mark && v ? `<mark>${b(v)}</mark>` : b(v)}</i>`).join("")}</div>`;
  const r2 = (v: number) => Math.round(v * 100) / 100, sum = (f: (l: ProformaLine) => number | null) => (d.lines.length && d.lines.every((l) => f(l) !== null) ? r2(d.lines.reduce((a, l) => a + f(l)!, 0)) : null), money = (v: number | null) => (v === null ? DASH : mf(v));
  const taxable = sum((l) => l.taxable), anyVat = d.lines.some((l) => l.vat !== null), vat = anyVat ? r2(d.lines.reduce((a, l) => a + (l.vat ?? 0), 0)) : null, grand = d.total ?? (taxable === null ? null : r2(taxable + (vat ?? 0)));
  const units = new Map<string, number | null>(); for (const l of d.lines) units.set(l.unit, l.qty === null || units.get(l.unit) === null ? null : (units.get(l.unit) ?? 0) + l.qty);
  const qty = [...units].map(([u, n]) => `${n === null ? DASH : nf(Math.round(n * 1000) / 1000)} ${u}`.trim()).join(" + ") || DASH, pct = (l: ProformaLine) => (l.vat === null || !l.taxable ? DASH : mf((l.vat / l.taxable) * 100));
  const rates = [...new Set(d.lines.map(pct))], one = rates.length === 1 && rates[0] !== DASH ? ` (${rates[0].replace(/\.00$/, "")}%)` : "";
  const cols = proformaColumns(lang, cur, d.taxWord).filter((c) => on(`f_${c.key}`)).map((c) => ({ ...c, w: c.w * (o.widen?.(`f_${c.key}`) ?? 1) })), wide = cols.reduce((a, c) => a + c.w, 0) || 1;
  const cell = (l: ProformaLine, i: number): Record<string, string> => ({ no: String(i + 1), name: `${b(l.name)}${l.sub ? `<small>${b(l.sub)}</small>` : ""}`, hs: b(l.hs), qty: `${l.qty === null ? DASH : nf(l.qty)}${l.unit ? `<small>${b(l.unit)}</small>` : ""}`, rate: l.rate === null ? DASH : nf(l.rate).includes(".") ? nf(l.rate) : mf(l.rate), taxable: money(l.taxable), vatp: pct(l), vat: money(l.vat), total: `<b>${l.taxable === null ? DASH : mf(l.taxable + (l.vat ?? 0))}</b>` });
  const parts = [d.company.tel && `${s("tel", "Tel")}: ${d.company.tel}`, d.company.web && `${s("web", "Web")}: ${d.company.web}`, d.company.email && `${s("email", "Email")}: ${d.company.email}`].filter(Boolean) as string[], bk = d.bank;
  const refs: [string, string, boolean?][] = [[s("no", "Proforma No."), d.no], [s("date", "Proforma Date"), date(d.date)], [s("ref_no", "Reference No."), d.refNo], [s("ref_date", "Reference Date"), date(d.refDate)], ...(d.trade ? [[s("ship_mode", "Ship Mode"), w(d.trade.mode), true], [s("transport", "Transport"), d.trade.transport], [s("import_export", "Import / Export"), d.trade.side === "import" ? s("import", "Import") : s("export", "Export"), true], [s("awb", "B/L / AWB No."), d.trade.bl]] as [string, string, boolean?][] : [])];
  const size = (o.landscape ? 11 : 11.2) * o.z, dir = lang === "en" ? "ltr" : "rtl", box = [on("bank"), on("taxbox")];
  return `<!DOCTYPE html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(d.title)} ${esc(d.no)}</title><style>@page{size:A4 ${o.landscape ? "landscape" : "portrait"};margin:8mm}${CSS}.pf{font-size:${size.toFixed(1)}px;min-height:${o.landscape ? 192 : 279}mm}</style></head><body><div class="pf">
<header class="h letterhead"><div><div class="cn brand-name">${b(d.company.name)}</div><div class="tg">${esc(s("tagline", "Import, Export, Trading and Customs Clearing"))}</div><p class="ad">${b(d.company.address)}</p></div><div class="lg">${on("logo") && d.company.logo ? `<img src="${esc(d.company.logo)}" alt="">` : ""}<p>${parts.map(b).join("<br>")}</p></div></header>
<section class="m"><h1 class="report-title-text">${esc(d.title)}</h1><div>${d.company.taxNo ? `<p style="margin-bottom:7px"><b>${esc(d.taxIdWord)}:</b> ${b(d.company.taxNo)}</p>` : ""}${on("party") ? kv([[s("ms", "M/S"), d.party.name], [s("address", "Address"), w(d.party.address)], [s("phone", "Phone"), d.party.phone], [d.taxIdWord, d.party.taxNo], [s("place", "Place of Supply"), w(d.party.place)]]) : ""}${d.qr ? `<div style="margin-top:7px">${d.qr}</div>` : ""}</div>
<div>${on("refs") ? `<div class="bl">${kv(refs)}</div>` : ""}${on("route") && d.trade ? `<div class="bl">${kv([[s("from", "Loading Country"), w(d.trade.from), true], [s("to", "Receiving Country"), w(d.trade.to), true]])}</div>` : ""}</div></section>
<div class="g"><table class="goods"><thead><tr>${cols.map((c) => `<th style="width:${((c.w * 100) / wide).toFixed(2)}%">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${d.lines.map((l, i) => { const v = cell(l, i); return `<tr>${cols.map((c) => `<td class="${c.num ? "num" : c.key === "no" || c.key === "hs" ? "c" : ""}">${v[c.key]}</td>`).join("")}</tr>`; }).join("")}<tr class="fill">${cols.map(() => "<td></td>").join("")}</tr></tbody></table></div>
<div class="tt"><div><span>${esc(s("total_qty", "Total Qty"))}</span><b>${b(qty)}</b></div><div><span>${esc(s("total_taxable", "Total Taxable Value"))}</span><b>${money(taxable)}</b></div><div><span>${esc(s("total_vat", "Total {tax} Amount").replace("{tax}", d.taxWord))}</span><b>${money(vat)}</b></div><div><b>${esc(s("total_amount", "Total Amount"))} (${esc(cur)})</b><b>${money(grand)}</b></div></div>
${on("words") ? `<div class="w"><span>${esc(s("words", "Amount in Words"))}:</span><p>${b(grand === null ? "" : documentAmountInWords(grand, cur, lang))}</p></div>` : ""}
${box[0] || box[1] ? `<div class="bb${box[0] && box[1] ? "" : " one"}">${box[0] ? `<div>${bk.text ? `<p style="white-space:pre-line">${b(bk.text)}</p>` : kv([[s("bank_name", "Bank Name"), bk.name], [s("bank_branch", "Branch Name"), bk.branch], [s("bank_account", "Bank Account Number"), bk.account], [s("iban", "IBAN"), bk.iban], [s("swift", "Bank Branch Swift Code"), bk.swift]])}</div>` : ""}${box[1] ? `<div class="tx"><p><span>${esc(s("taxable_amount", "Taxable Amount"))}</span><span>${esc(cur)} ${money(taxable)}</span></p><p><span>${esc(s("add_vat", "Add: {tax}").replace("{tax}", d.taxWord))}${one}</span><span>${esc(cur)} ${money(vat)}</span></p><p><span>${esc(s("after_tax", "Total Amount After Tax"))}</span><span>${esc(cur)} ${money(grand)}</span></p></div>` : ""}</div>` : ""}
${on("terms") ? `<div class="te"><h2>${esc(s("terms", "Terms & Conditions"))}:</h2><ol>${d.terms.map((x) => `<li>${b(x)}</li>`).join("")}<li><b>${esc(s("payment_terms", "Payment Terms"))}:</b> ${b(d.paymentTerms)}</li><li><b>${esc(s("due_date", "Due Date"))}:</b> ${b(date(d.dueDate))}</li></ol></div>` : ""}
${on("sign") ? `<div class="sg"><b>${esc(s("for", "For"))} ${b(d.company.name)}</b><div>${esc(s("sign", "Authorised Signatory"))}</div></div>` : ""}</div></body></html>`;
}

/** The ERP's invoice engine hands over a bill in one shape for purchases, sales and local bills. */
export function proformaFromTrade(i: TradeDocumentInput, title: string, qr = ""): ProformaData {
  const real = (v: unknown) => { const x = String(v ?? "").trim(); return /^(n\/?a|none|null|undefined|[-—]+)$/i.test(x) ? "" : x; }, num = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const sale = i.txnKind === "sales", p = sale ? i.buyer : i.seller, tr = i.transport, br = i.branding, ref = i.referenceNos ?? {}, bk = i.bank;
  return {
    company: { name: real(br.legalName) || (br.entityName !== br.countryName ? real(br.entityName) : "") || real(br.branchName), logo: real(br.logoUrl) || "/images/damaan-logo.png", address: real(br.address), tel: real(br.phone), web: real(br.website), email: real(br.email), taxNo: real(br.taxNumber) },
    title, no: i.docNo, date: real(i.docDate), refNo: [ref.po, ref.so, ref.contract, ref.booking, ref.quotation].map(real).find((x) => x && x !== i.docNo) ?? "", refDate: "",
    trade: i.tradeScope === "local" ? null : { mode: real(tr?.mode), transport: real(tr?.shippingLine) || real(tr?.vessel), side: sale ? "export" : "import", bl: real(tr?.blNumber), from: real(tr?.loadingCountry) || real(tr?.portOfLoading), to: real(tr?.dischargeCountry) || real(tr?.portOfDischarge) || real(tr?.finalDestination) },
    party: { name: real(p.name) || real(p.accountName), address: real(p.address) || real(p.country), phone: real(p.phone), taxNo: real(p.taxId), place: real(tr?.placeOfDelivery) || real(i.delivery?.deliveryTerms) || real(p.country) },
    lines: i.goods.map((g) => ({ name: real(g.description), sub: [g.brand, g.size].map(real).filter(Boolean).join(", "), hs: real(g.hsCode), qty: num(g.quantity) ?? num(g.packages), unit: real(g.unit), rate: num(g.unitPrice), taxable: num(g.amount), vat: num(g.taxAmount) })),
    currency: i.currency, taxWord: i.taxTerms?.taxLabel || "VAT", taxIdWord: i.taxTerms?.taxIdLabel || "TRN", total: num(i.totals?.grandTotal),
    bank: { name: real(bk?.bankName), branch: real(bk?.branchName), account: real(bk?.accountNumber), iban: real(bk?.iban), swift: real(bk?.swift) },
    terms: real(i.notes).split(/\n+/).filter(Boolean), paymentTerms: real(i.delivery?.paymentTerms), dueDate: "", qr,
  };
}
