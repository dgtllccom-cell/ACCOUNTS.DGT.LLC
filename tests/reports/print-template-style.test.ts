import { describe, expect, it } from "vitest";
import { applyPrintTemplateStyle } from "@/lib/reports/print-template-style";

const html = '<!doctype html><html dir="rtl"><head><style>@page { size: A4; }</style></head><body><table><tr><td>INV-001</td><td>125.00</td></tr></table></body></html>';

describe("Print Templates presentation", () => {
  it("preserves the existing document exactly when the default is selected", () => {
    expect(applyPrintTemplateStyle(html, "original")).toBe(html);
  });

  it.each(["modern", "professional", "shipping", "compact", "high_contrast"] as const)("adds only template CSS for %s", (style) => {
    const result = applyPrintTemplateStyle(html, style);
    expect(result).toContain(`data-erp-print-template="${style}"`);
    expect(result.replace(/<style data-erp-print-template[^>]*>[\s\S]*?<\/style>/, "")).toBe(html);
  });
});
