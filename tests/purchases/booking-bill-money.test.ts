import { describe, expect, it } from "vitest";
import { bookingBillMoney } from "@/lib/purchases/booking-bill-money";
import { bookingCountryTotals } from "@/lib/purchase-ui/booking-country-totals";
import { reportsToPayRows } from "@/features/purchases/components/purchase-payments-approved-header";

// A rupee bill: order_total is saved in AED, the paid columns in PKR, remaining_due in AED until the first payment (owner, 1-Jan-2027)
const pkr = (over: Record<string, unknown> = {}) => ({
  countryName: "United Arab Emirates", currency: "PKR", currency_code: "PKR", finalCurrency: "AED", exchange_rate: 78.5, order_total: 257961.78, purchaseAmount: 20250000, finalAmount: 257961.78,
  advance_paid: 0, remaining_paid: 0, credit_amount: 7830000, remaining_due: 12420000,
  form_data: { form: { paymentType: "Credit", currencyType: "PKR", secondaryCurrency: "AED", operator: "/" }, goodsEntries: [{ totalAmount: 20250000, finalAmount: 257961.78, op: "/" }] }, ...over,
});

describe("money of a purchase booking", () => {
  it("counts a credit payment and never compares PKR with AED", () => {
    expect(bookingBillMoney(pkr())).toMatchObject({ currency: "PKR", total: 20250000, paid: 7830000, due: 12420000, paidFinal: 99745.22, dueFinal: 158216.56, state: "partial" });
  });
  it("an unpaid bill owes its whole amount in its own currency although remaining_due still holds the AED figure", () => {
    const row = pkr({ credit_amount: 0, remaining_due: 257961.78 });
    expect(bookingBillMoney(row)).toMatchObject({ paid: 0, due: 20250000, dueFinal: 257961.78, state: "pending" });
    expect(reportsToPayRows([row])[0]).toMatchObject({ currency: "AED", total: 257961.78, due: 257961.78, settled: false });
  });
  it("a bill fully paid on credit is completed", () => {
    expect(bookingBillMoney(pkr({ credit_amount: 20250000, remaining_due: 0 }))).toMatchObject({ due: 0, dueFinal: 0, state: "completed" });
  });
  it("the country card adds credit payments, converted with the bill's own ÷ rate", () => {
    const [uae] = bookingCountryTotals([pkr()]);
    expect(uae.currency).toBe("AED");
    expect(uae.purchaseAmount).toBeCloseTo(257961.78, 2);
    expect(uae.paidAmount).toBeCloseTo(99745.22, 1);
  });
});
