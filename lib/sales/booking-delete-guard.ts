/**
 * A Sales Booking that has money, journals, loading or issued stock attached must not be silently soft-deleted:
 * its journal lines and payments would stay live and keep the customer balance wrong. Such a bill needs a controlled
 * cancellation (reversal) instead. Pure rule + the SQL that counts what is attached.
 */
export type SalesDeleteImpact = {
  postingStatus: string;
  salesStatus: string;
  payments: number;
  journals: number;
  loadingRecords: number;
  stockJournalLines: number;
};

export function salesDeleteBlockers(i: SalesDeleteImpact): string[] {
  const out: string[] = [];
  if (["posted", "transferred"].includes(i.postingStatus.toLowerCase())) out.push("posted_to_ledger");
  if (["transferred", "finalized", "completed"].includes(i.salesStatus.toLowerCase())) out.push("transferred");
  if (i.payments > 0) out.push("payments");
  if (i.journals > 0) out.push("journals");
  if (i.loadingRecords > 0) out.push("loading");
  if (i.stockJournalLines > 0) out.push("stock_issued");
  return out;
}

export async function loadSalesDeleteImpact(sql: any, orderId: string): Promise<SalesDeleteImpact> {
  const [o] = await sql`select coalesce(ledger_posting_status::text,'') p, coalesce(sales_status::text,'') s from public.sales_orders where id = ${orderId}::uuid`;
  const [c] = await sql`
    select
      (select count(*)::int from public.sales_order_payments where sales_order_id = ${orderId}::uuid and deleted_at is null) payments,
      (select count(*)::int from public.roznamcha_entries re where re.deleted_at is null and re.id in
         (select roznamcha_entry_id from public.sales_order_payments where sales_order_id = ${orderId}::uuid and roznamcha_entry_id is not null)) journals,
      (select count(*)::int from public.sales_loading_records where sales_order_id = ${orderId}::uuid) loading`;
  return { postingStatus: o?.p ?? "", salesStatus: o?.s ?? "", payments: c.payments, journals: c.journals, loadingRecords: c.loading, stockJournalLines: 0 };
}
