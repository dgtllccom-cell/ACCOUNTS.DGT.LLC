import type postgres from "postgres";
import { sqlScopeCondition, type SqlScope } from "@/lib/api/scope-middleware";
import { billDetailOf, mergeBillLoads, RECORD_UUID, type EntryLink } from "@/lib/stock/register-detail";

/** Read-only queries of one purchase bill with its loadings, transfers and sales. Shared by the Warehouse Register bill and Journal Bill Checking. */

type Sql = ReturnType<typeof postgres>;
export type BillType = "booking" | "local";

export async function readBill(sql: Sql, scope: SqlScope, type: BillType, id: string) {
  const selectScope = sql`c.name as country_name,
      nullif(concat_ws(' / ', nullif(cb.name, ''), nullif(coalesce(cib.name, cib.city_name), '')), '') as branch_label`;
  const [bill] = type === "booking"
    ? await sql`select b.*, ${selectScope}
      from public.purchase_orders b
      left join public.countries c on c.id = b.country_id
      left join public.country_branches cb on cb.id = b.country_branch_id
      left join public.city_branches cib on cib.id = b.city_branch_id
      where b.id = ${id} and b.deleted_at is null and ${sqlScopeCondition(sql, scope, "b")}`
    : await sql`select b.*, ${selectScope}
      from public.local_purchases b
      left join public.countries c on c.id = b.country_id
      left join public.country_branches cb on cb.id = b.country_branch_id
      left join public.city_branches cib on cib.id = b.city_branch_id
      where b.id = ${id} and b.deleted_at is null and ${sqlScopeCondition(sql, scope, "b")}`;
  return bill;
}

export async function readLoads(sql: Sql, scope: SqlScope, type: BillType, billId: string) {
  const laneBill = type === "booking" ? sql`l.purchase_order_id = ${billId}` : sql`l.local_purchase_id = ${billId}`;
  // Container evidence (seal, batch, received) lives on the booking loading record a lane projects; read it alongside.
  const lanes = await sql`select l.*, rec.seal_number as rec_seal, rec.loading_batch_id as rec_batch_id,
      rec.loading_batch_no as rec_batch_no, rec.loading_record_no as rec_no, rec.received_at as rec_received_at,
      rec.actual_arrival_date as rec_arrival, rec.shipment_status as rec_shipment
    from public.purchase_lane_loads l
    left join public.purchase_loading_records rec on l.source_type = 'purchase_booking' and rec.id = l.source_id and rec.deleted_at is null
    where ${laneBill} and l.deleted_at is null and ${sqlScopeCondition(sql, scope, "l")}`;
  const records = type === "booking" ? await sql`select r.* from public.purchase_loading_records r
    where r.purchase_order_id = ${billId} and r.deleted_at is null and ${sqlScopeCondition(sql, scope, "r")}` : [];
  return mergeBillLoads(lanes, records);
}

export async function readTransfers(sql: Sql, scope: SqlScope, type: BillType, billId: string, hasGoods: boolean) {
  const bill = type === "booking" ? sql`t.purchase_order_id = ${billId}` : sql`t.local_purchase_id = ${billId}`;
  const stock = await sql`select t.*, w.warehouse_name as warehouse_label, sw.warehouse_name as source_warehouse_label, actor.full_name as actor_name
    from public.journal_stock_transfers t left join public.warehouses w on w.id = t.warehouse_id
    left join public.warehouses sw on sw.id = t.source_warehouse_id
    left join public.profiles actor on actor.id = t.created_by
    where ${bill} and t.deleted_at is null and ${sqlScopeCondition(sql, scope, "t")}`;
  const goods = type === "local" && hasGoods ? await sql`
    select t.id, t.transfer_no, t.local_purchase_id, t.qty as quantity, t.status, t.created_at as transfer_date, t.completed_at,
           t.dest_warehouse_id as warehouse_id, p.unit_name as unit, p.goods_name, p.lot_ref as reference_no,
           case when t.transport->>'flow' = 'export' then 'export' else t.purpose end as destination_type,
           t.notes as remarks, t.sales_order_id, t.provider_name as customer_name, 'goods' as journal,
           w.warehouse_name as warehouse_label, coalesce(sw.warehouse_name, nullif(t.source_location_label,'')) as source_warehouse_label,
           coalesce(t.transport->>'truckNo', t.transport->>'truckNumber', t.transport->>'vehicleNo') as truck_number,
           coalesce(t.transport->>'containerNo', t.transport->>'containerNumber') as container_number,
           t.transport->>'driverName' as driver_name,
           coalesce(t.transport->>'driverPhone', t.transport->>'driverMobile') as driver_phone,
           coalesce(t.transport->>'blNo', t.transport->>'blNumber') as bl_number, actor.full_name as actor_name
    from public.goods_transfers t
    join public.purchase_lots p on p.id = t.lot_id and p.local_purchase_id = t.local_purchase_id
    left join public.warehouses w on w.id = t.dest_warehouse_id
    left join public.warehouses sw on sw.id = t.source_warehouse_id
    left join public.profiles actor on actor.id = t.created_by
    where t.local_purchase_id = ${billId} and ${sqlScopeCondition(sql, scope, "p")}
  ` : [];
  return [...stock, ...goods];
}

