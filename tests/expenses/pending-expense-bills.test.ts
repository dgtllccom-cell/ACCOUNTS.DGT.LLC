import { describe, expect, it } from "vitest";
import { normalizePendingInput } from "@/lib/expenses/pending-expense-bills";

describe("pending expense bills (transfer form → Save to Expenses, owner 23-Dec-2026)", () => {
  it("a built-in type is saved directly, with no agent or account", () => {
    const v = normalizePendingInput({ kind: "truck", typeLabel: "Truck", partyMode: "others", accountId: "11111111-1111-4111-8111-111111111111" });
    expect(v).toMatchObject({ kind: "truck", typeLabel: "Truck", partyMode: "direct", accountId: null, cityBranchId: null });
  });
  it("a name added in Settings is saved as 'other' with its own label", () => {
    expect(normalizePendingInput({ kind: "Port Charges", typeLabel: " Port   Charges " })).toMatchObject({ kind: "other", typeLabel: "Port Charges" });
  });
  it("Clearing Agent: our office needs the branch; Others needs the Account No.", () => {
    expect(() => normalizePendingInput({ kind: "clearing_agent", typeLabel: "Clearing Agent", partyMode: "own_office" })).toThrow(/branch/);
    expect(() => normalizePendingInput({ kind: "clearing_agent", typeLabel: "Clearing Agent", partyMode: "others" })).toThrow(/Account/);
    const own = normalizePendingInput({ kind: "clearing_agent", typeLabel: "Clearing Agent", partyMode: "own_office",
      countryId: "22222222-2222-4222-8222-222222222222", cityBranchId: "33333333-3333-4333-8333-333333333333", accountId: "44444444-4444-4444-8444-444444444444" });
    expect(own).toMatchObject({ partyMode: "own_office", cityBranchId: "33333333-3333-4333-8333-333333333333", accountId: null });
  });
  it("needs a type", () => {
    expect(() => normalizePendingInput({ kind: "truck", typeLabel: "  " })).toThrow(/type/);
  });
});
