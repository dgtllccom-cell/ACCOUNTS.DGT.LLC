/**
 * Local Purchase delete rule. Only an untouched DRAFT may be deleted. A bill that is posted, paid, loaded, transferred
 * or has lots attached keeps its journal / stock / payment records, so deleting it would leave orphans and wrong
 * balances: it must be cancelled with a reversal instead (never silently removed).
 */
export type LocalPurchaseDeleteImpact = {
  status: string; payments: number; lots: number; goodsTransfers: number; stockTransfers: number; loadingEntries: number;
};

export function localPurchaseDeleteBlockers(i: LocalPurchaseDeleteImpact): string[] {
  const out: string[] = [];
  if (i.status.toLowerCase() !== "draft") out.push("not_draft");
  if (i.payments > 0) out.push("payments");
  if (i.lots > 0) out.push("lots");
  if (i.goodsTransfers > 0) out.push("goods_transfers");
  if (i.stockTransfers > 0) out.push("stock_transfers");
  if (i.loadingEntries > 0) out.push("loading");
  return out;
}

export async function loadLocalPurchaseDeleteImpact(sql: any, id: string): Promise<LocalPurchaseDeleteImpact | null> {
  const [r] = await sql`
    select coalesce(lp.status,'') status,
      (select count(*)::int from public.purchase_order_payments where local_purchase_id = lp.id and deleted_at is null) payments,
      (select count(*)::int from public.purchase_lots where local_purchase_id = lp.id) lots,
      (select count(*)::int from public.goods_transfers where local_purchase_id = lp.id) goods_transfers,
      (select count(*)::int from public.journal_stock_transfers where local_purchase_id = lp.id) stock_transfers,
      coalesce(jsonb_array_length(case when jsonb_typeof(lp.loading_details->'entries') = 'array' then lp.loading_details->'entries' else '[]'::jsonb end),0) loading
    from public.local_purchases lp where lp.id = ${id}::uuid and lp.deleted_at is null`;
  return r ? { status: r.status, payments: r.payments, lots: r.lots, goodsTransfers: r.goods_transfers, stockTransfers: r.stock_transfers, loadingEntries: Number(r.loading) } : null;
}
