import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { withPaperFonts } from "@/lib/print-templates/paper-fonts";

const page = (lang: string, css = "body{font-family:Arial,'Noto Naskh Arabic',sans-serif}") => `<!doctype html><html lang="${lang}" dir="rtl"><head><link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;700&family=Inter:wght@400;700&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap" rel="stylesheet"><style>${css}</style></head><body><p style="font-family:Georgia">x</p></body></html>`;

describe("letters of printed papers", () => {
  it.each([["ur", "beaconhouse-nastaliq"], ["ps", "estedad"], ["ar", "almarai"], ["fa", "vazirmatn"], ["en", "estedad"]])("%s papers are drawn in %s", (lang, file) => {
    const html = withPaperFonts(page(lang)), files = [...html.matchAll(/\/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) { expect(f).toContain(file); expect(existsSync(`public/fonts/${f}`)).toBe(true); }
    expect(html).toContain("font-family:DgtScript,Arial"); expect(html).toContain('style="font-family:DgtScript,Georgia"');
  });
  it("leaves the report's own Latin faces, asks Google for the earlier ones no more, and runs once", () => {
    const html = withPaperFonts(page("ur", "@font-face{font-family:Mine;src:url(a)}.a{font:700 9pt/1.3 Arial,sans-serif}.b{font-family:inherit}.c{font:inherit}.d{font-family:var(--x)}"));
    expect(html).toContain("@font-face{font-family:Mine;"); expect(html).toContain("font:700 9pt/1.3 DgtScript,Arial"); expect(html).toContain(".b{font-family:inherit}.c{font:inherit}.d{font-family:var(--x)}");
    expect(html).toContain("css2?family=Inter:wght@400;700&display=swap"); expect(html).not.toContain("Nastaliq+Urdu");
    expect(withPaperFonts(html)).toBe(html);
  });
  it("is applied where every paper gets the group seal, also to one that already has it", () => {
    expect(withGroupSeal(page("ur"))).toContain("beaconhouse-nastaliq"); expect(withGroupSeal(page("ps").replace("<p ", '<p data-dgt-seal '))).toContain("estedad");
  });
  it("the screen uses the same faces, and guests can read the font files", () => {
    const css = readFileSync("app/globals.css", "utf8");
    for (const [l, v] of [["ur", "nastaliq"], ["ar", "almarai"], ["fa", "vazir"], ["ps", "estedad"]]) expect(css).toContain(`html:lang(${l}) body { --font-rtl: var(--font-${v},`);
    expect(readFileSync("middleware.ts", "utf8")).toContain("woff2");
  });
});
