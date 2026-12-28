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
