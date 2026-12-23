/**
 * Pending expense bills (owner 23-Dec-2026): P/S Journal → Transfer form → "Save to Expenses".
 *
 * An expense bill TYPE (Truck, Shipping Line, Customs, Clearing Agent, or a name added in Settings → Option Masters) is saved
 * against the bill's Bill Expenses register row WITHOUT an amount. It is listed under that bill in Purchase / Sales Expenses
 * (Expense Bills (TX)); opening it there completes the ordinary Expenses Bill (amount, accounts, tax, posting rules unchanged)
 * and links it back here. Nothing here posts money. Table: migration 20261290 — until it is applied, reads return [] and
 * saving answers "not available yet".
 */
import { ApiClientError } from "@/lib/api/response";
import { isExpenseKind, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";

type Sql = any;

export type PendingExpenseBill = {
  id: string;
  seq: number;
  kind: ExpenseKind;
  typeLabel: string;
  partyMode: "direct" | "own_office" | "others";
  partyLabel: string | null;
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
  createdAt: string | null;
};

export type PendingExpenseBillInput = {
  kind: string;
  typeLabel: string;
  partyMode?: "direct" | "own_office" | "others";
  partyLabel?: string | null;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  agentUserId?: string | null;
  accountId?: string | null;
};

/** A built-in kind keeps its own serial run; a name added in Settings is saved as "other" with its own label. */
export function normalizePendingInput(input: PendingExpenseBillInput): Required<Omit<PendingExpenseBillInput, "kind">> & { kind: ExpenseKind } {
  const kind: ExpenseKind = isExpenseKind(input.kind) ? input.kind : "other";
  const typeLabel = String(input.typeLabel ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!typeLabel) throw new ApiClientError("Choose the expense bill type.", { status: 422, code: "KIND_REQUIRED" });
  const partyMode = kind === "clearing_agent" ? (input.partyMode === "others" ? "others" : "own_office") : "direct";
  if (partyMode === "own_office" && !(input.cityBranchId || input.countryBranchId)) {
    throw new ApiClientError("Choose the agent's country, branch and user first.", { status: 422, code: "AGENT_REQUIRED" });
  }
  if (partyMode === "others" && !input.accountId) {
    throw new ApiClientError("Choose the agent's Account No.", { status: 422, code: "ACCOUNT_REQUIRED" });
  }
  const uuidOrNull = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  return {
    kind, typeLabel, partyMode,
    partyLabel: input.partyLabel ? String(input.partyLabel).trim().slice(0, 240) : null,
    countryId: partyMode === "own_office" ? uuidOrNull(input.countryId) : null,
    countryBranchId: partyMode === "own_office" ? uuidOrNull(input.countryBranchId) : null,
    cityBranchId: partyMode === "own_office" ? uuidOrNull(input.cityBranchId) : null,
    agentUserId: partyMode === "own_office" ? uuidOrNull(input.agentUserId) : null,
    accountId: partyMode === "others" ? uuidOrNull(input.accountId) : null,
  };
}

const mapRow = (r: any): PendingExpenseBill => ({
  id: String(r.id), seq: Number(r.seq), kind: (isExpenseKind(r.expense_kind) ? r.expense_kind : "other") as ExpenseKind,
  typeLabel: String(r.type_label ?? ""), partyMode: r.party_mode, partyLabel: r.party_label ?? null,
  countryId: r.country_id ?? null, countryBranchId: r.country_branch_id ?? null, cityBranchId: r.city_branch_id ?? null,
  createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
});

async function tableReady(sql: Sql): Promise<boolean> {
  const [r] = await sql`select to_regclass('public.bill_expense_pending_bills') is not null as ok`;
  return !!r?.ok;
}

export async function listPendingExpenseBills(sql: Sql, billExpenseId: string): Promise<PendingExpenseBill[]> {
  if (!(await tableReady(sql))) return [];
  const rows = await sql`
    select id, seq, expense_kind, type_label, party_mode, party_label, country_id, country_branch_id, city_branch_id, created_at
    from public.bill_expense_pending_bills
    where bill_expense_id = ${billExpenseId}::uuid and status = 'pending'
    order by seq asc`;
  return (rows as any[]).map(mapRow);
}

export async function insertPendingExpenseBill(sql: Sql, billExpenseId: string, laneId: string | null, input: PendingExpenseBillInput, userId: string | null) {
  if (!(await tableReady(sql))) throw new ApiClientError("Saving bill types without an amount is not available yet (database update 20261290 pending).", { status: 503, code: "NOT_READY" });
  const v = normalizePendingInput(input);
  return sql.begin(async (tx: Sql) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"pending_bill:" + billExpenseId}))`;
    const [m] = await tx`select coalesce(max(seq), 0)::int as n from public.bill_expense_pending_bills where bill_expense_id = ${billExpenseId}::uuid`;
    const [row] = await tx`
      insert into public.bill_expense_pending_bills (
        bill_expense_id, lane_id, seq, expense_kind, type_label, party_mode, party_label,
        country_id, country_branch_id, city_branch_id, agent_user_id, account_id, created_by)
      values (${billExpenseId}::uuid, ${laneId}, ${Number(m?.n ?? 0) + 1}, ${v.kind}, ${v.typeLabel}, ${v.partyMode}, ${v.partyLabel},
        ${v.countryId}, ${v.countryBranchId}, ${v.cityBranchId}, ${v.agentUserId}, ${v.accountId}, ${userId})
      returning id, seq, expense_kind, type_label, party_mode, party_label, country_id, country_branch_id, city_branch_id, created_at`;
    return mapRow(row);
  });
}

/** Called inside the Expenses Bill save: the completed bill takes the pending entry's place in the list. */
export async function completePendingExpenseBill(tx: Sql, pendingId: string, billExpenseId: string, expensesBillId: string) {
  if (!(await tableReady(tx))) return;
  await tx`
    update public.bill_expense_pending_bills
    set status = 'completed', expenses_bill_id = ${expensesBillId}::uuid, completed_at = now()
    where id = ${pendingId}::uuid and bill_expense_id = ${billExpenseId}::uuid and status = 'pending'`;
}
