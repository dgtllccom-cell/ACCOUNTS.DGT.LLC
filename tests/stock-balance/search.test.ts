import { describe, expect, it } from "vitest";
import { matchesSearch } from "@/lib/stock-balance/views";
import type { BalanceBill, BalanceSale } from "@/lib/services/stock-balance-report-service";

const sale = { salesBillNo: "SO-7", goodsName: "Almond", buyerAccount: "Karim Traders", sellerAccount: "", truckBillNo: "TRK-9", lotNo: "L-2" } as BalanceSale;
const bill = {
  billNo: "AE-001-0007", manualBillNo: "DUBAI-0007", purchaseAccountName: "Batam Wala", originCountry: "Afghanistan", sales: [sale],
  entries: [{ goodsName: "بادام", brand: "Royal", origin: "Herat", lotNo: "LOT-12", lotRef: null }],
} as unknown as BalanceBill;

describe("stock report search box", () => {
  it.each(["ae-001-0007", "DUBAI", "batam", "afghan", "بادام", "royal", "lot-12", "SO-7", "trk-9", "royal lot-12", "  "])("finds the bill by %s", (q) => {
    expect(matchesSearch(bill, q)).toBe(true);
  });
  it("needs every word and does not match unrelated text", () => {
    expect(matchesSearch(bill, "royal walnut")).toBe(false);
    expect(matchesSearch(sale, "karim")).toBe(true);
    expect(matchesSearch(sale, "batam")).toBe(false);
  });
});
