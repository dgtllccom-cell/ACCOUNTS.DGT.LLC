/**
 * Transfer page of the four bills (owner, 31 Dec 2026): three cards (DR account, CR account, branch and bill), the goods, three reports,
 * the final contract report, and only once there is something in them the DR / CR written, the loadings and the payments. The screen and
 * the transfer paper are the same HTML. The DR side and the CR side each have a receipt of their own. Display only: nothing here posts.
 */
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import { fact, HEAD_CSS, letterhead } from "./documents";
import type { BillCheck, Party } from "./model";
import { sumQty } from "./model";
import { esc, sectionHtml } from "./print-html";
import { dateText, DASH, headOf, isLocal, isSale, kindName, mf, nf, paidOf, sectionsOf, type Say } from "./sections";
import { CHECK_CSS } from "./style";

export type TransferDocId = "transfer" | "receipt_dr" | "receipt_cr";
export type Switch = { key: string; label: string; off?: boolean };
type Shows = (s: { key: string; off?: boolean }) => boolean;

export const isPosted = (c: BillCheck) => c.transfers.some((t) => t.key === "roznamcha" && t.done);
export const transferTitle = (c: BillCheck, { tr }: Pick<Say, "tr">) => `${kindName(c, tr)} · ${tr("transfer", "Transfer")}`;

export function transferSwitches(c: BillCheck, { tr }: Pick<Say, "tr">, paper = false): Switch[] {
  const posted = isPosted(c);
  return [
    { key: "t_acc", label: tr("sw_accounts", "Bill and accounts") }, { key: "t_goods", label: tr("goods", "Goods") }, { key: "t_load", label: tr("loading_report", "Loading report") }, { key: "t_pay", label: tr("payment_report", "Payment report") }, { key: "t_grep", label: tr("goods_report", "Goods report") },
    { key: "t_final", label: tr("final_report", "Final contract report") }, ...(posted ? [{ key: "t_entry", label: tr("written_entry", "Transferred: DR and CR") }] : []), ...(c.loads.length ? [{ key: "t_loads", label: tr("loadings", "Loadings") }] : []), ...(c.payments.length ? [{ key: "t_pays", label: tr("payments", "Payments") }] : []),
    ...(paper ? [{ key: "t_sign", label: tr("signatures", "Signatures") }] : []),
  ];
}
export const receiptSwitches = ({ tr }: Pick<Say, "tr">): Switch[] => [
  { key: "r_no", label: tr("sw_receipt", "Receipt No., date and bill") }, { key: "r_acc", label: tr("sw_amount", "Account and amount") }, { key: "r_words", label: tr("in_words", "Amount in words") }, { key: "r_other", label: tr("sw_other", "Other account and goods") }, { key: "r_state", label: tr("sw_state", "Status, posted in, made by") }, { key: "r_sign", label: tr("signatures", "Signatures") },
];
export const reportSwitches = (c: BillCheck, { tr }: Pick<Say, "tr">): Switch[] => [
  { key: "b_strip", label: tr("sw_totals", "Quantity totals") }, { key: "b_cards", label: tr("sw_cards", "DR, CR and bill cards") }, { key: "b_goods", label: tr("goods", "Goods") }, { key: "b_loads", label: tr("loadings", "Loadings") },
  ...(c.sales ? [{ key: "b_sales", label: tr("sold_not_sold", "Sold and not sold") }] : [{ key: "b_entry", label: tr("entry", "Account entry (CR / DR)") }, { key: "b_payments", label: tr("payments", "Payments") }]), { key: "b_moved", label: tr("transferred_to", "Transferred to") }, { key: "b_sign", label: tr("signatures", "Signatures") },
];

export const TRANSFER_CSS = `
.trp{display:grid;gap:12px}.trp .c3{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}
.trp .fr{padding:9px 13px;border:1px solid #c3cedd;border-radius:10px;background:#fff}.trp .fr p{margin:3px 0 0;white-space:pre-line}.trp .mb{height:6px;margin:6px 11px 8px;border-radius:3px;background:#f3d9c4;overflow:hidden}.trp .mb i{display:block;height:100%;background:#14743a}
.trp .rb{display:block;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}.trp .rb u{display:block;margin-top:3px;color:#1d4ed8;font-weight:600}.trp .rb:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}`;

