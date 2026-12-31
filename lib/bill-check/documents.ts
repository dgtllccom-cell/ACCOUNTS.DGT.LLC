/**
 * Papers of a bill (owner, 31 Dec 2026): Proforma Invoice, Contract, Contract and Packing List, Import / Export Invoice (Invoice for a
 * local bill), Packing List and the full Bill report. The four pages have their own set, and every paper its own settings.
 * Top: exporter, importer, notify party. Below the goods: loading and received country in one box, loading details, payment.
 */
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import type { BillCheck, Qty } from "./model";
import { esc, sectionHtml } from "./print-html";
import { dateText, DASH, headOf, isLocal, isSale, loadedOf, mf, nf, paidOf, payText, sectionsOf, type Say } from "./sections";
import { CHECK_CSS } from "./style";

export type DocId = "proforma" | "contract" | "contract_packing" | "import" | "export" | "invoice" | "packing" | "report";
export type DocConfig = { on: Record<string, boolean>; w: Record<string, number>; z: number; landscape: boolean };
export const freshConfig = (doc: DocId): DocConfig => ({ on: {}, w: {}, z: 1, landscape: doc === "report" });

export function documentsOf(c: BillCheck): DocId[] {
  return ({
    purchase_booking: ["proforma", "contract", "contract_packing", "import", "packing", "report"], sales_booking: ["proforma", "contract", "contract_packing", "export", "packing", "report"],
    local_purchase: ["invoice", "contract", "contract_packing", "packing", "report"], local_sales: ["invoice", "proforma", "contract", "contract_packing", "packing", "report"],
  } as const)[c.row.kind].slice();
}
export const documentName = (d: DocId, { tr }: Pick<Say, "tr">) => ({
  proforma: tr("d_proforma", "Proforma Invoice"), contract: tr("d_contract", "Contract"), contract_packing: tr("d_contract_packing", "Contract and Packing List"), import: tr("d_import", "Import Invoice"),
  export: tr("d_export", "Export Invoice"), invoice: tr("d_invoice", "Invoice"), packing: tr("d_packing", "Packing List"), report: tr("d_report", "Bill report"),
})[d];
/** The heading on the paper: a contract says whether it buys or sells. */
export function documentTitle(c: BillCheck, d: DocId, say: Pick<Say, "tr">): string {
  const { tr } = say, sale = isSale(c);
  if (d === "contract") return sale ? tr("d_sales_contract", "Sales Contract") : tr("d_purchase_contract", "Purchase Contract");
  if (d === "contract_packing") return sale ? tr("d_sales_contract_packing", "Sales Contract and Packing List") : tr("d_purchase_contract_packing", "Purchase Contract and Packing List");
  if (d === "invoice") return sale ? tr("d_local_sales_invoice", "Local Sales Invoice") : tr("d_local_purchase_invoice", "Local Purchase Invoice");
  return documentName(d, say);
}

export type Part = { key: string; label: string; off?: boolean; /** the user writes this text */ text?: "bill" | "paper" };
export type DocColumn = { key: string; label: string; w: number; num?: boolean; off?: boolean };
const contract = (d: DocId) => d === "contract" || d === "contract_packing";
export const hasPrices = (d: DocId) => d !== "packing";
export const hasPacking = (d: DocId) => d === "packing" || d === "contract_packing";

