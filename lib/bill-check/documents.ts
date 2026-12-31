/**
 * Papers of a bill (owner, 31 Dec 2026): Proforma Invoice, Contract, Contract and Packing List, Import / Export Invoice (Invoice for a
 * local bill), Packing List and the full Bill report. The four pages have their own set, and every paper its own settings.
 * Top: exporter, importer, notify party. Below the goods three cards: Loading and Receiving, Payment, Goods total (no Total row under
 * the goods table). The transfer window adds the transfer paper and a DR and a CR receipt (lib/bill-check/transfer.ts). Every invoice
 * can be drawn in the new design or in one of the ERP's own print templates (lib/print-templates/designs.ts).
 */
import { PRINT_DESIGNS, tintOf } from "@/lib/print-templates/designs";
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import { sumQty, type BillCheck, type Qty } from "./model";
import { esc, sectionHtml } from "./print-html";
import { dateText, DASH, headOf, isLocal, isSale, loadedOf, mf, nf, paidOf, payText, sectionsOf, type Say } from "./sections";
import { proformaColumns, proformaParts, renderProforma, type ProformaData } from "@/lib/reports/proforma-paper";
import type { TransferDocId } from "./transfer";
import { CHECK_CSS } from "./style";

export type DocId = "proforma" | "contract" | "contract_packing" | "import" | "export" | "invoice" | "packing" | "report" | TransferDocId;
export type DocConfig = { on: Record<string, boolean>; w: Record<string, number>; z: number; landscape: boolean; /** a print template of the ERP; empty = the new design */ tpl?: string };
export const freshConfig = (doc: DocId): DocConfig => ({ on: {}, w: {}, z: 1, landscape: doc === "report" });

export const isPaper = (d: DocId) => !["report", "transfer", "receipt_dr", "receipt_cr"].includes(d);
export function documentsOf(c: BillCheck, transfer = false): DocId[] {
  return [...(transfer ? ["transfer", "receipt_dr", "receipt_cr"] as const : []), ...({
    purchase_booking: ["proforma", "contract", "contract_packing", "import", "packing", "report"], sales_booking: ["proforma", "contract", "contract_packing", "export", "packing", "report"],
    local_purchase: ["invoice", "contract", "contract_packing", "packing", "report"], local_sales: ["invoice", "proforma", "contract", "contract_packing", "packing", "report"],
  } as const)[c.row.kind]];
}
export const documentName = (d: DocId, { tr }: Pick<Say, "tr">) => ({
  proforma: tr("d_proforma", "Proforma Invoice"), contract: tr("d_contract", "Contract"), contract_packing: tr("d_contract_packing", "Contract and Packing List"), import: tr("d_import", "Import Invoice"),
  export: tr("d_export", "Export Invoice"), invoice: tr("d_invoice", "Invoice"), packing: tr("d_packing", "Packing List"), report: tr("d_report", "Bill report"),
  transfer: tr("d_transfer", "Transfer paper"), receipt_dr: tr("d_receipt_dr", "DR Receipt"), receipt_cr: tr("d_receipt_cr", "CR Receipt"),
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
      { key: "route", label: local ? tr("from_to", "From and To") : tr("loading_receiving", "Loading and Receiving") }, { key: "load", label: local ? tr("load_facts_local", "Loading No., truck, driver") : tr("load_facts", "Loading No., container, B/L") }, { key: "gtot", label: tr("goods_total", "Goods total") }, { key: "loads", label: tr("all_loadings", "All loadings (table)"), off: true },
      { key: "payment", label: tr("payment", "Payment"), off: !hasPrices(d) }, { key: "payments", label: tr("payments_table", "Payments made (table)"), off: true }, { key: "bank", label: tr("bank_details", "Bank details"), off: true, text: "paper" },
      { key: "words", label: tr("in_words", "Amount in words"), off: !hasPrices(d) }, { key: "terms", label: contract(d) ? tr("contract_terms", "Contract terms") : tr("terms_notes", "Terms and notes"), off: !contract(d), text: "paper" }, { key: "sign", label: tr("signatures", "Signatures") },
    ],
  };
}
export function documentColumns(c: BillCheck, pack: boolean, { tr }: Pick<Say, "tr">): DocColumn[] {
  const local = isLocal(c), any = (f: (g: BillCheck["goods"][number]) => unknown) => c.goods.some((g) => Boolean(f(g)));
  const first: DocColumn[] = [
    { key: "no", label: tr("no", "No."), w: 4 }, { key: "goods", label: tr("c_goods", "Goods / Brand"), w: 17 }, { key: "hs", label: tr("hs", "HS Code"), w: 8.5 }, { key: "origin", label: tr("origin", "Origin"), w: 10.5 }, { key: "lot", label: tr("c_lot", "Lot"), w: 9, off: local || !any((g) => g.lot) },
    { key: "qty", label: tr("c_qty", "Qty"), w: 10, num: true }, { key: "kg", label: tr("c_kg", "KG/Unit"), w: 7.5, num: true, off: !pack }, { key: "gross", label: tr("c_gross", "G.W KG"), w: 8.5, num: true }, { key: "net", label: tr("c_net", "N.W KG"), w: 8.5, num: true },
  ];
  return [...first, ...(pack
    ? [{ key: "box", label: local ? tr("c_truck", "Truck") : tr("c_box", "Container / Seal"), w: 14 }, { key: "bl", label: tr("c_bl", "B/L / Vessel"), w: 11, off: local }]
    : [{ key: "price", label: c.goods.some((g) => g.perUnit) ? tr("price", "Price") : tr("c_price", "Price/KG"), w: 10.5, num: true }, { key: "amount", label: tr("amount", "Amount"), w: 13.5, num: true }, { key: "final", label: tr("c_final", "Final"), w: 12, num: true, off: true }])];
}
/** Settings keep the goods and the packing table apart: "g_price", "p_kg". */
export const columnKey = (pack: boolean, key: string) => `${pack ? "p" : "g"}_${key}`;
export const shows = (cfg: DocConfig, key: string, off?: boolean) => cfg.on[key] ?? !off;

