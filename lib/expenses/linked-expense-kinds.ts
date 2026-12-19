/** Pure (client-safe) part of the linked expense bill model — see linked-expense-bill.ts for the server rules. */
// Owner 19-Dec-2026: all transport / clearing charges of a load. "other" stays last. New kinds need migration 20261278.
export const EXPENSE_KINDS = [
  "clearing_agent", "truck", "customs", "shipping_line", "port_terminal", "warehouse_storage", "loading_labour",
  "border_transit", "insurance", "inspection", "commission", "other",
] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export const isExpenseKind = (v: unknown): v is ExpenseKind => typeof v === "string" && (EXPENSE_KINDS as readonly string[]).includes(v);

const SHIPPING_SOURCE_MODULES = ["shipping_bl", "clearing_bill"];

/**
 * The bill_title a linked bill is saved under. Business source bills (purchase / sales) use their own `linked_<kind>` titles so
 * Business-only logins can save them; shipping-section source bills reuse the existing Shipping titles (same Business vs Shipping
 * Line separation as every other expense bill).
 */
export function linkedBillTitle(kind: ExpenseKind, sourceModule: string): string {
  if (SHIPPING_SOURCE_MODULES.includes(sourceModule)) {
    return kind === "customs" ? "customs_expenses" : kind === "truck" || kind === "loading_labour" ? "truck_expenses" : "other_expenses";
  }
  return `linked_${kind}`;
}

/** A reopen reason must be written (audited with who / when). Returns the trimmed reason, or null when it is too short. */
export function normalizeReopenReason(v: unknown): string | null {
  const r = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return r.length >= 5 ? r.slice(0, 500) : null;
}
