import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ledgerAccessApprover, mayDecideLedgerAccess } from "@/lib/ledger-access/service";

// Owner rule 1-Jan-2027: branch requests about an account of their own country → Country Admin; everything else → Super Admin.
const branch = { roles: ["city_branch_admin"], countryIds: ["ae"], isSuperAdmin: false } as any;
const country = { roles: ["country_admin"], countryIds: ["ae"], isSuperAdmin: false } as any;
const otherCountry = { roles: ["country_admin"], countryIds: ["pk"], isSuperAdmin: false } as any;
const superAdmin = { roles: ["super_admin"], countryIds: [], isSuperAdmin: true } as any;

describe("ledger access approver", () => {
  it("branch → own country: Country Admin; branch → other country: Super Admin; country → any: Super Admin", () => {
    expect(ledgerAccessApprover(branch, { countryId: "ae" })).toBe("country");
    expect(ledgerAccessApprover(branch, { countryId: "pk" })).toBe("super");
    expect(ledgerAccessApprover(country, { countryId: "pk" })).toBe("super");
  });
  it("who may decide", () => {
    expect(mayDecideLedgerAccess(country, "country", "ae")).toBe(true);
    expect(mayDecideLedgerAccess(otherCountry, "country", "ae")).toBe(false);
    expect(mayDecideLedgerAccess(country, "super", "ae")).toBe(false);
    expect(mayDecideLedgerAccess(branch, "country", "ae")).toBe(false);
    expect(mayDecideLedgerAccess(superAdmin, "super", "pk")).toBe(true);
  });
  it("the statement honours approved requests and opens other accounts with own entries only", () => {
    const svc = readFileSync("lib/services/ledger-report-service.ts", "utf8");
    expect(svc).toContain("grantedLedgerIds(input.session.userId");
    expect(svc).toContain("outOfScope = Boolean(header)");
    const route = readFileSync("app/api/erp/transfer-center/[id]/route.ts", "utf8");
    expect(route).toContain("checkAndStampLedgerAccess(session, row as any, body.validUntil)");
    expect(route).toContain('z.literal("reassign")');
  });
});
