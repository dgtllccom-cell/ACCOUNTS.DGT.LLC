import { describe, expect, it } from "vitest";
import { buildPurchaseBookingOrderSheetHtml, bookingSheetScope } from "@/lib/reports/purchase-booking-order-sheet";

// AE-001-0006 as saved on Production (2 Dec 2026): USD purchase, AED final, stale copies say payment_currency USD / line purchaseCurrency AED.
const AE0006 = {
  id: "x", purchase_order_no: "AE-001-0006", purchase_contract_no: "AE-001-0006", currency_code: "USD", payment_currency: "USD",
  exchange_rate: "3.675", order_total: "710653.125", total_goods_original: "193375", payment_status: "pending", ledger_posting_status: "draft",
  form_data: {
    form: { currencyType: "USD", purchaseCurrency: "AED", secondaryCurrency: "AED", exchangeRate: 3.675, operator: "*", advancePercent: 10,
      countryName: "United Arab Emirates", branchName: "Dubai City Branch", paymentType: "Advance", paymentReport: "Advance due on 5 Dec",
      loadingReport: "Loading at Jebel Ali", quantityReport: "1,300 cartons checked" },
    goodsEntries: [{ goodsName: "Cashew Kernel", origin: "Vietnam", qtyNo: 1300, qtyName: "CARTONS", coursePrice: 148.75, totalAmount: 193375,
      finalAmount: 710653.125, currencyType: "USD", purchaseCurrency: "AED", exchangeRate: 3.675, grossWeight: 26000, netWeight: 26000 }],
    reports: [{ name: "Payment follow-up", templateType: "payment", description: "first advance", notes: "" }],
  },
};

describe("Purchase Booking Order sheet", () => {
  it("full currency: purchase USD → rate → final AED, never swapped", () => {
    const html = buildPurchaseBookingOrderSheetHtml(AE0006, { lang: "en", currencyMode: "full", scopeLevel: "global", printedBy: "Owner", printedRole: "Super Admin" });
    expect(html).toContain("193,375.00 USD");
    expect(html).toContain("710,653.13 AED");
    expect(html).not.toContain("193,375.00 AED");
    expect(html).not.toContain("710,653.13 USD");
    expect(html).toContain("PRICE (USD)");
    expect(html).toContain("FULL CURRENCY");
    // the three reports sit in their own cards, with the saved report text
    for (const s of ["PAYMENT DETAILS", "LOADING DETAILS", "QUANTITY REPORT", "Advance due on 5 Dec", "Loading at Jebel Ali", "1,300 cartons checked", "Payment follow-up"]) expect(html).toContain(s);
    expect(html).toContain("All Countries (Global)");
    expect(html).toContain("Owner · Super Admin");
  });

  it("final currency only: no purchase currency amounts, no rate column", () => {
    const html = buildPurchaseBookingOrderSheetHtml(AE0006, { lang: "en", currencyMode: "final", scopeLevel: "branch" });
    expect(html).toContain("710,653.13 AED");
    expect(html).not.toContain("193,375.00");
    expect(html).not.toContain("PRICE (USD)");
    expect(html).toContain("PRICE (AED)");
    expect(html).toContain("FINAL CURRENCY ONLY");
    expect(html).toContain("United Arab Emirates / Dubai City Branch");
  });

  it("without an explicit choice the print follows the mode saved on the booking", () => {
    const saved = { ...AE0006, form_data: { ...AE0006.form_data, form: { ...AE0006.form_data.form, printCurrencyMode: "final" } } };
    const html = buildPurchaseBookingOrderSheetHtml(saved, { lang: "en" });
    expect(html).toContain("FINAL CURRENCY ONLY");
    expect(html).not.toContain("193,375.00");
    expect(buildPurchaseBookingOrderSheetHtml(saved, { lang: "en", currencyMode: "full" })).toContain("193,375.00");
  });

  it("translates the sheet labels (Urdu) and keeps the data as saved", () => {
    const html = buildPurchaseBookingOrderSheetHtml(AE0006, { lang: "ur", currencyMode: "full" });
    expect(html).toContain("مقدار کی رپورٹ");
    expect(html).toContain("Cashew Kernel");
    expect(html).not.toMatch(/translation pending/i);
  });

  it("scope line follows the printing user's level", () => {
    expect(bookingSheetScope("global", "UAE", "Dubai")).toEqual({ country: "All Countries (Global)", branch: "" });
    expect(bookingSheetScope("country", "UAE", "Dubai")).toEqual({ country: "UAE", branch: "" });
    expect(bookingSheetScope("branch", "UAE", "Dubai")).toEqual({ country: "UAE", branch: "Dubai" });
  });
});
