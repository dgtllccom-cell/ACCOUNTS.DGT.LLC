/**
 * One slim print style for every warehouse document (owner 27-Dec-2026): fits A4 at 100 % scale with the dialog's default
 * margins, nothing cut off; compact narrow font (9.5pt body, 8.5pt table cells), thin 0.5pt full grid, tight padding,
 * repeated table headers, colours kept (print-color-adjust), RTL via the document's dir.
 */
export const WAREHOUSE_PRINT_FONT = `"Arial Narrow","Roboto Condensed","Noto Naskh Arabic","Noto Nastaliq Urdu",Arial,sans-serif`;

export function warehousePrintBase(orientation: "portrait" | "landscape" = "portrait", accent = "#0f766e"): string {
  return `@page{size:A4 ${orientation};margin:8mm}
*{box-sizing:border-box}html,body{width:100%;margin:0;padding:0;background:#fff}
body{font-family:${WAREHOUSE_PRINT_FONT};color:#0f172a;font-size:9.5pt;line-height:1.3;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.paper{display:grid;gap:6pt;width:100%;max-width:100%}
.ph{display:flex;justify-content:space-between;gap:10pt;flex-wrap:wrap;border-bottom:1.5pt solid ${accent};padding-bottom:4pt}
.ph h1,.ph h2{margin:0;font-size:14pt;color:${accent};line-height:1.15}.ph .sub{font-size:9pt;color:#475569}.ph .r{text-align:end}
.ph .tag,.ph .no{font-size:11pt;font-weight:800;font-family:${WAREHOUSE_PRINT_FONT}}.ph img{max-height:34pt;margin-inline-end:6pt;vertical-align:middle}
h3,h4{margin:3pt 0 0;font-size:10.5pt;color:${accent}}
table{width:100%;border-collapse:collapse;table-layout:auto;page-break-inside:auto}
thead{display:table-header-group}tfoot{display:table-footer-group}tr{page-break-inside:avoid;break-inside:avoid}
th,td{border:0.5pt solid #64748b;padding:1.5pt 3pt;text-align:start;vertical-align:top;font-size:8.5pt;word-break:normal;overflow-wrap:anywhere}
th{background:#eef2f7;font-weight:800;font-size:8pt}
th small,td small{display:block;font-weight:400;color:#64748b;font-size:7.5pt}
.n{text-align:end;white-space:nowrap}.mono{font-family:${WAREHOUSE_PRINT_FONT};color:#1d4ed8}
.in{color:#047857;font-weight:800}.out{color:#b91c1c;font-weight:800}.empty{text-align:center;color:#64748b;padding:6pt}
.grid,.meta,.cards,.sum{display:grid;border:0.5pt solid #64748b}
.grid{grid-template-columns:repeat(4,1fr)}.meta{grid-template-columns:repeat(4,1fr)}.cards{grid-template-columns:repeat(3,1fr)}.sum{grid-template-columns:repeat(4,1fr)}
.grid>div,.meta>div,.cards>div,.sum>div{padding:2.5pt 4pt;border:0.5pt solid #94a3b8;min-width:0;overflow-wrap:anywhere}
.grid small,.meta small,.cards small,.sum small{display:block;color:#64748b;font-weight:700;font-size:7.5pt}
.grid b,.meta b{font-size:9pt}.cards b,.sum b{font-size:11pt}
.sum .g{background:#312e81;color:#fff}.sum .g small{color:#c7d2fe}
.st{border:0.75pt solid ${accent};page-break-inside:avoid;break-inside:avoid}.st h4{margin:0;padding:2pt 4pt;background:#e6fffa;font-size:9.5pt}
.terms{font-size:8pt;color:#475569;border-top:0.5pt dashed #94a3b8;padding-top:3pt;line-height:1.45}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:14pt;padding-top:22pt;font-size:9pt;color:#475569}.sign span{border-top:0.5pt solid #64748b;text-align:center;padding-top:2pt}
@media screen{body{padding:6mm}}`;
}

/**
 * Warehouse registers print through the universal print engine (same Print + PDF, page numbers, header, RTL); this layer only
 * makes them slim: narrow font, 8.5pt cells, 0.5pt grid, tight padding, headers repeated on every page.
 */
export function slimWarehouseRegisterHtml(html: string): string {
  const css = `<style data-warehouse-slim>
body{font-family:${WAREHOUSE_PRINT_FONT} !important;font-size:9pt !important}
.report-table{table-layout:auto !important}
.report-table thead{display:table-header-group}
.report-table th{font-size:7.5pt !important;padding:2pt 3pt !important;border:0.5pt solid #0f172a !important;letter-spacing:0 !important}
.report-table td{font-size:8.5pt !important;padding:1.5pt 3pt !important;border:0.5pt solid #64748b !important;vertical-align:top !important}
.totals-row td{border:0.5pt solid #475569 !important;padding:2pt 3pt !important}
.font-mono{font-family:${WAREHOUSE_PRINT_FONT} !important}
</style>`;
  return html.includes("</head>") ? html.replace("</head>", `${css}</head>`) : css + html;
}
