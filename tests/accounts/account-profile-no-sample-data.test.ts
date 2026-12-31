import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The account profile once showed hard-coded sample documents (trade licence, Emirates ID, chamber number),
// a fixed 500,000 credit limit and "Dubai" as the province on EVERY account, and ignored the account's own
// address and Mobile/WhatsApp contacts. These guards keep fake values from coming back.
const src = readFileSync(join(process.cwd(), "features/accounts/components/account-profile-view.tsx"), "utf8");

describe("account profile shows only real account data", () => {
  it("has no hard-coded sample documents or credit limit", () => {
    for (const fake of ["CN-2894102", "100293847500003", "784-1985-1234567-1", "DXB-COC-88219", "500,000.00"]) {
      expect(src).not.toContain(fake);
    }
    expect(src).not.toMatch(/\|\| "Dubai"/);
  });

  it("reads the account's own address and contacts", () => {
    expect(src).toContain("liveAccount?.full_address");
    expect(src).toContain("reportRow?.addressCountry");
    expect(src).toMatch(/mobile\|whats\|phone/);
    expect(src).toContain("{registeredAddress ||");
    expect(src).toContain('"acct.apv_no_documents"');
  });
});
