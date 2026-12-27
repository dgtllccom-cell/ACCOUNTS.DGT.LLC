export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import type postgres from "postgres";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition, type SqlScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { billDetailOf, embeddedLoadDetail, entryNavigation, laneSummaryOf, loadDetailOf, localLoadingEntriesOf,
  EMBEDDED_LOADING_ID, mergeBillLoads, normalizeBookingLoad, RECORD_UUID, transferDetailOf, type EntryLink } from "@/lib/stock/register-detail";

type Sql = ReturnType<typeof postgres>;
type BillType = "booking" | "local";

async function readBill(sql: Sql, scope: SqlScope, type: BillType, id: string) {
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

async function readLoads(sql: Sql, scope: SqlScope, type: BillType, billId: string) {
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

async function readTransfers(sql: Sql, scope: SqlScope, type: BillType, billId: string, hasGoods: boolean) {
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

function ordered<T extends EntryLink & { date: string }>(entries: T[]): EntryLink[] {
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
    .map(({ date: _date, ...link }) => link);
}

const hasCanonicalGoods = async (sql: Sql) => (await sql`select to_regclass('public.goods_transfers') is not null as installed`)[0]?.installed === true;

async function readBillSales(sql: Sql, scope: SqlScope, billId: string, lotTokens: string[], transferSaleIds: string[]) {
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

/** Read only. Authorize the purchase first; any related row carrying its own scope is intersected with it. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireErpSession();
    const session = { ...auth };
    authorizeApiScope(session, { resource: "purchases", action: "read" });
    const scope = sessionSqlScope(session);
    const sp = request.nextUrl.searchParams;
    const language = await getRequestLanguage(sp.get("lang"));
    // Labels and print templates use the viewer language. Keep names, remarks and other
    // historical evidence as recorded, including when the display language changes.
    const presentationHeaders = { "Content-Language": language, "Cache-Control": "private, no-store" };
    const kind = sp.get("kind");
    const id = sp.get("id") ?? "";
    const type = sp.get("type") === "local" ? "local" : "booking";
    const embeddedBillId = kind === "loading" && type === "local" ? sp.get("billId") ?? "" : "";
    if (embeddedBillId ? !RECORD_UUID.test(embeddedBillId) || !EMBEDDED_LOADING_ID.test(id) : !RECORD_UUID.test(id)) {
      return apiError("INVALID_ID", "A valid record id is required", 400);
    }

    if (kind === "bill") {
      let salesScope: SqlScope = { kind: "none" };
      try {
        const salesSession = { ...auth };
        authorizeApiScope(salesSession, { resource: "sales", action: "read" });
        salesScope = sessionSqlScope(salesSession);
      } catch (error) {
        if (!(error instanceof ErpPermissionError)) throw error;
      }
      const detail = await withLocalPg(async (sql) => {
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
        return billDetailOf(type, bill, loads, transfers, new Map(), sales, tokens, lots, salesScope.kind !== "none");
      });
      return detail ? apiOk({ detail }, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Purchase record not found", 404);
    }

    if (kind === "loading") {
      const detail = await withLocalPg(async (sql) => {
        if (embeddedBillId) {
          const bill = await readBill(sql, scope, "local", embeddedBillId);
          if (!bill) return null;
          const embedded = localLoadingEntriesOf(bill.loading_details, String(bill.goods_name ?? ""), String(bill.quantity_name ?? ""), embeddedBillId);
          const match = embedded.filter((row) => row.linkable && row.id === id);
          if (match.length !== 1) return null;
          const detail = embeddedLoadDetail(match[0], String(bill.journal_serial_no ?? bill.manual_bill_no ?? ""));
          const lanes = (await readLoads(sql, scope, "local", embeddedBillId)).map(laneSummaryOf);
          const entries = ordered([
            ...lanes.map((row) => ({ kind: "loading" as const, id: row.id, date: row.loadingDate })),
            ...embedded.filter((row) => row.linkable).map((row) =>
              ({ kind: "loading" as const, id: row.id, type: "local" as const, billId: embeddedBillId, date: row.loadingDate })),
          ]);
          return { ...detail, navigation: entryNavigation(entries, "loading", id) };
        }

        const [lane] = await sql`select l.* from public.purchase_lane_loads l where l.id = ${id}
          and l.deleted_at is null and ${sqlScopeCondition(sql, scope, "l")}`;
        const [canonical] = lane ? [] : await sql`select r.* from public.purchase_loading_records r where r.id = ${id}
          and r.deleted_at is null and ${sqlScopeCondition(sql, scope, "r")}`;
        const source = lane ?? (canonical ? normalizeBookingLoad(canonical) : null);
        if (!source) return null;
        const billType = source.purchase_order_id ? "booking" : source.local_purchase_id ? "local" : null;
        const billId = String(source.purchase_order_id ?? source.local_purchase_id ?? "");
        const bill = billType && billId ? await readBill(sql, scope, billType, billId) : null;
        if (billId && !bill) return null;
        // An event has no branch fields; its FK is anchored to the already-authorized lane.
        const events = lane ? await sql`select * from public.purchase_lane_events where lane_load_id = ${id} order by created_at, id` : [];
        const detail = loadDetailOf({ ...source, purchase_ref_no: bill?.purchase_order_no ?? bill?.journal_serial_no ?? source.purchase_ref_no }, events);
        const siblings = bill && billType ? (await readLoads(sql, scope, billType, billId)).map(laneSummaryOf) : [];
        // A canonical URL remains valid when its exact lane projection is what the bill lists.
        const linkId = canonical ? String((await sql`select l.id from public.purchase_lane_loads l
          where l.source_type = 'purchase_booking' and l.source_id = ${id} and l.deleted_at is null
          and ${sqlScopeCondition(sql, scope, "l")}`)[0]?.id ?? id) : id;
        const embedded = bill && billType === "local" ? localLoadingEntriesOf(bill.loading_details,
          String(bill.goods_name ?? ""), String(bill.quantity_name ?? ""), billId).filter((row) => row.linkable) : [];
        const entries = ordered([
          ...siblings.map((row) => ({ kind: "loading" as const, id: row.id, date: row.loadingDate })),
          ...embedded.map((row) => ({ kind: "loading" as const, id: row.id, type: "local" as const, billId, date: row.loadingDate })),
        ]);
        return { ...detail, navigation: entryNavigation(entries, "loading", linkId) };
      });
      return detail ? apiOk({ detail }, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Loading entry not found", 404);
    }

    if (kind === "transfer" || kind === "goods_transfer") {
      const detail = await withLocalPg(async (sql) => {
        const hasGoods = await hasCanonicalGoods(sql);
        const [owner] = kind === "goods_transfer" ? (hasGoods ? await sql`
          select t.local_purchase_id, null::uuid as purchase_order_id from public.goods_transfers t
          join public.purchase_lots p on p.id = t.lot_id and p.local_purchase_id = t.local_purchase_id
          where t.id = ${id} and ${sqlScopeCondition(sql, scope, "p")}` : []) : await sql`
          select t.purchase_order_id, t.local_purchase_id from public.journal_stock_transfers t
          where t.id = ${id} and t.deleted_at is null and ${sqlScopeCondition(sql, scope, "t")}`;
        if (!owner) return null;
        const billType = owner.purchase_order_id ? "booking" : owner.local_purchase_id ? "local" : null;
        const billId = String(owner.purchase_order_id ?? owner.local_purchase_id ?? "");
        const bill = billType && billId ? await readBill(sql, scope, billType, billId) : null;
        if (!bill || !billType) return null;
        const rows = await readTransfers(sql, scope, billType, billId, hasGoods);
        const row = rows.find((t) => (t.journal === "goods") === (kind === "goods_transfer") && t.id === id);
        if (!row) return null;
        const loads = row.loading_record_id ? await readLoads(sql, scope, billType, billId) : [];
        const loaded = loads.find((load) => load.id === row.loading_record_id || load.source_id === row.loading_record_id);
        const detail = transferDetailOf(row, String(row.warehouse_label ?? ""), billType, billId,
          String(bill.purchase_order_no ?? bill.journal_serial_no ?? bill.manual_bill_no ?? ""), loaded ? laneSummaryOf(loaded) : undefined);
        const entries = ordered(rows.map((t) => ({
          kind: t.journal === "goods" ? "goods_transfer" as const : "transfer" as const,
          id: String(t.id), date: t.transfer_date instanceof Date ? t.transfer_date.toISOString() : String(t.transfer_date ?? ""),
        })));
        return { ...detail, navigation: entryNavigation(entries, kind, id) };
      });
      return detail ? apiOk({ detail }, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Transfer not found", 404);
    }
    return apiError("INVALID_KIND", "kind must be bill, loading, transfer or goods_transfer", 400);
  } catch (error) {
    return handleApiError(error);
  }
}
