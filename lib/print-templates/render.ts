import type { PrintColumn, PrintDocument, PrintField, PrintLang, PrintOptions } from "./types";
import { columnsFor, documentTitle, findDocumentKind } from "./documents";
import { findDesign, isHexColour, textOn, tintOf } from "./designs";
import { labelGrid, sheetSize } from "./paper";
import { printWord } from "@/lib/i18n/print-documents";
import { documentQrSlot } from "@/lib/reports/document-link";
import { t } from "@/lib/i18n/ui";

export const RTL_PRINT_LANGS: readonly PrintLang[] = ["ur", "ar", "fa", "ps"];
const HTML_LANG: Record<PrintLang, string> = { en: "en", ur: "ur", ar: "ar", fa: "fa", ps: "ps" };

const esc = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Only a plain drawing made by our own generators is printed; anything with script, handlers or links out is dropped. */
export function safeSvg(svg: string | null | undefined): string {
  const s = (svg ?? "").trim();
  return /^<svg[\s>]/i.test(s) && /<\/svg>$/i.test(s) && !/<(script|foreignObject|iframe|image|use|a|style)\b|\son\w+\s*=|javascript:/i.test(s) ? s : "";
}

/** Pictures may come from this site, https, or an embedded bitmap. */
export function safeImageUrl(url: string | null | undefined): string {
  const s = (url ?? "").trim();
  return /^(https?:\/\/|\/(?!\/)|blob:)/i.test(s) || /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(s) ? s : "";
}

export function defaultOptions(kindId: string, lang: PrintLang = "en"): PrintOptions {
  const k = findDocumentKind(kindId);
  const small = k.family === "label" || k.family === "card" || k.family === "receipt";
  return {
    paper: k.paper, orientation: k.orientation, design: k.design ?? (small ? "ink-saver" : "classic"), accent: "", lang,
    marginMm: small ? 3 : k.paper === "a5" ? 9 : 12, textSize: 100, perSheet: k.id === "product-label" ? 8 : 1,
    showHeader: true, showLogo: true, showStamp: true, showQr: true, showSignatures: true, showPageNumbers: !small, showCutMarks: k.id === "product-label",
  };
}