export function documentParts(c: BillCheck, d: DocId, { tr }: Pick<Say, "tr">): { top: Part[]; low: Part[] } {
  const local = isLocal(c);
  return {
    top: [
      { key: "seller", label: local ? tr("seller", "Seller") : tr("exporter", "Exporter") }, { key: "buyer", label: local ? tr("buyer", "Buyer") : tr("importer", "Importer") },
      { key: "notify", label: tr("notify", "Notify Party"), off: local, text: "bill" }, { key: "billto", label: tr("bill_address", "Bill Address"), off: true, text: "bill" }, { key: "shipto", label: tr("delivery_address", "Delivery Address"), off: true, text: "bill" },
    ],
    low: [
      { key: "route", label: local ? tr("from_to", "From and To") : tr("both_places", "Loading and Received Country / Port") }, { key: "load", label: tr("loading_details", "Loading details") }, { key: "loads", label: tr("all_loadings", "All loadings (table)"), off: true },
      { key: "payment", label: tr("payment", "Payment"), off: !hasPrices(d) }, { key: "payments", label: tr("payments_table", "Payments made (table)"), off: true }, { key: "bank", label: tr("bank_details", "Bank details"), off: true, text: "paper" },
      { key: "words", label: tr("in_words", "Amount in words"), off: !hasPrices(d) }, { key: "terms", label: contract(d) ? tr("contract_terms", "Contract terms") : tr("terms_notes", "Terms and notes"), off: !contract(d), text: "paper" }, { key: "sign", label: tr("signatures", "Signatures") },
    ],
  };
}
export function documentColumns(c: BillCheck, pack: boolean, { tr }: Pick<Say, "tr">): DocColumn[] {
  const local = isLocal(c), any = (f: (g: BillCheck["goods"][number]) => unknown) => c.goods.some((g) => Boolean(f(g)));
  const first: DocColumn[] = [
    { key: "no", label: tr("no", "No."), w: 4.6 }, { key: "goods", label: tr("goods_name", "Goods Name (Brand / Size)"), w: 18 }, { key: "hs", label: tr("hs", "HS Code"), w: 8 }, { key: "origin", label: tr("origin", "Origin"), w: 11 }, { key: "lot", label: tr("lot", "Lot Name"), w: 9, off: local || !any((g) => g.lot) },
    { key: "qty", label: tr("qty", "Qty (Unit)"), w: 9, num: true }, { key: "kg", label: tr("kg_unit", "KG per unit"), w: 8, num: true, off: !pack }, { key: "gross", label: tr("gross_kg", "Gross Weight KG"), w: 10, num: true }, { key: "net", label: tr("net_kg", "Net Weight KG"), w: 10, num: true },
  ];
  return [...first, ...(pack
    ? [{ key: "box", label: local ? tr("truck", "Truck #") : tr("container_seal", "Container No. / Seal"), w: 12 }, { key: "bl", label: tr("bl_vessel", "B/L No. / Vessel"), w: 10, off: local }]
    : [{ key: "price", label: tr("price", "Price"), w: 9, num: true }, { key: "amount", label: tr("amount", "Amount"), w: 15, num: true }, { key: "final", label: tr("final_amount", "Final Amount"), w: 14, num: true, off: true }])];
}
/** Settings keep the goods and the packing table apart: "g_price", "p_kg". */
export const columnKey = (pack: boolean, key: string) => `${pack ? "p" : "g"}_${key}`;
export const shows = (cfg: DocConfig, key: string, off?: boolean) => cfg.on[key] ?? !off;

const DOC_CSS = `
.dx{padding:0;display:flex;flex-direction:column;gap:9px;line-height:1.42}
.dx .mt{display:flex;flex-wrap:wrap;border:1px solid #8fa0b8;border-radius:4px}.dx .mt div{flex:1 1 22%;padding:4px 9px;border-inline-end:1px solid #b4c0d0}.dx .mt div:last-child{border-inline-end:0}.dx .mt span{display:block;color:#55637a;font-size:.92em}.dx .mt b{font-weight:600;color:#0f1b33}
.dx .pt{display:grid;gap:9px}.dx .st2{display:grid;gap:9px;align-content:start;min-width:0}.dx .bx{min-width:0;border:1px solid #8fa0b8;border-radius:4px;overflow:hidden;break-inside:avoid}.dx .bx h5{margin:0;padding:3px 9px;background:var(--h);color:#fff;font-size:1.02em;line-height:1.5;font-weight:700}
.dx .bx p{margin:0;padding:4px 9px 5px;white-space:pre-line;overflow-wrap:anywhere}.dx .bx p b{font-weight:700;font-size:1.06em;color:#0f1b33}.dx .kr{display:flex;justify-content:space-between;gap:10px;padding:2px 9px;border-top:1px solid #dfe6ef}.dx .kr span{color:#55637a}.dx .kr b{font-weight:600;text-align:end;color:#0f1b33}
.dx .rt{display:grid;grid-template-columns:1fr 1fr}.dx .rt>div{padding:4px 9px 6px}.dx .rt>div+div{border-inline-start:1px solid #b4c0d0}.dx .rt span{display:block;color:#55637a}.dx .rt b{display:block;font-weight:600;color:#0f1b33}
.dx .tot td{background:#eef2fb;font-weight:700}.dx .aw{padding:5px 9px;border:1px solid #8fa0b8;border-radius:4px}
.ph{display:flex;justify-content:space-between;gap:20px;padding-bottom:8px;border-bottom:3px solid var(--h)}.ph b{display:block;font-size:16px;line-height:22px;color:#0f1b33}.ph small{font-size:11.5px;color:#4a5568}.ph strong{font-size:20px;line-height:26px;color:var(--h);text-align:end}
.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:34px;text-align:center;color:#4a5568;break-inside:avoid}.sg div{border-top:1px solid #7d8798;padding-top:5px}`;

