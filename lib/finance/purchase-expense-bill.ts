import { ApiClientError } from "@/lib/api/response";
import type { ErpSession } from "@/lib/auth/session";
import { canAccessCityBranch } from "@/lib/permissions/middleware";
import { billExpenseModuleAllowed } from "@/lib/permissions/bill-expense-domain";

/**
 * Purchase Expenses — Bill Flow (owner brief 2026-12-04).
 *
 * A purchase expense bill is an ordinary Expenses Bill (public.expenses_bills) linked to the purchase bill it was raised
 * against (public.bill_expenses register row). Saving uses POST /api/erp/expenses and "Transfer to Journal" uses the
 * existing balanced POST /api/erp/expenses/transfer — no new posting path.
 */

export const PURCHASE_EXPENSE_KINDS = ["clearing_agent", "shipping_line", "other"] as const;
export type PurchaseExpenseKind = (typeof PURCHASE_EXPENSE_KINDS)[number];

/** bill_mode written on purchase-linked expense bills (bill_title carries the bill name the user chose). */
export const PURCHASE_EXPENSE_BILL_MODE = "purchase_expense";

/** Source modules shown on the Purchase Expenses screen; only these can receive a purchase expense bill. */
export const PURCHASE_EXPENSE_SOURCE_MODULES = ["purchase_booking", "local_purchase", "shipping_bl", "clearing_bill"] as const;

export function isPurchaseExpenseKind(v: unknown): v is PurchaseExpenseKind {
  return typeof v === "string" && (PURCHASE_EXPENSE_KINDS as readonly string[]).includes(v);
}

/** i18n key (namespace `pexp`) of a bill type's title. */
export function purchaseExpenseKindKey(kind: PurchaseExpenseKind): string {
  return kind === "clearing_agent" ? "kind_clearing_agent" : kind === "shipping_line" ? "kind_shipping_line" : "kind_other";
}

/** Suggested bill names per type (i18n keys in namespace `pexp`, English fallback). The user may also type any name. */
export const PURCHASE_EXPENSE_NAME_SUGGESTIONS: Record<PurchaseExpenseKind, ReadonlyArray<readonly [key: string, en: string]>> = {
  clearing_agent: [
    ["name_customs_clearance", "Customs clearance"],
    ["name_port_handling", "Port handling"],
    ["name_agent_service", "Agent service charges"],
    ["name_inspection", "Inspection charges"]
  ],
  shipping_line: [
    ["name_ocean_freight", "Ocean freight"],
    ["name_do_charges", "Delivery order (DO) charges"],
    ["name_demurrage", "Demurrage / detention"],
    ["name_thc", "Terminal handling (THC)"]
  ],
  other: [
    ["name_transport", "Local transport"],
    ["name_labour", "Loading / unloading labour"],
    ["name_storage", "Storage / warehouse"],
    ["name_insurance", "Insurance"]
  ]
};

export type LinkedExpenseBillSummary = { grandTotal: number; transferred: boolean };

/** Totals of the expense bills linked to one purchase bill: all / transferred / still open. */
export function summarizeLinkedExpenseBills(bills: ReadonlyArray<LinkedExpenseBillSummary>) {
  let total = 0;
  let transferredTotal = 0;
  let open = 0;
  for (const b of bills) {
    const amt = Number(b.grandTotal) || 0;
    total += amt;
    if (b.transferred) transferredTotal += amt;
    else open += 1;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { count: bills.length, open, transferred: bills.length - open, total: r2(total), transferredTotal: r2(transferredTotal) };
}

/**
 * Balance of a ledger after posting `amount` on `side`, in the ledger's own normal-balance sign convention
 * (a debit-normal ledger grows with debits, a credit-normal ledger shrinks with debits). Display only — the books are
 * written by the posting engine.
 */
export function projectedLedgerBalance(current: number, amount: number, side: "debit" | "credit", normalBalance: "debit" | "credit"): number {
  const delta = side === normalBalance ? amount : -amount;
  return Math.round(((Number(current) || 0) + delta) * 100) / 100;
}

/** Anything that behaves like the postgres.js tagged template (a connection or a transaction). */
type Sql = (strings: TemplateStringsArray, ...values: any[]) => Promise<any[]> & any;

/**
 * Validates the purchase bill an expense bill is linked to and returns its id. Refuses (403/404/409/422) when the
 * register row is missing, belongs to another domain or scope, is withdrawn, is not a purchase-side bill, or sits on a
 * different branch than the expense bill.
 */
export async function assertPurchaseExpenseLink(sql: Sql, session: ErpSession, billExpenseId: string, cityBranchId: string): Promise<string> {
  const [be] = await sql`
    select id, source_module, eligibility, city_branch_id
    from public.bill_expenses
    where id = ${billExpenseId}::uuid and deleted_at is null
    limit 1`;
  if (!be) throw new ApiClientError("The linked purchase bill was not found.", { status: 404, code: "PURCHASE_BILL_NOT_FOUND" });
  if (!(PURCHASE_EXPENSE_SOURCE_MODULES as readonly string[]).includes(String(be.source_module))) {
    throw new ApiClientError("Expenses can only be linked to a purchase-side bill.", { status: 422, code: "NOT_PURCHASE_BILL" });
  }
  if (!billExpenseModuleAllowed(session, be.source_module)) {
    throw new ApiClientError("This bill belongs to a different operational domain than your login (Business vs Shipping Line).", { status: 403, code: "DOMAIN_FORBIDDEN" });
  }
  if (be.eligibility !== "active") {
    throw new ApiClientError("This purchase bill is withdrawn; no new expenses can be added.", { status: 409, code: "PURCHASE_BILL_WITHDRAWN" });
  }
  if (be.city_branch_id && !canAccessCityBranch(session, be.city_branch_id)) {
    throw new ApiClientError("This purchase bill is outside your assigned scope.", { status: 403, code: "FORBIDDEN" });
  }
  if (be.city_branch_id && String(be.city_branch_id) !== String(cityBranchId)) {
    throw new ApiClientError("The expense bill must be entered on the same branch as the purchase bill.", { status: 422, code: "BRANCH_MISMATCH" });
  }
  return String(be.id);
}