function css(options: PrintOptions, size: { w: number; h: number; roll: boolean }, cell: { w: number; h: number }, family: string): string {
  const design = findDesign(options.design);
  const accent = isHexColour(options.accent) ? options.accent : design.accent;
  const small = family === "label" || family === "card";
  const pct = Math.min(130, Math.max(80, options.textSize || 100)) / 100;
  // text follows the paper: a label is read close up, a wall-size sheet from further away
  const pt = small
    ? Math.min(cell.w / 34, cell.h / (family === "card" ? 21 : 19)) * 2.8346
    : size.roll ? (size.w < 70 ? 7.5 : 8.5) : Math.min(12, Math.max(7, (Math.min(size.w, size.h) / 210) * 10));
  const page = isHexColour(options.pageColour) ? options.pageColour : design.page ?? "#fff";
  const margin = Math.min(Math.max(0, options.marginMm || 0), Math.min(cell.w, cell.h) / 4);
  const strip = design.head === "strip" && !small && !size.roll ? Math.min(6, size.w / 30) : 0;
  return `
@page{size:${size.w}mm ${size.h}mm;margin:0}
*{box-sizing:border-box}
html{--ac:${accent};--on:${textOn(accent)};--tint:${tintOf(accent)};--line:${tintOf(accent, 0.3)};--m:${margin}mm;--strip:${strip}mm}
body{margin:0;color:#111827;background:#fff;font-family:'Noto Sans',Arial,sans-serif;font-size:${(pt * pct).toFixed(2)}pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html[lang=ar] body,html[lang=fa] body,html[lang=ps] body{font-family:'Noto Naskh Arabic','Noto Sans Arabic',Tahoma,sans-serif;line-height:1.6}
html[lang=ur] body{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Tahoma,serif;line-height:2.05;font-size:${(pt * pct * 0.94).toFixed(2)}pt}
.n{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.sh{position:relative;width:${size.w}mm;height:${size.roll ? "auto" : `${size.h}mm`};overflow:hidden;background:${small || size.roll ? "#fff" : page};break-after:page;page-break-after:always}
.sh:last-child{break-after:auto;page-break-after:auto}
.in{position:absolute;inset:var(--m);inset-inline-start:calc(var(--m) + var(--strip));${options.showPageNumbers && !size.roll ? "bottom:calc(var(--m) + 5mm);" : ""}overflow:hidden}
.roll .in{position:static;margin:var(--m)}
.pg{position:absolute;bottom:calc(var(--m) * .55);inset-inline:calc(var(--m) + var(--strip)) var(--m);text-align:center;font-size:.82em;line-height:1.3;color:#4b5563}
.bl{margin-bottom:1.25em}.in>.bl:last-child{margin-bottom:0}
.hd{display:flex;justify-content:space-between;align-items:flex-start;gap:1.5em;padding-bottom:.9em}
.co{display:flex;gap:.9em;align-items:center}.co b{display:block;font-size:1.25em;line-height:1.35}.co>div>span{display:block;font-size:.9em}
.lg{height:4.6em;max-width:11em;object-fit:contain;flex:none}
.ti{margin:0;font-size:1.75em;line-height:1.3;font-weight:700}.no{text-align:end}.no div{font-size:.95em}
html[lang=ur] .ti,html[lang=ur] .co b{line-height:1.9}
.center .hd{flex-direction:column;align-items:center;text-align:center;gap:.6em}.center .co{flex-direction:column;gap:.4em}.center .no{text-align:center}
.band .in{overflow:visible}.band .hd{margin:calc(var(--m) * -1) calc(var(--m) * -1) 1.5em;padding:calc(var(--m) * .8) var(--m)}
.pts{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));grid-auto-flow:column;gap:1em}.pty{border:1px solid #d1d5db;padding:.65em .8em}.pty b,.lb{display:block;color:#4b5563;font-weight:600;font-size:.88em}.pty div:first-of-type{font-weight:700}
.fd{display:grid;grid-template-columns:repeat(auto-fill,minmax(13em,1fr));gap:.6em 1.2em}.fd>div>span:last-child{font-weight:600;overflow-wrap:anywhere}
.tb{width:100%;border-collapse:collapse}.tb th,.tb td{padding:.45em .55em;text-align:start;vertical-align:top;overflow-wrap:anywhere}.tb th{font-weight:700;line-height:1.35;overflow-wrap:normal}.tb th.c{white-space:nowrap}.tb thead{display:table-header-group}.tb tr{break-inside:avoid}
html[lang=ur] .tb th{line-height:1.8}
.tb tfoot td{font-weight:700;border-top:1.5px solid var(--ac)}.tb .e{text-align:end}.tb .c{text-align:center}
.end{display:flex;justify-content:space-between;gap:2em;align-items:flex-start}.end>div:first-child{flex:1}
.tot{border-collapse:collapse;min-width:17em}.tot td{padding:.35em .6em}.tot td:last-child{text-align:end}.tot .strong td{font-weight:700;font-size:1.12em;border-top:1.5px solid var(--ac)}
.p{margin:0 0 .9em;text-align:start}.sct{margin:0 0 .35em;font-size:1.05em;line-height:1.5;font-weight:700;break-after:avoid}.ol{margin:.3em 0 0;padding-inline-start:1.5em}
.sg{display:flex;justify-content:space-between;align-items:flex-end;gap:1.6em;padding-top:5.6em}.sg>div{flex:1;max-width:19em;border-top:1px solid #111827;padding-top:.3em;text-align:center;font-size:.92em;position:relative}
.stp{position:absolute;bottom:1.9em;inset-inline-start:50%;height:6em;max-width:9em;object-fit:contain;opacity:.85;transform:translateX(${RTL_PRINT_LANGS.includes(options.lang) ? "50%" : "-50%"})}
.qr svg{display:block;width:7em;height:7em}.bc svg{display:block;width:100%;height:6.6em}.cd .bc svg{height:3.2em}.bc span{display:block;text-align:center;font-size:.9em}
.wm{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;z-index:2}.wm span{font-size:${Math.min(size.w, size.h) / 7}mm;font-weight:700;color:#111827;opacity:.07;transform:rotate(-30deg);white-space:nowrap;line-height:1.2}
.amt{display:flex;justify-content:space-between;align-items:center;gap:1em;border:1.5px solid var(--ac);padding:.6em .9em}.amt strong{font-size:1.5em}
.ct{height:100%;border:.7mm solid var(--ac);outline:.25mm solid var(--ac);outline-offset:-2.2mm;padding:7%;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;text-align:center}.ct .ti{font-size:2.8em;color:var(--ac)}.ct .who{font-size:2em;font-weight:700;border-bottom:1px solid var(--ac);padding:0 1.2em}.ct .sg{width:60%}.ct .p{max-width:38em;text-align:center}.ct .sg{padding-top:3em;justify-content:center}
.gr{position:absolute;inset:0;display:grid}.ce{overflow:hidden;padding:var(--m);min-width:0;min-height:0}.cut .ce{border:.2mm dashed #6b7280}
.lbx{height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:.5em;line-height:1.25}html[lang=ur] .lbx{line-height:1.75}.lbx .top{display:flex;justify-content:space-between;gap:.6em;align-items:center}.lbx .top b{font-size:1.15em}.lbx .big{font-size:1.9em;font-weight:700;line-height:1.2;overflow-wrap:anywhere}html[lang=ur] .lbx .big{line-height:1.7}.lbx .lg{height:2.6em}.lbx .pty{padding:.4em .6em}.lbx .two{display:grid;grid-template-columns:1fr 1fr;gap:.25em .9em}
.cd{height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:.5em;line-height:1.25}html[lang=ur] .cd{line-height:1.75}.cd .top{display:flex;gap:.6em;align-items:center;border-bottom:.5mm solid var(--ac);padding-bottom:.5em}.cd .lg{height:3em}.cd .big{font-size:1.6em;font-weight:700}.cd .ph{width:9em;height:11em;border:1px solid #6b7280;margin:0 auto}
.roll .hd{flex-direction:column;align-items:center;text-align:center;gap:.3em;margin:0 0 .8em;padding:0 0 .6em}.roll .co{flex-direction:column;gap:.3em}.roll .no{text-align:center}.roll .ti{font-size:1.3em}.roll .tb th,.roll .tb td{padding:.25em .15em}.roll .end{flex-direction:column;gap:.6em}.roll .tot{width:100%;min-width:0}.roll .qr{display:grid;place-items:center}
@media screen{body{background:transparent}.sh{box-shadow:0 1px 6px rgba(0,0,0,.28);margin:0 auto 6mm}.sh:last-child{margin-bottom:0}}
${design.css}
${small || size.roll ? ".hd{background:none!important;color:#111827!important;border-inline:0}.hd .ti{color:#111827}.sh::before{display:none}" : ""}`;
}

