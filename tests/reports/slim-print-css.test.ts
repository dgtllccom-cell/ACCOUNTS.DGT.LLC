import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  autoOrientation,
  countHeaderColumns,
  htmlWantsLandscape,
  injectSlimPrintCss,
  isRtlLang,
  slimCellFontPt,
  slimPrintSafetyCss,
} from "@/lib/reports/slim-print-css";
import { buildUniversalPrintHtml } from "@/lib/reports/universal-print-engine";

const thead = (n: number, extra = "") => `<table><thead><tr>${Array.from({ length: n }, (_, i) => `<th${i === 0 ? extra : ""}>H${i}</th>`).join("")}</tr></thead><tbody></tbody></table>`;

describe("slim A4 print standard", () => {
  it("compacts cell fonts for wide tables", () => {
    expect(slimCellFontPt(6)).toBe(8);
    expect(slimCellFontPt(12)).toBe(7.5);
    expect(slimCellFontPt(16)).toBe(7);
  });

  it("goes landscape for wide tables unless the caller chose", () => {
    expect(autoOrientation(8)).toBe("portrait");
    expect(autoOrientation(9)).toBe("landscape");
    expect(autoOrientation(20, "portrait")).toBe("portrait");
    expect(autoOrientation(3, "landscape")).toBe("landscape");
    expect(autoOrientation(12, "auto")).toBe("landscape");
  });

  it("counts header columns with colspan", () => {
    expect(countHeaderColumns(thead(5))).toBe(5);
    expect(countHeaderColumns(thead(5, ' colspan="3"'))).toBe(7);
    expect(countHeaderColumns("<p>no table</p>")).toBe(0);
  });

  it("detects landscape from @page or from a wide header", () => {
    expect(htmlWantsLandscape("<style>@page{size:A4 landscape}</style>")).toBe(true);
    expect(htmlWantsLandscape(thead(12))).toBe(true);
    expect(htmlWantsLandscape(thead(5))).toBe(false);
    expect(htmlWantsLandscape("<style>@page{size:A4 portrait}</style>" + thead(12))).toBe(false);
  });

  it("safety net: thin full grid, repeated headers, rows kept whole, no ellipsis, chrome hidden in print", () => {
    const css = slimPrintSafetyCss();
    expect(css).toContain("0.5pt solid");
    expect(css).toContain("display: table-header-group");
    expect(css).toMatch(/tr[^{]*\{[^}]*break-inside: avoid/);
    expect(css).toContain("text-overflow: clip");
    expect(css).toContain("th:nth-child(15)");
    expect(css).toMatch(/@media print \{[\s\S]*\.no-print/);
  });

  it("injects the safety net once, before </head>", () => {
    const once = injectSlimPrintCss("<html><head><title>x</title></head><body></body></html>");
    expect(once.indexOf('data-erp-slim-print="true"')).toBeLessThan(once.indexOf("</head>"));
    expect(injectSlimPrintCss(once)).toBe(once);
    expect(injectSlimPrintCss("")).toBe("");
  });

  it("knows the RTL languages", () => {
    expect(["ur", "ar", "fa", "ps"].every(isRtlLang)).toBe(true);
    expect(isRtlLang("en")).toBe(false);
  });
});

describe("universal print engine uses the slim standard", () => {
  const cols = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `c${i}`, label: `Col ${i}` }));
  it("wide register: landscape, 7pt narrow cells, auto layout, no ellipsis", () => {
    const html = buildUniversalPrintHtml({ title: "Register", columns: cols(16), rows: [{ c0: "a" }], lang: "en" });
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain("font-size: 7pt");
    expect(html).toContain('"Arial Narrow"');
    expect(html).toContain("table-layout: auto");
    expect(html).not.toMatch(/\.meta-item\s*\{[^}]*ellipsis/);
    expect(html).toContain("ERP slim A4 print standard");
  });
  it("document: portrait with 8pt cells; Urdu is RTL", () => {
    const html = buildUniversalPrintHtml({ title: "Bill", columns: cols(4), rows: [], lang: "ur" });
    expect(html).toContain("size: A4 portrait");
    expect(html).toContain("font-size: 8pt");
    expect(html).toContain('dir="rtl"');
  });
});

describe("browser print of an ERP page (app/globals.css)", () => {
  const css = readFileSync("app/globals.css", "utf8");
  it("uses slim A4 rules", () => {
    expect(css).toContain("margin: 8mm 8mm 11mm 8mm");
    expect(css).toContain("border: 0.5pt solid #7c8a9c !important");
    expect(css).toContain("text-overflow: clip !important");
  });
});
