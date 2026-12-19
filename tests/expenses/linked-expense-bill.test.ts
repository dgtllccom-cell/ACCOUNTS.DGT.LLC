import { describe, expect, it } from "vitest";
import { normalizeReopenReason } from "@/lib/expenses/linked-expense-kinds";
import { isExpenseKind, linkedBillTitle, sourceAccountRef } from "@/lib/expenses/linked-expense-bill";

describe("linked expense bill", () => {
  it("accepts only the three approved kinds", () => {
    expect(["customs", "clearing_agent", "truck", "shipping_line", "other"].every(isExpenseKind)).toBe(true);
    expect(isExpenseKind("office")).toBe(false);
    expect(isExpenseKind(undefined)).toBe(false);
  });
  it("owner 19-Dec-2026: twelve charge kinds, the same list the database CHECK allows (migration 20261278)", async () => {
    const { EXPENSE_KINDS } = await import("@/lib/expenses/linked-expense-kinds");
    expect(EXPENSE_KINDS).toHaveLength(12);
    expect(EXPENSE_KINDS[EXPENSE_KINDS.length - 1]).toBe("other");
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("supabase/migrations/20261278_expenses_bills_more_kinds.sql", "utf8");
    for (const k of EXPENSE_KINDS) expect(sql).toContain(`'${k}'`);
    expect(linkedBillTitle("port_terminal", "purchase_booking")).toBe("linked_port_terminal");
    expect(linkedBillTitle("loading_labour", "shipping_bl")).toBe("truck_expenses");
    expect(linkedBillTitle("insurance", "shipping_bl")).toBe("other_expenses");
  });
  it("finds the account where each source bill keeps it", () => {
    expect(sourceAccountRef("purchase_orders", { form_data: { form: { purchaseAccountLedgerId: " L1 ", purchaseAccountNo: "A-9" } } })).toMatchObject({ ledgerId: "L1", accountNo: "A-9" });
    expect(sourceAccountRef("sales_orders", { form_data: { form: { salesAccountLedgerId: "S1" } }, account_number: "C-1" })).toEqual({ ledgerId: "S1", accountNo: null });
    // the customer's own account is never used as the debit account of a sales bill's expenses
    expect(sourceAccountRef("sales_orders", { form_data: { form: {} }, customer_ledger_id: "CUST", account_number: "C-1" })).toEqual({ ledgerId: null, accountNo: null });
    expect(sourceAccountRef("local_purchases", { purchase_account_no: "P-5" })).toEqual({ accountNo: "P-5" });
    expect(sourceAccountRef("purchase_orders", null)).toEqual({ ledgerId: null, accountId: null, accountNo: null });
  });
  it("keeps Business and Shipping titles apart", () => {
    expect(linkedBillTitle("customs", "purchase_booking")).toBe("linked_customs");
    expect(linkedBillTitle("customs", "shipping_bl")).toBe("customs_expenses");
    expect(linkedBillTitle("truck", "clearing_bill")).toBe("truck_expenses");
  });
  it("a reopen needs a written reason", () => {
    expect(normalizeReopenReason("  wrong   amount ")).toBe("wrong amount");
    expect(normalizeReopenReason("ok")).toBeNull();
    expect(normalizeReopenReason(undefined)).toBeNull();
  });
});
