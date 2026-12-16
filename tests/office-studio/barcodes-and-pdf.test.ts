import { describe, expect, it, vi } from "vitest";
import { degrees, PDFDocument } from "pdf-lib";
import { BARCODE_TYPES, checkBarcode, drawBarcode, gs1CheckDigit, upcEToUpcABody } from "@/lib/barcodes/barcode-types";
import { buildPdf, openPdf, seenToPage } from "@/lib/pdf/pdf-tools";
import { safeSvg } from "@/lib/print-templates/render";
import { openBarcodeLabelPrint } from "@/lib/reports/open-barcode-label-print";
import { printStore } from "@/lib/store/print-store";

// public textbook example numbers
const GOOD = { ean13: "4006381333931", ean8: "73513537", upca: "036000291452", upce: "04252614", itf14: "15400141288763", "gs1-128": "(01)15400141288763(10)LOT1", code128: "LOT001-C01", code39: "LOT-001", datamatrix: "LOT001", pdf417: "LOT001", qrcode: "بل ۱" } as const;

describe("barcodes", () => {
  it("knows the GS1 check digit", () => {
    expect(gs1CheckDigit("400638133393")).toBe("1");
    expect(gs1CheckDigit("03600029145")).toBe("2");
    expect(upcEToUpcABody("04252614")).toBe("04210000526");
  });
  it("draws all eleven types as a plain, printable drawing", async () => {
    for (const t of BARCODE_TYPES) { expect(checkBarcode(t.id, GOOD[t.id])).toEqual({ ok: true, value: GOOD[t.id] }); expect(safeSvg(await drawBarcode(t.id, GOOD[t.id])), t.id).not.toBe(""); }
  });
  it("refuses a wrong number and says what the last digit should be", async () => {
    expect(checkBarcode("ean13", "4006381333932")).toEqual({ ok: false, problem: "check_digit", expected: "1" });
    expect(checkBarcode("ean13", "400638133393")).toEqual({ ok: false, problem: "length", digits: 13, expected: "1" });
    expect(checkBarcode("upca", "LOT001")).toMatchObject({ ok: false, problem: "digits_only" });
    expect(checkBarcode("gs1-128", "LOT001")).toMatchObject({ ok: false, problem: "gs1_format" });
    expect(checkBarcode("code39", "lot")).toMatchObject({ ok: false, problem: "characters" });
    await expect(drawBarcode("ean13", "123")).rejects.toThrow();
  });
  it("prints EAN-13 products as EAN-13 and leaves invalid ones out with a notice", async () => {
    const open = vi.spyOn(printStore, "openPrint").mockImplementation(() => undefined);
    await openBarcodeLabelPrint([{ code: GOOD.ean13, name: "Good", type: "EAN13" }, { code: "123", name: "Bad", type: "EAN13", copies: 2 }]);
    const html = open.mock.calls[0][0];
    expect(html).toContain(await drawBarcode("ean13", GOOD.ean13));
    expect(html).not.toContain(">Bad<");
    expect(html).toContain("2 labels were left out");
    open.mockRestore();
  });
});

async function pdf(sizes: Array<[number, number]>, turn = 0) {
  const doc = await PDFDocument.create();
  for (const size of sizes) doc.addPage(size).setRotation(degrees(turn));
  return doc.save();
}

describe("pdf pages", () => {
  it("merges, reorders, turns and drops pages without touching the originals", async () => {
    const a = await pdf([[100, 200], [110, 200], [120, 200]]), b = await pdf([[300, 400], [310, 400]], 90);
    const before = a.slice();
    const out = await PDFDocument.load(await buildPdf([a, b], [{ file: 1, page: 1, turn: 0 }, { file: 0, page: 2, turn: 90 }, { file: 0, page: 0, turn: 0 }, { file: 1, page: 0, turn: 270 }], { pageNumbers: true }));
    expect(out.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([[310, 90], [120, 90], [100, 0], [300, 0]]);
    expect(a).toEqual(before);
    expect(await openPdf(b)).toEqual({ pages: 2, turns: [90, 90] });
  });
  it("places a mark where the reader sees it on turned pages", () => {
    expect(seenToPage(0, 100, 200, 10, 20)).toEqual({ x: 10, y: 20 });
    expect(seenToPage(90, 100, 200, 10, 20)).toEqual({ x: 80, y: 10 });
    expect(seenToPage(180, 100, 200, 10, 20)).toEqual({ x: 90, y: 180 });
    expect(seenToPage(270, 100, 200, 10, 20)).toEqual({ x: 20, y: 190 });
  });
  it("explains a file it cannot use", async () => {
    await expect(openPdf(new TextEncoder().encode("hello"))).rejects.toMatchObject({ problem: "not_pdf" });
    await expect(openPdf(new TextEncoder().encode("%PDF-1.7 broken"))).rejects.toMatchObject({ problem: "damaged" });
  });
});
