import { describe, expect, it } from "vitest";
import { boardTotals, filterRows, goodsPosition, groupRows, isFullyPaid, localPurchasePaid, type BoardRow } from "@/lib/transfer-board/model";

const row = (over: Partial<BoardRow> = {}): BoardRow => ({
  id: "1", kind: "purchase_booking", bookingNo: "AE-001-0005", billNo: "DUBAI-0005", superSerial: "SA-1", countrySerial: "AE-1", branchSerial: "B-1",
  date: "2026-12-13", countryId: "ae", countryName: "UAE", branchId: "dxb", branchName: "Dubai", userId: "u1", userName: "Asmat",
  purchaseAccount: { name: "Al Ras", code: "ACC-44" }, salesAccount: { name: "Dalian", code: "ACC-42" },
  goodsName: "Walnut", unit: "CARTONS", qty: 2500, grossKg: 25625, netKg: 25000, transport: null,
  bill: { currency: "USD", total: 116250, advance: 58125, paid: 58125, remaining: 58125 },
  goods: goodsPosition({ billQty: 2500, entered: 0, goneOut: 0 }), payments: [], editHref: "/x", ...over,
});

describe("transfer board model", () => {
  it("goods position follows real quantities", () => {
    expect(goodsPosition({ billQty: 100, entered: 0, goneOut: 0, loaded: 100, mode: "By Sea" }).stage).toBe("at_sea");
    expect(goodsPosition({ billQty: 100, entered: 0, goneOut: 0, loaded: 50, mode: "By Road" }).stage).toBe("on_road");
    const p = goodsPosition({ billQty: 1000, entered: 1000, goneOut: 100, inStore: 900 });
    expect(p).toMatchObject({ stage: "in_store", balance: 900, pending: 0, goneOut: 100 });
    expect(goodsPosition({ billQty: 10, entered: 10, goneOut: 10, inStore: 0 }).stage).toBe("out");
    expect(goodsPosition({ billQty: 10, entered: 0, goneOut: 0 }).stage).toBe("loading");
  });

  it("local purchase paid never counts a credit transfer as paid", () => {
    expect(localPurchasePaid({ finalCost: 1000, postedPaid: 0, postedCount: 0, paymentMode: "Credit (Due: 2027-01-11)", status: "posted", advanceAmount: 0 })).toBe(0);
    expect(localPurchasePaid({ finalCost: 1000, postedPaid: 300, postedCount: 1, paymentMode: "Credit", status: "posted", advanceAmount: 0 })).toBe(300);
    expect(localPurchasePaid({ finalCost: 1000, postedPaid: 0, postedCount: 0, paymentMode: "Advance", status: "posted", advanceAmount: 400 })).toBe(400);
  });

  it("filters outstanding / fully paid and searches every column", () => {
    const paid = row({ id: "2", bookingNo: "AE-001-0007", bill: { currency: "USD", total: 10, advance: 0, paid: 10, remaining: 0 } });
    const rows = [row(), paid];
    expect(isFullyPaid(paid)).toBe(true);
    expect(filterRows(rows, "outstanding", "").map((r) => r.id)).toEqual(["1"]);
    expect(filterRows(rows, "paid", "").map((r) => r.id)).toEqual(["2"]);
    expect(filterRows(rows, "all", "dalian")).toHaveLength(2);
    expect(filterRows(rows, "all", "0007").map((r) => r.id)).toEqual(["2"]);
  });

  it("panel 2 groups by role and never adds different currencies", () => {
    const rows = [row(), row({ id: "2", countryId: "pk", countryName: "Pakistan", branchId: "khi", branchName: "Karachi", userId: "u2", userName: "Ali", bill: { currency: "PKR", total: 500, advance: 0, paid: 0, remaining: 500 } }),
      row({ id: "3", bill: { currency: "AED", total: 100, advance: 0, paid: 0, remaining: 100 } })];
    const byCountry = groupRows(rows, "super");
    expect(byCountry[0]).toMatchObject({ label: "UAE", bills: 2 });
    expect(byCountry[0].totals).toEqual([{ currency: "USD", amount: 116250 }, { currency: "AED", amount: 100 }]);
    expect(groupRows(rows, "country").map((g) => g.label)).toEqual(["Dubai", "Karachi"]);
    expect(groupRows(rows, "branch").map((g) => g.label)).toEqual(["Asmat", "Ali"]);
    const t = boardTotals(rows);
    expect(t.bills).toBe(3);
    expect(t.open).toBe(3);
  });
});
