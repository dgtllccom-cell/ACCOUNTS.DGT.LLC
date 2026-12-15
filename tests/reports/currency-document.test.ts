import { describe, expect, it } from "vitest";
import { localizeDocumentCurrencies, localizeCurrencyText } from "@/lib/i18n/currency-label";
import { matchesReportParams, EMPTY_REPORT_PARAMS } from "@/features/reports/components/report-param-fields";

describe("currencies inside a finished report", () => {
  const html = '<html lang="ur"><head><style>.USD{color:red}</style></head><body data-ccy="USD"><td>1,000.00 USD</td><td>INV-USD-01</td><td>AED</td><script>var c="USD"</script></body></html>';
  it("translates visible stand-alone codes only", () => {
    const out = localizeDocumentCurrencies(html, "ur");
    expect(out).toContain("<td>1,000.00 امریکی ڈالر</td>");
    expect(out).toContain("<td>اماراتی درہم</td>");
    expect(out).toContain("INV-USD-01");
    expect(out).toContain('data-ccy="USD"');
    expect(out).toContain(".USD{color:red}");
    expect(out).toContain('var c="USD"');
  });
  it("an English document is untouched", () => expect(localizeDocumentCurrencies(html, "en")).toBe(html));
  it("reads a pair of codes", () => expect(localizeCurrencyText("1 USD = 3.67 AED", "ps")).not.toMatch(/[A-Z]/));
});

describe("report parameters", () => {
  const row = { date: "2026-12-10", currency: "AED", amount: 50 };
  it("filters by day, currency and amount", () => {
    expect(matchesReportParams(row, EMPTY_REPORT_PARAMS)).toBe(true);
    expect(matchesReportParams(row, { ...EMPTY_REPORT_PARAMS, from: "2026-12-11" })).toBe(false);
    expect(matchesReportParams(row, { ...EMPTY_REPORT_PARAMS, currency: "USD" })).toBe(false);
    expect(matchesReportParams(row, { ...EMPTY_REPORT_PARAMS, amountMin: "50", amountMax: "60" })).toBe(true);
    expect(matchesReportParams({ ...row, amount: null }, { ...EMPTY_REPORT_PARAMS, amountMin: "0" })).toBe(false);
  });
});
