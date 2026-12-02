import { describe, expect, it } from "vitest";
import { buildPurchaseBookingReport } from "@/lib/purchases/booking-report";
import { renderBookingContractHtml } from "@/lib/purchases/booking-contract-html";
import { fixedA4PageElements, paperSizePx, wantsFixedA4Pages } from "@/lib/reports/print-paginate";

describe("Purchase Booking contract on phones", () => {
  it("reflows the on-screen document without changing A4 output or losing either page", () => {
    const data = buildPurchaseBookingReport({});
    for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
      const html = renderBookingContractHtml(data, null, lang, { responsive: true });
      const print = renderBookingContractHtml(data, null, lang);
      expect(html).toContain("@page { size: A4 portrait; margin: 0; }");
      expect(html).toContain("@media screen and (max-width: 800px)");
      // A portrait PDF iframe is about 794 px wide and may rasterize screen CSS.
      expect(print).not.toContain("@media screen and (max-width: 800px)");
      expect(print).toContain("@page { size: A4 portrait; margin: 0; }");
      expect(print.match(/<section class="page\b/g)).toHaveLength(2);
      expect(html).toMatch(/class="goods-scroll" tabindex="0" role="region"/);
      expect(html.match(/<section class="page\b/g)).toHaveLength(2);
      expect(html).toContain(`<html lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}">`);
      expect(wantsFixedA4Pages(html)).toBe(false);
      expect(wantsFixedA4Pages(print)).toBe(true);
      expect(print.match(/data-erp-fixed-a4-page(?:\s|>)/g)).toHaveLength(2);
    }
  });
  it("only downloads two correctly sized, unclipped sheets", () => {
    const paper = paperSizePx("portrait");
    const page = (extraHeight = 0, hiddenOverflow = 0) => ({
      getBoundingClientRect: () => ({ width: paper.w, height: paper.h + extraHeight }),
      scrollWidth: Math.round(paper.w),
      clientWidth: Math.round(paper.w),
      scrollHeight: Math.round(paper.h) + hiddenOverflow,
      clientHeight: Math.round(paper.h),
    });
    const doc = (...pages: ReturnType<typeof page>[]) => ({
      documentElement: { getAttribute: () => "2" },
      querySelectorAll: () => pages,
    }) as unknown as Document;
    expect(fixedA4PageElements(doc(page(), page()))).toHaveLength(2);
    expect(() => fixedA4PageElements(doc(page()))).toThrow();
    expect(() => fixedA4PageElements(doc(page(), page(8)))).toThrow();
    expect(() => fixedA4PageElements(doc(page(0, 5), page()))).toThrow();
  });
});
