import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { assertWarehouseTransferAccess } from "@/lib/services/warehouse-transfer-access";
import { warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";

type Sql = ReturnType<typeof postgres>;
type WarehouseJournalRow = {
  id: string; purchase_id: string | null; transfer_no: string; bill_no: string | null;
  lot_ref: string; goods_name: string; unit_name: string; quantity: string | number;
  source_warehouse: string | null; destination_warehouse: string;
  status: string; created_at: Date | string; completed_at: Date | string | null; vehicle_no: string | null;
  in_transit_qty: string | number; inbound_pending: boolean;
  dest_id: string | null; receipt_country_id: string | null; receipt_country_branch_id: string | null;
  receipt_city_branch_id: string | null; dispatch_date: string | null;
};

/** One operational history row per canonical transfer. No lane creation, stock writes, or financial posting.
 * Receiving-only staff see a limited inbound row after canonical dispatch, and history after receipt.
 * A planned destination alone grants no visibility; neither can open the origin bill. */
export async function listWarehouseTransferJournal(
  sql: Sql, session: ErpSession, f: { q?: string; status?: string; sourceId?: string; limit?: number } = {},
) {
  const term = f.q?.trim();
  const scope = sessionSqlScope(session);
  const originScope = sqlScopeCondition(sql, scope, "p");
  const destinationScope = sqlScopeCondition(sql, scope, "t", { prefix: "dest_" });
  const recipientHistory = scope.kind === "cityBranch" || scope.kind === "countryBranch"
    ? sql`t.status <> 'in_transit' AND t.dest_country_id = p.country_id AND ${destinationScope}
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
  const recipientPending = scope.kind === "cityBranch" || scope.kind === "countryBranch"
    ? sql`eligible.dest_id IS NOT NULL AND ${destinationScope}`
    : sql`FALSE`;
  const rows = await sql<WarehouseJournalRow[]>`
      select t.id::text as id, case when ${originScope} then t.local_purchase_id::text end as purchase_id, t.transfer_no,
             coalesce(nullif(trim(p.journal_serial_no), ''),
               case when ${originScope} then coalesce(nullif(trim(p.manual_bill_no), ''), nullif(trim(p.entry_serial::text), '')) end) as bill_no,
             pl.lot_ref, pl.goods_name, pl.unit_name, t.qty as quantity,
             origin.warehouse_name as source_warehouse, dest.warehouse_name as destination_warehouse,
             t.status, t.created_at, t.completed_at, t.transport->>'vehicleNo' as vehicle_no,
             CASE WHEN ${originScope} THEN coalesce(active.quantity, 0) ELSE 0 END AS in_transit_qty,
             ((${originScope}) IS NOT TRUE AND (${recipientPending})) AS inbound_pending,
             eligible.dest_id, eligible.country_id AS receipt_country_id,
             eligible.country_branch_id AS receipt_country_branch_id, eligible.city_branch_id AS receipt_city_branch_id,
             CASE WHEN eligible.dest_id IS NOT NULL THEN t.transport->>'dispatchDate' END AS dispatch_date
      from public.local_purchases p
      join public.goods_transfers t on t.local_purchase_id = p.id and t.dest_warehouse_id is not null
      join public.purchase_lots pl on pl.id = t.lot_id and pl.local_purchase_id = p.id
      left join public.warehouses origin on origin.id = t.source_warehouse_id
      left join public.warehouses dest on dest.id = t.dest_warehouse_id
      left join lateral (
        select sum(s.qty) as quantity, count(*) as slots from public.lot_stock s
        where s.lot_id = t.lot_id and s.reference_id = t.id and s.warehouse_id is null and s.state = 'in_transit'
      ) active on true
      left join lateral (
        select w.id::text as dest_id, coalesce(w.country_id, account.country_id)::text as country_id,
               account.country_branch_id::text, account.city_branch_id::text
        ${warehouseRegisterSource(sql)}
        where w.id = t.dest_warehouse_id and w.deleted_at is null
          and coalesce((to_jsonb(w)->>'is_active')::boolean, true)
          ${warehouseRegisterScope(sql, session)}
          and coalesce(w.country_id, account.country_id) = t.dest_country_id
          and t.dest_country_id = pl.country_id and pl.country_id = p.country_id
          and account.country_branch_id is not distinct from t.dest_country_branch_id
          and account.city_branch_id is not distinct from t.dest_city_branch_id
          and (
            account.id::text = nullif(to_jsonb(w)->>'account_id', '') or
            (nullif(to_jsonb(w)->>'account_id', '') is null and not exists (
              select 1 from public.enterprise_account_warehouses rival
              join public.enterprise_accounts other on other.id = rival.account_id and other.deleted_at is null
              where rival.warehouse_id = w.id and rival.is_primary and rival.account_id is distinct from account.id
            ))
          )
          and pl.goods_id is not null and t.purpose = 'dgt_warehouse' and t.status = 'in_transit'
          and active.slots = 1 and active.quantity > 0 and active.quantity = t.qty
          and exists (
            select 1 from public.lot_movements dispatch
            where dispatch.transfer_id = t.id and dispatch.lot_id = pl.id
              and dispatch.from_warehouse_id is not distinct from t.source_warehouse_id
              and dispatch.to_warehouse_id is null and dispatch.movement_type = 'dispatch'
              and dispatch.to_state = 'in_transit' and dispatch.reference_no = t.transfer_no
          )
      ) eligible on true
      where p.deleted_at is null and (${originScope} or ${recipientHistory} or ${recipientPending})
        and t.purpose in ('own_warehouse','dgt_warehouse') and t.status <> 'draft'
        ${f.sourceId ? sql`and ${originScope} and p.id = ${f.sourceId}::uuid` : sql``}
        ${f.status === "in_transit" ? sql`and t.status = 'in_transit' and active.quantity > 0` :
          f.status ? sql`and t.status in ('received','completed')` : sql``}
        ${term ? sql`and (p.journal_serial_no ilike ${"%" + term + "%"} or (${originScope} and p.manual_bill_no ilike ${"%" + term + "%"})
          or t.transfer_no ilike ${"%" + term + "%"} or pl.lot_ref ilike ${"%" + term + "%"} or pl.goods_name ilike ${"%" + term + "%"})` : sql``}
      order by t.created_at desc, t.id
      limit ${Math.min(Math.max(f.limit ?? 300, 1), 1000)}`;

  return rows.map(({ dest_id, receipt_country_id, receipt_country_branch_id, receipt_city_branch_id, dispatch_date, ...row }) => {
    let canReceive = false;
    if (dest_id) {
      try {
        // Apply the exact action permission and assignment narrowing used by POST.
        assertWarehouseTransferAccess(session, {
          id: dest_id, warehouse_name: row.destination_warehouse, country_id: receipt_country_id,
          country_branch_id: receipt_country_branch_id, city_branch_id: receipt_city_branch_id,
          warehouse_code: null, country_name: null, main_branch_name: null, city_branch_name: null, account_no: null,
        });
        canReceive = true;
      } catch (error) {
        if (!(error instanceof ErpPermissionError)) throw error;
      }
    }
    return {
      id: row.id, purchase_id: row.purchase_id, transfer_no: row.transfer_no, bill_no: row.bill_no,
      lot_ref: row.lot_ref, goods_name: row.goods_name, unit_name: row.unit_name, quantity: row.quantity,
      source_warehouse: row.source_warehouse, destination_warehouse: row.destination_warehouse, status: row.status,
      created_at: row.created_at, completed_at: row.completed_at, vehicle_no: row.vehicle_no,
      in_transit_qty: row.in_transit_qty, inbound_pending: row.inbound_pending,
      can_receive: canReceive, receiving_warehouse_id: canReceive ? dest_id : null,
      dispatch_date: canReceive && typeof dispatch_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dispatch_date)
        ? dispatch_date : null,
    };
  });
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
