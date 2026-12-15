import { describe, it, expect } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import { canAccessScopedMailbox, canViewMailboxDirectory, mailboxOrganization } from "@/lib/email/mailbox-scope";

const primary = { countryId: "AE", countryBranchId: "AE-1", cityBranchId: "Dubai", scope: "city_branch" };
const peer = { ...primary, cityBranchId: "Sharjah" };
const foreign = { ...primary, countryId: "PK", countryBranchId: "PK-1", cityBranchId: "Quetta" };
const mainBox = { ...primary, cityBranchId: null, scope: "country_branch" };
const globalBox = { scope: "super_admin" };
function assignment(role: ErpSession["assignments"][number]["role"], cityBranchId: string | null = null) {
  return { role, countryId: "AE", countryBranchId: cityBranchId || role === "main_branch_admin" ? "AE-1" : null,
    cityBranchId, clearingAgentId: null, ledgerVisibility: "scoped", operationalDomain: "business",
    mobileProfile: "standard" } satisfies ErpSession["assignments"][number];
}

describe("mailbox role boundary", () => {
  it("allows global admin across countries and global boxes", () => {
    const s = { isSuperAdmin: true, assignments: [] };
    for (const box of [primary, foreign, globalBox]) expect(canAccessScopedMailbox(s, box)).toBe(true);
  });
  it("allows a real country admin across its branches only", () => {
    const s = { isSuperAdmin: false, assignments: [assignment("country_admin")] };
    expect(canViewMailboxDirectory(s)).toBe(true);
    expect([primary, peer, mainBox, foreign, globalBox].map(b => canAccessScopedMailbox(s, b)))
      .toEqual([true, true, true, false, false]);
  });
  it("does not promote a city admin via inherited parent or country IDs", () => {
    const s = { isSuperAdmin: false, assignments: [assignment("city_branch_admin", "Dubai")] };
    expect(canViewMailboxDirectory(s)).toBe(true);
    expect([primary, peer, mainBox, foreign].map(b => canAccessScopedMailbox(s, b)))
      .toEqual([true, false, false, false]);
  });
  it("keeps main-branch admin on the assigned branch mailbox", () => {
    const s = { isSuperAdmin: false, assignments: [assignment("main_branch_admin")] };
    expect([mainBox, primary, foreign].map(b => canAccessScopedMailbox(s, b))).toEqual([true, false, false]);
  });
  it("rejects absent or conflicting org IDs and rejects fake global scopes", () => {
    const s = { isSuperAdmin: false, assignments: [assignment("city_branch_admin", "Dubai")] };
    expect(canAccessScopedMailbox(s, {...primary, countryId: null})).toBe(false);
    expect(canAccessScopedMailbox(s, {...primary, countryBranchId: "other"})).toBe(false);
    expect(canAccessScopedMailbox(s, {...primary, scope: "super_admin"})).toBe(false);
    expect(canAccessScopedMailbox({ isSuperAdmin: false, assignments: [] }, primary)).toBe(false);
    expect(mailboxOrganization({country_id: "AE", city_branch_id: "Dubai"}).cityBranchId).toBe("Dubai");
  });
});
