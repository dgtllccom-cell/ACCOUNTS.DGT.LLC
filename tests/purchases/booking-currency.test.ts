import { describe, expect, it } from "vitest";
import { bookingCurrencies, bookingCurrencyMode } from "@/lib/purchases/booking-currency";
import { resolvePurchaseAmounts } from "@/lib/services/purchase-calculation-service";

// Shape of Production AE-001-0006 (2026-12-02): a USD bill settled in AED whose payment_currency column
// and form.purchaseCurrency copy were saved stale.
const staleRow = {
  currency_code: "USD",
  purchase_currency: "USD",
  payment_currency: "USD",
  exchange_rate: 3.6725,
  order_total: 193375,
  form_data: {
    form: { currencyType: "USD", purchaseCurrency: "AED", secondaryCurrency: "AED - UAE Dirham", exchangeRate: 3.6725 },
    goodsEntries: [{ purchaseCurrency: "AED", currencyType: "USD", totalAmount: 193375 }],
  },
};

describe("booking currency truth", () => {
  it("reads purchase → final from the form, not the stale columns", () => {
    expect(bookingCurrencies(staleRow)).toEqual({ purchase: "USD", final: "AED" });
  });

  it("falls back to the columns when the form names nothing, and leaves final empty when nothing names it", () => {
    expect(bookingCurrencies({ currency_code: "USD", payment_currency: "PKR" })).toEqual({ purchase: "USD", final: "PKR" });
    expect(bookingCurrencies({ currency_code: "USD" })).toEqual({ purchase: "USD", final: "" });
  });

  it("tolerates form_data saved as a JSON string", () => {
    expect(bookingCurrencies({ form_data: JSON.stringify(staleRow.form_data) })).toEqual({ purchase: "USD", final: "AED" });
  });

  it("the calculation service uses the same truth (USD purchase, AED final)", () => {
    const amounts = resolvePurchaseAmounts(staleRow as never);
    expect(amounts.purchaseCurrency).toBe("USD");
    expect(amounts.localCurrency).toBe("AED");
  });

  it("print currency mode: saved choice, Full by default", () => {
    expect(bookingCurrencyMode(staleRow)).toBe("full");
    expect(bookingCurrencyMode({ form_data: { form: { printCurrencyMode: "final" } } })).toBe("final");
    expect(bookingCurrencyMode({ form_data: { form: { printCurrencyMode: "FULL" } } })).toBe("full");
  });
});
