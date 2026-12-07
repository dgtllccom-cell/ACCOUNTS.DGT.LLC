export type PrintTemplateStyle = "original" | "compact" | "high_contrast";

export function applyPrintTemplateStyle(html: string, style: PrintTemplateStyle): string {
  if (style === "original" || !html) return html;
  const table = "table:not([role='presentation'])";
  const rules = style === "compact"
    ? `${table} th, ${table} td { padding-block: .22em !important; }
       .voucher-half .lh-header, .voucher-half .amount-box { padding-block: .35em !important; }`
    : `${table} thead th { background: #172554 !important; color: #fff !important; }
       ${table} th, ${table} td { border-color: #475569 !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
       .voucher-half .voucher-badge { background: #172554 !important; color: #fff !important; print-color-adjust: exact; }`;
  const stylesheet = `<style data-erp-print-template="${style}">${rules}</style>`;
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, stylesheet + "</head>") : html + stylesheet;
}
