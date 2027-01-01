/**
 * The code on a printed report or paper is a LINK to that very paper: any phone camera opens it, no app and no sign-in needed.
 * A report leaves an empty slot; the shared print window saves the paper (public_document_links, random 192-bit token) and fills the slot.
 * A paper that could not be saved shows no code at all: a code that opens nothing (or a web search) is worse than none.
 */
import { qrCodeSvgMarkup } from "@/lib/qr/qr-core";

/** template_id of a row that holds a whole paper instead of the data of an invoice */
export const PAPER_TEMPLATE = "paper";
const SLOT = /<svg\b[^>]*\bdata-document-qr="(\d{2,3})"[^>]*>[\s\S]*?<\/svg>/g;
export const documentQrSlot = (size: number) => `<svg data-document-qr="${size}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"></svg>`;
export const hasDocumentQr = (html: string | null | undefined) => /<svg\b[^>]*\bdata-document-qr="/.test(html ?? "");
export const fillDocumentQr = (html: string, url: string) => html.replace(SLOT, (_, size) => qrCodeSvgMarkup(url, { size: Number(size), quietZone: 4 }).replace("<svg ", `<svg data-document-qr="${size}" `) || documentQrSlot(Number(size)));

/** A saved paper as it is shown on a phone: nothing in it can run, it is as wide as the sheet, and its code points to itself. */
export function publicPaper(html: string, url: string): string {
  const clean = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<meta\b[^>]*name=["']?viewport[^>]*>/gi, "");
  const wide = /size:\s*A4 landscape/i.test(clean) ? 1160 : 830, head = `<meta name="viewport" content="width=${wide}"><meta name="robots" content="noindex">`;
  const page = /<head\b[^>]*>/i.test(clean) ? clean.replace(/<head\b[^>]*>/i, (m) => m + head) : head + clean;
  return fillDocumentQr(page, url);
}
/** Only what the saved paper needs: its own styles and pictures. `sandbox` keeps it away from the ERP even if something slipped in. */
export const PAPER_POLICY = "sandbox; default-src 'none'; style-src 'unsafe-inline' https: http:; img-src https: http: data:; font-src https: http: data:";

// ── Every paper carries its code (owner 31-Dec-2026: "wherever there is a print, a code that opens that very paper") ──

/** A code is already on the paper: an empty slot, a filled slot, or an invoice / label QR drawn by lib/qr. */
export const hasAnyQr = (html: string | null | undefined) => hasDocumentQr(html) || /aria-label="QR code /.test(html ?? "");
/** Papers that must stay as they are: label sheets (their own barcodes) or a paper that says so. */
const NO_CODE = /data-no-document-qr/;

/**
 * Adds a small code to a full paper that has none, in the bottom corner on the end side of each printed page (a fixed box
 * repeats on every sheet). The print window then saves the paper and fills the code with its public link, exactly as for
 * a template that leaves its own slot.
 */
export function withDocumentQr(html: string, caption: string): string {
  if (!html || hasAnyQr(html) || NO_CODE.test(html) || !/<body\b/i.test(html)) return html;
  const box = `<div class="erp-auto-qr" data-erp-auto-qr="" style="position:fixed;bottom:3mm;inset-inline-end:3mm;z-index:2147483000;background:#fff;padding:.8mm;border:.3mm solid #cbd5e1;border-radius:1.2mm;text-align:center;font:600 5.5pt Arial,sans-serif;color:#334155;line-height:1.15;width:18mm;box-sizing:border-box">${documentQrSlot(72)}<div>${caption.replace(/[<>&"]/g, "")}</div></div>`;
  const css = `<style data-erp-auto-qr>.erp-auto-qr svg{display:block;width:16mm;height:16mm;margin:0 auto}@media print{.erp-auto-qr{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style>`;
  const withCss = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${css}</head>`) : css + html;
  return /<\/body>/i.test(withCss) ? withCss.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${box}</body>`) : withCss.replace(/<body\b[^>]*>/i, (bd) => `${bd}${box}`);
}

/** A private paper (salary, appraisal, personal records) gets no public code. */
export const withoutDocumentQr = (html: string) => (NO_CODE.test(html) ? html : html.replace(/<body\b/i, '<body data-no-document-qr=""'));