/** DR and CR of the bill, in the currency the entry is written in. */
function moneyOf(c: BillCheck) {
  const of = (type: "DR" | "CR") => { const l = c.entries.filter((e) => e.type === type); return l.length && l.every((e) => e.currency === l[0].currency) ? { currency: l[0].currency, amount: Math.round(l.reduce((a, e) => a + e.amount, 0) * 100) / 100 } : { currency: c.row.bill.currency, amount: c.row.bill.total }; };
  const one = c.goods[0], own = c.goods.length && c.goods.every((g) => g.amount !== null && g.currency === one.currency) ? { currency: one.currency, amount: Math.round(c.goods.reduce((a, g) => a + g.amount!, 0) * 100) / 100 } : null;
  return { dr: of("DR"), cr: of("CR"), own, rate: c.goods.find((g) => g.rate)?.rate ?? "" };
}
const cash = (x: { currency: string; amount: number }) => `${x.currency} ${mf(x.amount)}`.trim();
const serials = (c: BillCheck) => [c.row.superSerial, c.row.countrySerial, c.row.branchSerial].filter((v, i, l) => v && l.indexOf(v) === i).join(" · ");

/** The body of the page. `screen` adds the links that open the DR and the CR receipt. */
export function transferSheet(c: BillCheck, say: Say, on: Shows, screen = false): string {
  const { tr, lang } = say, r = c.row, sale = isSale(c), local = isLocal(c), x = moneyOf(c), paid = paidOf(c), posted = isPosted(c), cur = r.bill.currency, show = (key: string) => on({ key });
  const b = (v: string) => `<bdi>${esc(v || DASH)}</bdi>`, rows = (l: [string, string][]) => l.map(([k, v]) => `<div class="r"><span>${esc(k)}</span><b>${b(v)}</b></div>`).join("");
  const card = (title: string, bg: string, soft: string, name: string, code: string, l: [string, string][], tag = "") => `<div class="cd"><h2 style="background:${bg}">${tag ? `<i style="color:${bg}">${tag}</i>` : ""}${esc(title)}</h2><div class="hd" style="background:${soft}"><b>${b(name)}</b><span>${b(code)}</span></div>${rows(l)}</div>`;
  const plain = (title: string, bg: string, l: [string, string][], more = "") => `<div class="cd"><h2 style="background:${bg}">${esc(title)}</h2>${rows(l)}${more}</div>`;
  const party = (p: Party): [string, string][] => [[tr("company_name", "Company Name"), p.company], [tr("country_currency", "Country / Currency"), [p.country, p.currency].filter(Boolean).join(" / ")], [tr("contact_person", "Contact Person"), p.person], [tr("phone_email", "Phone / Email"), p.contact]];
  const ld = c.loads[0], R = r.route, two = (...v: (string | undefined)[]) => v.filter(Boolean).join(", ");
  const from = local ? ld?.from || c.cr.name : two(ld?.from || R?.fromCountry, ld?.from ? ld.fromSub : R?.fromPort), to = local ? ld?.to || (sale ? c.dr.name : "") : two(ld?.to || R?.toCountry, ld?.to ? ld.toSub : R?.toPort);
  const dates = [ld?.date || R?.fromDate, ld?.received || R?.toDate || r.goods.eta].map((v) => (v ? dateText(v, lang) : ""));
  const units = sumQty(c.goods.map((g) => g.q)), qty = units.map((q) => `${nf(q.qty)} ${q.unit ? say.value(q.unit) : ""}`.trim()).join(" + "), kg = (k: "gross" | "net") => (units.some((q) => q[k] === null) ? DASH : nf(units.reduce((a, q) => a + q[k]!, 0)));
  const names = [...new Set(c.goods.map((g) => g.name))].join(", ");
  const sections = sectionsOf({ ...c, sales: null, soldTotal: null }, say), sect = (id: string, title?: string) => { const s = sections.find((v) => v.id === id)!; return sectionHtml(title ? { ...s, title } : s, (_s, col) => Boolean(col.off)); };
  const third = [
    show("t_load") ? plain(tr("loading_report", "Loading report"), "#0b5a78", [[tr("loading_from", "Loading from"), from], [tr("loading_date", "Loading date"), dates[0]], [tr("receiving_at", "Receiving at"), to], [tr("receiving_date", "Receiving date"), dates[1]], [tr("mode", "Transport Mode"), say.value(ld?.mode || r.transport?.mode || "")]]) : "",
    show("t_pay") ? plain(tr("payment_report", "Payment report"), "#7a3b0a", [[tr("bill_amount", "Bill amount"), x.own ? cash(x.own) : cash({ currency: cur, amount: r.bill.total })], [tr("final_amount", "Final Amount"), cash(x.dr)], ...(x.rate ? [[tr("ex_rate", "EX Rate"), x.rate]] as [string, string][] : []), [tr("paid", "Paid"), cash({ currency: cur, amount: paid.paid })], [tr("balance", "Balance"), cash({ currency: cur, amount: paid.balance })]], `<div class="mb"><i style="width:${Math.max(0, Math.min(100, paid.pct))}%"></i></div>`) : "",
    show("t_grep") ? plain(tr("goods_report", "Goods report"), "#14743a", [[tr("goods_only", "Goods Name"), names], [tr("brand_size", "Brand / Size"), [...new Set(c.goods.map((g) => two(g.brand, g.size)).filter(Boolean))].join("; ")], [tr("quantity", "Quantity"), qty], [tr("gross_kg", "Gross Weight KG"), kg("gross")], [tr("net_kg", "Net Weight KG"), kg("net")]]) : "",
  ].filter(Boolean);
  // The sentence is one translation with places for the bill's own words, so every language keeps its own word order.
  const fill = (text: string, v: Record<string, string>) => esc(text).replace(/\{(\w+)\}/g, (m, k) => (k in v ? `<b>${b(v[k])}</b>` : m));
  const words = fill(sale ? tr("final_sale", "Sale of {qty} {goods} to {party}. Bill amount {amount}. Goods go from {from} to {to}.") : tr("final_buy", "Purchase of {qty} {goods} from {party}. Bill amount {amount}. Goods go from {from} to {to}."),
    { qty, goods: names, party: (sale ? c.dr : c.cr).name.replace(/\.$/, ""), amount: x.own && x.own.currency !== x.dr.currency ? `${cash(x.own)} = ${cash(x.dr)}${x.rate ? ` (${x.rate})` : ""}` : cash(x.dr), from, to });
  const entry = () => { const h = sect("entry", tr("written_entry", "Transferred: DR and CR")); return screen ? h.replace(/(<i class="tag"[^>]*>)(DR|CR)(<\/i>)/g, (_m, a, k, z) => `<button type="button" class="rb" data-rc="${k}">${a}${k}${z}<u>${esc(tr("receipt", "Receipt"))}</u></button>`) : h; };
  return `<div class="trp">${show("t_acc") ? `<div class="c3">${card(tr("purchase_account", "Purchase Account"), "#1d4ed8", "#e8f0fe", c.dr.name, c.dr.code, [...party(c.dr), [tr("amount_dr", "Amount (DR)"), cash(x.dr)]], "DR")}${card(tr("sales_account", "Sales Account"), "#14743a", "#e8f5ed", c.cr.name, c.cr.code, [...party(c.cr), [tr("amount_cr", "Amount (CR)"), cash(x.cr)]], "CR")}${card(tr("branch_bill", "Branch and bill"), "#1b2660", "#e9edfa", r.bookingNo, dateText(r.date, lang), [[tr("branch", "Branch"), r.branchName], [tr("country", "Country"), r.countryName], [tr("bill_type", "Bill Type"), kindName(c, tr)], [tr("serial", "Serial"), serials(c)], [tr("made_by", "Made by"), r.userName]])}</div>` : ""}
${show("t_goods") ? sect("goods") : ""}${third.length ? `<div class="c3">${third.join("")}</div>` : ""}
${show("t_final") ? `<section class="fr"><h3>${esc(tr("final_report", "Final contract report"))}</h3><p>${words}</p>${(c.notes ?? []).map(([k, v]) => `<p><b>${esc(k)}:</b> <bdi>${esc(v)}</bdi></p>`).join("")}</section>` : ""}
${posted && show("t_entry") ? entry() : ""}${c.loads.length && show("t_loads") ? sect("loads") : ""}${c.payments.length && show("t_pays") ? sect("payments") : ""}</div>`;
}

