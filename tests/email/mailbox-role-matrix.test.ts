import { describe, it, expect } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import { canAccessScopedMailbox, canViewMailboxDirectory } from "@/lib/email/mailbox-scope";

type A = ErpSession["assignments"][number];
const base = { clearingAgentId: null, ledgerVisibility: "scoped", operationalDomain: "business", mobileProfile: "standard" } as const;
const asg = (role: A["role"], countryId: string, countryBranchId: string | null, cityBranchId: string | null): A =>
  ({ role, countryId, countryBranchId, cityBranchId, ...base }) as A;

const superAdmin = { isSuperAdmin: true, assignments: [] };
const countryAdmin = { isSuperAdmin: false, assignments: [asg("country_admin", "PK", null, null)] };
const branchAdmin = { isSuperAdmin: false, assignments: [asg("city_branch_admin", "PK", "PK-1", "Quetta")] };

const boxes = {
  ownBranch: { countryId: "PK", countryBranchId: "PK-1", cityBranchId: "Quetta", scope: "city_branch" },
  siblingBranch: { countryId: "PK", countryBranchId: "PK-1", cityBranchId: "Chaman", scope: "city_branch" },
  otherCountry: { countryId: "AE", countryBranchId: "AE-1", cityBranchId: "Dubai", scope: "city_branch" },
  superAdminBox: { countryId: null, countryBranchId: null, cityBranchId: null, scope: "super_admin" }
};

describe("mailbox access by administrator role", () => {
  it("Super Admin: every mailbox, including the Super Admin mailbox", () => {
    for (const b of Object.values(boxes)) expect(canAccessScopedMailbox(superAdmin as any, b)).toBe(true);
    expect(canViewMailboxDirectory(superAdmin as any)).toBe(true);
  });

  it("Country Admin: own country only; Super Admin mailbox hidden", () => {
    expect(canAccessScopedMailbox(countryAdmin as any, boxes.ownBranch)).toBe(true);
    expect(canAccessScopedMailbox(countryAdmin as any, boxes.siblingBranch)).toBe(true);
    expect(canAccessScopedMailbox(countryAdmin as any, boxes.otherCountry)).toBe(false);
    expect(canAccessScopedMailbox(countryAdmin as any, boxes.superAdminBox)).toBe(false);
  });

  it("Branch Admin: own branch only; sibling, other country and Super Admin mailbox denied", () => {
    expect(canAccessScopedMailbox(branchAdmin as any, boxes.ownBranch)).toBe(true);
    expect(canAccessScopedMailbox(branchAdmin as any, boxes.siblingBranch)).toBe(false);
    expect(canAccessScopedMailbox(branchAdmin as any, boxes.otherCountry)).toBe(false);
    expect(canAccessScopedMailbox(branchAdmin as any, boxes.superAdminBox)).toBe(false);
  });

  it("a user with no admin assignment cannot open the mailbox directory", () => {
    expect(canViewMailboxDirectory({ isSuperAdmin: false, assignments: [] } as any)).toBe(false);
  });
});