const num = (value: unknown) => `<span class="n">${esc(value)}</span>`;
const isNumeric = (value: string) => /^[\s\d.,:%()+\-/A-Z]*\d[\s\d.,:%()+\-/A-Z]*$/.test(value);
/** Latin names inside Urdu or Arabic text (and the other way round) keep their own direction, so "L.L.C." does not turn over. */
const words = (value: unknown) => `<bdi>${esc(value)}</bdi>`;
const line = (s: string) => (isNumeric(s) ? num(s) : words(s));
/** A new line in a value stays a new line in its box. */
const val = (value: unknown) => String(value ?? "").split("\n").map(line).join("<br>");
const img = (cls: string, url: string | null | undefined, alt = "") => { const u = safeImageUrl(url); return u ? `<img class="${cls}" src="${esc(u)}" alt="${esc(alt)}">` : ""; };

function heading(doc: PrintDocument, title: string, o: PrintOptions): string {
  const w = (key: Parameters<typeof printWord>[0]) => printWord(key, o.lang);
  const c = doc.company;
  const contact = [c.phone, c.email, c.website].filter(Boolean).map((x) => num(x)).join(" &nbsp; ");
  const company = o.showHeader
    ? `<div class="co">${o.showLogo ? img("lg", c.logoUrl, c.name) : ""}<div><b>${words(c.name)}</b>${c.address ? `<span>${words(c.address)}</span>` : ""}${contact ? `<span>${contact}</span>` : ""}${c.taxNumber ? `<span>${c.taxLabel ? words(c.taxLabel) : w("tax_no")}: ${num(c.taxNumber)}</span>` : ""}</div></div>`
    : "";
  const meta = `${doc.number ? `<div>${w("number")} ${num(doc.number)}</div>` : ""}${doc.date ? `<div>${w("date")}: ${num(doc.date)}</div>` : ""}`;
  return `<header class="bl hd">${company}<div class="no"><h1 class="ti">${esc(title)}</h1>${meta}</div></header>`;
}