const page = (say: Say, title: string, landscape: boolean, css: string, body: string) => `<!DOCTYPE html><html lang="${say.lang}" dir="${say.lang === "en" ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:8mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif}${CHECK_CSS}${HEAD_CSS}${css}
</style></head><body>${body}</body></html>`;

/** Transfer paper: the page itself on A4. */
export function renderTransferPaper(c: BillCheck, say: Say, on: Shows, o: { landscape: boolean }): string {
  const { tr, lang } = say, title = transferTitle(c, say), state = isPosted(c) ? tr("transferred", "Transferred") : tr("not_transferred", "Not transferred");
  const lines = 30 + (c.goods.length + c.entries.length) * 2.6 + (c.loads.length + c.payments.length) * 3.4, size = Math.max(6.8, Math.min(8.8, 8.8 * ((o.landscape ? 56 : 74) / Math.max(o.landscape ? 56 : 74, lines))));
  return page(say, `${title} ${c.row.bookingNo}`, o.landscape, `${TRANSFER_CSS}
.jbc{padding:14px 16px;display:flex;flex-direction:column;gap:9px;font-size:${size.toFixed(2)}px;line-height:1.38}.jbc table.jbc-t{font-size:${size.toFixed(2)}px;line-height:1.34}.jbc .jbc-t :is(th,td){padding:.4em .42em}
.trp{gap:9px}.trp .c3{grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.jbc .cd{border-radius:6px;font-size:1.06em}.jbc .cd h2{font-size:1.12em;line-height:1.5;padding:2px 8px}.jbc .cd .hd{font-size:1.06em;padding:2px 8px}.jbc .cd .r{padding:1.5px 8px}.jbc .cd h2 i,.jbc h3 em{font-size:.92em}.jbc h3{font-size:1.25em;line-height:1.5}.jbc .fr{border-radius:6px;font-size:1.08em}.jbc :is(tr,.cd,.fr){break-inside:avoid}.jbc thead{display:table-header-group}`,
  `<div class="jbc" style="--h:${headOf(c)}">${letterhead(c, title, [fact(c.row.bookingNo, tr("no", "No.")), fact(dateText(c.row.date, lang)), fact(state)])}${transferSheet(c, say, on)}${on({ key: "t_sign" }) ? `<div class="sg">${[tr("prepared_by", "Prepared by"), tr("checked_by", "Checked by"), tr("approved_by", "Approved by")].map((v) => `<div>${esc(v)}</div>`).join("")}</div>` : ""}</div>`);
}

