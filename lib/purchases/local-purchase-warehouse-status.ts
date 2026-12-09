type WarehouseStageRow = {
  purchase_id: string;
  state: "completed" | "in_progress" | null;
  completed_at: string | Date | null;
};

/**
 * Read-only operational status. Pass only already-authorized purchase IDs.
 * The old bill flag was set to in_progress when a transfer was created and
 * never settled by the Goods Transfer Journal. Keep the stored flag only for
 * bills without a managed warehouse history. A row with a null state means
 * all managed transfers were reversed; it is NOT a legacy fallback.
 */
export async function readLocalPurchaseWarehouseStages(sql: any, purchaseIds: readonly string[]) {
  const stages = new Map<string, WarehouseStageRow>();
  if (!purchaseIds.length) return stages;
  const rows: WarehouseStageRow[] = await sql`
    with managed as (
      select t.id, t.local_purchase_id, t.lot_id, t.status, t.purpose,
             t.provider_name, t.provider_city, coalesce(t.completed_at, t.created_at) as operation_at
      from public.goods_transfers t
      where t.local_purchase_id = any(${[...new Set(purchaseIds)]}::uuid[])
        and t.purpose in ('own_warehouse', 'dgt_warehouse', 'third_party_warehouse')
        and t.status in ('in_transit', 'completed', 'received', 'returned', 'cancelled')
    ),
    per_bill as (
      select local_purchase_id,
        max(operation_at) filter (where status in ('completed', 'received')) as latest_receipt,
        bool_or(status in ('in_transit', 'completed', 'received')) as has_active_transfer,
        bool_or(status = 'in_transit') as has_open_dispatch
      from managed
      group by local_purchase_id
    ),
    per_lot as (
      select l.local_purchase_id, l.id, l.qty_purchased,
        coalesce(sum(s.qty), 0) as accounted,
        coalesce(bool_or(s.qty > 0 and not (
          s.state in ('sold', 'exported') or (
            s.state in ('available', 'reserved') and (
              s.warehouse_id is not null or exists (
                select 1 from managed m
                where m.lot_id = l.id and m.purpose = 'third_party_warehouse'
                  and m.status in ('completed', 'received')
                  and s.location_label = '3P: ' || btrim(m.provider_name) || ' — ' || btrim(m.provider_city)
              )
            )
          )
        )), false) as unsettled
      from public.purchase_lots l
      join per_bill b on b.local_purchase_id = l.local_purchase_id
      left join public.lot_stock s on s.lot_id = l.id
      group by l.local_purchase_id, l.id, l.qty_purchased
    ),
    complete_bill as (
      select local_purchase_id,
        bool_and(qty_purchased > 0 and abs(accounted - qty_purchased) < 0.00005 and not unsettled) as all_settled
      from per_lot
      group by local_purchase_id
    )
    select b.local_purchase_id as purchase_id,
      case when b.latest_receipt is not null and c.all_settled and not b.has_open_dispatch then 'completed'
           when b.has_active_transfer then 'in_progress'
           else null end as state,
      case when b.latest_receipt is not null and c.all_settled and not b.has_open_dispatch then b.latest_receipt else null end as completed_at
    from per_bill b
    left join complete_bill c on c.local_purchase_id = b.local_purchase_id`;
  for (const row of rows) stages.set(row.purchase_id, row);
  return stages;
}
