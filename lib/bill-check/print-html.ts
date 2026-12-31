/** A4 papers of Journal Bill Checking: the whole bill, or one goods line, loading or payment. Built from the same sections as the screen. */
import { cardsOf, DASH, headOf, isSale, nf, sectionsOf, stripOf, transfersOf, type Cell, type Column, type Row, type Say, type Section } from "./sections";
import type { BillCheck } from "./model";
import { CHECK_CSS } from "./style";

export const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const TAG = { DR: "#1d4ed8", CR: "#14743a" } as const;

export const cellHtml = (cell: Cell) => cell.map((l) => l.label ? `<span class="kv"><span>${esc(l.label)}</span><b dir="ltr">${esc(l.t)}</b></span>`
  : l.tone ? `<span class="pill ${l.tone}">${esc(l.t)}</span>`
  : `<span class="l${l.muted ? " mu" : ""}">${l.tag ? `<i class="tag" style="font-style:normal;background:${TAG[l.tag]}">${l.tag}</i>` : ""}${l.t ? l.bold ? `<b><bdi>${esc(l.t)}</bdi></b>` : `<bdi>${esc(l.t)}</bdi>` : ""}</span>`).join("");

export function tableHtml(head: string, columns: Column[], rows: Row[], empty: string, hidden: (c: Column) => boolean) {
  const on = columns.map((c, i) => ({ c, i })).filter(({ c }) => !hidden(c)), sum = on.reduce((s, { c }) => s + c.w, 0);
  return `<div class="jbc-box" style="--h:${head}"><table class="jbc-t"><thead><tr>${on.map(({ c }) => `<th${c.num ? ' class="num"' : ""} style="width:${((c.w * 100) / sum).toFixed(2)}%">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${
    rows.length ? rows.map((r) => `<tr>${on.map(({ c, i }) => `<td data-l="${esc(c.label)}"${c.num ? ' class="num"' : ""} style="${r.bg || c.bg ? `background:${r.bg || c.bg}` : ""}">${cellHtml(r.cells[i] ?? [])}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${on.length}" class="none">${esc(empty)}</td></tr>`}</tbody></table></div>`;
}
export const sectionHtml = (s: Section, hidden: (s: Section, c: Column) => boolean, rows = s.rows) =>
  `<section><h3>${esc(s.title)}${s.count === undefined ? "" : `<em>${s.count}</em>`}</h3>${tableHtml(s.head, s.columns, rows, s.empty, (c) => hidden(s, c))}</section>`;

export type PaperOptions = {
  orientation: "portrait" | "landscape"; printedAt: string;
  /** "goods:0", "loads:1", "payments:2": print that one entry with every column. */
  entry?: string;
  /** columns the user took out (or added) on the screen */
  hidden?: (sectionId: string, column: Column) => boolean;
  /** parts switched off in the print settings: "b_goods", "b_cards" … */
  off?: (key: string) => boolean;
};

export function renderBillCheckPrintHtml(c: BillCheck, say: Say, o: PaperOptions): string {
  const { tr, lang } = say, rtl = lang !== "en", sections = sectionsOf(c, say);
  const [secId, at] = (o.entry ?? "").split(":"), one = sections.find((s) => s.id === secId), row = one?.rows.find((r) => r.id === o.entry);
  const cards = cardsOf(c, say);
  const card = (x: (typeof cards)[number]) => `<div class="cd"><h2 style="background:${x.bg}">${x.tag ? `<i style="color:${x.bg}">${x.tag}</i>` : ""}${esc(x.title)}</h2><div class="hd" style="background:${x.soft}"><b><bdi>${esc(x.name || DASH)}</bdi></b><span><bdi>${esc(x.code)}</bdi></span></div>${x.rows.map(([k, v]) => `<div class="r"><span>${esc(k)}</span><b><bdi>${esc(v || DASH)}</bdi></b></div>`).join("")}</div>`;
  const names: Record<string, string> = { goods: tr("goods", "Goods"), loads: tr("loading_n", "Loading"), payments: tr("payment_n", "Payment") };
  const title = one && row ? `${names[secId]} ${Number(at) + 1}` : isSale(c) ? tr("sale_bill", "Sale bill") : tr("purchase_bill", "Purchase bill");
  let body: string, lines: number;
  if (one && row) {
    // One entry: every column of its table as label and value, then the bill it belongs to.
    const facts = one.columns.map((col, i) => ({ col, cell: row.cells[i] ?? [] })).filter(({ col }) => col.key !== "no");
    body = `<div class="jbc-cards two"><div class="cd"><h2 style="background:${one.head}">${esc(title)}</h2>${facts.map(({ col, cell }) => `<div class="r"><span>${esc(col.label)}</span><b>${cellHtml(cell)}</b></div>`).join("")}</div><div>${card(cards[0])}</div></div>`;
    lines = 30;
  } else {
    const strip = stripOf(c, tr);
    const stripHtml = `<div class="jbc-box" style="--h:#1b2660"><table class="jbc-t st"><thead><tr>${strip.map((s) => `<th class="num" style="width:14%;background:${s.bg}">${esc(s.label)}</th><th class="num" style="width:19.33%;background:${s.bg}">${esc(tr("gn", "G.W / N.W KG"))}</th>`).join("")}</tr></thead><tbody><tr>${strip.map((s) => `<td class="num" style="background:${s.soft};color:${s.ink}">${s.list.map((q) => `<span class="l"><span class="big">${nf(q.qty)}</span> ${esc(q.unit && say.value(q.unit))}</span>`).join("") || DASH}</td><td class="num" style="background:${s.soft};color:${s.ink}">${s.list.map((q) => `<span class="l big" dir="ltr">${nf(q.gross)} / ${nf(q.net)}</span>`).join("") || DASH}</td>`).join("")}</tr></tbody></table></div>`;
    const moved = transfersOf(c, say);
    const movedHtml = `<section><h3>${esc(tr("transferred_to", "Transferred to"))}</h3><div class="jbc-box" style="--h:${headOf(c)}"><table class="jbc-t"><thead><tr>${moved.map((m) => `<th>${esc(m.name)}</th>`).join("")}</tr></thead><tbody><tr>${moved.map((m) => `<td style="background:${m.done ? "#dcf5e6" : "#fdeeb0"}"><span class="l"><b>${esc(m.status)}</b></span><span class="l">${esc(m.no)}</span><span class="l">${esc(m.date)}</span></td>`).join("")}</tr></tbody></table></div></section>`;
    const hide = (s: Section, col: Column) => o.hidden?.(s.id, col) ?? Boolean(col.off);
    const on = (key: string) => !o.off?.(`b_${key}`), shown = sections.filter((s) => on(s.id));
    body = `${on("strip") ? stripHtml : ""}${on("cards") ? `<div class="jbc-cards">${cards.map(card).join("")}</div>` : ""}${shown.map((s) => sectionHtml(s, hide)).join("")}${on("moved") ? movedHtml : ""}`;
    lines = 26 + shown.reduce((n, s) => n + 3 + Math.max(1, s.rows.length) * 3.4, 0);
  }
  // Fit the paper: the text gets smaller as the bill gets longer, down to a readable limit; a longer bill goes to a second page.
  const room = o.orientation === "landscape" ? 62 : 74, size = Math.max(6.6, Math.min(o.orientation === "landscape" ? 9.6 : 8.4, (o.orientation === "landscape" ? 9.6 : 8.4) * (room / Math.max(room, lines))));
  return `<!DOCTYPE html><html lang="${lang}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(title)} ${esc(c.row.bookingNo)}</title><style>
@page{size:A4 ${o.orientation};margin:7mm}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;font-family:Inter,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif}
${CHECK_CSS}
.jbc{padding:10px 12px;display:flex;flex-direction:column;gap:7px;font-size:${size.toFixed(2)}px;line-height:1.35}
.jbc table.jbc-t{font-size:${size.toFixed(2)}px;line-height:1.32}.jbc .jbc-t th,.jbc .jbc-t td{padding:.38em .42em}
.jbc .jbc-cards{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.jbc .jbc-cards.two{grid-template-columns:repeat(2,minmax(0,1fr))}
.jbc .cd{border-radius:6px}.jbc .cd h2{font-size:1.12em;line-height:1.5;padding:2px 8px}.jbc .cd .hd{font-size:1.08em;padding:2px 8px}.jbc .cd .r{padding:1px 8px}.jbc .cd h2 i,.jbc h3 em{font-size:.92em}
.jbc h3{font-size:1.2em;line-height:1.5}.jbc .big{font-size:1.5em;line-height:1.3}.jbc section{break-inside:auto}.jbc tr,.jbc .cd{break-inside:avoid}.jbc thead{display:table-header-group}
.ph{display:flex;justify-content:space-between;gap:20px;padding-bottom:6px;border-bottom:3px solid ${one?.head ?? headOf(c)}}.ph b{display:block;font-size:15px;line-height:20px;color:#0f1b33}.ph small{font-size:10.5px;color:#4a5568}.ph strong{font-size:18px;line-height:22px;color:${one?.head ?? headOf(c)};text-align:end}
.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:22px;text-align:center;color:#4a5568;break-inside:avoid}.sg div{border-top:1px solid #7d8798;padding-top:4px}
</style></head><body><div class="jbc"><div class="ph letterhead"><div><b class="brand-name"><bdi>${esc(c.company || c.row.branchName)}</bdi></b><small><bdi>${esc([c.row.mainBranchName, c.row.branchName].filter(Boolean).join(" / "))}</bdi></small></div><strong class="report-title-text">${esc(title)}<small style="display:block"><bdi>${esc(c.row.bookingNo)}</bdi></small></strong></div>${body}${o.off?.("b_sign") ? "" : `<div class="sg"><div>${esc(tr("prepared_by", "Prepared by"))}</div><div>${esc(tr("checked_by", "Checked by"))}</div><div>${esc(tr("received_by", "Received by"))}</div></div>`}<small style="color:#64748b" dir="ltr">${esc(o.printedAt)}</small></div></body></html>`;
}