const RECEIPT_CSS = `
.rc{display:grid;gap:15px;padding:16px 18px;color:#0f1b33;font-size:12.5px;line-height:1.45}.rc .ph{padding-bottom:12px;border-bottom:4px solid var(--h)}.rc .ph strong{display:flex;align-items:center;justify-content:flex-end;gap:10px;font-size:23px;line-height:30px}.rc .ph strong i{padding:3px 12px;border-radius:7px;background:var(--h);color:#fff;font-style:normal}
.rc .warn{margin:0;padding:8px 13px;border-radius:7px;background:#fdeeb0;color:#6b4300;font-weight:600}.rc .r4{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--h);border-radius:7px;overflow:hidden}.rc .r4>div{min-width:0;padding:7px 12px;border-inline-end:1px solid #c3cedd}.rc .r4>div:last-child{border:0}.rc .r4 span,.rc .rwd span,.rc .r2b span{display:block;color:#45536b;font-size:11.5px}.rc b{font-weight:600;overflow-wrap:anywhere}
.rc .r2{display:grid;grid-template-columns:1.25fr 1fr;border:1px solid var(--h);border-radius:9px;overflow:hidden}.rc.cr .r2{grid-template-columns:1fr 1.25fr}.rc.cr .r2 .am{order:-1}.rc .r2 section{min-width:0;padding:14px 18px}.rc .r2 .am{background:var(--h);color:#fff}.rc h5{margin:0 0 4px;font-size:12px;font-weight:600;color:var(--h)}.rc .am h5{color:#fff}.rc h3{margin:0 0 3px;font-size:20px;line-height:1.35}.rc h2{margin:0;font-size:26px;line-height:1.4}.rc p{margin:0}
.rc .rwd{padding:10px 15px;border-inline-start:5px solid var(--h);background:var(--l)}.rc .rwd b{font-size:14px}.rc .r2b{display:grid;grid-template-columns:1fr 1fr;gap:14px}.rc .r2b section{padding:10px 15px;border:1px solid #c3cedd;border-radius:8px}.rc .r2b section>div{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-top:1px solid #e5eaf2}.rc .r2b b{text-align:end}.rc .sg{gap:34px;margin-top:60px}`;