const partyBox = (p: { role: string; lines: string[] }) => `<div class="pty"><b>${esc(p.role)}</b>${p.lines.map((l) => `<div>${val(l)}</div>`).join("")}</div>`;

/** The top of a form with its own layout: the company, the title, and one box with the parties beside the numbers. */
function formTop(doc: PrintDocument, title: string, o: PrintOptions, top: "ruled" | "sheet" | "contract"): string {
  const w = (key: Parameters<typeof printWord>[0]) => printWord(key, o.lang);
  const c = doc.company;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // on the ruled form the seller's own box already says who we are
  const told = top === "ruled" && !!doc.parties?.some((p) => same(p.lines[0] ?? "", c.name ?? ""));
  const contact = [c.phone, c.email, c.website].filter(Boolean).map((x) => num(x)).join(" &nbsp; ");
  const company = o.showHeader && c.name && !told ? `<b>${words(c.name)}</b>${c.address ? `<span>${words(c.address)}</span>` : ""}${contact ? `<span>${contact}</span>` : ""}${c.taxNumber ? `<span>${c.taxLabel ? words(c.taxLabel) : w("tax_no")}: ${num(c.taxNumber)}</span>` : ""}` : "";
  const logo = o.showHeader && o.showLogo ? img("lg", c.logoUrl, c.name) : "";
  const h1 = `<h1 class="ti">${esc(title)}</h1>`;
  const cells = fieldCells([...(doc.number ? [{ label: w("number"), value: doc.number }] : []), ...(doc.date ? [{ label: w("date"), value: doc.date }] : []), ...(doc.fields ?? [])]);
  const left = `${top === "ruled" && company ? `<div class="co"><div>${company}</div></div>` : ""}${(doc.parties ?? []).map(partyBox).join("")}`;
  const grid = left || cells ? `<section class="bl fg"${left && cells ? "" : ' style="grid-template-columns:1fr"'}>${left ? `<div class="fl">${left}</div>` : ""}${cells ? `<div class="fr">${cells}</div>` : ""}</section>` : "";
  if (top === "ruled") return `<header class="bl fh">${logo}${h1}</header>${grid}`;
  if (top === "sheet") return `${company || logo ? `<header class="bl fh"><div class="co"><div>${company}</div></div>${logo}</header>` : ""}<div class="bl tbx">${h1}</div>${grid}`;
  return `${company || logo ? `<header class="bl fh">${logo}<div class="co"><div>${company}</div></div></header>` : ""}<div class="bl ttl">${h1}</div>${grid}`;
}

