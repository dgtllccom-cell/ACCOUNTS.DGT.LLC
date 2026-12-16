import { describe, expect, it } from "vitest";
import { PRINT_CATEGORIES, PRINT_DOCUMENTS } from "@/lib/print-templates/documents";
import { PRINT_DESIGNS, textOn } from "@/lib/print-templates/designs";
import { PAPERS, labelGrid, sheetSize } from "@/lib/print-templates/paper";
import { defaultOptions, renderLabelDocuments, renderPrintDocument, safeImageUrl, safeSvg } from "@/lib/print-templates/render";
import { paginateSheets } from "@/lib/print-templates/paginate";
import { blankDocument, sampleDocument } from "@/lib/print-templates/samples";
import { PRINT_LANGS, PRINT_WORD_KEYS, printName, printWord } from "@/lib/i18n/print-documents";
import { STUDIO_KEYS, studioWord } from "@/lib/i18n/office-studio";

const company = { name: "Test Company", address: "Dubai", logoUrl: "/logo.png" };

describe("paper", () => {
  it("turns a sheet for landscape and keeps the size", () => {
    expect(sheetSize({ paper: "a4", orientation: "portrait" })).toEqual({ w: 210, h: 297, roll: false });
    expect(sheetSize({ paper: "a4", orientation: "landscape" })).toEqual({ w: 297, h: 210, roll: false });
    expect(sheetSize({ paper: "letter", orientation: "landscape" })).toEqual({ w: 279.4, h: 215.9, roll: false });
  });
  it("uses a typed size and refuses nonsense", () => {
    expect(sheetSize({ paper: "custom", orientation: "portrait", customWidthMm: 120, customHeightMm: 300 })).toEqual({ w: 120, h: 300, roll: false });
    expect(sheetSize({ paper: "custom", orientation: "portrait", customWidthMm: NaN, customHeightMm: -4 })).toEqual({ w: 210, h: 297, roll: false });
  });
  it("splits a sheet into exactly the asked number of labels", () => {
    for (const n of [1, 2, 4, 6, 8, 12, 24]) { const g = labelGrid(n, { w: 210, h: 297 }); expect(g.cols * g.rows).toBe(n); }
  });
});

describe("every document, design and language", () => {
  it("has unique ids and known papers", () => {
    expect(new Set(PRINT_DOCUMENTS.map((d) => d.id)).size).toBe(PRINT_DOCUMENTS.length);
    for (const d of PRINT_DOCUMENTS) { expect(PAPERS.some((p) => p.id === d.paper)).toBe(true); if (d.design) expect(PRINT_DESIGNS.some((x) => x.id === d.design)).toBe(true); }
  });
  it("renders all of them without empty or broken values", () => {
    for (const d of PRINT_DOCUMENTS) for (const lang of PRINT_LANGS) for (const design of PRINT_DESIGNS) {
      const html = renderPrintDocument(sampleDocument(d.id, lang, company), { ...defaultOptions(d.id, lang), design: design.id });
      expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
      expect(html).toContain(lang === "en" ? 'dir="ltr"' : 'dir="rtl"');
    }
  });
  it("has all five languages for every word", () => {
    for (const lang of PRINT_LANGS) {
      const words = [
        ...PRINT_WORD_KEYS.map((k) => printWord(k, lang)), ...STUDIO_KEYS.map((k) => studioWord(k, lang)), ...PRINT_CATEGORIES.map((c) => printName("c", c, lang)),
        ...PRINT_DOCUMENTS.map((d) => printName("t", d.id, lang)), ...PRINT_DESIGNS.map((d) => printName("d", d.id, lang)), ...["goods", "person", "place", "any", "text1", "text2"].map((k) => printName("s", k, lang)),
      ];
      // a missing dictionary entry comes back as its key
      for (const word of words) { expect(word.trim()).not.toBe(""); expect(word).not.toMatch(/^(printdoc|ostudio)\./); }
    }
  });
  it("never prints a company nobody entered", () => {
    for (const d of PRINT_DOCUMENTS) {
      const own = renderPrintDocument(blankDocument(d.id, "en", { name: "" }), defaultOptions(d.id));
      const sample = renderPrintDocument(sampleDocument(d.id, "en", { name: "" }), defaultOptions(d.id));
      expect(own + sample).not.toMatch(/damaan|dgt/i);
      expect(own).not.toContain("Your company name");
    }
    expect(renderPrintDocument(sampleDocument("tax-invoice", "en", { name: "" }), defaultOptions("tax-invoice"))).toContain("Your company name");
  });
  it("sets the page size the printer receives", () => {
    const doc = sampleDocument("tax-invoice", "en", company);
    expect(renderPrintDocument(doc, { ...defaultOptions("tax-invoice"), orientation: "landscape" })).toContain("@page{size:297mm 210mm");
  });
});

