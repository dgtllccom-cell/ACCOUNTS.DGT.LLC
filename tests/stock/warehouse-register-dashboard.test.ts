import { describe, expect, it } from "vitest";
import { warehouseDashboard, warehouseRegisterView } from "@/lib/stock/warehouse-register-dashboard";
import type { ErpSession } from "@/lib/auth/session";

const grant = (countryId: string | null, countryBranchId: string | null, cityBranchId: string | null) =>
  ({ countryId, countryBranchId, cityBranchId });
const session = (assignments: ReturnType<typeof grant>[]) => ({ assignments } as ErpSession);

describe("Warehouse Stock Register scopes", () => {
  it("does not assign narrower impersonation scopes to unassigned global logins", () => {
    const user = session([]);
    expect(warehouseRegisterView(user, { kind: "all" }, null)?.options).toEqual(["super_admin"]);
    expect(warehouseRegisterView(user, { kind: "all" }, "branch_admin")).toBeNull();
  });
  it("admits an assigned branch view but never widens country or branch grants", () => {
    const user = session([grant("ae", "main", "dubai")]);
    expect(warehouseRegisterView(user, { kind: "all" }, "branch_admin")?.location).toEqual({ cityBranchId: "dubai" });
    expect(warehouseRegisterView(user, { kind: "country", ids: ["ae"] }, "super_admin")).toBeNull();
    expect(warehouseRegisterView(user, { kind: "cityBranch", ids: ["dubai"] }, "country_admin")).toBeNull();
    expect(warehouseRegisterView(user, { kind: "country", ids: ["ae"] }, "country_admin")?.location).toEqual({ countryId: "ae" });
  });
});

describe("Warehouse Stock Register actual quantities", () => {
  const bills = [{
    id: "p1", countryId: "ae", countryName: "UAE", countryBranchId: "main", cityBranchId: "a",
    branchName: "Dubai", branchFullLabel: "Dubai",
    entries: [] as never[],
  }];
  const balances = [
    { inventory_unit: "Cartons", quantity_on_hand: 2500, quantity_reserved: 100, quantity_available: 2400, country_id: "ae", country_name: "UAE", city_branch_id: "a", city_branch_name: "Dubai" },
    { inventory_unit: "Bags", quantity_on_hand: 30, quantity_reserved: 0, quantity_available: 30, country_id: "ae", country_name: "UAE", city_branch_id: "a", city_branch_name: "Dubai" },
    { inventory_unit: null, quantity_on_hand: 900, quantity_reserved: 0, quantity_available: 900, country_id: "ae", city_branch_id: "a" },
  ];
  it("counts a bill once, separates cartons from bags and never relabels unclassified stock", () => {
    const r = warehouseDashboard("super_admin", bills, balances, [{ unit: "Cartons", loaded_quantity: 10 }], [], []);
    expect(r.groups).toEqual([{ id: "ae", label: "UAE", bills: 1, available: [{ unit: "Cartons", quantity: 2400 }, { unit: "Bags", quantity: 30 }] }]);
    expect(r.stockByUnit.find(x => x.unit === "Cartons")).toMatchObject({ available: 2400, reserved: 100, loading: 10, remaining: null });
    expect(r.missingStockUnits).toBe(true);
  });
  it("shows only exact stock attribution by bill creator in branch view", () => {
    const r = warehouseDashboard("branch_admin", bills, balances, [], [{
      bill_id: "p1", creator_id: "person", creator_name: "Recorded User",
    }], [
      { bill_id: "p1", unit: "Cartons", quantity: 1200 },
      { bill_id: "unknown", unit: "Bags", quantity: 100 },
    ]);
    expect(r.groups).toEqual([{ id: "person", label: "Recorded User", bills: 1, available: [{ unit: "Cartons", quantity: 1200 }] }]);
  });
});
