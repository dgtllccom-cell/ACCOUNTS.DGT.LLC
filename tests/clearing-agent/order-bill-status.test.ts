import { billNumber, keepWrittenBills, withPlaces } from "@/lib/clearing/order-expense-bills";
import { describe, expect, it } from "vitest";
import { ORDER_BILL_TYPES, orderBillHref } from "@/features/clearing-agent/components/order-bill-status";

describe("customer order → expense bill links", () => {
  it("the four bill types map to their pages and bill categories (the registers' own categories)", () => {
    expect(ORDER_BILL_TYPES.map((b) => [b.key, b.billTitle, b.href])).toEqual([
      ["customs", "customs_expenses", "/dashboard/clearing-agent/customs-expenses"],
      ["truck", "truck_expenses", "/dashboard/clearing-agent/truck-expenses"],
      ["customer", "customer_expenses", "/dashboard/clearing-agent/customer-expenses"],
      ["other", "other_expenses", "/dashboard/clearing-agent/other-expenses"],
    ]);
  });

  it("orderBillHref carries the order context (and the bill to open), skipping empty values", () => {
    const href = orderBillHref("truck", { orderId: "o-1", orderNo: "CO 2026/001", truckNo: "LES-123", driver: "", billId: null, date: "2026-10-28" });
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe("/dashboard/clearing-agent/truck-expenses");
    expect(Object.fromEntries(url.searchParams)).toEqual({ orderId: "o-1", orderNo: "CO 2026/001", truckNo: "LES-123", date: "2026-10-28" });
    expect(new URL(orderBillHref("customs", { orderId: "o-1", orderNo: "X", billId: "b-9" }), "http://x").searchParams.get("billId")).toBe("b-9");
  });
});

describe("number of a bill in its order", () => {
  const ser = (n: number) => ({ superAdmin: `EXP-SA-${n}`, country: "", branch: "", entry: `EXP/${n}` }), o = { order_no: "CL-ORD-202612-0008", expense_bills: [{ key: "b", amount: "5", serials: ser(10) }, { key: "a", amount: "5", serials: ser(9) }] } as never;
  it("is the order's last number with the place of the bill, and does not move when a bill is added", () => {
    expect(["a", "b"].map((key) => billNumber(o, { key } as never))).toEqual(["0008(1)", "0008(2)"]);
  });
  it("stays the same when the bill gets new serials with its branch, and when another bill is dropped", () => {
    const [a, b, c] = withPlaces([1, 2, 3].map((n) => ({ key: `k${n}`, amount: "5", serials: ser(n) })) as never), order = (l: unknown[]) => ({ order_no: "DAMO-2026-16-005", expense_bills: l }) as never;
    const moved = { ...b, serials: ser(9) };
    expect([a, moved, c].map((x) => billNumber(order([a, moved, c]), { key: x.key } as never))).toEqual(["005(1)", "005(2)", "005(3)"]);
    expect(billNumber(order([a, c]), { key: "k3" } as never)).toBe("005(3)");
    expect(withPlaces([a, c, { key: "k4", serials: ser(4) }] as never).at(-1)?.no).toBe(4);
    expect(keepWrittenBills([b], [{ ...b, no: undefined }])[0].no).toBe(2);
  });
  it("old bills with an entry serial only, and other forms of order numbers, do not break it", () => {
    const l = [{ key: "a", amount: "5", serials: { entry: "E/2" } }, { key: "b", amount: "5", serials: { entry: "E/10" } }];
    expect(billNumber({ order_no: "DXB/26/008", expense_bills: l }, { key: "b" } as never)).toBe("008(2)");
    expect(billNumber({ order_no: null, expense_bills: l }, { key: "a" } as never)).toBe("(1)");
    expect(billNumber({ order_no: "X-1", expense_bills: [] }, { key: "a" } as never)).toBe("");
  });
});