const parties = (doc: PrintDocument) => doc.parties?.length
  ? `<section class="bl pts">${doc.parties.map(partyBox).join("")}</section>` : "";

const fieldCells = (fields: PrintField[]) => fields.map((f) => `<div><span class="lb">${esc(f.label)}</span><span>${val(f.value)}</span></div>`).join("");
const fieldBlock = (fields?: PrintField[]) => fields?.length ? `<section class="bl fd">${fieldCells(fields)}</section>` : "";

/** The table's columns after the user's own choice: some left out, some added at the end. */
export function chosenColumns(columns: PrintColumn[], o: Pick<PrintOptions, "hideColumns" | "addColumns">): PrintColumn[] {
  const kept = columns.filter((c) => !o.hideColumns?.includes(c.key));
  return [...(kept.length ? kept : columns.slice(0, 1)), ...(columns.length ? o.addColumns ?? [] : []).map((label) => ({ key: `x:${label}`, label, width: 12 }))];
}

function table(columns: PrintColumn[], rows: Array<Record<string, string>>, foot?: Record<string, string>, fill = 0): string {
  if (!columns.length) return "";
  const sum = columns.reduce((s, c) => s + (c.width && c.width > 0 ? c.width : 12), 0);
  const cls = (c: PrintColumn) => (c.align === "end" ? ' class="e"' : c.align === "center" ? ' class="c"' : "");
  const head = columns.map((c) => `<th scope="col"${cls(c)} style="width:${(((c.width && c.width > 0 ? c.width : 12) / sum) * 100).toFixed(2)}%">${esc(c.label).replace(/\n/g, " / <br>")}</th>`).join("");
  const body = rows.map((r) => `<tr>${columns.map((c) => `<td${cls(c)}>${val(r[c.key])}</td>`).join("")}</tr>`).join("");
  return `<table class="bl tb"><thead><tr>${head}</tr></thead><tbody>${body}${fill > 0 ? `<tr class="fill" style="--fill:${fill}em" aria-hidden="true">${columns.map(() => "<td></td>").join("")}</tr>` : ""}</tbody>${foot ? `<tfoot><tr>${columns.map((c) => `<td${cls(c)}>${val(foot[c.key])}</td>`).join("")}</tr></tfoot>` : ""}</table>`;
}

const totals = (doc: PrintDocument) => doc.totals?.length
  ? `<table class="tot"><tbody>${doc.totals.map((t) => `<tr${t.strong ? ' class="strong"' : ""}><td>${esc(t.label)}</td><td>${val(t.value)}</td></tr>`).join("")}</tbody></table>` : "";

function signatures(doc: PrintDocument, o: PrintOptions): string {
  return `${doc.customerMessage ?? ""}${signLines(doc, o)}`;
}
function signLines(doc: PrintDocument, o: PrintOptions): string {
  if (!o.showSignatures || !doc.signatures?.length) return "";
  return `<section class="bl sg">${doc.signatures.map((s, i) => `<div>${i === 0 && o.showStamp ? img("stp", doc.company.stampUrl) : ""}${esc(s)}</div>`).join("")}</section>`;
}

// owner 31-Dec-2026: every full paper carries a code; without a ready one it leaves the slot that the print window fills with the
// paper's own public link (lib/reports/document-link.ts). Labels, cards and till rolls keep their own codes.
const qr = (doc: PrintDocument, o: PrintOptions) => {
  if (!o.showQr) return "";
  const s = safeSvg(doc.qrSvg);
  if (s) return `<div class="qr">${s}</div>`;
  const family = findDocumentKind(doc.kind).family;
  return family === "label" || family === "card" || family === "receipt" ? "" : `<div class="qr">${documentQrSlot(84)}<span style="display:block;text-align:center;font-size:.75em">${esc(t(o.lang as never, "dgti.scan" as never, "Scan to view"))}</span></div>`;
};
const barcode = (doc: PrintDocument) => { const s = safeSvg(doc.barcodeSvg); return s ? `<div class="bc">${s}<span>${num(doc.barcodeText ?? "")}</span></div>` : ""; };

