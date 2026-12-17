import { describe, expect, it } from "vitest";
import { canEmailRecipient, mailRoleOf } from "@/lib/email/recipient-scope";

const user = (countryId: string, countryBranchId: string | null = null, cityBranchId: string | null = null) =>
  [{ role: "staff", countryId, countryBranchId, cityBranchId }];
const login = (role: string, countryId: string, countryBranchId: string | null = null, cityBranchId: string | null = null) =>
  ({ isSuperAdmin: false, assignments: [{ role, countryId, countryBranchId, cityBranchId }] });

describe("email recipient directory scope", () => {
  it("shows the Super Admin every user", () => {
    expect(canEmailRecipient({ isSuperAdmin: true, assignments: [] }, [])).toBe(true);
  });
  it("keeps a Country Admin inside the country", () => {
    expect(canEmailRecipient(login("country_admin", "pk"), user("pk", "a", "b"))).toBe(true);
    expect(canEmailRecipient(login("country_admin", "pk"), user("ae"))).toBe(false);
  });
  it("keeps a City Branch Admin and an ordinary user inside their own branch", () => {
    for (const role of ["city_branch_admin", "staff_user"]) {
      expect(canEmailRecipient(login(role, "pk", "main", "quetta"), user("pk", "main", "quetta"))).toBe(true);
      expect(canEmailRecipient(login(role, "pk", "main", "quetta"), user("pk", "main", "chaman"))).toBe(false);
    }
  });
  it("hides users with no assignment from everyone but the Super Admin", () => {
    expect(canEmailRecipient(login("country_admin", "pk"), [])).toBe(false);
  });
  it("picks one screen per role", () => {
    expect(mailRoleOf({ isSuperAdmin: true })).toBe("super_admin");
    expect(mailRoleOf({ roles: ["country_admin"] })).toBe("country_admin");
    expect(mailRoleOf({ roles: ["city_branch_admin"] })).toBe("branch_admin");
    expect(mailRoleOf({ roles: ["staff_user"] })).toBe("user");
  });
});
