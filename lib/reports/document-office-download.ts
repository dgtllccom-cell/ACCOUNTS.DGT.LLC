/** Excel and Word files of whatever stands in the shared print window. */
import { readDocument } from "@/lib/reports/document-blocks";
import { EXCEL_TYPE, excelOf } from "@/lib/reports/document-excel";
import { WORD_TYPE, wordOf } from "@/lib/reports/document-word";
import { unifyScreenAndPrintCss, waitForDocumentAssets } from "@/lib/reports/print-paginate";

export type OfficeKind = "excel" | "word";
/** A file name from a title in any language. */
export const fileNameOf = (title: string, ending: string, day = new Date()) => `${(title || "ERP-Report").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "ERP-Report"}-${day.toISOString().slice(0, 10)}.${ending}`;

/** Lays the document out once more, whole and not cut into sheets, and makes the file from it. */
export async function officeFile(kind: OfficeKind, { html, title, landscape, widthPx, prepare }: { html: string; title: string; landscape: boolean; widthPx: number; prepare?: (doc: Document) => void }): Promise<{ blob: Blob; name: string }> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-20000px;top:0;border:0;width:${Math.round(widthPx)}px;height:1200px;`;
  try {
    await new Promise<void>((done, fail) => { const late = window.setTimeout(() => fail(new Error("The document did not open")), 20_000); frame.onload = () => { window.clearTimeout(late); done(); }; frame.srcdoc = html; document.body.appendChild(frame); });
    const doc = frame.contentDocument;
    if (!doc?.body) throw new Error("The document did not open");
    unifyScreenAndPrintCss(doc);
    prepare?.(doc);
    await waitForDocumentAssets(doc);
    const blocks = await readDocument(doc.body), rtl = doc.defaultView!.getComputedStyle(doc.body).direction === "rtl", options = { title, rtl, landscape };
    if (!blocks.length) throw new Error("The document is empty");
    const data = kind === "excel" ? await excelOf(blocks, options) : wordOf(blocks, options);
    return { blob: new Blob([data as BlobPart], { type: kind === "excel" ? EXCEL_TYPE : WORD_TYPE }), name: fileNameOf(title, kind === "excel" ? "xlsx" : "docx") };
  } finally { frame.remove(); }
}