type Grid = { cols: number; rows: number };

function labelCell(doc: PrintDocument, o: PrintOptions, family: "label" | "card", upright: boolean): string {
  const co = doc.company;
  const [first, ...rest] = doc.fields ?? [];
  const logo = o.showLogo ? img("lg", co.logoUrl, co.name) : "";
  const big = first ? `<div class="big">${val(first.value)}</div>` : "";
  if (family === "label") {
    const people = parties(doc).replace('class="bl pts"', 'class="pts" style="grid-auto-flow:row"');
    return `<div class="ce"><div class="lbx"><div class="top">${o.showHeader ? `<b>${words(co.name)}</b>` : "<span></span>"}${logo}</div>${people}${big}${rest.length ? `<div class="two">${fieldCells(rest)}</div>` : ""}${barcode(doc)}</div></div>`;
  }
  const contact = `<div>${[co.website, co.email].filter(Boolean).map((x) => num(x)).join(" &nbsp; ")}${co.address ? `<div>${words(co.address)}</div>` : ""}</div>`;
  return `<div class="ce"><div class="cd"><div class="top">${logo}<b>${words(co.name)}</b></div>${upright ? '<div class="ph"></div>' : ""}<div>${big}${rest.map((f) => `<div>${val(f.value)}</div>`).join("")}</div>${upright ? barcode(doc) : contact}</div></div>`;
}

/** One document fills the sheet with copies of itself; several documents are placed one after another. */
function labelSheet(docs: PrintDocument[], o: PrintOptions, family: "label" | "card", cell: { w: number; h: number }, grid: Grid, many: number): string {
  const cells = docs.length === 1 ? labelCell(docs[0], o, family, cell.h > cell.w).repeat(many) : docs.map((d) => labelCell(d, o, family, cell.h > cell.w)).join("");
  return `<div class="gr${o.showCutMarks ? " cut" : ""}" style="grid-template:repeat(${grid.rows},minmax(0,1fr))/repeat(${grid.cols},minmax(0,1fr))">${cells}</div>`;
}

/** Different labels (carton 1, carton 2, ...) over as many sheets as they need. */
export function renderLabelDocuments(docs: PrintDocument[], options: PrintOptions): string {
  if (!docs.length) return "";
  const html = renderPrintDocument(docs[0], options);
  const family = findDocumentKind(docs[0].kind).family;
  if (docs.length === 1 || (family !== "label" && family !== "card")) return html;
  const size = sheetSize(options);
  const many = Math.max(1, Math.min(100, Math.floor(options.perSheet) || 1));
  const grid = labelGrid(many, size);
  const cell = { w: size.w / grid.cols, h: size.h / grid.rows };
  const sheets: string[] = [];
  for (let i = 0; i < docs.length; i += many) {
    const part = docs.slice(i, i + many);
    sheets.push(`<div class="sh">${labelSheet(part.length === 1 ? [part[0]] : part, options, family, cell, grid, 1)}</div>`);
  }
  return html.replace(/<div class="sh">[\s\S]*<\/div><\/body>/, () => `${sheets.join("")}</body>`);
}