export function ordered<T extends EntryLink & { date: string }>(entries: T[]): EntryLink[] {
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
    .map(({ date: _date, ...link }) => link);
}

export const hasCanonicalGoods = async (sql: Sql) => (await sql`select to_regclass('public.goods_transfers') is not null as installed`)[0]?.installed === true;

export async function readBillSales(sql: Sql, scope: SqlScope, billId: string, lotTokens: string[], transferSaleIds: string[]) {
  const keys = ["managedLotId", "selectedLotId", "lotPurchaseId", "lotRef", "stockLotNo", "lotNo"];
  const tokens = [billId, ...lotTokens].map((v) => v.trim().toLowerCase());
  return sql`
    select s.id, s.sales_order_no, s.entry_serial, s.order_date, s.created_at, s.customer_name, s.quantity, s.total_weight,
           s.order_total, s.currency_code, s.sales_status, s.payment_status, s.delivery_status, s.purchase_order_id, s.form_data,
           s.id::text = any(${transferSaleIds}::text[]) as linked_by_transfer
    from public.sales_orders s
    where s.deleted_at is null and ${sqlScopeCondition(sql, scope, "s")}
      and (
        s.purchase_order_id = ${billId}::uuid or s.id::text = any(${transferSaleIds}::text[])
        or exists (select 1 from unnest(${keys}::text[]) as k(name)
          where lower(btrim(split_part(s.form_data->'form'->>k.name, '@', 1))) = any(${tokens}::text[]))
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(s.form_data->'goodsEntries') = 'array'
                  then s.form_data->'goodsEntries' else '[]'::jsonb end) as l(data)
          cross join unnest(${keys}::text[]) as k(name) where lower(btrim(split_part(l.data->>k.name, '@', 1))) = any(${tokens}::text[]))
      )
    order by s.order_date nulls last, s.created_at, s.id`;
}

/** One bill with everything linked to it. `scope` and `salesScope` are the viewer's own; a bill outside them is null. */
export async function readBillWithDetail(sql: Sql, scope: SqlScope, salesScope: SqlScope, type: BillType, id: string) {
  const bill = await readBill(sql, scope, type, id);
  if (!bill) return null;
  const hasGoods = type === "local" && await hasCanonicalGoods(sql);
  const [loads, transfers, lots] = await Promise.all([
    readLoads(sql, scope, type, id),
    readTransfers(sql, scope, type, id, hasGoods),
    hasGoods ? sql`
      select p.id, p.lot_ref, p.unit_name, p.qty_purchased as original, sum(ls.qty) as total,
             case when count(*) filter (where custody.kind = 'unverified') = 0 then
               coalesce(sum(ls.qty) filter (where ls.state in ('available','reserved','loading') or custody.kind = 'transit'), 0)
             end as remaining,
             coalesce(sum(ls.qty) filter (where custody.kind = 'shortage'), 0) as shortage,
             coalesce(sum(ls.qty) filter (where ls.state = 'sold'), 0) as sold,
             case when count(*) filter (where custody.kind = 'unverified') = 0 then
               coalesce(sum(ls.qty) filter (where
                 (ls.warehouse_id is not null and ls.state in ('available','reserved','loading')) or custody.kind = 'transit'
               ), 0)
             end as transferred
      from public.purchase_lots p left join public.lot_stock ls on ls.lot_id = p.id
      left join public.goods_transfers gt on gt.id = ls.reference_id and gt.lot_id = p.id
        and gt.local_purchase_id = p.local_purchase_id
      -- The historical shortage writer used the transit state. Preserve the original
      -- slot for conservation, but require dispatch evidence for custody reporting.
      cross join lateral (select case
        when ls.state is distinct from 'in_transit' or ls.qty <= 0 then null
        when ls.location_label = 'Shortage / Damage' or gt.transport->>'flow' = 'shortage' then 'shortage'
        when exists (
          select 1 from public.lot_movements lm
          where lm.lot_id = p.id and lm.transfer_id = gt.id and lm.to_state = 'in_transit'
            and ((gt.purpose = 'dgt_warehouse' and gt.status = 'in_transit' and lm.movement_type = 'dispatch')
              or (gt.purpose = 'export_customer' and gt.status = 'confirmed' and lm.movement_type = 'in_transit'))
        ) then 'transit'
        else 'unverified'
      end as kind) custody
      where p.local_purchase_id = ${id} and ${sqlScopeCondition(sql, scope, "p")}
      group by p.id` : [],
  ]);
  const tokens = lots.flatMap((l) => [String(l.id), String(l.lot_ref)]);
  const transferSaleIds = transfers.map((row) => String(row.sales_order_id ?? "")).filter((v) => RECORD_UUID.test(v));
  const sales = salesScope.kind !== "none" ? await readBillSales(sql, salesScope, id, tokens, transferSaleIds) : [];
  const detail = billDetailOf(type, bill, loads, transfers, new Map(), sales, tokens, lots, salesScope.kind !== "none");
  return { bill, loads, sales, detail };
}
