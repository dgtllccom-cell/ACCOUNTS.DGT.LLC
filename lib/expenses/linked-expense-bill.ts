import { ApiClientError } from "@/lib/api/response";
import { canAccessCityBranch } from "@/lib/permissions/middleware";
import { assertBillExpenseModuleAllowed, expenseBillTitleAllowed } from "@/lib/permissions/bill-expense-domain";
import { expensesDenied } from "@/lib/permissions/expenses-access";
import type { ErpSession } from "@/lib/auth/session";

/**
 * A standalone expense bill (`expenses_bills`) can belong to ONE source bill listed in the Purchase / Sales Expenses register
 * (`bill_expenses`). No new table: two nullable columns on `expenses_bills` (migration 20261272) carry the link.
 * The DEBIT account is never typed by the user — it is the source bill's own account, resolved here on the server.
 */
import { EXPENSE_KINDS, isExpenseKind, linkedBillTitle, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";
export { EXPENSE_KINDS, isExpenseKind, linkedBillTitle };
export type { ExpenseKind };

/** Where each source bill keeps its account (see the Booking forms): ids first, then the printed account number. */
export type SourceAccountRef = { ledgerId?: string | null; accountId?: string | null; accountNo?: string | null };

const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const isUuid = (v: string | null) => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function sourceAccountRef(sourceTable: string | null | undefined, row: any): SourceAccountRef {
  const f = (row?.form_data && typeof row.form_data === "object" ? row.form_data?.form : null) ?? {};
  if (sourceTable === "purchase_orders") return { ledgerId: clean(f.purchaseAccountLedgerId), accountId: clean(f.purchaseAccountId), accountNo: clean(f.purchaseAccountNo) };
  // Sales: the SALES account of the bill (the account that made the sale) — never the customer's own account.
  if (sourceTable === "sales_orders") return { ledgerId: clean(f.salesAccountLedgerId), accountNo: clean(f.salesAccountNo) };
  if (sourceTable === "local_purchases") return { accountNo: clean(row?.purchase_account_no) };
  return { ledgerId: clean(row?.ledger_id), accountId: clean(row?.account_id), accountNo: clean(row?.account_number) };
}

/** Resolve a ledger id from a source-bill account reference. Returns null when the source bill carries no usable account. */
export async function resolveLedgerFromRef(tx: any, ref: SourceAccountRef, countryId: string | null): Promise<string | null> {
  const ledgerId = clean(ref.ledgerId);
  if (isUuid(ledgerId)) {
    const [l] = await tx`select id from public.ledgers where id = ${ledgerId}::uuid and deleted_at is null limit 1`;
    if (l) return l.id as string;
  }
  const accountId = clean(ref.accountId);
  if (isUuid(accountId)) {
    const [l] = await tx`select id from public.ledgers where account_id = ${accountId}::uuid and deleted_at is null order by created_at asc limit 1`;
    if (l) return l.id as string;
  }
  // The bill stores the ENTERPRISE account id (accounts master); its ledger points back through enterprise_account_id.
  for (const eid of [accountId, ledgerId]) {
    if (!isUuid(eid)) continue;
    try {
      const [l] = await tx`select id from public.ledgers where enterprise_account_id = ${eid}::uuid and deleted_at is null order by created_at asc limit 1`;
      if (l) return l.id as string;
    } catch { /* column missing on an old schema: fall through to the account number */ }
  }
  const no = clean(ref.accountNo);
  if (no) {
    // an account number (e.g. UAE-AC-0001) is the ledger's own `code`
    const [l] = await tx`
      select l.id from public.ledgers l
      where l.deleted_at is null and l.code = ${no}
        and (${countryId}::uuid is null or l.country_id is null or l.country_id = ${countryId}::uuid)
      order by l.created_at asc limit 1`;
    if (l) return l.id as string;
  }
  return null;
}

/** The ledger a source bill's own account maps to (the automatic DEBIT account of its expense bills), or null. */
export async function resolveSourceDebitLedger(tx: any, be: { source_table: string | null; source_id: string; country_id: string | null }): Promise<string | null> {
  let src: any = null;
  if (be.source_table === "purchase_orders") [src] = await tx`select form_data from public.purchase_orders where id = ${be.source_id}::uuid limit 1`;
  else if (be.source_table === "sales_orders") [src] = await tx`select form_data from public.sales_orders where id = ${be.source_id}::uuid limit 1`;
  else if (be.source_table === "local_purchases") [src] = await tx`select purchase_account_no from public.local_purchases where id = ${be.source_id}::uuid limit 1`;
  else if (be.source_table === "shipping_bl_records") [src] = await tx`select account_number from public.shipping_bl_records where id = ${be.source_id}::uuid limit 1`;
  else if (be.source_table === "clearing_payment_bills") src = null;
  if (src && typeof src.form_data === "string") { try { src = { ...src, form_data: JSON.parse(src.form_data) }; } catch { /* keep as is */ } }

  return resolveLedgerFromRef(tx, sourceAccountRef(be.source_table, src), be.country_id ?? null);
}

export type LinkedBillContext = {
  billTitle: string; billExpenseId: string; expenseKind: ExpenseKind; debitLedgerId: string; cityBranchId: string | null; countryId: string | null; sourceModule: string };

/**
 * Validate a link request inside the save transaction: the register row must exist, be inside the caller's scope and
 * operational section (Business vs Shipping Line), and the kind must be known. Returns the server-resolved debit ledger.
 */
export async function resolveLinkedBill(tx: any, session: ErpSession, input: { billExpenseId: string; expenseKind: string; branch: string }): Promise<LinkedBillContext> {
  if (!isExpenseKind(input.expenseKind)) throw new ApiClientError("Choose the expense bill type from the list (Clearing Agent, Truck, Customs, Shipping Line, Port, Warehouse, Labour, Border, Insurance, Inspection, Commission or Other).", { status: 422, code: "EXPENSE_KIND_INVALID" });
  const [be] = await tx`select id, source_module, source_table, source_id, country_id, city_branch_id from public.bill_expenses where id = ${input.billExpenseId}::uuid and deleted_at is null limit 1`;
  if (!be) throw new ApiClientError("The linked bill was not found.", { status: 404, code: "LINKED_BILL_NOT_FOUND" });
  try { assertBillExpenseModuleAllowed(session, be.source_module); } catch { throw new ApiClientError("This linked bill belongs to a different operational section than your login (Business vs Shipping Line).", { status: 403, code: "DOMAIN_FORBIDDEN" }); }
  const branchId = (be.city_branch_id as string | null) ?? input.branch;
  if (!canAccessCityBranch(session, branchId)) throw new ApiClientError("The linked bill is outside your assigned scope.", { status: 403, code: "FORBIDDEN" });
  // A Clearing Agent bill stands in the AGENT's branch (owner 19-Dec-2026): the caller must reach that branch too
  // (the Expenses route checks canAccessCityBranch on header.branch). Every other kind stays in the load's own branch.
  if (input.expenseKind === "clearing_agent" && input.branch && input.branch !== be.city_branch_id && !canAccessCityBranch(session, input.branch)) {
    throw new ApiClientError("The agent's branch is outside your assigned scope.", { status: 403, code: "FORBIDDEN" });
  }
  if (input.expenseKind !== "clearing_agent" && be.city_branch_id && be.city_branch_id !== input.branch) throw new ApiClientError("The bill's branch must be the linked bill's branch.", { status: 422, code: "LINKED_BRANCH_MISMATCH" });

  const debitLedgerId = await resolveSourceDebitLedger(tx, be);
  if (!debitLedgerId) throw new ApiClientError("The linked bill has no account to debit. Open the bill and set its account first.", { status: 422, code: "LINKED_ACCOUNT_UNRESOLVED" });
  const billTitle = linkedBillTitle(input.expenseKind, be.source_module);
  if (expensesDenied(session, "create", billTitle) || !expenseBillTitleAllowed(session, billTitle)) throw new ApiClientError("No permission to create this expense bill type.", { status: 403, code: "FORBIDDEN" });
  return { billTitle, billExpenseId: be.id, expenseKind: input.expenseKind, debitLedgerId, cityBranchId: be.city_branch_id ?? null, countryId: be.country_id ?? null, sourceModule: be.source_module };
}
