import { describe, expect, it } from "vitest";
import { assertCanReopenTransferredExpense, canReopenTransferredExpense } from "@/lib/permissions/bill-expense-domain";

describe("transferred expense bills: reopen (balanced reversal + audit) is for Admin roles only", () => {
  it("Super Admin, Admin and Country Admin may reopen", () => {
    expect(canReopenTransferredExpense({ isSuperAdmin: true })).toBe(true);
    expect(canReopenTransferredExpense({ isSuperAdmin: false, roles: ["admin"] })).toBe(true);
    expect(canReopenTransferredExpense({ isSuperAdmin: false, roles: ["country_admin"] })).toBe(true);
    expect(() => assertCanReopenTransferredExpense({ isSuperAdmin: false, roles: ["admin"] })).not.toThrow();
  });
  it("any other login is refused with a 403 LOCKED_SUPER_ADMIN_ONLY", () => {
    expect(canReopenTransferredExpense({ isSuperAdmin: false })).toBe(false);
    expect(canReopenTransferredExpense({ isSuperAdmin: false, roles: ["accountant", "city_branch_admin"] })).toBe(false);
    try { assertCanReopenTransferredExpense({ isSuperAdmin: false, roles: ["accountant"] }); throw new Error("should have thrown"); }
    catch (e: any) { expect(e.status).toBe(403); expect(e.code).toBe("LOCKED_SUPER_ADMIN_ONLY"); }
  });
});
