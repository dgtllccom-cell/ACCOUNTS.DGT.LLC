/** Page work on PDF files, done in the browser: the files never leave the user's device. */
import type { PDFDocument as PdfDoc } from "pdf-lib";

export type PdfPageRef = { file: number; page: number; /** extra turn, 0 / 90 / 180 / 270 clockwise */ turn: number };
export type StampPlace = "top-start" | "top-end" | "bottom-start" | "bottom-end" | "center";
export type PdfBuildOptions = {
  pageNumbers?: boolean;
  stamp?: { bytes: Uint8Array; type: "png" | "jpg"; place: StampPlace; /** share of the page width, 5 to 60 */ widthPct: number; /** 0.1 to 1 */ opacity: number } | null;
  title?: string;
};
export type PdfProblem = "not_pdf" | "password" | "damaged" | "too_big";
export class PdfToolError extends Error { constructor(public problem: PdfProblem) { super(`pdf:${problem}`); } }

export const MAX_PDF_BYTES = 100 * 1024 * 1024;

const normal = (deg: number) => ((Math.round(deg / 90) * 90) % 360 + 360) % 360;

export async function openPdf(bytes: Uint8Array): Promise<{ pages: number; turns: number[] }> {
  if (bytes.length > MAX_PDF_BYTES) throw new PdfToolError("too_big");
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new PdfToolError("not_pdf");
  const { PDFDocument, EncryptedPDFError } = await import("pdf-lib");
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const pages = doc.getPages();
    if (!pages.length) throw new PdfToolError("damaged");
    return { pages: pages.length, turns: pages.map((p) => normal(p.getRotation().angle)) };
  } catch (e) {
    if (e instanceof PdfToolError) throw e;
    throw new PdfToolError(e instanceof EncryptedPDFError || /encrypt/i.test(String(e)) ? "password" : "damaged");
  }
}

/** Where a point of the page AS SEEN lies in the page's own, possibly turned, coordinates. */
export function seenToPage(turn: number, w: number, h: number, x: number, y: number): { x: number; y: number } {
  switch (normal(turn)) {
    case 90: return { x: w - y, y: x };
    case 180: return { x: w - x, y: h - y };
    case 270: return { x: y, y: h - x };
    default: return { x, y };
  }
}

/** A new PDF made of the chosen pages, in the chosen order. The original files are not changed. */
export async function buildPdf(files: Uint8Array[], pages: PdfPageRef[], options: PdfBuildOptions = {}): Promise<Uint8Array> {
  if (!pages.length) throw new Error("no pages");
  const { PDFDocument, StandardFonts, degrees, rgb } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const open = new Map<number, PdfDoc>();
  for (const n of new Set(pages.map((p) => p.file))) open.set(n, await PDFDocument.load(files[n], { updateMetadata: false }));
  for (const ref of pages) {
    const [copy] = await out.copyPages(open.get(ref.file)!, [ref.page]);
    copy.setRotation(degrees(normal(copy.getRotation().angle + ref.turn)));
    out.addPage(copy);
  }
  const all = out.getPages();
  const font = options.pageNumbers ? await out.embedFont(StandardFonts.Helvetica) : null;
  const stamp = options.stamp ? (options.stamp.type === "png" ? await out.embedPng(options.stamp.bytes) : await out.embedJpg(options.stamp.bytes)) : null;
  all.forEach((page, i) => {
    const box = page.getCropBox();
    const turn = normal(page.getRotation().angle);
    const sideways = turn === 90 || turn === 270;
    const seen = sideways ? { w: box.height, h: box.width } : { w: box.width, h: box.height };
    const at = (x: number, y: number) => { const p = seenToPage(turn, box.width, box.height, x, y); return { x: box.x + p.x, y: box.y + p.y }; };
    if (stamp && options.stamp) {
      const width = (seen.w * Math.min(60, Math.max(5, options.stamp.widthPct))) / 100;
      const height = (width * stamp.height) / stamp.width;
      const gap = Math.min(seen.w, seen.h) * 0.04;
      const [v, side] = options.stamp.place.split("-");
      const x = v === "center" ? (seen.w - width) / 2 : side === "start" ? gap : seen.w - width - gap;
      const y = v === "center" ? (seen.h - height) / 2 : v === "top" ? seen.h - height - gap : gap;
      page.drawImage(stamp, { ...at(x, y), width, height, rotate: degrees(turn), opacity: Math.min(1, Math.max(0.1, options.stamp.opacity)) });
    }
    if (font) {
      const text = `${i + 1} / ${all.length}`, size = 10;
      page.drawText(text, { ...at((seen.w - font.widthOfTextAtSize(text, size)) / 2, 14), size, font, color: rgb(0.15, 0.15, 0.15), rotate: degrees(turn) });
    }
  });
  if (options.title) out.setTitle(options.title);
  out.setProducer("DGT Office Studio");
  return out.save();
}