/** The proforma has the owner's own form; an ERP template chosen in Settings draws it in that template instead. */
export const ownProforma = (d: DocId, cfg: DocConfig) => d === "proforma" && !cfg.tpl;
export const proformaSwitches = (lang: string): { columns: DocColumn[]; top: Part[]; low: Part[] } => {
  const p = proformaParts(lang), wrap = (x: { key: string; label: string }): Part => ({ key: `f_${x.key}`, label: x.label, ...(x.key === "bank" || x.key === "terms" ? { text: "paper" as const } : {}) });
  return { columns: proformaColumns(lang).map((c) => ({ ...c, key: `f_${c.key}` })), top: p.top.map(wrap), low: p.low.map(wrap) };
};
export function billProforma(c: BillCheck, say: Say, texts: DocTexts, load?: number): ProformaData {
  const sale = isSale(c), local = isLocal(c), one = load === undefined ? undefined : c.loads[load], ld = one ?? (c.loads.length === 1 ? c.loads[0] : undefined), other = sale ? c.dr : c.cr, R = c.row.route, br = c.brand;
  const goods = one ? c.goods.filter((g) => c.goods.length === 1 || g.name.toLowerCase() === one.goods.toLowerCase()).slice(0, 1) : c.goods;
  return {
    company: { name: c.company || c.row.branchName, logo: br?.logo || "/images/damaan-logo.png", address: br?.address ?? "", tel: br?.phone ?? "", web: "", email: br?.email ?? "", taxNo: (sale ? c.cr : c.dr).taxNo },
    title: documentTitle(c, "proforma", say), no: c.row.bookingNo, date: one?.date || c.row.date, refNo: ld?.no ?? "", refDate: ld?.date ?? "",
    trade: local ? null : { mode: say.value(ld?.mode || c.row.transport?.mode || ""), transport: ld?.vessel ?? "", side: sale ? "export" : "import", bl: ld?.bl ?? "", from: ld?.from || R?.fromCountry || "", to: ld?.to || R?.toCountry || "" },
    party: { name: other.company || other.name, address: other.address || other.country, phone: other.contact, taxNo: other.taxNo, place: ld?.to || R?.toCountry || other.country },
    lines: goods.map((g) => { const qty = one ? one.q.qty : g.q.qty, share = one ? (g.q.qty && qty !== null ? qty / g.q.qty : null) : 1; return { name: g.name, sub: [g.brand, g.size].filter(Boolean).join(", "), hs: g.hs, qty, unit: say.value(g.q.unit || ""), rate: g.price, taxable: g.amount === null || share === null ? null : Math.round(g.amount * share * 100) / 100, vat: null }; }),
    currency: goods[0]?.currency || c.row.bill.currency, taxWord: "VAT", taxIdWord: "TRN", bank: { text: texts.f_bank, name: "", branch: "", account: "", iban: "", swift: "" }, terms: (texts.f_terms ?? "").split(/\n+/).filter((x) => x.trim()), paymentTerms: "", dueDate: "",
  };
}

