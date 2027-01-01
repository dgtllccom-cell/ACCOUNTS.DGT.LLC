import { describe, expect, it } from "vitest";
import { laneExpenseBills, mayAddExpenseBillUnpaid } from "@/lib/purchases/lane-expense-bills";

const done = [{ id: "d1", serial_no: "TRK-000001", expense_kind: "truck", created_at: "2026-12-30", base_currency: "AED", total: 850, transferred_to_roznamcha: false }, { id: "d2", serial_no: "OTH-000001", expense_kind: "other", created_at: "2026-12-31", base_currency: "AED", total: 40 }];
const types = [
  { id: "t2", lane_id: "L1", expense_kind: "other", type_label: "Fumigation", status: "completed", expenses_bill_id: "d2" },
  { id: "t3", lane_id: "L1", expense_kind: "customs", type_label: "Customs", status: "pending" },
];
describe("expense bills of a journal load", () => {
  it("lists the completed bills and the types still waiting for an amount, on the load they were added to", () => {
    const lanes = new Set(["L1", "L2"]);
    expect(laneExpenseBills({ id: "L1" }, lanes, done, types, true).map((b) => [b.id, b.serialNo, (b as any).label, (b as any).pending])).toEqual([["d1", "TRK-000001", undefined, undefined], ["d2", "OTH-000001", "Fumigation", undefined], ["t3", "", undefined, true]]);
    expect(laneExpenseBills({ id: "L2" }, lanes, done, types, true).map((b) => b.id)).toEqual(["d1"]);
  });
  it("keeps the amount from a reader who may not see the money", () => { expect(laneExpenseBills({ id: "L1" }, new Set(["L1"]), done, types, false).some((b) => "total" in b)).toBe(false); });
  it("frees Super Admin and Country Admin from the payment lock, nobody else", () => {
    expect([{ isSuperAdmin: true }, { roles: ["country_admin"] }, { roles: ["country_user"] }, { roles: ["city_branch_admin"] }, null].map(mayAddExpenseBillUnpaid)).toEqual([true, true, false, false, false]);
  });
});
