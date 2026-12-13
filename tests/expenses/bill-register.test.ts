import { describe, expect, it } from "vitest";
import { billTotalInBranchCurrency } from "@/lib/expenses/bill-register";

describe("expense register bill total", () => {
  it("never converts an order total a second time", () => {
    // order_total is already AED; the USD rate must not be applied again
    expect(billTotalInBranchCurrency({ sourceLocalTotal: "464887.50", amount: 464887.5, currency: "USD", functionalCurrency: "AED", rate: 3.675 })).toBe(464887.5);
  });
  it("converts other bills with their saved rate, and refuses to guess one", () => {
    expect(billTotalInBranchCurrency({ amount: 100, currency: "USD", functionalCurrency: "AED", rate: 3.675 })).toBe(367.5);
    expect(billTotalInBranchCurrency({ amount: 100, currency: "USD", functionalCurrency: "AED" })).toBeNull();
    expect(billTotalInBranchCurrency({ amount: 100, currency: "AED", functionalCurrency: "AED" })).toBe(100);
  });
});
