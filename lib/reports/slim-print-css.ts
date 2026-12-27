/**
 * Slim A4 print standard shared by every ERP print path (owner rule, 27-Dec-2026):
 * prints must fit A4 without changing scale/margins — narrow compact fonts, thin full grid lines,
 * every value in its own column, wrap instead of cut-off ("…"), repeated table headers, rows not
 * split across pages, no screen chrome, auto-landscape for wide tables, RTL for UR/AR/FA/PS.
 *
 * Pure strings / helpers: no window, no document — safe in tests and server code.
 * Presentation only: never touches the figures or text of a document.
 */

/** Narrow Latin face first; Arabic-script glyphs fall back per glyph to the Naskh face. */
export const SLIM_PRINT_FONT = `"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", Arial, sans-serif`;
export const SLIM_PRINT_RTL_FONT = `"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", "Noto Naskh Arabic", "Segoe UI", Tahoma, Arial, sans-serif`;

/** A4 page margins in millimetres (top, side, bottom — bottom leaves room for the "Page x / y" box). */
export const SLIM_PAGE_MARGIN_MM = { top: 8, side: 8, bottom: 11 } as const;

/** More than this many columns → the table is printed landscape. */
export const LANDSCAPE_COLUMN_THRESHOLD = 8;

export const RTL_LANGS = ["ur", "ar", "fa", "ps"] as const;
export const isRtlLang = (lang: string | null | undefined): boolean => (RTL_LANGS as readonly string[]).includes(String(lang || "").toLowerCase());

/** Table cell font size (pt) for a table with this many columns. */
export function slimCellFontPt(columnCount: number): number {
  if (columnCount > 14) return 7;
  if (columnCount > 10) return 7.5;
  return 8;
}

/** Orientation for a table: an explicit choice wins, otherwise wide tables go landscape. */
export function autoOrientation(columnCount: number, requested?: "portrait" | "landscape" | "auto" | null): "portrait" | "landscape" {
  if (requested === "portrait" || requested === "landscape") return requested;
  return columnCount > LANDSCAPE_COLUMN_THRESHOLD ? "landscape" : "portrait";
}

/** Number of columns in the widest header row of the first `<thead>` in an HTML string (colspan counted). 0 when none. */
export function countHeaderColumns(html: string): number {
  const thead = /<thead\b[^>]*>([\s\S]*?)<\/thead>/i.exec(html || "");
  if (!thead) return 0;
  let widest = 0;
  for (const row of thead[1].split(/<tr\b/i).slice(1)) {
    let count = 0;
    for (const cell of row.matchAll(/<th\b([^>]*)>/gi)) {
      const span = /\bcolspan\s*=\s*["']?(\d+)/i.exec(cell[1]);
      count += span ? Math.max(1, Number(span[1])) : 1;
    }
    widest = Math.max(widest, count);
  }
  return widest;
}

/** Does a finished print document want landscape? An explicit `@page` size wins; otherwise a wide table decides. */
export function htmlWantsLandscape(html: string): boolean {
  const src = html || "";
  if (/@page[^}]*\blandscape\b/i.test(src) || /size\s*:\s*landscape/i.test(src)) return true;
  if (/@page[^}]*size\s*:\s*(A4\s+)?portrait\b/i.test(src)) return false;
  return countHeaderColumns(src) > LANDSCAPE_COLUMN_THRESHOLD;
}

/**
 * Safety-net stylesheet added to every document shown in the print preview (and the browser's own
 * print of an ERP page). It only enforces the slim A4 rules; colours, layout and text stay the document's own.
 * Applies to screen and print alike so the preview is exactly what prints (paginated documents are
 * measured on screen).
 */
export function slimPrintSafetyCss(): string {
  const data = "table:has(> thead > tr > th:nth-child(3))";
  const cells = (t: string) => `${t} > thead > tr > th, ${t} > tbody > tr > td, ${t} > tbody > tr > th, ${t} > tfoot > tr > td, ${t} > tfoot > tr > th`;
  return `
/* ERP slim A4 print standard (lib/reports/slim-print-css.ts) */
table { border-collapse: collapse; }
thead { display: table-header-group; }
tfoot { display: table-footer-group; }
tr, .kpi-card, .summary-card, .signature-block { break-inside: avoid; page-break-inside: avoid; }
th, td { overflow-wrap: break-word; word-break: normal; }
.truncate, .text-ellipsis, td .truncate, th .truncate, .meta-item { text-overflow: clip !important; white-space: normal !important; overflow: visible !important; max-width: none !important; }
${cells(data)} { border: 0.5pt solid #7c8a9c !important; }
${cells("table:has(> thead > tr > th:nth-child(11))")} { font-size: 7.5pt !important; padding: 1.5pt 2.5pt !important; line-height: 1.2 !important; }
${cells("table:has(> thead > tr > th:nth-child(15))")} { font-size: 7pt !important; padding: 1.2pt 2pt !important; }
@media print {
  .no-print, .no-print-toolbar, .screen-only, [data-no-print], [data-print-hide], [role="toolbar"], button:not(td *):not(th *) { display: none !important; }
  html, body { min-height: 0 !important; height: auto !important; }
}
`;
}

/** Wrap {@link slimPrintSafetyCss} in a tagged `<style>` element. */
export function slimPrintSafetyStyleTag(): string {
  return `<style data-erp-slim-print="true">${slimPrintSafetyCss()}</style>`;
}

/** Add the safety-net stylesheet to a finished HTML document once (before `</head>`, else appended). */
export function injectSlimPrintCss(html: string): string {
  if (!html || html.includes('data-erp-slim-print="true"')) return html;
  const tag = slimPrintSafetyStyleTag();
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => tag + "</head>") : html + tag;
}
