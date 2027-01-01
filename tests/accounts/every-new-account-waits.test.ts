import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mayAcceptAccount, type WaitingAccount } from "@/lib/approval/account-acceptance";

// Owner rule 1-Jan-2027: every new account is saved red and waits; a Branch, Country or Super Admin of its scope accepts it.
const route = readFileSync("app/api/erp/accounting/accounts/route.ts", "utf8");

const waiting = (over: Partial<WaitingAccount> = {}): WaitingAccount => ({
  id: "a1", code: "AE-AEDU-C-012", name: "Asad Ke Kha Foodstuff Trading", status: "pending_approval", account_number: "ACC-000090",
  country_id: "ae", city_branch_id: "dxb", operational_domain: "business", request_id: null, request_status: null, after_data: null,
  reason: null, requested_by: null, requested_by_name: null, created_at: "2027-01-01", ...over,
});
const session = (over: Record<string, unknown>) => ({ userId: "u1", isSuperAdmin: false, roles: [], permissions: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], operationalDomains: ["business"], ...over }) as any;

describe("every new account waits for acceptance", () => {
  it("the create route saves every new account as pending_approval", () => {
    expect(route).toContain("const EVERY_NEW_ACCOUNT_WAITS = true;");
    expect(route).toContain("const approvalRequired = EVERY_NEW_ACCOUNT_WAITS ||");
  });

  it("a Branch Admin may accept an account of their own branch, not of another branch", () => {
    const admin = session({ roles: ["city_branch_admin"], cityBranchIds: ["dxb"], countryIds: ["ae"] });
    expect(mayAcceptAccount(admin, waiting())).toBe(true);
    expect(mayAcceptAccount(admin, waiting({ city_branch_id: "shj" }))).toBe(false);
  });

  it("a plain user cannot accept, the Super Admin can, and an active account is not waiting", () => {
    expect(mayAcceptAccount(session({ roles: ["data_entry"], cityBranchIds: ["dxb"] }), waiting())).toBe(false);
    expect(mayAcceptAccount(session({ isSuperAdmin: true }), waiting())).toBe(true);
    expect(mayAcceptAccount(session({ isSuperAdmin: true }), waiting({ status: "active" }))).toBe(false);
  });
});
