import { describe, expect, it } from "vitest";
import { buildSalesPaymentTerms, formatPaymentDate } from "@/lib/reports/trade-documents/payment-terms";

describe("buildSalesPaymentTerms", () => {
  it("prints credit days, dates and bank details", () => {
    const s = buildSalesPaymentTerms({ paymentCondition: "credit", creditDays: 15, creditFrom: "2026-12-23", creditToDate: "2027-01-07", payBy: "bank", payBankName: "ENBD", payRef: "TT-77" }, "en")!;
    expect(s).toContain("15");
    expect(s).toContain("23 Dec 2026");
    expect(s).toContain("07 Jan 2027");
    expect(s).toContain("ENBD");
    expect(s).toContain("TT-77");
  });
  it("prints cheque number, date, bank and reference", () => {
    const s = buildSalesPaymentTerms({ paymentCondition: "credit", creditDays: 30, payBy: "cheque", chequeNo: "000123", chequeDate: "2027-01-05", chequeBank: "Mashreq", payRef: "R1" }, "en")!;
    expect(s).toContain("000123");
    expect(s).toContain("05 Jan 2027");
    expect(s).toContain("Mashreq");
    expect(s).toContain("R1");
  });
  it("returns nothing when no condition was stored", () => {
    expect(buildSalesPaymentTerms({}, "en")).toBeUndefined();
  });
  it("keeps unknown date text as typed", () => {
    expect(formatPaymentDate("soon")).toBe("soon");
  });
});
