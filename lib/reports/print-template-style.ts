export const PRINT_TEMPLATE_STYLES = ["original", "modern", "professional", "shipping", "compact", "high_contrast"] as const;
export type PrintTemplateStyle = (typeof PRINT_TEMPLATE_STYLES)[number];

export function isPrintTemplateStyle(value: unknown): value is PrintTemplateStyle {
  return (PRINT_TEMPLATE_STYLES as readonly unknown[]).includes(value);
}

const table = "table:not([role='presentation'])";
const exact = "print-color-adjust: exact; -webkit-print-color-adjust: exact;";

// A coloured letterhead band and table header. Screen and print share the rules, so the preview is the print-out.
const accented = (accent: string, tint: string) => `
       .letterhead { border-top: 5px solid ${accent} !important; border-bottom: 1px solid ${accent} !important; padding-top: 8px !important; }
       .report-title-text, .brand-name { color: ${accent} !important; }
       ${table} thead th { background: ${accent} !important; color: #fff !important; border-color: ${accent} !important; ${exact} }
       ${table} tbody tr:nth-child(even) td { background: ${tint} !important; ${exact} }
       .total-row td { background: ${tint} !important; border-top: 2px solid ${accent} !important; ${exact} }`;

const RULES: Record<Exclude<PrintTemplateStyle, "original">, string> = {
  modern: accented("#1e3a8a", "#eff6ff"),
  shipping: accented("#115e59", "#f0fdfa"),
  professional: `
       .letterhead { border-bottom: 3px double #111827 !important; }
       .report-title-text, .brand-name { color: #111827 !important; }
       ${table} thead th { background: #f3f4f6 !important; color: #111827 !important; border-top: 2px solid #111827 !important; border-bottom: 2px solid #111827 !important; ${exact} }
       ${table} tbody td { background: #fff !important; border-inline: 0 !important; }
       .total-row td { border-top: 2px solid #111827 !important; }
       .kpi-card { background: #fff !important; border-color: #9ca3af !important; }`,
  compact: `${table} th, ${table} td { padding-block: .22em !important; }
       .voucher-half .lh-header, .voucher-half .amount-box { padding-block: .35em !important; }`,
  high_contrast: `${table} thead th { background: #172554 !important; color: #fff !important; }
       ${table} th, ${table} td { border-color: #475569 !important; ${exact} }
       .voucher-half .voucher-badge { background: #172554 !important; color: #fff !important; print-color-adjust: exact; }`
};

/** Presentation only: adds one stylesheet to the finished document and never touches its figures or text. */
export function applyPrintTemplateStyle(html: string, style: PrintTemplateStyle): string {
  if (style === "original" || !html) return html;
  const stylesheet = `<style data-erp-print-template="${style}">${RULES[style]}</style>`;
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => stylesheet + "</head>") : html + stylesheet;
}
