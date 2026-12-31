import { describe, expect, it } from "vitest";
import { salesOrderTranslationFields } from "@/lib/i18n/sales-order-translations";
import { salesOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";

// Owner 31-Dec-2026: the four Local Sale reports read in the chosen language, on screen and on every document.
const formData = { form: { saleSource: "local", customerAccountName: "Asad Ke Kha Warehouse Account" }, reports: { delivery: "Delivered", payment: "Credit 30 days", goods: "Walnut 2,100 cartons", bill: "Quality pass" }, goodsEntries: [{ goodsName: "Walnut Kernel", qtyNo: 2100, totalAmount: 367517.5 }] };

describe("local sale reports in five languages", () => {
  it("are translation fields of the sales order", () => {
    const names = salesOrderTranslationFields({ formData }).map((f) => f.fieldName);
    for (const n of ["loading_report", "payment_report", "quantity_report", "final_report"]) expect(names).toContain(n);
  });

  it("reach the documents, in the document language when translated", () => {
    const rec = { id: "x", sales_order_no: "SO-00000001", form_data: formData, translations: { final_report: { ur: "کوالٹی پاس" }, loading_report: { ur: "حوالہ ہوا" } } };
    const opts = { docType: "sales_invoice", branding: { legalName: "D" }, bank: null } as never;
    const ur = salesOrderToTradeInput(rec, { ...(opts as object), lang: "ur" } as never);
    expect(ur.bookingReports?.final).toBe("کوالٹی پاس");
    expect(ur.bookingReports?.loading).toBe("حوالہ ہوا");
    expect(ur.bookingReports?.payment).toBe("Credit 30 days");
    const en = salesOrderToTradeInput(rec, { ...(opts as object), lang: "en" } as never);
    expect(en.bookingReports?.quantity).toBe("Walnut 2,100 cartons");
  });
});
