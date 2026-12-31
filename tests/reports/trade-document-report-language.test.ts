import { describe, expect, it } from "vitest";
import { purchaseOrderToTradeInput, type MapOptions } from "@/lib/reports/trade-documents/from-transaction";

const rec = {
  id: "po-lang-1",
  currency_code: "USD",
  created_at: "2026-12-31T00:00:00Z",
  form_data: { form: { loadingReport: "Loading at Kashgar", paymentReport: "TT at sight", remarks: "Final report" }, goodsEntries: [] },
  translations: { loading_report: { ur: "کاشغر میں لوڈنگ" }, remarks: { ur: "حتمی رپورٹ" } },
};
const opts = (lang: "en" | "ur"): MapOptions => ({ docType: "purchase_invoice", lang, orientation: "portrait", branding: { entityName: "DGT" } as any });

describe("trade document report texts follow the document language", () => {
  it("Urdu prints the approved Urdu text and keeps the saved text where no translation exists", () => {
    const input = purchaseOrderToTradeInput(rec, opts("ur"));
    expect(input.bookingReports?.loading).toBe("کاشغر میں لوڈنگ");
    expect(input.bookingReports?.payment).toBe("TT at sight");
    expect(input.bookingReports?.final).toBe("حتمی رپورٹ");
    expect(input.notes).toBe("حتمی رپورٹ");
  });
  it("English prints the saved text", () => {
    const input = purchaseOrderToTradeInput(rec, opts("en"));
    expect(input.bookingReports?.loading).toBe("Loading at Kashgar");
    expect(input.notes).toBe("Final report");
  });
});
