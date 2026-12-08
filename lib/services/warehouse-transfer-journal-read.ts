import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";

type Sql = ReturnType<typeof postgres>;

/** One operational history row per canonical transfer. No lane creation, stock writes, or financial posting.
 * Receiving-only staff see limited history once a physical receipt/correction exists for that particular
 * transfer at their warehouse. A planned destination is not a receipt and cannot open the origin bill. */
export function listWarehouseTransferJournal(
  sql: Sql, session: ErpSession, f: { q?: string; status?: string; sourceId?: string; limit?: number } = {},
) {
  const term = f.q?.trim();
  const scope = sessionSqlScope(session);
  const originScope = sqlScopeCondition(sql, scope, "p");
  const destinationScope = sqlScopeCondition(sql, scope, "t", { prefix: "dest_" });
  const destinationProof = scope.kind === "cityBranch" || scope.kind === "countryBranch"
    ? sql`t.dest_country_id = p.country_id AND ${destinationScope}
        AND EXISTS (
          SELECT 1 FROM public.lot_movements receipt
          WHERE receipt.transfer_id = t.id AND receipt.lot_id = pl.id
            AND receipt.to_warehouse_id = t.dest_warehouse_id
            AND receipt.from_warehouse_id IS DISTINCT FROM receipt.to_warehouse_id
            AND receipt.movement_type IN ('warehouse_receipt', 'warehouse_correction')
        )
        AND EXISTS (
          SELECT 1 ${warehouseRegisterSource(sql)}
          WHERE w.id = t.dest_warehouse_id AND w.deleted_at IS NULL
            ${warehouseRegisterScope(sql, session)}
        )`
    : sql`FALSE`;
  return sql`
      select t.id::text, case when ${originScope} then t.local_purchase_id::text end as purchase_id, t.transfer_no,
             coalesce(nullif(trim(p.journal_serial_no), ''),
               case when ${originScope} then nullif(trim(p.manual_bill_no), '') end, nullif(trim(p.entry_serial::text), '')) as bill_no,
             pl.lot_ref, pl.goods_name, pl.unit_name, t.qty as quantity,
             origin.warehouse_name as source_warehouse, dest.warehouse_name as destination_warehouse,
             t.status, t.created_at, t.completed_at, t.transport->>'vehicleNo' as vehicle_no,
             coalesce(active.quantity, 0) as in_transit_qty
      from public.local_purchases p
      join public.goods_transfers t on t.local_purchase_id = p.id and t.dest_warehouse_id is not null
      join public.purchase_lots pl on pl.id = t.lot_id and pl.local_purchase_id = p.id
      left join public.warehouses origin on origin.id = t.source_warehouse_id
      left join public.warehouses dest on dest.id = t.dest_warehouse_id
      left join lateral (
        select sum(s.qty) as quantity from public.lot_stock s
        where s.lot_id = t.lot_id and s.reference_id = t.id and s.warehouse_id is null and s.state = 'in_transit'
      ) active on true
      where p.deleted_at is null and (${originScope} or ${destinationProof})
        and t.purpose in ('own_warehouse','dgt_warehouse') and t.status <> 'draft'
        ${f.sourceId ? sql`and ${originScope} and p.id = ${f.sourceId}::uuid` : sql``}
        ${f.status === "in_transit" ? sql`and t.status = 'in_transit' and active.quantity > 0` :
          f.status ? sql`and t.status in ('received','completed')` : sql``}
        ${term ? sql`and (p.journal_serial_no ilike ${"%" + term + "%"} or (${originScope} and p.manual_bill_no ilike ${"%" + term + "%"})
          or t.transfer_no ilike ${"%" + term + "%"} or pl.lot_ref ilike ${"%" + term + "%"} or pl.goods_name ilike ${"%" + term + "%"})` : sql``}
      order by t.created_at desc, t.id
      limit ${Math.min(Math.max(f.limit ?? 300, 1), 1000)}`;
}

/** Operational position of one canonical slot, never a transfer header or its warehouse-balance mirror.
 * A warehouse dispatch has no stock warehouse while on the truck; report the source as its
 * ledger location instead of pretending the quantity is already available at the destination. */
export function listWarehouseJournalLotSlots(sql: Sql, lotIds: string[]) {
  return sql`
    select ls.id, ls.lot_id, ls.state, ls.warehouse_id, ls.qty, ls.location_label,
           case when ls.state = 'in_transit' and active.purpose = 'dgt_warehouse'
                then active.source_warehouse_id else ls.warehouse_id end as report_warehouse_id,
           case when ls.state = 'in_transit' and active.purpose = 'dgt_warehouse'
                then active.transport->>'vehicleNo' end as transfer_vehicle_no,
           (ls.warehouse_id is not null or (
             ls.state = 'in_transit' and active.purpose = 'dgt_warehouse' and active.dest_warehouse_id is not null
           )) as warehouse_destination,
           coalesce(active.transfer_no, arrival.reference_no) as transfer_no
    from public.lot_stock ls
    left join public.goods_transfers active on active.id = ls.reference_id and active.lot_id = ls.lot_id
    left join lateral (
      select m.reference_no from public.lot_movements m
      where ls.warehouse_id is not null and m.lot_id = ls.lot_id and m.to_warehouse_id = ls.warehouse_id
        and coalesce(m.to_rack_bin, '') = coalesce(ls.rack_bin, '') and m.to_state = 'available'
        and m.from_warehouse_id is distinct from m.to_warehouse_id and m.transfer_id is not null
        and m.movement_type <> 'hold'
      order by m.created_at desc, m.id desc limit 1
    ) arrival on true
    where ls.lot_id = any(${lotIds}::uuid[]) and ls.qty > 0
  `;
}
