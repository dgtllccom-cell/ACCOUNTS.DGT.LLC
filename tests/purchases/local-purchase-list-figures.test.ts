import { describe, expect, it } from "vitest";
import { dayAfter, localPurchaseBillDate, localPurchaseListFigures, localPurchaseListTerms } from "@/lib/purchases/local-purchase-list-figures";

const line = { size: "-", brand: "NIL", origin: "Local", rateType: "per_kg", divideKgs: 1, netWeight: 21000, totalGrossWeight: 21525, purchaseRate: 17 };

describe("figures of the Local Purchase list", () => {
  it("reads weights, divide and the price per kilogram, and leaves out empty names", () => {
    expect(localPurchaseListFigures({ line_items: [line] })).toEqual({
      sizes: [], brands: [], origins: ["Local"], gross: 21525, net: 21000, divide: { weight: 1, units: 21000 }, price: { from: 17, to: 17, basis: "kg" }, divideUnitPrice: null,
    });
  });
  it("divided by the ton it also says the price of a ton", () => {
    const f = localPurchaseListFigures({ line_items: [{ ...line, divideKgs: 1000 }] });
    expect(f.divide).toEqual({ weight: 1000, units: 21 });
    expect(f.divideUnitPrice).toBe(17000);
  });
  it("does not mix lines that are divided or priced differently", () => {
    const f = localPurchaseListFigures({ line_items: [line, { ...line, divideKgs: 50, purchaseRate: 15.5, rateType: "per_bag" }] });
    expect(f.net).toBe(42000);
    expect(f.divide).toBeNull();
    expect(f.price).toEqual({ from: 15.5, to: 17, basis: null });
    expect(f.divideUnitPrice).toBeNull();
  });
  it("reads an older bill without goods lines from the bill itself", () => {
    expect(localPurchaseListFigures({ brand: "A", size: "18/20", net_weight: "100.0000", total_gross_weight: "110", divide_kgs: "50", purchase_rate: "2", rate_type: "per_kg" }))
      .toMatchObject({ brands: ["A"], sizes: ["18/20"], gross: 110, net: 100, divide: { weight: 50, units: 2 }, divideUnitPrice: 100 });
  });
  it("gives the credit days and due date only from the bill", () => {
    expect(localPurchaseListTerms({ payment_mode: "Credit (Due: 2027-01-30)", loading_details: { paymentPlan: { creditDays: 30 } } })).toEqual({ credit: true, days: 30, due: "2027-01-30" });
    expect(localPurchaseListTerms({ payment_mode: "Cash" })).toEqual({ credit: false, days: 0, due: "" });
  });
  it("shows the date written on the bill, else the day it was entered", () => {
    const row = { created_at: "2026-12-31T01:23:00Z" };
    expect(localPurchaseBillDate(row)).toBe("2026-12-31");
    expect(localPurchaseBillDate({ ...row, loading_details: '{"billDate":"2026-11-14"}' })).toBe("2026-11-14");
    expect(dayAfter("2026-11-14", 30)).toBe("2026-12-14");
    expect(dayAfter("", 30)).toBe("");
  });
});
