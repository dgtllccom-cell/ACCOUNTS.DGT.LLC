import { describe, expect, it } from "vitest";
import { ownBranchOnly } from "@/lib/accounts/register-scope";

const base = { isSuperAdmin: false, roles: ["city_branch_admin"], countryIds: ["pk"], countryBranchIds: ["pk-main"], cityBranchIds: ["quetta"] };

describe("account register scope", () => {
  it("shows a city branch login only its own branch", () => {
    expect(ownBranchOnly(base)).toMatchObject({ countryIds: [], countryBranchIds: [], cityBranchIds: ["quetta"] });
  });

  it("leaves super, country and main-branch admins unchanged", () => {
    for (const viewer of [{ ...base, isSuperAdmin: true }, { ...base, roles: ["country_admin"] }, { ...base, roles: ["main_branch_admin"] }]) {
      expect(ownBranchOnly(viewer)).toBe(viewer);
    }
    const countryOnly = { ...base, cityBranchIds: [] };
    expect(ownBranchOnly(countryOnly)).toBe(countryOnly);
  });
});
