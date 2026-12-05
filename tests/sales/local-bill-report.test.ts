import { describe, expect, it } from "vitest";
import { assertLocalBillReportWritten } from "@/lib/sales/local-bill-report";

describe("Local Sales: mandatory Bill report is validated on the server", () => {
  it("rejects an empty / blank report on an order from the 3-step screen (422 BILL_REPORT_REQUIRED)", () => {
    for (const billReport of [undefined, "", "   "]) {
      try { assertLocalBillReportWritten({ billReportRequired: true, billReport }); throw new Error("should have thrown"); }
      catch (e: any) { expect(e.status).toBe(422); expect(e.code).toBe("BILL_REPORT_REQUIRED"); }
    }
  });
  it("accepts a written report", () => {
    expect(() => assertLocalBillReportWritten({ billReportRequired: true, billReport: "Delivered and checked." })).not.toThrow();
  });
  it("does not change orders from the older wizard (no marker)", () => {
    expect(() => assertLocalBillReportWritten({ saleSource: "local" })).not.toThrow();
    expect(() => assertLocalBillReportWritten(null)).not.toThrow();
  });
});
