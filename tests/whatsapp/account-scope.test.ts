import { describe, expect, it } from "vitest";
import { samePhone, scopeRefusal } from "@/lib/whatsapp/account-scope";

const ids = { countryId: "c", countryBranchId: "m", cityBranchId: "b" };
const branchAdmin = { isSuperAdmin: false, roles: ["city_branch_admin"] };

describe("who may connect a WhatsApp number", () => {
  it("lets a branch admin connect a branch, never a company-wide or country number", () => {
    expect(scopeRefusal(branchAdmin, "city_branch", ids)).toBeNull();
    for (const scope of ["super_admin", "country", "country_branch"] as const) {
      expect(scopeRefusal(branchAdmin, scope, ids)).not.toBeNull();
    }
  });

  it("requires the branch to be chosen", () => {
    expect(scopeRefusal({ isSuperAdmin: true, roles: ["super_admin"] }, "city_branch", { ...ids, cityBranchId: null })).not.toBeNull();
  });

  it("compares numbers by their digits", () => {
    expect(samePhone("00971 54 481 6664", "+971 54 481 6664")).toBe(true);
    expect(samePhone("+971544816664", "+971544816665")).toBe(false);
  });
});
