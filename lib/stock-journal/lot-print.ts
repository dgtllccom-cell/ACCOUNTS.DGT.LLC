/**
 * Lot × Warehouse — the printable documents (owner 27-Dec-2026). PURE: builds HTML strings, no window access, safe in tests.
 *
 *   buildLotDocumentHtml()  the lot document (A4 portrait): company header, lot title block, meta grid, 3 summary boxes, where the lot is
 *                           now, how it came, how it was sold, IN − OUT = balance. The SAME HTML is shown full screen on the page (iframe)
 *                           and sent to the universal print preview (printStore) for Print / PDF, so screen, print and PDF match.
 *   buildLotTableHtml()     the lot × place table (A4 landscape) for the page's Print button.
 *
 * Print rules: fits A4 without changing scale or margins (fixed table layout, wrapping cells, compact condensed font, 0.5pt grid lines,
 * tight padding), table headers repeat on every page, rows never split, no screen chrome, dir="rtl" for UR / AR / FA / PS.
 * Every label comes through the caller's `t` (the central lib/i18n dictionary); business data (numbers, codes, names) is printed as is.
 */
import { fmtDay, type Lot, type Place } from "./lot-reports";
import { cellDetail, lotBills, lotRefs, type CellLine, type LotBill } from "./lot-cell-detail";

export type PrintT = (key: string, fallback: string) => string;

const EPS = 0.0001;
export const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const qty = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const kg = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const ltr = (v: unknown) => `<span dir="ltr">${esc(v)}</span>`;
const dash = (v: unknown) => (String(v ?? "").trim() ? esc(v) : "—");

const FONT = `"Arial Narrow","Roboto Condensed","Liberation Sans Narrow","Nimbus Sans Narrow",Roboto,Arial,"Noto Naskh Arabic","Noto Sans Arabic",Tahoma,sans-serif`;

/** Shared print CSS. `landscape` for the wide table, portrait for the lot document. */
export function lotPrintCss(landscape: boolean, dense = false, pageLabel = "Page"): string {
  const td = dense ? "7.5pt" : "8.5pt";
  return `@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:8mm 7mm 10mm 7mm;@bottom-center{content:"${pageLabel.replace(/"/g, "")} " counter(page) " / " counter(pages);font:7pt ${FONT};color:#64748b}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#0f172a}
body{font-family:${FONT};font-size:9pt;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{background:#fff;margin:0 auto}
@media screen{body{background:#cbd5e1;padding:14px}.pg{max-width:${landscape ? "297mm" : "210mm"};min-height:${landscape ? "210mm" : "297mm"};padding:9mm 8mm;box-shadow:0 6px 24px rgba(15,23,42,.25)}.tw{overflow-x:auto}.tw>table{min-width:${landscape ? "260mm" : "180mm"}}}
@media screen and (max-width:700px){body{padding:0}.pg{padding:4mm;min-height:0}}
html[data-erp-paginated] body{background:#fff;padding:0}html[data-erp-paginated] .pg{padding:0;max-width:none;min-height:0;box-shadow:none}html[data-erp-paginated] .tw{overflow:visible}html[data-erp-paginated] .tw>table{min-width:0}
@media print{.pg{padding:0;max-width:none}.noprint{display:none!important}}
.hd{display:flex;justify-content:space-between;align-items:flex-end;gap:8pt;border-bottom:1.2pt solid #1e3a8a;padding-bottom:3pt;margin-bottom:5pt}
.co{font-size:12pt;font-weight:800;color:#1e3a8a;letter-spacing:.2pt}
.dt{font-size:11pt;font-weight:800;text-align:end}
.sm{font-size:8pt;color:#475569}
.tb{margin:0 0 5pt}
.tb h1{margin:0;font-size:13pt;font-weight:800}
.tb .sub{font-size:9pt;color:#334155}
.mg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;border:.5pt solid #64748b;margin-bottom:6pt}
.mg>div{padding:2pt 4pt;border-inline-end:.5pt solid #64748b;min-width:0;overflow-wrap:anywhere}
.mg>div:last-child{border-inline-end:0}
.mg b{display:block;font-size:7.5pt;color:#64748b;text-transform:uppercase}
h2{font-size:10pt;margin:7pt 0 2pt;color:#1e3a8a;break-after:avoid}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{border:.5pt solid #64748b;padding:1.5pt 3pt;vertical-align:top;text-align:start;overflow-wrap:anywhere;font-size:${td}}
thead{display:table-header-group}
tr{break-inside:avoid}
th{background:#eef2ff;font-weight:700;color:#1e293b}
.n{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
th.n{white-space:normal}
.mono{font-size:${dense ? "7.2pt" : "8.2pt"};font-variant-numeric:tabular-nums;letter-spacing:-.1pt;font-weight:600;color:#3730a3}
.in{color:#047857;font-weight:700}.out{color:#b91c1c;font-weight:700}.way{color:#1d4ed8;font-weight:700}
.tot td{background:#f1f5f9;font-weight:800}
.sb td{width:33.33%;padding:3pt 5pt}
.sb b{display:block;font-size:13pt}
.sb small{display:block;font-size:8pt;color:#475569}
.ft{margin-top:6pt;border:.8pt solid #1e3a8a;padding:3pt 5pt;font-weight:800;font-size:9.5pt;break-inside:avoid}
.fx{margin-top:4pt;display:flex;justify-content:space-between;font-size:7pt;color:#64748b}
.blue{background:#eff6ff}
[title]{cursor:help}`;
}

