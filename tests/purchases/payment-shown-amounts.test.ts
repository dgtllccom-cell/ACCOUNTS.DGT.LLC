import { describe, expect, it } from "vitest";
import { paymentShownAmounts } from "@/lib/purchases/bill-fx";

/** The owner's bill of 17-Dec-2026: PKR 20,250,000 ÷ 78.3 = AED 258,620.69, two payments saved in AED with the rate already inverted. */
const toLocal = 1 / 78.3;

describe("a payment is shown in the currency the bill was made in", () => {
  it("AED 100,000 on a ÷ 78.3 rupee bill is PKR 7,830,000, not 1,277.14", () => {
    const a = paymentShownAmounts({ amount: 100000, currency_code: "AED", exchange_rate: toLocal }, "PKR", "AED", toLocal);
    expect(a.bill).toBeCloseTo(7_830_000, 2); expect(a.local).toBe(100000);
  });
  it("an exact bill amount wins over any rate", () => {
    expect(paymentShownAmounts({ amount: 637.755, currency_code: "AED", exchange_rate: 1 / 78.4, applied_purchase_amount: 50000 }, "PKR", "AED", toLocal)).toEqual({ bill: 50000, local: 637.755 });
  });
  it("dollar bills keep working both ways", () => {
    expect(paymentShownAmounts({ amount: 3672.5, currency_code: "AED", exchange_rate: 3.6725, base_currency_amount: 3672.5 }, "USD", "AED", 3.6725)).toEqual({ bill: 1000, local: 3672.5 });
    expect(paymentShownAmounts({ amount: 1000, currency_code: "USD", exchange_rate: 3.67, base_currency_amount: 3670 }, "USD", "AED", 3.6725)).toEqual({ bill: 1000, local: 3670 });
  });
  it("a bill in the branch currency is one to one", () => {
    expect(paymentShownAmounts({ amount: 500, currency_code: "AED", exchange_rate: 1 }, "AED", "AED", 1)).toEqual({ bill: 500, local: 500 });
  });
});