export const HEAD_CSS = `
.ph{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:9px;border-bottom:3px solid var(--h)}.ph .lgx{display:flex;align-items:center;gap:12px;min-width:0}.ph .lgx img{max-height:54px;max-width:120px}.ph .lgx b{display:block;font-size:16.5px;line-height:22px;color:#0f1b33}.ph small{display:block;font-size:11.5px;line-height:16px;color:#33425c}
.ph .dt1{text-align:end}.ph strong{display:block;font-size:20px;line-height:26px;color:var(--h)}.ph .dt1 p{display:flex;flex-wrap:wrap;justify-content:flex-end;margin:2px 0 0;color:#33425c;font-size:12px;line-height:17px}.ph .dt1 p span{padding:0 9px;border-inline-start:1.5px solid var(--h)}.ph .dt1 p span:first-child{border:0}.ph .dt1 p span:last-child{padding-inline-end:0}.ph .dt1 p b{font-weight:600}
.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:34px;text-align:center;color:#33425c;break-inside:avoid}.sg div{border-top:1px solid #7d8798;padding-top:5px}`;
const DOC_CSS = `
.dx{padding:0;display:flex;flex-direction:column;gap:11px;line-height:1.42}
.dx .pt{display:grid;gap:9px}.dx .bx{min-width:0;border:1px solid #8fa0b8;border-radius:4px;background:#fff;overflow:hidden;break-inside:avoid}.dx .bx h5{margin:0;padding:3px 9px;background:var(--h);color:#fff;font-size:1.02em;line-height:1.5;font-weight:700}
.dx .bx p{margin:0;padding:4px 9px 5px;white-space:pre-line;overflow-wrap:anywhere}.dx .bx p b{font-weight:700;font-size:1.06em;color:#0f1b33}.dx .kr{display:flex;justify-content:space-between;gap:10px;padding:2px 9px;border-top:1px solid #dfe6ef}.dx .kr span{color:#45536b}.dx .kr b{font-weight:600;text-align:end;color:#0f1b33;overflow-wrap:anywhere}.dx h5+.kr{border-top:0}
.dx .pl{padding:4px 9px;border-top:1px solid #dfe6ef}.dx h5+.pl{border-top:0}.dx .pl span{color:#45536b;font-size:.94em}.dx .pl b{display:block;font-weight:600;color:#0f1b33}.dx .pl em{display:block;min-height:1.4em;font-style:normal;color:#33425c}
.dx .aw{padding:5px 9px;border:1px solid #8fa0b8;border-radius:4px;background:#fff}.dx .gdt .jbc-t th{white-space:nowrap;padding:.55em .45em}.dx .gdt .jbc-t td{padding:.6em .45em}.dx .gdt .jbc-t td.num{white-space:nowrap}`;
/** The colours, lines and heading of the ERP's own print templates, laid over the paper. */
const TEMPLATE_CSS = `
.hd-center .ph{flex-direction:column;gap:7px;text-align:center}.hd-center .ph .dt1{text-align:center}.hd-center .ph .dt1 p{justify-content:center}
.hd-band .ph{margin:-14px -16px 2px;padding:16px;border:0;background:var(--band);color:#fff}.hd-band .ph :is(strong,small,p,.lgx b){color:#fff}.hd-band .ph .dt1 p span{border-color:rgba(255,255,255,.6)}
.hd-strip{border-inline-start:18px solid var(--h)}.hd-boxed .ph{padding:12px;border:1.5px solid var(--h)}
.t-classic .ph,.t-ruby .ph{border-bottom:4px double var(--h)}
:is(.t-classic,.t-minimal,.t-elegant,.t-ink-saver,.t-ruled) .jbc-t th{background:#fff;color:var(--h);border-bottom:1.5px solid var(--h);border-inline-end-color:#cbd3de}:is(.t-classic,.t-minimal,.t-elegant,.t-ink-saver,.t-ruled) .bx h5{background:#fff;color:var(--h);border-bottom:1px solid var(--h)}
:is(.t-boxed,.t-compact,.t-strip,.t-corporate) .jbc-t th{background:var(--tint);color:var(--h);border-bottom:1px solid var(--h);border-inline-end-color:#b4c0d0}:is(.t-boxed,.t-compact,.t-strip,.t-corporate) .bx h5{background:var(--tint);color:var(--h);border-bottom:1px solid var(--h)}
[dir=ltr] .t-elegant :is(strong,.lgx b){font-family:Georgia,'Times New Roman',serif}.t-black-gold .ph{background:#211d1a;border-bottom:5px solid #d9a441}.t-black-gold .ph strong{color:#e9bd68}.t-black-gold :is(.jbc-t th,.bx h5){background:#211d1a}
.dx.t-compact{gap:7px}.t-compact .gdt .jbc-t :is(td,th){padding:.3em .45em}.t-royal .ph{border-bottom:4px solid #fbbf24}.t-emerald .ph{border-bottom:4px solid #fcd34d}.t-sunrise .ph{border-bottom:4px solid #fde68a}.t-violet .ph{border-bottom:4px solid #f0abfc}
.t-sky :is(.bx,.jbc-box){border-color:#6b9bc3}.t-sky .bx{background:#eef6fd}.t-sky .ph .dt1{padding:9px 16px;border:1px solid #6b9bc3;background:#d3e7f8;text-align:center}
.t-navy-gold .ph{padding:16px 60px 14px;border-bottom:3px solid #c9a227;background:linear-gradient(135deg,#0d2c5a 0 40px,transparent 40px 45px,#c9a227 45px 51px,transparent 51px)}.t-navy-gold :is(.bx,.jbc-box){border-color:#d9b445}:is(.t-ruled,.t-ink-saver,.t-boxed) :is(.bx,.jbc-box){border-radius:0;border-color:#374151}`;
/** Templates to choose from, in the ERP's own order and with its own names (printdoc.d_*). */
export const TEMPLATES = PRINT_DESIGNS.map((d) => ({ id: d.id, nameKey: `printdoc.d_${d.id.replace(/-/g, "_")}` }));
const bandOf = (css: string) => css.match(/linear-gradient\(100deg,#[0-9a-f]+,#[0-9a-f]+\)/)?.[0];

/** Heading of every paper: logo and company at the start, the paper's name with its number, date and currency under it. */
export function letterhead(c: BillCheck, title: string, facts: string[]): string {
  const b = (v: string) => `<bdi>${esc(v)}</bdi>`, where = [c.row.mainBranchName, c.row.branchName].filter(Boolean).join(" / "), brand = c.brand;
  return `<div class="ph letterhead"><div class="lgx"><img src="${esc(brand?.logo || "/images/damaan-logo.png")}" alt=""><div><b class="brand-name">${b(c.company || c.row.branchName)}</b>${[where, brand?.address, [brand?.phone, brand?.email].filter(Boolean).join(" · ")].filter(Boolean).map((x) => `<small>${b(x!)}</small>`).join("")}</div></div><div class="dt1"><strong class="report-title-text">${esc(title)}</strong><p>${facts.join("")}</p></div></div>`;
}
export const fact = (v: string, label = "") => `<span>${label ? `${esc(label)} ` : ""}<b><bdi>${esc(v)}</bdi></b></span>`;

export type DocTexts = Record<string, string>;
/** One paper as a full HTML page. `load` limits it to one loading of the bill. */
export function renderDocument(c: BillCheck, d: DocId, say: Say, cfg: DocConfig, texts: DocTexts, load?: number): string {
  if (ownProforma(d, cfg)) return renderProforma(billProforma(c, say, texts, load), say.lang, { landscape: cfg.landscape, z: cfg.z, shows: (k) => shows(cfg, k.startsWith("f_") ? k : `f_${k}`), widen: (k) => [0.6, 1, 1.5, 2][(cfg.w[k] ?? 0) + 1] });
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
      box: ld ? (local ? b(ld.truck) : two(ld.container, ld.seal)) : c.loads.length > 1 ? esc(`${c.loads.length} ${tr("loadings", "Loadings")}`) : DASH, bl: ld ? two(ld.bl, ld.vessel) : DASH, price: l.g.price === null ? DASH : two(`${l.g.currency} ${nf(l.g.price)}`, l.g.perUnit ? tr("per_unit", "per unit") : ""), amount: `<b>${esc(cash(l.g.currency, l.amount))}</b>`, final: esc(l.final ? cash(l.final.currency, l.final.amount) : cash(l.g.currency, l.amount)),
    });
    const td = (x: DocColumn, v: string) => `<td${x.num ? ' class="num"' : ""}>${v}</td>`;
    return `<div class="jbc-box gdt"${cols.length > 9 ? ` style="font-size:${(1 - (cols.length - 9) * 0.035).toFixed(3)}em"` : ""}><table class="jbc-t"><thead><tr>${cols.map((x, i) => `<th${x.num ? ' class="num"' : ""} style="width:${((w[i] * 100) / sum).toFixed(2)}%">${esc(x.label)}</th>`).join("")}</tr></thead><tbody>${lines.map((l, i) => { const v = row(l, i); return `<tr>${cols.map((x) => td(x, v[x.key])).join("")}</tr>`; }).join("")}</tbody></table></div>`;
  };
  const box = (t: string, inner: string) => `<div class="bx"><h5>${esc(t)}</h5>${inner}</div>`, facts = (rows: [string, string][]) => rows.map(([k, v]) => `<div class="kr"><span>${esc(k)}</span><b>${b(v)}</b></div>`).join(""), label = (k: string) => parts.low.find((p) => p.key === k)!.label;
  const R = r.route, date = (v: string | undefined) => (v ? dateText(v, lang) : ""), place = (t: string, a: string, z: string, on1: string) => `<div class="pl"><span>${esc(t)}</span><b>${b(a)}</b><em>${b([z, on1].filter(Boolean).join(", ") || " ")}</em></div>`;
  const loadFacts: [string, string][] = !low("load") ? [] : [
    [tr("loading_number", "Loading No."), ld?.no || (c.loads.length ? `${c.loads.length} ${tr("loadings", "Loadings")}` : "")],
    ...(local ? [[tr("c_truck", "Truck"), ld?.truck ?? ""], [tr("driver_mode", "Driver / Phone"), [ld?.driver, ld?.phone].filter(Boolean).join(" / ")]] as [string, string][]
      : [[tr("c_box", "Container / Seal"), [ld?.container, ld?.seal].filter(Boolean).join(" / ")], [tr("c_bl", "B/L / Vessel"), [ld?.bl, ld?.vessel].filter(Boolean).join(" / ")], [tr("mode", "Transport Mode"), say.value(ld?.mode || r.transport?.mode || "")]] as [string, string][]),
  ];
  const route = box(label("route"), (local
    ? place(tr("from", "From"), ld?.from || seller.name, "", date(ld?.date)) + place(tr("to", "To"), ld?.to || buyer.name, "", date(ld?.received))
    : place(tr("loading_n", "Loading"), ld?.from || R?.fromCountry || "", (ld?.from ? ld.fromSub : R?.fromPort) || "", date(ld?.date || R?.fromDate)) + place(tr("receiving", "Receiving"), ld?.to || R?.toCountry || "", (ld?.to ? ld.toSub : R?.toPort) || "", date(ld?.received || R?.toDate))) + facts(loadFacts));
  const sum = (q: Qty[]) => q.map((x) => `${nf(x.qty)} ${unit(x.unit)}`.trim()).join(" + ") || DASH, done = loadedOf(c);
  const m = paidOf(c), rate = c.goods.find((g) => g.rate)?.rate ?? "", first = c.goods[0], own = c.goods.length > 0 && c.goods.every((g) => g.amount !== null && g.currency === first.currency) ? add(c.goods.map((g) => g.amount)) : null, finals = c.goods.length > 0 && c.goods.every((g) => g.final && g.final.currency === first.final?.currency) ? add(c.goods.map((g) => g.final!.amount)) : null;
  const pay = box(label("payment"), facts([
    [tr("bill_amount", "Bill amount"), own === null ? cash(cur, r.bill.total) : cash(first.currency, own)], ...(rate ? [[tr("ex_rate", "EX Rate"), rate]] as [string, string][] : []), ...(finals !== null ? [[tr("final_amount", "Final Amount"), cash(first.final!.currency, finals)]] as [string, string][] : []),
    [tr("paid", "Paid"), cash(cur, m.paid)], [tr("balance", "Balance"), cash(cur, m.balance)], [tr("status", "Status"), payText(c, tr)],
  ]));
  const units = sumQty(lines.map((l) => l.q)), kg = (v: number | null) => (v === null ? DASH : `${nf(v)} KG`);
  const totals = box(label("gtot"), facts([
    [tr("goods", "Goods"), [...new Set(goods.map((g) => g.name))].join(", ")], [tr("quantity", "Quantity"), sum(units)], [tr("gross_kg", "Gross Weight KG"), kg(add(lines.map((l) => l.q.gross)))], [tr("net_kg", "Net Weight KG"), kg(add(lines.map((l) => l.q.net)))],
    [one ? tr("this_loading", "This loading") : tr("loaded", "Loaded"), one ? sum([one.q]) : sum(done.loaded)], [tr("left_to_load", "Remaining to load"), sum(done.left)], ...(hasPrices(d) ? [[tr("amount", "Amount"), amount === null ? "" : cash(docCur, amount)]] as [string, string][] : []),
  ]));
  const cards = [low("route") || low("load") ? route : "", low("payment") ? pay : "", low("gtot") ? totals : ""].filter(Boolean);
  const sections = sectionsOf({ ...c, sales: null, soldTotal: null }, say), sect = (id: string) => sectionHtml(sections.find((s) => s.id === id)!, (_s, col) => Boolean(col.off));
  const words = amount === null ? "" : documentAmountInWords(amount, docCur, lang);
  const signs = local ? [tr("seller", "Seller"), tr("received_by", "Received by"), tr("buyer", "Buyer")] : [tr("exporter", "Exporter"), tr("checked_by", "Checked by"), tr("importer", "Importer")];
  const size = 11 * cfg.z, design = PRINT_DESIGNS.find((x) => x.id === cfg.tpl), look = design ? ` t-${design.id} hd-${design.head}` : "", tone = design?.accent ?? head;
  const body = `${letterhead(c, title, [fact(r.bookingNo, tr("no", "No.")), fact(dateText(one?.date || r.date, lang)), fact(docCur), ...(one ? [fact(String(load! + 1), tr("loading_n", "Loading"))] : [])])}
${top.length ? `<div class="pt" style="grid-template-columns:repeat(${top.length === 4 ? 2 : Math.min(3, top.length)},minmax(0,1fr))">${topHtml}</div>` : ""}
${hasPrices(d) ? table(false) : ""}${low("words") && hasPrices(d) && words ? `<div class="aw"><span style="color:#55637a">${esc(tr("in_words", "Amount in words"))}: </span><b>${b(words)}</b></div>` : ""}
${d === "contract_packing" ? `<h3>${esc(tr("d_packing", "Packing List"))}</h3>` : ""}${hasPacking(d) ? table(true) : ""}
${cards.length ? `<div class="pt" style="grid-template-columns:repeat(${cards.length},minmax(0,1fr))">${cards.join("")}</div>` : ""}${low("bank") ? box(label("bank"), `<p>${b(texts.bank)}</p>`) : ""}
${low("loads") ? sect("loads") : ""}${low("payments") ? sect("payments") : ""}${low("terms") ? box(label("terms"), `<p>${b(texts.terms)}</p>`) : ""}
${low("sign") ? `<div class="sg">${signs.map((x) => `<div>${esc(x)}</div>`).join("")}</div>` : ""}`;
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(r.bookingNo)}</title><style>
@page{size:A4 ${cfg.landscape ? "landscape" : "portrait"};margin:8mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{background:${design?.page ?? "#fff"}}body{margin:0;font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif}${CHECK_CSS}
.jbc{padding:14px 16px;font-size:${size.toFixed(1)}px}.jbc table.jbc-t{font-size:1em;line-height:1.4}.jbc h3{font-size:1.2em}.jbc tr{break-inside:avoid}.jbc thead{display:table-header-group}${HEAD_CSS}${DOC_CSS}${design ? TEMPLATE_CSS : ""}
</style></head><body><div class="jbc dx${look}" style="--h:${tone};--tint:${tintOf(tone, 0.1)};--band:${(design && bandOf(design.css)) ?? tone};padding:14px 16px">${body}</div></body></html>`;
}