/** One receipt for the account debited, one for the account credited. */
export function renderReceipt(c: BillCheck, side: "DR" | "CR", say: Say, on: Shows, o: { landscape: boolean }): string {
  const { tr, lang } = say, dr = side === "DR", r = c.row, a = dr ? c.dr : c.cr, other = dr ? c.cr : c.dr, x = moneyOf(c), money = dr ? x.dr : x.cr, back = dr ? x.cr : x.dr, posted = isPosted(c), show = (key: string) => on({ key });
  const b = (v: string) => `<bdi>${esc(v || DASH)}</bdi>`, cell = (k: string, v: string) => `<div><span>${esc(k)}</span><b>${b(v)}</b></div>`;
  const title = dr ? tr("debit_receipt", "Debit Receipt") : tr("credit_receipt", "Credit Receipt"), entry = c.entries.find((e) => e.type === side), units = sumQty(c.goods.map((g) => g.q));
  const net = units.some((q) => q.net === null) ? null : units.reduce((s, q) => s + q.net!, 0), roz = c.transfers.find((t) => t.key === "roznamcha")?.no ?? "";
  const signs = dr ? [tr("account_holder", "Account holder"), tr("accountant", "Accountant"), tr("approved_by", "Approved by")] : [tr("received_by", "Received by"), tr("accountant", "Accountant"), tr("approved_by", "Approved by")];
  const body = [
    letterhead(c, title, [fact(r.bookingNo, tr("no", "No."))]).replace('<strong class="report-title-text">', `<strong class="report-title-text"><i>${side}</i>`),
    posted ? "" : `<p class="warn">${esc(tr("receipt_wait", "Not transferred yet. This receipt becomes valid after the transfer."))}</p>`,
    show("r_no") ? `<div class="r4">${cell(tr("receipt_no", "Receipt No."), entry?.serial || `${r.bookingNo}-${side}`)}${cell(tr("date", "Date"), dateText(entry?.date || r.date, lang))}${cell(tr("bill_serial", "Bill No. / Serial"), [r.bookingNo, r.branchSerial].filter((v, i, l) => v && l.indexOf(v) === i).join(" / "))}${cell(tr("bill_type", "Bill Type"), kindName(c, tr))}</div>` : "",
    show("r_acc") ? `<div class="r2"><section><h5>${esc(dr ? tr("account_debited", "Account debited") : tr("account_credited", "Account credited"))}</h5><h3>${b(a.name)}</h3><p>${b(a.code)}</p><p>${b([a.country, a.currency].filter(Boolean).join(" / "))}</p></section><section class="am"><h5>${esc(dr ? tr("amount_dr", "Amount (DR)") : tr("amount_cr", "Amount (CR)"))}</h5><h2>${b(cash(money))}</h2><p>${x.own && x.own.currency !== money.currency ? b(`${cash(x.own)} ${x.rate}`) : esc(tr("final_of_bill", "Final amount of the bill"))}</p></section></div>` : "",
    show("r_words") ? `<div class="rwd"><span>${esc(tr("in_words", "Amount in words"))}</span><b>${b(documentAmountInWords(money.amount, money.currency, lang))}</b></div>` : "",
    show("r_other") ? `<div class="r2b"><section><h5>${esc(dr ? tr("credited_to", "Credited to") : tr("debited_to", "Debited to"))}</h5>${cell(tr("account_name", "Account Name"), other.name)}${cell(tr("account_no", "Account No."), other.code)}${cell(tr("amount", "Amount"), cash(back))}</section><section><h5>${esc(isSale(c) ? tr("sale_of", "Sale of") : tr("purchase_of", "Purchase of"))}</h5>${cell(tr("goods", "Goods"), [...new Set(c.goods.map((g) => g.name))].join(", "))}${cell(tr("quantity", "Quantity"), units.map((q) => `${nf(q.qty)} ${q.unit ? say.value(q.unit) : ""}`.trim()).join(" + "))}${cell(tr("net_kg", "Net Weight KG"), nf(net))}</section></div>` : "",
    show("r_state") ? `<div class="r4">${cell(tr("status", "Status"), posted ? tr("transferred", "Transferred") : tr("not_transferred", "Not transferred"))}${cell(tr("roznamcha", "Roznamcha"), roz || (posted ? "" : tr("not_posted", "Not posted")))}${cell(tr("made_by", "Made by"), r.userName)}${cell(tr("branch", "Branch"), r.branchName)}</div>` : "",
    show("r_sign") ? `<div class="sg">${signs.map((v) => `<div>${esc(v)}</div>`).join("")}</div>` : "",
  ];
  return page(say, `${title} ${r.bookingNo}`, o.landscape, RECEIPT_CSS, `<div class="rc ${side.toLowerCase()}" style="--h:${dr ? "#1d4ed8" : "#14743a"};--l:${dr ? "#e8f0fe" : "#e3f4ea"}">${body.join("")}</div>`);
}