function shell(o: { lang: string; dir: string; title: string; css: string; body: string }): string {
  return `<!doctype html><html lang="${esc(o.lang)}" dir="${o.dir === "rtl" ? "rtl" : "ltr"}" data-erp-paginate="true"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title><style>${o.css}</style></head><body><div class="pg">${o.body}</div></body></html>`;
}

function header(t: PrintT, title: string, printedAt: string, right?: string): string {
  return `<div class="hd"><div><div class="co">${esc(t("doc_company", "Damaan Business Group"))}</div><div class="sm">${esc(t("doc_erp", "DGT ERP · Stock"))}</div></div>`
    + `<div><div class="dt">${esc(title)}</div><div class="sm" style="text-align:end">${esc(t("doc_printed", "Printed"))}: ${ltr(printedAt)}${right ? ` · ${right}` : ""}</div></div></div>`;
}

/** On a wide screen the lot document is opened larger, so it is read without leaning in. Only for the screen view, never for the paper. */
export const LOT_SCREEN_ZOOM = "<style>@media screen and (min-width:1100px){.pg{zoom:1.3}}@media screen and (min-width:1500px){.pg{zoom:1.6}}@media screen and (min-width:1850px){.pg{zoom:1.8}}</style>";

/** The 4 serials + date of a bill, one per line (shown on hover). */
export function billSerialsTitle(t: PrintT, b: Pick<LotBill, "serials" | "date">): string {
  return [
    `${t("ser_global", "Global serial")}: ${b.serials.global || "—"}`,
    `${t("ser_country", "Country serial")}: ${b.serials.country || "—"}`,
    `${t("ser_branch", "Branch serial")}: ${b.serials.branch || "—"}`,
    `${t("ser_code", "Bill code")}: ${b.serials.code || "—"}`,
    `${t("col_date", "Date")}: ${fmtDay(b.date)}`,
  ].join("\n");
}

export type LotDocFocus = { kind: "lot" } | { kind: "sales" } | { kind: "place"; placeKey: string };

export type LotDocInput = {
  t: PrintT;
  lang: string;
  dir: "rtl" | "ltr";
  lot: Lot;
  focus: LotDocFocus;
  /** display name of a place in the viewer's language */
  placeName: (p: Place | null | undefined) => string;
  unit: string;
  printedAt: string;
  /** e.g. "Super Admin · All countries" */
  scope?: string;
};

