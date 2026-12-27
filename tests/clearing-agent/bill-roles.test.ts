import { describe, expect, it } from "vitest";
import { billLevelOf, mayPostOrderBills } from "@/lib/clearing/bill-roles";

describe("who sees and posts order bills", () => {
  it("lets the three admins post, and nobody else", () => {
    for (const r of ["country_admin", "main_branch_admin", "city_branch_admin", "shipping_super_admin"]) expect(mayPostOrderBills({ roles: [r] }), r).toBe(true);
    for (const r of ["city_branch_user", "accountant", "cashier", "agent_user"]) expect(mayPostOrderBills({ roles: [r] }), r).toBe(false);
    expect(mayPostOrderBills({ isSuperAdmin: true, roles: [] })).toBe(true); expect(mayPostOrderBills(null)).toBe(false);
  });
  it("gives every login its own report", () => {
    expect([{ isSuperAdmin: true }, { roles: ["country_admin"] }, { roles: ["main_branch_admin"] }, { roles: ["city_branch_admin"] }, { roles: ["city_branch_user"] }, null].map(billLevelOf)).toEqual(["super", "country", "country", "branch", "branch", "branch"]);
  });
});