describe("safety", () => {
  it("escapes typed text and drops active drawings and links", () => {
    const doc = { ...blankDocument("business-letter", "en", company), title: '<img src=x onerror="alert(1)">', paragraphs: ["<script>alert(1)</script>"], qrSvg: "<svg><script>alert(1)</script></svg>" };
    const html = renderPrintDocument(doc, defaultOptions("business-letter"));
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img src=x");
    expect(safeSvg('<svg onload="x()"></svg>')).toBe("");
    expect(safeSvg('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>')).not.toBe("");
    expect(safeImageUrl("javascript:alert(1)")).toBe("");
    expect(safeImageUrl("data:image/svg+xml;base64,AAAA")).toBe("");
    expect(safeImageUrl("//other.example/x.png")).toBe("");
  });
  it("prints amounts exactly as given", () => {
    const doc = { ...sampleDocument("tax-invoice", "ur", company), rows: [{ sn: "1", description: "X", qty: "3", unit: "KG", price: "33.335", amount: "100.0049" }], totals: [{ label: "T", value: "100.0049", strong: true }] };
    expect(renderPrintDocument(doc, defaultOptions("tax-invoice", "ur")).match(/100\.0049/g)).toHaveLength(2);
  });
  it("chooses readable text on a colour", () => { expect(textOn("#ffffff")).toBe("#000000"); expect(textOn("#1e3a5f")).toBe("#ffffff"); });
});

describe("pages", () => {
  // jsdom has no layout, so give each row a height of 10 and the sheet room for 100
  function load(html: string) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const proto = doc.defaultView?.HTMLElement ?? HTMLElement;
    void proto;
    const heights = (el: Element): number => Array.from(el.children).reduce((sum, c) => sum + (c.matches("table.tb") ? 10 + c.querySelectorAll("tbody tr").length * 10 : 10), 0);
    const patch = (el: Element) => { Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => heights(el) }); Object.defineProperty(el, "clientHeight", { configurable: true, get: () => 100 }); };
    doc.querySelectorAll(".in").forEach(patch);
    const clone = Element.prototype.cloneNode;
    Element.prototype.cloneNode = function (deep?: boolean) { const c = clone.call(this, deep) as Element; c.querySelectorAll?.(".in").forEach(patch); return c; };
    return { doc, restore: () => { Element.prototype.cloneNode = clone; } };
  }
  it("keeps every row once, in order, with the heading row on each page", () => {
    const base = sampleDocument("account-ledger", "en", company, 60);
    const doc60 = { ...base, rows: base.rows!.map((r, i) => ({ ...r, reference: `ROW${String(i).padStart(3, "0")}` })) };
    const { doc, restore } = load(renderPrintDocument(doc60, defaultOptions("account-ledger")));
    const report = paginateSheets(doc);
    restore();
    expect(report.pages).toBeGreaterThan(5);
    expect(report.overflow).toBe(false);
    expect((doc.body.textContent!.match(/ROW\d{3}/g) ?? [])).toEqual(Array.from({ length: 60 }, (_, i) => `ROW${String(i).padStart(3, "0")}`));
    doc.querySelectorAll("table.tb").forEach((t) => expect(t.querySelectorAll("thead th")).toHaveLength(6));
    expect(doc.querySelector(".pg")!.textContent).toBe(`Page 1 of ${report.pages}`);
  });
  it("puts different labels on as many sheets as they need", () => {
    const docs = Array.from({ length: 19 }, (_, i) => ({ kind: "product-label", company, fields: [{ label: "G", value: `LABEL${i}X` }] }));
    const html = renderLabelDocuments(docs, { ...defaultOptions("product-label"), perSheet: 8 });
    expect(html.match(/class="sh"/g)).toHaveLength(3);
    for (let i = 0; i < 19; i++) expect(html.match(new RegExp(`LABEL${i}X`, "g"))).toHaveLength(1);
  });
});