/** Everything between the top of the page and the signatures, in printing order. */
function blocks(doc: PrintDocument, title: string, columns: PrintColumn[], rows: Array<Record<string, string>>, o: PrintOptions): string {
  const w = (key: Parameters<typeof printWord>[0]) => printWord(key, o.lang);
  const bank = doc.bank?.length ? `<section class="bl"><b class="lb">${w("bank")}</b><div class="fd">${fieldCells(doc.bank)}</div></section>` : "";
  const terms = doc.terms?.length ? `<section class="bl"><b class="lb">${w("terms")}</b><ol class="ol">${doc.terms.map((t) => `<li>${esc(t)}</li>`).join("")}</ol></section>` : "";
  const inWords = doc.amountWords ? `<div><span class="lb">${w("in_words")}</span><strong>${words(doc.amountWords)}</strong></div>` : "";
  const amount = doc.amount ? `<section class="bl amt"><div>${inWords || `<span class="lb">${w("amount")}</span>`}</div><strong>${num(doc.amount)}</strong></section>` : "";
  const code = qr(doc, o);
  const end = !doc.amount && (doc.totals?.length || inWords || code) ? `<section class="bl end"><div>${inWords}${code}</div>${totals(doc)}</section>` : code ? `<section class="bl">${code}</section>` : "";
  const text = (doc.paragraphs ?? []).map((p) => `<p class="p">${esc(p)}</p>`).join("");
  const notes = doc.notes?.text ? `<section class="bl"><b class="lb">${esc(doc.notes.label)}</b><div style="white-space:pre-line">${words(doc.notes.text)}</div></section>` : "";
  const more = (doc.sections ?? []).map((s) => `<h2 class="sct">${esc(s.title)}</h2>${s.rows.length ? `${table(s.columns, s.rows, s.foot)}${s.note ? `<p class="p">${words(s.note)}</p>` : ""}` : `<p class="p">${words(s.empty ?? "—")}</p>`}`).join("");
  const own = findDesign(o.design).top;
  const top = own ? formTop(doc, title, o, own) : `${heading(doc, title, o)}${parties(doc)}${fieldBlock(doc.fields)}`;
  // a short list keeps its column lines down the sheet, as on a printed form
  const fill = own && !doc.sections?.length ? Math.max(0, 16 - rows.length * 3.4) : 0;
  return `${top}${text}${amount}${table(columns, rows, doc.foot, fill)}${end}${own === "contract" ? `${terms}${more}${bank}` : `${more}${bank}${terms}`}${notes}${signatures(doc, o)}${doc.closing ? `<p class="p" style="text-align:center;font-size:.9em;margin-top:1em">${words(doc.closing)}</p>` : ""}`;
}

/** Turns one finished document into a complete, self-contained HTML page for the chosen paper, direction and design. */
export function renderPrintDocument(doc: PrintDocument, options: PrintOptions): string {
  const k = findDocumentKind(doc.kind);
  const o = options;
  const w = (key: Parameters<typeof printWord>[0]) => printWord(key, o.lang);
  const size = sheetSize(o);
  const title = doc.title?.trim() || documentTitle(k, o.lang);
  const columns = chosenColumns(doc.columns ?? columnsFor(k, o.lang), o);
  const rows = doc.rows ?? [];
  const many = k.family === "label" || k.family === "card" ? Math.max(1, Math.min(100, Math.floor(o.perSheet) || 1)) : 1;
  const grid = labelGrid(many, size);
  const cell = many > 1 ? { w: size.w / grid.cols, h: size.h / grid.rows } : size;
  const co = doc.company;
  let inner = "";

  if (k.family === "label" || k.family === "card") {
    inner = labelSheet([doc], o, k.family, cell, grid, many);
  } else if (k.family === "certificate") {
    inner = `<div class="in"><div class="ct">${o.showLogo ? img("lg", co.logoUrl, co.name) : ""}${o.showHeader ? `<b>${words(co.name)}</b>` : ""}<h1 class="ti">${esc(title)}</h1>${doc.parties?.[0]?.lines[0] ? `<div class="who">${esc(doc.parties[0].lines[0])}</div>` : ""}${(doc.paragraphs ?? []).map((p) => `<p class="p">${esc(p)}</p>`).join("")}${doc.date ? `<div>${num(doc.date)}</div>` : ""}${signatures(doc, o)}</div></div>`;
  } else {
    inner = `<div class="in">${blocks(doc, title, columns, rows, o)}</div>`;
  }

  const design = findDesign(o.design);
  const rtl = RTL_PRINT_LANGS.includes(o.lang);
  const single = k.family === "label" || k.family === "card" || k.family === "certificate";
  const mark = o.watermark?.trim() ? `<div class="wm"><span>${esc(o.watermark.trim().slice(0, 40))}</span></div>` : "";
  const footer = o.showPageNumbers && !size.roll && !single ? `<div class="pg" data-text="${esc(w("page_of"))}"></div>` : "";
  return `<!doctype html><html lang="${HTML_LANG[o.lang]}" dir="${rtl ? "rtl" : "ltr"}" data-print-template="${esc(design.id)}"${size.roll ? ' data-roll="true"' : ""}${single ? ' data-single="true"' : ""}><head><meta charset="utf-8"><title>${esc([title, doc.number].filter(Boolean).join(" "))}</title>`
    + FONTS
    + `<style>${css(o, size, cell, k.family)}</style></head><body class="${rtl ? "rtl" : "ltr"} ${design.head}${size.roll ? " roll" : ""}"><div class="sh">${mark}${inner}${footer}</div></body></html>`;
}