function saleTypeText(t: PrintT, v: string): string {
  if (v === "local_sales") return t("sale_local", "Local sale");
  if (v === "export") return t("sale_export", "Export");
  if (v === "direct_sale") return t("sale_direct", "Direct sale");
  if (v === "warehouse") return t("warehouse", "Warehouse");
  return v || "—";
}

/** The lot document (A4 portrait). */
export function buildLotDocumentHtml(o: LotDocInput): string {
  const { t, lot } = o;
  const pn = (p: Place | null | undefined) => esc(o.placeName(p));
  const arrow = o.dir === "rtl" ? "←" : "→";
  const placeFocus = o.focus.kind === "place" ? o.focus.placeKey : null;
  const focusPlace = placeFocus ? lot.places.get(placeFocus)?.place ?? null : null;
  const came = placeFocus ? cellDetail(lot, { kind: "place", placeKey: placeFocus }) : cellDetail(lot, { kind: "in" });
  const sold = placeFocus ? came : cellDetail(lot, { kind: "sold" });
  const inLines = came.lines.filter((l) => l.inQty > EPS);
  const outLines = sold.lines.filter((l) => l.outQty > EPS);
  const inTotal = inLines.reduce((a, l) => a + l.inQty, 0);
  const outTotal = outLines.reduce((a, l) => a + l.outQty, 0);
  const bills = lotBills(lot);
  const billById = new Map(bills.map((b) => [b.sourceId, b]));
  const onWay = lot.where.transit;
  const suppliers = [...new Set(bills.map((b) => b.supplier).filter(Boolean))];
  // goods bought here have no bill of lading, container or port: such a column is there only when something is written in it
  const local = bills.length > 0 && bills.every((b) => b.sourceType === "local_purchase");
  const supplierOf = (l: CellLine) => (l.kind === "in" ? l.party : billById.get(l.sourceId)?.supplier ?? "");
  const show = { supplier: !local || inLines.some((l) => supplierOf(l)), bl: !local || inLines.some((l) => l.blNumber), box: !local || inLines.some((l) => l.containers.length), from: !local || inLines.some((l) => l.from) };
  const cols = (list: Array<[number, boolean?]>) => { const on = list.filter(([, x]) => x !== false).map(([w]) => w), sum = on.reduce((a, w) => a + w, 0); return on.map((w) => `<col style="width:${((w / sum) * 100).toFixed(2)}%">`).join(""); };
  const when = (on: boolean, html: string) => (on ? html : "");
  const typeText = (v: string) => (v === "local_purchase" ? t("local_purchase", "Local purchase") : t("purchase_booking", "Purchase booking"));
  const docText: Record<CellLine["doc"], string> = {
    loading: t("doc_loading", "Loading"), local_purchase: t("doc_local_purchase", "Local purchase"), receiving: t("doc_receiving", "Receiving & customs"),
    confirm: t("doc_confirm", "Confirm stock"), sale: t("doc_sale", "Sale"),
  };
  const billCell = (l: CellLine) => {
    const b = billById.get(l.sourceId);
    const tip = b ? ` title="${esc(billSerialsTitle(t, b))}"` : "";
    return `${esc(docText[l.doc])}<br><span class="mono"${tip} dir="ltr">${esc(l.billNumber)}</span>${b ? `<br><span class="sm">${esc(typeText(b.sourceType))}</span>` : ""}`;
  };
  const statusText = (l: CellLine) => l.status === "on_the_way" ? `<span class="way">${esc(t("st_on_way", "Not yet arrived"))}</span>`
    : l.status === "part" ? `<span class="way">${esc(t("st_part", "Part arrived · {n} on the way").replace("{n}", qty(l.pending)))}</span>`
      : `${esc(t("st_received", "Received · confirmed"))}${l.receivedDate ? `<br>${ltr(fmtDay(l.receivedDate))}` : ""}`;

  const title = `${t("doc_title", "Lot document")} · ${lotRefs(lot).join(" · ")}`;
  let body = header(t, t("doc_title", "Lot document"), o.printedAt, o.scope ? esc(o.scope) : "");
  body += `<div class="tb"><h1>${ltr(lotRefs(lot).join(" · "))} · ${dash(lot.goods)}</h1><div class="sub">${dash([lot.size, lot.brand, lot.origin].filter(Boolean).join(" · "))} · ${dash(o.unit)}${focusPlace ? ` · <b>${esc(t("p_focus", "Place"))}: ${pn(focusPlace)}</b>` : ""}</div></div>`;
  body += `<div class="mg">`
    + `<div><b>${esc(t("col_purchase_date", "Purchase no. · date"))}</b>${bills.map((b) => `<span title="${esc(billSerialsTitle(t, b))}">${ltr(fmtDay(b.date))} · <span class="mono" dir="ltr">${esc(b.billNumber)}</span></span>`).join("<br>") || "—"}</div>`
    + `<div><b>${esc(t("col_bill_type", "Bill type"))}</b>${[...new Set(bills.map((b) => typeText(b.sourceType)))].map(esc).join("<br>") || "—"}</div>`
    + (suppliers.length ? `<div><b>${esc(t("doc_supplier", "Supplier / seller"))}</b>${suppliers.map(esc).join("<br>")}</div>` : "")
    + `<div><b>${esc(t("doc_country_branch", "Country · branch"))}</b>${dash([lot.countryName, lot.branchName].filter(Boolean).join(" · "))}${lot.branchCode ? `<br>${ltr(lot.branchCode)}` : ""}</div>`
    + `</div>`;

  body += `<table class="sb"><tr>`
    + `<td><small>${esc(t("p_came", "Came in"))}</small><b class="in" dir="ltr">${qty(lot.inQty)}</b><small>${esc(t("p_came_sub", "received {a} · on the way {b}").replace("{a}", qty(lot.inQty - onWay)).replace("{b}", qty(onWay)))}</small></td>`
    + `<td><small>${esc(t("sold", "Sold"))}</small><b class="out" dir="ltr">${qty(lot.outQty)}</b><small>${cellDetail(lot, { kind: "sold" }).lines.length} ${esc(t("entries", "entries"))}</small></td>`
    + `<td><small>${esc(t("balance", "Balance"))}</small><b dir="ltr">${qty(lot.balance)}</b><small>${esc(t("p_bal_sub", "in hand {a} · not yet arrived {b}").replace("{a}", qty(lot.balance - onWay)).replace("{b}", qty(onWay)))}</small></td>`
    + `</tr></table>`;

  const where = [...lot.places.values()].filter((x) => x.qty > EPS);
  body += `<h2>${esc(t("p_where", "Where is this lot now"))}</h2><div class="tw"><table><colgroup><col style="width:46%"><col style="width:34%"><col style="width:20%"></colgroup><thead><tr><th>${esc(t("col_place", "Place"))}</th><th>${esc(t("col_status", "Status"))}</th><th class="n">${esc(t("col_quantity", "Quantity"))}</th></tr></thead><tbody>`
    + (where.length ? where.map(({ place, qty: q }) => `<tr${place.key === placeFocus ? ' class="blue"' : ""}><td>${pn(place)}</td><td>${place.kind === "transit" ? `<span class="way">${esc(t("st_on_way", "Not yet arrived"))}</span>` : esc(t("st_received", "Received · confirmed"))}</td><td class="n"><b dir="ltr">${qty(q)}</b></td></tr>`).join("")
      : `<tr><td colspan="3">${esc(t("empty", "No stock found."))}</td></tr>`)
    + `</tbody></table></div>`;

  let run = 0;
  body += `<h2>${esc(t("p_how_came", "How it came"))} (${inLines.length})</h2><div class="tw"><table><colgroup>`
    + cols([[3], [11], [12], [10, show.supplier], [10, show.bl], [10, show.box], [12], [7], [9], [10], [7]]) + `</colgroup><thead><tr>`
    + `<th>#</th><th>${esc(t("col_entry_date", "Entry no. · date"))}</th><th>${esc(t("col_source", "Source document"))}</th>${when(show.supplier, `<th>${esc(t("doc_supplier", "Supplier / seller"))}</th>`)}`
    + `${when(show.bl, `<th>${esc(t("col_bl", "B/L no."))}</th>`)}${when(show.box, `<th>${esc(t("doc_container_truck", "Container / truck"))}</th>`)}<th>${esc(show.from ? t("col_from_to", "From → to") : t("col_place", "Place"))}</th>`
    + `<th class="n">${esc(t("col_quantity", "Quantity"))}</th><th class="n">${esc(t("doc_gross_net", "Gross / net kg"))}</th><th>${esc(t("col_received_or_way", "Received date / on the way"))}</th><th class="n">${esc(t("running_total", "Running total"))}</th>`
    + `</tr></thead><tbody>`
    + (inLines.length ? inLines.map((l, i) => {
      run += l.inQty;
      return `<tr${l.status === "on_the_way" || l.status === "part" ? ' class="blue"' : ""}><td>${i + 1}</td><td><span class="mono" dir="ltr">${esc(l.entryNo)}</span><br>${ltr(fmtDay(l.date))}</td><td>${billCell(l)}</td>${when(show.supplier, `<td>${dash(supplierOf(l))}</td>`)}`
        + `${when(show.bl, `<td class="mono" dir="ltr">${dash(l.blNumber)}</td>`)}${when(show.box, `<td class="mono" dir="ltr">${l.containers.length ? l.containers.map(esc).join("<br>") : "—"}</td>`)}`
        + `<td>${show.from ? `${l.from ? pn(l.from) : "—"} ${arrow} ` : ""}${pn(l.to)}</td><td class="n in" dir="ltr">+${qty(l.inQty)}</td><td class="n" dir="ltr">${kg(l.gross)}<br>${kg(l.net)}</td><td>${statusText(l)}</td><td class="n" dir="ltr"><b>${qty(run)}</b></td></tr>`;
    }).join("") : `<tr><td colspan="${11 - Object.values({ a: show.supplier, b: show.bl, c: show.box }).filter((x) => !x).length}">${esc(t("empty", "No stock found."))}</td></tr>`)
    + `</tbody></table></div>`;

  let bal = inTotal;
  body += `<h2 id="sales">${esc(placeFocus ? t("p_how_out_place", "How it went out (moved on / sold)") : t("p_how_sold", "How it was sold"))} (${outLines.length})</h2><div class="tw"><table><colgroup>`
    + [3, 12, 13, 15, 9, 12, 8, 9, 10, 9].map((w) => `<col style="width:${w}%">`).join("") + `</colgroup><thead><tr>`
    + `<th>#</th><th>${esc(t("col_entry_date", "Entry no. · date"))}</th><th>${esc(t("col_source", "Source document"))}</th><th>${esc(t("col_customer_where", "Supplier / customer / where"))}</th>`
    + `<th>${esc(t("doc_sale_type", "Invoice type"))}</th><th>${esc(t("col_from_to", "From → to"))}</th><th class="n">${esc(t("col_quantity", "Quantity"))}</th>`
    + `<th class="n">${esc(t("doc_gross_net", "Gross / net kg"))}</th><th>${esc(t("doc_delivered", "Delivered"))}</th><th class="n">${esc(t("balance", "Balance"))}</th></tr></thead><tbody>`
    + (outLines.length ? outLines.map((l, i) => {
      bal -= l.outQty;
      const sale = l.kind === "sale";
      return `<tr><td>${i + 1}</td><td><span class="mono" dir="ltr">${esc(l.entryNo)}</span><br>${ltr(fmtDay(l.date))}</td><td>${billCell(l)}</td>`
        + `<td>${sale ? dash(l.party) : pn(l.to)}</td><td>${sale ? esc(saleTypeText(t, l.saleType)) : esc(t("k_move", "MOVE"))}</td><td>${pn(l.from)} ${arrow} ${l.to ? pn(l.to) : esc(t("customer", "customer"))}</td>`
        + `<td class="n out" dir="ltr">−${qty(l.outQty)}</td><td class="n" dir="ltr">${kg(l.gross)}<br>${kg(l.net)}</td>`
        + `<td>${sale ? `${esc(t("doc_delivered_yes", "Delivered"))}<br>${ltr(fmtDay(l.date))}` : esc(t("st_received", "Received · confirmed"))}</td><td class="n" dir="ltr"><b>${qty(Math.round(bal * 10000) / 10000)}</b></td></tr>`;
    }).join("") : `<tr><td colspan="10">${esc(t("doc_nothing_sold", "Nothing sold yet."))}</td></tr>`)
    + `</tbody></table></div>`;

  const expected = placeFocus ? came.expected : lot.balance;
  body += `<div class="ft">${esc(t("p_sum", "IN {a} − OUT {b} = balance {c}").replace("{a}", qty(inTotal)).replace("{b}", qty(outTotal)).replace("{c}", qty(expected)))}</div>`;
  body += `<div class="fx"><span>${esc(t("doc_company", "Damaan Business Group"))} · ${esc(t("doc_erp", "DGT ERP · Stock"))}</span><span>${ltr(o.printedAt)}</span></div>`;
  return shell({ lang: o.lang, dir: o.dir, title, css: lotPrintCss(false, false, t("doc_page", "Page")), body });
}

