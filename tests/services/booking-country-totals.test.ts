import { describe, expect, it } from "vitest";
import { bookingCountryKey, bookingCountryTotals } from "@/lib/purchase-ui/booking-country-totals";

describe("Purchase Booking country card", () => {
  it("keeps missing countries together and out of the UAE filter even if destination is UAE", () => {
    const rows = [
      { countryName: "United Arab Emirates", finalCurrency: "AED", finalAmount: 25 },
      { countryName: "-", finalCurrency: "AED", finalAmount: 10, form_data: { form: { destinationCountry: "United Arab Emirates", secondaryCurrency: "AED" } } },
      { countryName: "N/A", finalCurrency: "AED", finalAmount: 5 },
    ];
    const totals = bookingCountryTotals(rows);
    expect(totals.find(row => row.country === "United Arab Emirates")).toMatchObject({ bills: 1, purchaseAmount: 25 });
    expect(totals.find(row => row.country === "-")).toMatchObject({ bills: 2, purchaseAmount: 15 });
    expect(rows.filter(row => bookingCountryKey(row.countryName) === "-")).toHaveLength(2);
  });

  it("keeps final currencies separate within a country and preserves per-bill conversion", () => {
    expect(bookingCountryTotals([
      { countryName: "Pakistan", finalCurrency: "PKR", finalAmount: 1000, advance_paid: 2, exchange_rate: 100 },
      { countryName: "Pakistan", finalCurrency: "usd", finalAmount: 10, remaining_paid: 3 },
      { countryName: "Pakistan", form_data: { form: { secondaryCurrency: "USD US Dollar" } }, purchaseAmount: 5 },
    ])).toEqual([
      expect.objectContaining({ country: "Pakistan", currency: "PKR", bills: 1, purchaseAmount: 1000, paidAmount: 200 }),
      expect.objectContaining({ country: "Pakistan", currency: "USD", bills: 2, purchaseAmount: 15, paidAmount: 3 }),
    ]);
  });

  it("counts bills with unknown currency without inventing a monetary total, and preserves explicit zero", () => {
    expect(bookingCountryTotals([
      { countryName: "Pakistan", finalAmount: 50 },
      { countryName: "Pakistan", finalCurrency: "PKR", finalAmount: 0, purchaseAmount: 70 },
    ])).toEqual([
      expect.objectContaining({ currency: null, bills: 1, purchaseAmount: null, paidAmount: null }),
      expect.objectContaining({ currency: "PKR", bills: 1, purchaseAmount: 0 }),
    ]);
  });
});