export type DocTexts = Record<string, string>;
/** One paper as a full HTML page. `load` limits it to one loading of the bill. */
export function renderDocument(c: BillCheck, d: DocId, say: Say, cfg: DocConfig, texts: DocTexts, load?: number): string {
  const { tr, lang } = say, sale = isSale(c), local = isLocal(c), head = headOf(c), r = c.row, cur = r.bill.currency, title = documentTitle(c, d, say), parts = documentParts(c, d, say);
  const one = load === undefined ? undefined : c.loads[load], ld = one ?? (c.loads.length === 1 ? c.loads[0] : undefined), on = (p: Part) => shows(cfg, p.key, p.off), low = (k: string) => on(parts.low.find((p) => p.key === k)!);
  const seller = c.cr, buyer = c.dr, b = (v: string | null | undefined) => `<bdi>${esc(v || DASH)}</bdi>`;
  // The side that is our own branch is written with the company's name, its account below it.
  const who = (p: typeof seller, own: boolean) => { const name = (own ? c.company || p.company : p.company) || p.name; return `<b>${b(name)}</b>${[name === p.name ? "" : p.name, p.code, p.address, p.country, p.taxNo && `${tr("tax_no", "Reg. / Tax No.")} ${p.taxNo}`, p.contact].filter(Boolean).map((x) => `\n${b(x as string)}`).join("")}`; };
  const written = (k: string) => texts[k] ?? (k === "notify" ? c.notify : k === "billto" ? "" : "");
  const top = parts.top.filter(on);
  const topHtml = top.map((p) => `<div class="bx"><h5>${esc(p.label)}</h5><p>${p.key === "seller" ? who(seller, sale) : p.key === "buyer" ? who(buyer, !sale) : b(written(p.key))}</p></div>`).join("");

  // One loading carries its own quantity; its share of the amount is counted from the goods line it belongs to.
  const goods = one ? c.goods.filter((g) => c.goods.length === 1 || g.name.toLowerCase() === one.goods.toLowerCase()).slice(0, 1) : c.goods;
  const lines = goods.map((g) => { const q: Qty = one ? { ...one.q, unit: one.q.unit || g.q.unit } : g.q, share = one ? (g.q.qty && q.qty !== null ? q.qty / g.q.qty : null) : 1, part = (v: number | null) => (v === null || share === null ? null : Math.round(v * share * 100) / 100); return { g, q, amount: part(g.amount), final: g.final ? { currency: g.final.currency, amount: part(g.final.amount) } : null }; });
  const same = <T,>(v: T[]) => new Set(v).size <= 1, add = (v: (number | null)[]) => (v.some((x) => x === null) ? null : Math.round(v.reduce<number>((a, x) => a + x!, 0) * 1000) / 1000);
  const cash = (cr: string, v: number | null) => (v === null ? DASH : `${cr} ${mf(v)}`), docCur = lines[0]?.g.currency || cur, amount = same(lines.map((l) => l.g.currency)) ? add(lines.map((l) => l.amount)) : null, unit = (u: string) => (u ? say.value(u) : "");
  const table = (pack: boolean) => {
    const cols = documentColumns(c, pack, say).filter((x) => shows(cfg, columnKey(pack, x.key), x.off));
    if (!cols.length) return "";
    const w = cols.map((x) => x.w * [0.6, 1, 1.5, 2][(cfg.w[columnKey(pack, x.key)] ?? 0) + 1]), sum = w.reduce((a, x) => a + x, 0), two = (a: string, z: string) => `<span class="l"><b>${b(a)}</b></span>${z ? `<span class="l">${b(z)}</span>` : ""}`;
    const row = (l: (typeof lines)[number], i: number): Record<string, string> => ({
      no: String(i + 1), goods: two(l.g.name, [l.g.brand, l.g.size].filter(Boolean).join(", ")), hs: b(l.g.hs), origin: b(l.g.origin), lot: b(l.g.lot), qty: two(nf(l.q.qty), unit(l.q.unit)), kg: l.q.qty && l.q.net !== null ? nf(Math.round((l.q.net / l.q.qty) * 100) / 100) : DASH, gross: nf(l.q.gross), net: nf(l.q.net),
      box: ld ? (local ? b(ld.truck) : two(ld.container, ld.seal)) : c.loads.length > 1 ? esc(`${c.loads.length} ${tr("loadings", "Loadings")}`) : DASH, bl: ld ? two(ld.bl, ld.vessel) : DASH, price: l.g.price === null ? DASH : two(`${l.g.currency} ${nf(l.g.price)}`, l.g.perUnit ? tr("per_unit", "per unit") : tr("per_kg", "per KG")), amount: `<b>${esc(cash(l.g.currency, l.amount))}</b>`, final: esc(l.final ? cash(l.final.currency, l.final.amount) : cash(l.g.currency, l.amount)),
    });
    const finals = lines.map((l) => l.final ?? { currency: l.g.currency, amount: l.amount });
    const total: Record<string, string> = { goods: esc(tr("total", "Total")), qty: same(lines.map((l) => l.q.unit.toLowerCase())) ? two(nf(add(lines.map((l) => l.q.qty))), unit(lines[0]?.q.unit ?? "")) : "", gross: nf(add(lines.map((l) => l.q.gross))), net: nf(add(lines.map((l) => l.q.net))), amount: amount === null ? "" : esc(cash(docCur, amount)), final: same(finals.map((f) => f.currency)) ? esc(cash(finals[0]?.currency ?? "", add(finals.map((f) => f.amount)))) : "" };
    const td = (x: DocColumn, v: string) => `<td${x.num ? ' class="num"' : ""}>${v}</td>`;
    return `<div class="jbc-box"><table class="jbc-t"><thead><tr>${cols.map((x, i) => `<th${x.num ? ' class="num"' : ""} style="width:${((w[i] * 100) / sum).toFixed(2)}%">${esc(x.label)}</th>`).join("")}</tr></thead><tbody>${lines.map((l, i) => { const v = row(l, i); return `<tr>${cols.map((x) => td(x, v[x.key])).join("")}</tr>`; }).join("")}<tr class="tot">${cols.map((x) => td(x, total[x.key] ?? "")).join("")}</tr></tbody></table></div>`;
  };
  const box = (t: string, inner: string) => `<div class="bx"><h5>${esc(t)}</h5>${inner}</div>`, facts = (rows: [string, string][]) => rows.map(([k, v]) => `<div class="kr"><span>${esc(k)}</span><b>${b(v)}</b></div>`).join(""), label = (k: string) => parts.low.find((p) => p.key === k)!.label;
  const R = r.route, end = (t: string, a: string, z: string, date: string) => `<div><span>${esc(t)}</span><b>${b(a)}</b>${z ? b(z) : ""}${date ? `<span>${esc(date)}</span>` : ""}</div>`;
  const route = box(label("route"), `<div class="rt">${local
    ? end(tr("from", "From"), ld?.from || seller.name, "", ld ? dateText(ld.date, lang) : "") + end(tr("to", "To"), ld?.to || buyer.name, "", ld?.received ? dateText(ld.received, lang) : "")
    : end(tr("loading_place", "Loading Country / Port"), ld?.from || R?.fromCountry || "", (ld?.from ? ld.fromSub : R?.fromPort) || "", dateText(ld?.date || R?.fromDate || "", lang)) + end(tr("received_place", "Received Country / Port"), ld?.to || R?.toCountry || "", (ld?.to ? ld.toSub : R?.toPort) || "", dateText(ld?.received || R?.toDate || "", lang))}</div>`);
  const sum = (q: Qty[]) => q.map((x) => `${nf(x.qty)} ${unit(x.unit)}`.trim()).join(" + ") || DASH, done = loadedOf(c);
  const loadBox = box(label("load"), facts([
    [tr("loading_no", "Loading No. / Date"), ld ? [ld.no, dateText(ld.date, lang)].filter(Boolean).join(" / ") : c.loads.length ? `${c.loads.length} ${tr("loadings", "Loadings")}` : ""],
    ...(local ? [[tr("truck", "Truck #"), ld?.truck ?? ""], [tr("driver_mode", "Driver / Phone"), [ld?.driver, ld?.phone].filter(Boolean).join(" / ")]] as [string, string][]
      : [[tr("container_seal", "Container No. / Seal"), [ld?.container, ld?.seal].filter(Boolean).join(" / ")], [tr("bl_vessel", "B/L No. / Vessel"), [ld?.bl, ld?.vessel].filter(Boolean).join(" / ")], [tr("mode", "Transport Mode"), say.value(ld?.mode || r.transport?.mode || "")]] as [string, string][]),
    [one ? tr("this_loading", "This loading") : tr("loaded", "Loaded"), one ? sum([one.q]) : sum(done.loaded)], [tr("left_to_load", "Remaining to load"), sum(done.left)],
  ]));
  const m = paidOf(c), pay = box(label("payment"), facts([[tr("bill_total", "Bill total"), cash(cur, r.bill.total)], [tr("paid", "Paid"), cash(cur, m.paid)], [tr("balance", "Balance"), cash(cur, m.balance)], [tr("status", "Status"), payText(c, tr)]]));
  const left = [low("route") ? route : "", low("payment") ? pay : ""].filter(Boolean), right = [low("load") ? loadBox : "", low("bank") ? box(label("bank"), `<p>${b(texts.bank)}</p>`) : ""].filter(Boolean), sides = [left, right].filter((x) => x.length);
  const sections = sectionsOf({ ...c, sales: null, soldTotal: null }, say), sect = (id: string) => sectionHtml(sections.find((s) => s.id === id)!, (_s, col) => Boolean(col.off));
  const words = amount === null ? "" : documentAmountInWords(amount, docCur, lang);
  const signs = local ? [tr("seller", "Seller"), tr("received_by", "Received by"), tr("buyer", "Buyer")] : [tr("exporter", "Exporter"), tr("checked_by", "Checked by"), tr("importer", "Importer")];
  const size = 11 * cfg.z;
  const body = `<div class="ph letterhead"><div><b class="brand-name">${b(c.company || r.branchName)}</b><small>${b([r.mainBranchName, r.branchName].filter(Boolean).join(" / "))}</small></div><strong class="report-title-text">${esc(title)}${one ? `<small style="display:block">${esc(`${tr("loading_n", "Loading")} ${load! + 1}`)}</small>` : ""}</strong></div>
<div class="mt"><div><span>${esc(tr("number", "Number"))}</span><b>${b(r.bookingNo)}</b></div><div><span>${esc(tr("date", "Date"))}</span><b>${esc(dateText(one?.date || r.date, lang))}</b></div><div><span>${esc(tr("currency", "Currency"))}</span><b>${esc(docCur)}</b></div>${r.branchSerial ? `<div><span>${esc(tr("serial", "Serial"))}</span><b>${b(r.branchSerial)}</b></div>` : ""}</div>
${top.length ? `<div class="pt" style="grid-template-columns:repeat(${top.length === 4 ? 2 : Math.min(3, top.length)},minmax(0,1fr))">${topHtml}</div>` : ""}
${hasPrices(d) ? table(false) : ""}${low("words") && hasPrices(d) && words ? `<div class="aw"><span style="color:#55637a">${esc(tr("in_words", "Amount in words"))}: </span><b>${b(words)}</b></div>` : ""}
${d === "contract_packing" ? `<h3>${esc(tr("d_packing", "Packing List"))}</h3>` : ""}${hasPacking(d) ? table(true) : ""}
${sides.length ? `<div class="pt" style="grid-template-columns:repeat(${sides.length},minmax(0,1fr))">${sides.map((x) => `<div class="st2">${x.join("")}</div>`).join("")}</div>` : ""}
${low("loads") ? sect("loads") : ""}${low("payments") ? sect("payments") : ""}${low("terms") ? box(label("terms"), `<p>${b(texts.terms)}</p>`) : ""}
${low("sign") ? `<div class="sg">${signs.map((x) => `<div>${esc(x)}</div>`).join("")}</div>` : ""}`;
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(r.bookingNo)}</title><style>
@page{size:A4 ${cfg.landscape ? "landscape" : "portrait"};margin:8mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif}${CHECK_CSS}
.jbc{padding:14px 16px;font-size:${size.toFixed(1)}px}.jbc table.jbc-t{font-size:1em;line-height:1.4}.jbc h3{font-size:1.2em}.jbc tr{break-inside:avoid}.jbc thead{display:table-header-group}${DOC_CSS}
</style></head><body><div class="jbc dx" style="--h:${head};padding:14px 16px">${body}</div></body></html>`;
}

