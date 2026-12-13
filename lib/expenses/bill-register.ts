/**
 * The Purchase / Sales Expenses register rules, in one place:
 *  - a purchase or sales bill enters Expenses only AFTER it was transferred to the accounts
 *    (bills that already carry expenses stay visible, so nothing recorded is ever hidden);
 *  - a bill's expenses = its quick lines + its linked expense bills (Customs / Clearing / Truck …);
 *  - the bill total is read in the branch currency: `order_total` of a purchase / sales order is already converted.
 */

/** WHERE fragment for a query over `public.bill_expenses be`. */
export function transferredToExpenses(sql: any) {
  return sql`(
    be.source_table not in ('purchase_orders', 'sales_orders')
    or exists (select 1 from public.purchase_orders tpo
               where be.source_table = 'purchase_orders' and tpo.id = be.source_id
                 and (tpo.status::text = 'transferred' or tpo.ledger_posting_status::text = 'posted'
                      or coalesce(tpo.form_data->'workflow'->>'transferStatus', '') = 'transferred'))
    or exists (select 1 from public.sales_orders tso
               where be.source_table = 'sales_orders' and tso.id = be.source_id
                 and tso.ledger_posting_status::text in ('transferred', 'posted'))
    or be.expense_count > 0
    or exists (select 1 from public.expenses_bills teb where teb.bill_expense_id = be.id and teb.deleted_at is null)
  )`;
}

const n = (v: unknown) => (v == null || v === "" ? 0 : Number(v) || 0);

/** Bill total in the branch currency, or null when it cannot be converted (never guess a rate). */
export function billTotalInBranchCurrency(input: {
  sourceLocalTotal?: unknown;
  amount: unknown;
  currency?: string | null;
  functionalCurrency?: string | null;
  rate?: unknown;
}): number | null {
  if (n(input.sourceLocalTotal) > 0) return +n(input.sourceLocalTotal).toFixed(2);
  const amount = n(input.amount);
  const from = String(input.currency || "").toUpperCase();
  const to = String(input.functionalCurrency || "").toUpperCase();
  if (!from || from === to) return +amount.toFixed(2);
  const rate = n(input.rate);
  return rate > 0 ? +(amount * rate).toFixed(2) : null;
}
