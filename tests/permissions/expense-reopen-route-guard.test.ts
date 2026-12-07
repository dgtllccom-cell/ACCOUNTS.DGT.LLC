import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guard against the reopen restriction being removed: the void (reopen) route must call the Super Admin-only assertion,
// and the posted-line edit / delete paths must keep refusing every role.
describe("expense reopen / edit / delete backend rules stay in place", () => {
  const void_ = readFileSync("app/api/erp/bill-expenses/[id]/lines/[lineId]/void/route.ts", "utf8");
  const lines = readFileSync("app/api/erp/bill-expenses/[id]/lines/route.ts", "utf8");
  it("void route is Super Admin only", () => {
    expect(void_).toMatch(/assertCanReopenTransferredExpense\(session\)/);
  });
  it("posted lines cannot be edited or deleted by anyone (409 ALREADY_POSTED)", () => {
    expect((lines.match(/ALREADY_POSTED/g) || []).length).toBeGreaterThanOrEqual(2);
  });
});