const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700&family=Noto+Naskh+Arabic:wght@400;600;700&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap">';

/**
 * The same document as one running page, for the ERP's shared print preview, which cuts it into sheets itself. Opened on its
 * own (the public link behind the QR code) it reads as a normal page, on a phone too.
 */
export function renderFlowDocument(doc: PrintDocument, o: PrintOptions, extraCss = ""): string {
  const k = findDocumentKind(doc.kind);
  const size = sheetSize(o);
  const design = findDesign(o.design);
  const rtl = RTL_PRINT_LANGS.includes(o.lang);
  const title = doc.title?.trim() || documentTitle(k, o.lang);
  const flow = `
@page{size:${size.w}mm ${size.h}mm;margin:${o.marginMm}mm;/* ${o.orientation} */}
html{--m:0mm;--strip:0mm}
.bl{margin-bottom:.9em}.fd{gap:.35em 1.2em}.sg{padding-top:4.6em}
.tb td .n{white-space:nowrap}.end>div:first-child{flex:1 1 40%;min-width:0}.end>table.tot{width:auto!important;flex:0 1 auto;max-width:58%}
.band .hd{margin:0 0 1em;padding:1em 1.1em}
@media screen{html:not([data-erp-paginated]) body{background:${isHexColour(o.pageColour) ? o.pageColour : design.page ?? "#fff"};max-width:${size.w}mm;margin:0 auto;padding:${o.marginMm}mm}}
@media screen and (max-width:640px){html:not([data-erp-paginated]) body{padding:4mm}html:not([data-erp-paginated]) :is(.hd,.end){flex-direction:column}html:not([data-erp-paginated]) .fg{grid-template-columns:1fr}html:not([data-erp-paginated]) .fl{border-inline-end:0;border-bottom:1px solid var(--ed)}html:not([data-erp-paginated]) .pts{grid-auto-flow:row}html:not([data-erp-paginated]) .tb{display:block;overflow-x:auto}}`;
  return `<!doctype html><html lang="${HTML_LANG[o.lang]}" dir="${rtl ? "rtl" : "ltr"}" data-print-template="${esc(design.id)}" data-erp-paginate="true"><head><meta charset="utf-8">${doc.made ? `<meta name="erp-parts" content="${encodeURIComponent(JSON.stringify(doc.made))}">` : ""}<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc([title, doc.number].filter(Boolean).join(" "))}</title>`
    + `${FONTS}<style>${css(o, size, size, k.family)}${flow}${extraCss}</style></head><body class="${rtl ? "rtl" : "ltr"} ${design.head}">${blocks(doc, title, chosenColumns(doc.columns ?? columnsFor(k, o.lang), o), doc.rows ?? [], o)}</body></html>`;
}
