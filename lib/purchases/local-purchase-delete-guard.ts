/**
 * Local Purchase delete rule. Only an untouched DRAFT may be deleted. A bill that is posted, paid, loaded, transferred
 * or has lots attached keeps its journal / stock / payment records, so deleting it would leave orphans and wrong
 * balances: it must be cancelled with a reversal instead (never silently removed).
 */
export type LocalPurchaseDeleteImpact = {
  status: string; payments: number; lots: number; goodsTransfers: number; stockTransfers: number; loadingEntries: number;
  /** a Roznamcha / journal entry is linked to the bill (it has a ledger effect) */
  hasLedgerEntry?: boolean;
  /** loading entries that already posted (a sub-bill or the full bill) */
  postedLoadingEntries?: number;
};

/** `loadingFirst`: a submitted ("accepted") bill with no ledger entry is as removable as a draft (nothing was posted for it). */
export function localPurchaseDeleteBlockers(i: LocalPurchaseDeleteImpact, opts: { loadingFirst?: boolean } = {}): string[] {
  const out: string[] = [];
  const status = i.status.toLowerCase();
  const removableAccepted = Boolean(opts.loadingFirst) && status === "accepted" && !i.hasLedgerEntry;
  if (status !== "draft" && !removableAccepted) out.push("not_draft");
  if (i.payments > 0) out.push("payments");
  if (i.lots > 0) out.push("lots");
  if (i.goodsTransfers > 0) out.push("goods_transfers");
  if (i.stockTransfers > 0) out.push("stock_transfers");
  // Loading-first: entries that only recorded what was loaded have no ledger effect; only posted ones block.
  if (removableAccepted ? (i.postedLoadingEntries ?? i.loadingEntries) > 0 : i.loadingEntries > 0) out.push("loading");
  return out;
}

export async function loadLocalPurchaseDeleteImpact(sql: any, id: string): Promise<LocalPurchaseDeleteImpact | null> {
  const [r] = await sql`
    select coalesce(lp.status,'') status, (lp.roznamcha_entry_id is not null or lp.journal_entry_id is not null) has_ledger_entry,
      (select count(*)::int from public.purchase_order_payments where local_purchase_id = lp.id and deleted_at is null) payments,
      (select count(*)::int from public.purchase_lots where local_purchase_id = lp.id) lots,
      (select count(*)::int from public.goods_transfers where local_purchase_id = lp.id) goods_transfers,
      (select count(*)::int from public.journal_stock_transfers where local_purchase_id = lp.id) stock_transfers,
      coalesce(jsonb_array_length(case when jsonb_typeof(lp.loading_details->'entries') = 'array' then lp.loading_details->'entries' else '[]'::jsonb end),0) loading,
      (select count(*)::int from jsonb_array_elements(case when jsonb_typeof(lp.loading_details->'entries') = 'array' then lp.loading_details->'entries' else '[]'::jsonb end) e where e->'posting'->>'roznamchaEntryId' is not null) posted_loading
    from public.local_purchases lp where lp.id = ${id}::uuid and lp.deleted_at is null`;
  return r ? { status: r.status, payments: r.payments, lots: r.lots, goodsTransfers: r.goods_transfers, stockTransfers: r.stock_transfers, loadingEntries: Number(r.loading), hasLedgerEntry: Boolean(r.has_ledger_entry), postedLoadingEntries: Number(r.posted_loading) } : null;
}