export type LotTableInput = {
  t: PrintT;
  lang: string;
  dir: "rtl" | "ltr";
  title: string;
  printedAt: string;
  /** filter / scope line, already translated */
  filters: string[];
  head: string[];
  /** indexes of numeric (right-aligned) columns */
  numeric: number[];
  /** relative column widths (same length as head) */
  widths: number[];
  body: string[][];
  totals?: string[];
};

/** The lot × place table (A4 landscape). Cells are plain text; "\n" starts a new line in a cell. */
export function buildLotTableHtml(o: LotTableInput): string {
  const num = new Set(o.numeric);
  const sum = o.widths.reduce((a, w) => a + w, 0) || 1;
  const cell = (v: string, i: number, tag: "td" | "th") => `<${tag}${num.has(i) ? ' class="n"' : ""}>${String(v ?? "").split("\n").map((x) => (num.has(i) ? ltr(x) : esc(x))).join("<br>")}</${tag}>`;
  const dense = o.head.length > 14;
  let body = header(o.t, o.title, o.printedAt);
  if (o.filters.length) body += `<div class="sm" style="margin-bottom:4pt">${o.filters.map(esc).join(" · ")}</div>`;
  body += `<table><colgroup>${o.widths.map((w) => `<col style="width:${((w / sum) * 100).toFixed(2)}%">`).join("")}</colgroup>`
    + `<thead><tr>${o.head.map((h, i) => cell(h, i, "th")).join("")}</tr></thead><tbody>`
    + (o.body.length ? o.body.map((r) => `<tr>${r.map((v, i) => cell(v, i, "td")).join("")}</tr>`).join("") : `<tr><td colspan="${o.head.length}">${esc(o.t("empty", "No stock found."))}</td></tr>`)
    + (o.totals ? `<tr class="tot">${o.totals.map((v, i) => cell(v, i, "td")).join("")}</tr>` : "")
    + `</tbody></table>`;
  body += `<div class="fx"><span>${esc(o.t("doc_company", "Damaan Business Group"))} · ${esc(o.t("doc_erp", "DGT ERP · Stock"))}</span><span>${ltr(o.printedAt)}</span></div>`;
  return shell({ lang: o.lang, dir: o.dir, title: o.title, css: lotPrintCss(true, dense, o.t("doc_page", "Page")), body });
}
