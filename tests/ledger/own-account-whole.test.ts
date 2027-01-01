import { describe, expect, it } from "vitest";
import { accountOwnedBySession } from "@/lib/services/ledger-report-service";

// Owner rule 1-Jan-2027: an account of the login's own branch / country is shown whole; any other only with own entries.
describe("accountOwnedBySession", () => {
  it("branch login owns only its own branch's accounts", () => {
    const s = { cityBranchIds: ["dxb"], countryBranchIds: [], countryIds: ["ae"] };
    expect(accountOwnedBySession(s, { cityBranchId: "dxb", countryId: "ae" })).toBe(true);
    expect(accountOwnedBySession(s, { cityBranchId: "shj", countryId: "ae" })).toBe(false);
  });
  it("country login owns the accounts of its country", () => {
    const s = { cityBranchIds: [], countryBranchIds: [], countryIds: ["ae"] };
    expect(accountOwnedBySession(s, { cityBranchId: "shj", countryId: "ae" })).toBe(true);
    expect(accountOwnedBySession(s, { cityBranchId: "chm", countryId: "pk" })).toBe(false);
  });
});
