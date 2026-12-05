import { describe, expect, it } from "vitest";
import { assertCanReopenTransferredExpense, canReopenTransferredExpense } from "@/lib/permissions/bill-expense-domain";

// Owner PDF, Expenses package rule 3: a transferred bill is locked; only Super Admin may reopen (and so edit / remove) it.
describe("transferred expense bills: reopen is Super Admin only", () => {
  it("Super Admin may reopen", () => {
    expect(canReopenTransferredExpense({ isSuperAdmin: true })).toBe(true);
    expect(() => assertCanReopenTransferredExpense({ isSuperAdmin: true })).not.toThrow();
  });
  it("Country / Branch Admin may not, with a 403 LOCKED_SUPER_ADMIN_ONLY", () => {
    expect(canReopenTransferredExpense({ isSuperAdmin: false })).toBe(false);
    try { assertCanReopenTransferredExpense({ isSuperAdmin: false }); throw new Error("should have thrown"); }
    catch (e: any) { expect(e.status).toBe(403); expect(e.code).toBe("LOCKED_SUPER_ADMIN_ONLY"); }
  });
});
