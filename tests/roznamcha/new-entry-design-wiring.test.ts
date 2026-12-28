import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("features/roznamcha/components/cash-entry-form.tsx", "utf8");
const dialog = src.slice(src.indexOf("{/* ── TOP SECTION: ENTRY SCOPE & BRANCH ── */}"), src.indexOf("{/* ── BOTTOM ACTION BAR ── */}"));

describe("New Roznamcha Entry — owner design (28 Dec)", () => {
  it("offers the four entry types, Transfer included for new entries", () => {
    for (const key of ["cef.et_cash_roz", "cef.et_bank_roz", "cef.et_invoice_business", "cef.et_transfer_roz"]) expect(dialog).toContain(key);
    expect(dialog).not.toContain('{paymentType === "transfer" && <button');
  });
  it("has one Book & Reference field instead of Category", () => {
    expect(dialog).toContain('data-testid="roz-book"');
    expect(dialog).toContain('data-testid="roz-reference"');
    expect(dialog).not.toContain('"General Journal"');
  });
  it("shows ÷ / × buttons, the bank transfer date and the ID attach button", () => {
    expect(dialog).toContain("roz-op-${op}");
    expect(dialog).toContain('data-testid="roz-bank-date"');
    expect(dialog).toContain('data-testid="roz-id-attach"');
  });
  it("writes Book and Amount Details lines into the remarks, never into posting", () => {
    expect(src).toContain("`Book: ${categoryType} No. ${no}`");
    expect(src).toContain("Amount Details: Amount:");
    expect(src).toContain('!l.trim().startsWith("Amount Details:")');
  });
  it("locks country for Country Admin and branch/city for Branch Admin", () => {
    expect(dialog).toContain("onChange={(e) => setCountryId(e.target.value)}\n                    disabled={!isSuperAdmin}");
    expect(dialog).toContain("onChange={(e) => setCityBranchId(e.target.value)}\n                    disabled={!isSuperAdmin && !isCountryAdmin}");
  });
  it("has the three small report cards", () => {
    expect(dialog).toContain('data-testid="roz-entry-side"');
    for (const key of ["cef.side_entry_branch", "cef.side_account", "cj.mSnapshot"]) expect(dialog).toContain(key);
  });
});
