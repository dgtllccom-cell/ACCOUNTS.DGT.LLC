import { laneExpenseBills, mayAddExpenseBillUnpaid } from "@/lib/purchases/lane-expense-bills";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { recordInSessionScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { ApiClientError } from "@/lib/api/response";
import { assertFinancialAccess, authorize } from "@/lib/permissions/middleware";
import { assertBillExpenseModuleAllowed } from "@/lib/permissions/bill-expense-domain";
import {
  canChooseDisposition, canMoveStatus, destinationRoute, dispositionOutcome, dispositionProblems, isFinalDisposition,
  isModuleDestination, LANE_STATUSES, purchaseIsFinallyCompleted, remainingToLoad, transferNeedsAcceptance, transferProblems,
  type Disposition, type LaneStatus, type TransferRequest,
} from "@/lib/purchases/lane-rules";
import { stockInToWarehouse } from "@/lib/services/purchase-warehouse-stock";
import { resolvePurchaseAmounts } from "@/lib/services/purchase-calculation-service";
import { verifiedPaid } from "@/lib/purchases/loaded-payable";
import { loadingTransferPayment } from "@/lib/services/lane-loading-payment";
import { listWarehouseTransferJournal } from "@/lib/services/warehouse-transfer-journal-read";
import { sqlLocalSalesSource } from "@/lib/sales/local-sales-source";
import { authorize as authorizeLaneBillRead } from "@/lib/permissions/middleware";

/**
 * Purchase Transit & Lane service.
 *
 * Guarantees (each is also covered by tests/purchases + scripts/e2e-verify-purchase-lane.mts):
 *  - one lane row per physical load (unique index) → no duplicate load / stock / expense rows when a load moves;
 *  - moving a load between branches, agents, customs or lanes writes an audit event and NOTHING else
 *    (no stock, no journal, no ledger, no revenue);
 *  - lane stock is reduced exactly once, when a FINAL disposition is confirmed;
 *  - warehouse stock goes through the shared stockInToWarehouse() (same tables the ERP already uses);
 *  - expenses stay linked Purchase → Loading → BL → Container → Lane → Agent/Branch and only reach the
 *    Bill Expenses register (as an UNPOSTED line) after review + confirmation. Nothing is posted here.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = any;
export type LaneActor = { session: ErpSession };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9a-f][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const fail = (msg: string, code = "LANE_ERROR", status = 422, details?: unknown) => new ApiClientError(msg, { status, code, details });

export function laneScopeSql(sql: Sql, session: ErpSession, alias = "l") {
  const scope = sessionSqlScope(session);
  if (scope.kind === "all") return sql`TRUE`;
  const origin = sqlScopeCondition(sql, scope, alias);
  const owner = sqlScopeCondition(sql, scope, alias, { prefix: "owner_" });
  return sql`(${origin} OR (${sql.unsafe(alias)}.owner_country_branch_id IS NOT NULL OR ${sql.unsafe(alias)}.owner_city_branch_id IS NOT NULL OR ${sql.unsafe(alias)}.owner_country_id IS NOT NULL) AND ${owner} OR ${sql.unsafe(alias)}.owner_user_id = ${session.userId}::uuid)`;
}

/**
 * Is this branch (country / main branch / city branch) one the caller is responsible for?
 *  - a city-branch role covers ITS city branch only (a city admin is not responsible for the whole main branch)
 *  - a main-branch role covers the main branch and every city branch under it
 *  - a country role covers the whole country
 */
function inBranchScope(session: ErpSession, c: string | null, b: string | null, ci: string | null): boolean {
  if (ci && session.cityBranchIds.includes(ci)) return true;
  if (b) {
    const a = session.assignments as Array<{ cityBranchId?: string | null; countryBranchId?: string | null }> | undefined;
    if (Array.isArray(a) ? a.some((x) => !x.cityBranchId && x.countryBranchId === b) : session.countryBranchIds.includes(b)) return true;
  }
  const isCountryRole = session.roles?.some((r) => r === "country_admin" || r === "country_user");
  if (isCountryRole && c && session.countryIds.includes(c)) return true;
  return false;
}

/** May this person act on the load now (transfer / advance / dispose / add expenses)? */
function canAct(session: ErpSession, l: Record<string, any>): boolean {
  if (session.isSuperAdmin) return true;
  if (l.owner_user_id && l.owner_user_id === session.userId) return true;
  const inScope = (c: string | null, b: string | null, ci: string | null) => inBranchScope(session, c, b, ci);
  const ownerSet = Boolean(l.owner_country_id || l.owner_country_branch_id || l.owner_city_branch_id);
  if (ownerSet && inScope(l.owner_country_id, l.owner_country_branch_id, l.owner_city_branch_id)) return true;
  // an agent has no ERP login: whoever handed the load to the agent keeps managing it for the agent
  if ((l.owner_type === "external_agent" || l.owner_type === "internal_agent") && inScope(l.country_id, l.country_branch_id, l.city_branch_id)) return true;
  if (!ownerSet && inScope(l.country_id, l.country_branch_id, l.city_branch_id)) return true;
  return false;
}

async function addEvent(sql: Sql, load: Record<string, any>, ev: { type: string; from?: string | null; to?: string | null; detail?: unknown }, session: ErpSession) {
  await sql`
    insert into public.purchase_lane_events (lane_load_id, purchase_order_id, event_type, from_status, to_status, detail, actor_id, actor_name)
    values (${load.id}::uuid, ${load.purchase_order_id ?? null}, ${ev.type}, ${ev.from ?? null}, ${ev.to ?? null}, ${sql.json((ev.detail ?? {}) as never)}, ${session.userId}::uuid, ${session.fullName ?? null})`;
}

// ───────────────────────────── schema assurance & entering the lane ─────────────────────────────

export async function ensureLaneSchema(sql: Sql) {
  // One atomic statement: a failed repair must not leave the source constraint
  // removed, or be mistaken for a successful migration. Healthy schemas avoid DDL.
  await sql`
      DO $lane_schema$
      BEGIN
        IF (SELECT count(*) FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'purchase_lane_loads'
              AND column_name IN ('sales_order_id', 'remaining_quantity', 'transfer_destination', 'truck_number', 'driver_name', 'driver_phone', 'loading_date')) < 7
          OR NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.purchase_lane_loads'::regclass
              AND conname = 'purchase_lane_loads_source_type_check'
              AND pg_get_constraintdef(oid) LIKE '%sales_booking%'
              AND pg_get_constraintdef(oid) LIKE '%local_sales%'
        ) OR NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.purchase_lane_loads'::regclass
              AND conname = 'purchase_lane_loads_owner_type_check'
              AND pg_get_constraintdef(oid) LIKE '%module%'
        ) THEN
          ALTER TABLE public.purchase_lane_loads
            ADD COLUMN IF NOT EXISTS sales_order_id uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL,
            ADD COLUMN IF NOT EXISTS remaining_quantity numeric NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS transfer_destination text,
            ADD COLUMN IF NOT EXISTS truck_number text,
            ADD COLUMN IF NOT EXISTS driver_name text,
            ADD COLUMN IF NOT EXISTS driver_phone text,
            ADD COLUMN IF NOT EXISTS loading_date date,
            DROP CONSTRAINT IF EXISTS purchase_lane_loads_source_type_check,
            ADD CONSTRAINT purchase_lane_loads_source_type_check
              CHECK (source_type IN ('purchase_booking', 'local_purchase', 'sales_booking', 'local_sales')),
            DROP CONSTRAINT IF EXISTS purchase_lane_loads_owner_type_check,
            ADD CONSTRAINT purchase_lane_loads_owner_type_check
              CHECK (owner_type IN ('branch', 'internal_agent', 'external_agent', 'user', 'self', 'module'));
        END IF;
      END $lane_schema$;
  `;
}

export async function ensureLaneFromSalesOrder(sql: Sql, salesOrderId: string, session: ErpSession): Promise<{ id: string; created: boolean } | null> {
  const rows = await sql`
    insert into public.purchase_lane_loads (
      source_type, source_id, sales_order_id, purchase_ref_no, supplier_name, goods_name,
      bl_number, container_number, truck_number, driver_name, driver_phone, loading_date,
      loaded_quantity, remaining_quantity, unit, gross_weight, net_weight,
      origin_text, destination_text, transport_mode, lane_status, current_location, owner_type,
      owner_country_id, owner_country_branch_id, owner_city_branch_id, lane_stock_qty,
      country_id, country_branch_id, city_branch_id, created_by)
    select
      'sales_booking', so.id, so.id, so.sales_order_no,
      so.customer_name,
      coalesce(so.product_summary, so.form_data->'goodsEntries'->0->>'goodsName', so.form_data->'form'->>'goodsName', 'Goods'),
      coalesce(so.form_data->'form'->>'blNumber', so.form_data->>'blNumber', '-'),
      coalesce(so.form_data->'form'->>'containerNumber', so.form_data->>'containerNumber', '-'),
      coalesce(so.form_data->'form'->>'truckNo', so.form_data->'form'->>'vehicleNumber', so.form_data->>'vehicleNumber'),
      coalesce(so.form_data->'form'->>'driverName', so.form_data->>'driverName'),
      coalesce(so.form_data->'form'->>'driverPhone', so.form_data->>'driverPhone'),
      coalesce((so.form_data->'workflow'->>'loadingDate')::date, (so.form_data->'form'->>'orderDate')::date, so.order_date, so.created_at::date),
      coalesce((so.form_data->'workflow'->>'loadedQuantity')::numeric, so.quantity, 0),
      greatest(0, coalesce(so.quantity, 0) - coalesce((so.form_data->'workflow'->>'loadedQuantity')::numeric, so.quantity, 0)),
      coalesce(so.form_data->'form'->>'unit', so.form_data->'goodsEntries'->0->>'unit', 'PCS'),
      coalesce(so.total_weight, 0), coalesce(so.total_weight, 0),
      coalesce(so.form_data->'form'->>'origin', 'Origin Yard'),
      coalesce(so.form_data->'form'->>'destination', 'Customer Delivery'),
      'By Road', 'loaded',
      coalesce(so.form_data->'form'->>'location', 'Loading Facility'),
      'branch',
      so.country_id, so.country_branch_id, so.city_branch_id,
      coalesce((so.form_data->'workflow'->>'loadedQuantity')::numeric, so.quantity, 0),
      so.country_id, so.country_branch_id, so.city_branch_id, ${session.userId}::uuid
    from public.sales_orders so
    where so.id = ${salesOrderId}::uuid and so.deleted_at is null
      and coalesce(so.form_data->'form'->>'saleSource', so.form_data->>'saleSource', '') <> 'local'
    on conflict (source_type, source_id) where deleted_at is null
    do update set
      truck_number = coalesce(excluded.truck_number, purchase_lane_loads.truck_number),
      driver_name = coalesce(excluded.driver_name, purchase_lane_loads.driver_name),
      driver_phone = coalesce(excluded.driver_phone, purchase_lane_loads.driver_phone),
      loading_date = coalesce(excluded.loading_date, purchase_lane_loads.loading_date),
      purchase_ref_no = coalesce(excluded.purchase_ref_no, purchase_lane_loads.purchase_ref_no),
      goods_name = coalesce(excluded.goods_name, purchase_lane_loads.goods_name),
      loaded_quantity = coalesce(excluded.loaded_quantity, purchase_lane_loads.loaded_quantity),
      unit = coalesce(excluded.unit, purchase_lane_loads.unit),
      gross_weight = coalesce(excluded.gross_weight, purchase_lane_loads.gross_weight),
      net_weight = coalesce(excluded.net_weight, purchase_lane_loads.net_weight),
      origin_text = coalesce(excluded.origin_text, purchase_lane_loads.origin_text),
      destination_text = coalesce(excluded.destination_text, purchase_lane_loads.destination_text),
      updated_at = now()
    returning id`;
  if (rows[0]) {
    await addEvent(sql, { id: rows[0].id }, { type: "loaded", to: "loaded", detail: { source: "sales_booking", salesOrderId } }, session);
    return { id: rows[0].id as string, created: true };
  }
  const ex = await sql`select id from public.purchase_lane_loads where source_type = 'sales_booking' and source_id = ${salesOrderId}::uuid and deleted_at is null`;
  return ex[0] ? { id: ex[0].id as string, created: false } : null;
}

export async function ensureLaneFromLocalSale(sql: Sql, salesOrderId: string, session: ErpSession): Promise<{ id: string; created: boolean } | null> {
  const rows = await sql`
    insert into public.purchase_lane_loads (
      source_type, source_id, sales_order_id, purchase_ref_no, supplier_name, goods_name,
      bl_number, container_number, truck_number, driver_name, driver_phone, loading_date,
      loaded_quantity, remaining_quantity, unit, gross_weight, net_weight,
      origin_text, destination_text, transport_mode, lane_status, current_location, owner_type,
      owner_country_id, owner_country_branch_id, owner_city_branch_id, lane_stock_qty,
      country_id, country_branch_id, city_branch_id, created_by)
    select
      'local_sales', so.id, so.id, so.sales_order_no,
      so.customer_name,
      coalesce(so.product_summary, so.form_data->'goodsEntries'->0->>'goodsName', so.form_data->'form'->>'goodsName', 'Local Goods'),
      '-', coalesce(so.form_data->'form'->>'vehicleNumber', '-'),
      coalesce(so.form_data->'form'->>'vehicleNumber', so.form_data->'form'->>'truckNo'),
      coalesce(so.form_data->'form'->>'driverName', so.form_data->>'driverName'),
      coalesce(so.form_data->'form'->>'driverPhone', so.form_data->>'driverPhone'),
      coalesce((so.form_data->'form'->>'orderDate')::date, so.order_date, so.created_at::date),
      coalesce(so.quantity, 0),
      0,
      coalesce(so.form_data->'form'->>'unit', 'PCS'),
      coalesce(so.total_weight, 0), coalesce(so.total_weight, 0),
      'Local Yard', 'Local Yard', 'By Road', 'loaded',
      'Warehouse', 'branch',
      so.country_id, so.country_branch_id, so.city_branch_id,
      coalesce(so.quantity, 0),
      so.country_id, so.country_branch_id, so.city_branch_id, ${session.userId}::uuid
    from public.sales_orders so
    where so.id = ${salesOrderId}::uuid and so.deleted_at is null
      and coalesce(so.form_data->'form'->>'saleSource', so.form_data->>'saleSource', '') = 'local'
    on conflict (source_type, source_id) where deleted_at is null
    do update set
      truck_number = coalesce(excluded.truck_number, purchase_lane_loads.truck_number),
      driver_name = coalesce(excluded.driver_name, purchase_lane_loads.driver_name),
      driver_phone = coalesce(excluded.driver_phone, purchase_lane_loads.driver_phone),
      loading_date = coalesce(excluded.loading_date, purchase_lane_loads.loading_date),
      purchase_ref_no = coalesce(excluded.purchase_ref_no, purchase_lane_loads.purchase_ref_no),
      goods_name = coalesce(excluded.goods_name, purchase_lane_loads.goods_name),
      loaded_quantity = coalesce(excluded.loaded_quantity, purchase_lane_loads.loaded_quantity),
      unit = coalesce(excluded.unit, purchase_lane_loads.unit),
      gross_weight = coalesce(excluded.gross_weight, purchase_lane_loads.gross_weight),
      net_weight = coalesce(excluded.net_weight, purchase_lane_loads.net_weight),
      updated_at = now()
    returning id`;
  if (rows[0]) {
    await addEvent(sql, { id: rows[0].id }, { type: "loaded", to: "loaded", detail: { source: "local_sales", salesOrderId } }, session);
    return { id: rows[0].id as string, created: true };
  }
  const ex = await sql`select id from public.purchase_lane_loads where source_type = 'local_sales' and source_id = ${salesOrderId}::uuid and deleted_at is null`;
  return ex[0] ? { id: ex[0].id as string, created: false } : null;
}

/** Idempotent: a loading record has exactly one lane row. Called when a loading is saved (and lazily for older loads). */
export async function ensureLaneFromLoadingRecord(sql: Sql, loadingRecordId: string, session: ErpSession): Promise<{ id: string; created: boolean } | null> {
  const rows = await sql`
    insert into public.purchase_lane_loads (
      source_type, source_id, purchase_order_id, purchase_ref_no, loading_record_no, supplier_name, goods_name, goods_id,
      bl_number, container_number, truck_number, driver_name, driver_phone, loading_date, container_type, loaded_quantity, unit, gross_weight, tare_weight, net_weight,
      origin_text, destination_text, transport_mode, lane_status, current_location, owner_type,
      owner_country_id, owner_country_branch_id, owner_city_branch_id, lane_stock_qty,
      country_id, country_branch_id, city_branch_id, created_by)
    select
      'purchase_booking', plr.id, plr.purchase_order_id, plr.purchase_order_no, plr.loading_record_no,
      coalesce(po.form_data->'form'->>'supplierName', po.form_data->'form'->>'purchaseAccountName'),
      coalesce(plr.report_payload->>'goodsName', po.form_data->'goodsEntries'->0->>'goodsName', po.form_data->'form'->>'goodsName'),
      plr.receiving_goods_id,
      coalesce(plr.bl_number, plr.report_payload->>'blNumber'),
      plr.container_number,
      coalesce(plr.vehicle_no, plr.report_payload->>'truckNo', plr.report_payload->>'vehicleNo', plr.container_number),
      coalesce(plr.driver_name, plr.report_payload->>'driverName'),
      coalesce(plr.report_payload->>'driverPhone', plr.report_payload->>'driverMobile'),
      coalesce(plr.loaded_at::date, plr.created_at::date),
      plr.container_type,
      coalesce(plr.loaded_quantity, 0),
      coalesce(plr.report_payload->>'qtyName', po.form_data->'form'->>'qtyName'),
      coalesce(plr.gross_weight, nullif(plr.report_payload->>'grossWeight','')::numeric),
      plr.tare_weight,
      coalesce(plr.net_weight, nullif(plr.report_payload->>'netWeight','')::numeric),
      coalesce(plr.origin_text, plr.loading_location), coalesce(plr.destination_text, plr.receiving_location), plr.transport_mode,
      case when coalesce(plr.received_quantity,0) > 0 then 'arrived' else 'loaded' end,
      plr.loading_location, 'branch',
      plr.country_id, plr.country_branch_id, plr.city_branch_id,
      greatest(0, coalesce(plr.loaded_quantity,0) - coalesce(plr.received_quantity,0)),
      plr.country_id, plr.country_branch_id, plr.city_branch_id, ${session.userId}::uuid
    from public.purchase_loading_records plr
    left join public.purchase_orders po on po.id = plr.purchase_order_id
    where plr.id = ${loadingRecordId}::uuid and plr.deleted_at is null and plr.loading_status <> 'cancelled'
    on conflict (source_type, source_id) where deleted_at is null
    do update set
      truck_number = coalesce(excluded.truck_number, purchase_lane_loads.truck_number),
      driver_name = coalesce(excluded.driver_name, purchase_lane_loads.driver_name),
      driver_phone = coalesce(excluded.driver_phone, purchase_lane_loads.driver_phone),
      loading_date = coalesce(excluded.loading_date, purchase_lane_loads.loading_date),
      purchase_ref_no = coalesce(excluded.purchase_ref_no, purchase_lane_loads.purchase_ref_no),
      loading_record_no = coalesce(excluded.loading_record_no, purchase_lane_loads.loading_record_no),
      goods_name = coalesce(excluded.goods_name, purchase_lane_loads.goods_name),
      loaded_quantity = coalesce(excluded.loaded_quantity, purchase_lane_loads.loaded_quantity),
      unit = coalesce(excluded.unit, purchase_lane_loads.unit),
      gross_weight = coalesce(excluded.gross_weight, purchase_lane_loads.gross_weight),
      net_weight = coalesce(excluded.net_weight, purchase_lane_loads.net_weight),
      origin_text = coalesce(excluded.origin_text, purchase_lane_loads.origin_text),
      destination_text = coalesce(excluded.destination_text, purchase_lane_loads.destination_text),
      updated_at = now()
    returning id`;
  if (rows[0]) {
    await addEvent(sql, { id: rows[0].id }, { type: "loaded", to: "loaded", detail: { source: "purchase_booking", loadingRecordId } }, session);
    return { id: rows[0].id as string, created: true };
  }
  const ex = await sql`select id from public.purchase_lane_loads where source_type = 'purchase_booking' and source_id = ${loadingRecordId}::uuid and deleted_at is null`;
  return ex[0] ? { id: ex[0].id as string, created: false } : null;
}

export async function ensureLaneFromLocalPurchase(sql: Sql, localPurchaseId: string, session: ErpSession): Promise<{ id: string; created: boolean } | null> {
  const rows = await sql`
    insert into public.purchase_lane_loads (
      source_type, source_id, local_purchase_id, purchase_ref_no, loading_record_no, supplier_name, goods_name, goods_id,
      container_number, truck_number, driver_name, driver_phone, loading_date, loaded_quantity, unit, gross_weight, net_weight,
      origin_text, destination_text, transport_mode, lane_status, current_location, owner_type,
      owner_country_id, owner_country_branch_id, owner_city_branch_id, lane_stock_qty,
      country_id, country_branch_id, city_branch_id, created_by)
    select
      'local_purchase', lp.id, lp.id, coalesce(lp.manual_bill_no, lp.entry_serial, lp.journal_serial_no),
      coalesce(lp.entry_serial, lp.manual_bill_no),
      lp.supplier_name, lp.goods_name, lp.goods_id,
      lp.truck_no,
      coalesce(lp.truck_no, lp.loading_details->'entries'->0->>'truckNo'),
      coalesce(lp.driver_name, lp.loading_details->'entries'->0->>'driverName'),
      coalesce(lp.driver_phone, lp.loading_details->'entries'->0->>'driverPhone', lp.loading_details->'entries'->0->>'driverMobile'),
      coalesce(lp.loading_date, lp.created_at::date),
      -- what was actually LOADED (sum of the saved loading entries); the booked quantity only for older bills without entries
      coalesce(nullif((select sum(nullif(e->>'loadedQuantity', '')::numeric) from jsonb_array_elements(coalesce(lp.loading_details->'entries', '[]'::jsonb)) e), 0), lp.numbers, 0),
      lp.quantity_name,
      coalesce(nullif((select sum(nullif(e->>'grossWeight', '')::numeric) from jsonb_array_elements(coalesce(lp.loading_details->'entries', '[]'::jsonb)) e), 0), lp.total_gross_weight),
      coalesce(nullif((select sum(nullif(e->>'netWeight', '')::numeric) from jsonb_array_elements(coalesce(lp.loading_details->'entries', '[]'::jsonb)) e), 0), lp.net_weight),
      'Local Yard', coalesce(lp.warehouse_name, 'Local Warehouse'),
      lp.shipping_mode, 'loaded', lp.warehouse_name, 'branch',
      lp.country_id, lp.country_branch_id, lp.city_branch_id,
      coalesce(nullif((select sum(nullif(e->>'loadedQuantity', '')::numeric) from jsonb_array_elements(coalesce(lp.loading_details->'entries', '[]'::jsonb)) e), 0), lp.numbers, 0),
      lp.country_id, lp.country_branch_id, lp.city_branch_id, ${session.userId}::uuid
    from public.local_purchases lp
    where lp.id = ${localPurchaseId}::uuid and lp.deleted_at is null
    on conflict (source_type, source_id) where deleted_at is null
    do update set
      truck_number = coalesce(excluded.truck_number, purchase_lane_loads.truck_number),
      driver_name = coalesce(excluded.driver_name, purchase_lane_loads.driver_name),
      driver_phone = coalesce(excluded.driver_phone, purchase_lane_loads.driver_phone),
      loading_date = coalesce(excluded.loading_date, purchase_lane_loads.loading_date),
      purchase_ref_no = coalesce(excluded.purchase_ref_no, purchase_lane_loads.purchase_ref_no),
      goods_name = coalesce(excluded.goods_name, purchase_lane_loads.goods_name),
      loaded_quantity = coalesce(excluded.loaded_quantity, purchase_lane_loads.loaded_quantity),
      unit = coalesce(excluded.unit, purchase_lane_loads.unit),
      gross_weight = coalesce(excluded.gross_weight, purchase_lane_loads.gross_weight),
      net_weight = coalesce(excluded.net_weight, purchase_lane_loads.net_weight),
      updated_at = now()
    returning id`;
  if (rows[0]) {
    await addEvent(sql, { id: rows[0].id }, { type: "loaded", to: "loaded", detail: { source: "local_purchase", localPurchaseId } }, session);
    return { id: rows[0].id as string, created: true };
  }
  const ex = await sql`select id from public.purchase_lane_loads where source_type = 'local_purchase' and source_id = ${localPurchaseId}::uuid and deleted_at is null`;
  return ex[0] ? { id: ex[0].id as string, created: false } : null;
}

/** All four bill types enter the P/S General Transfer lane upon first inspection (idempotent). */
async function backfillScope(sql: Sql, session: ErpSession) {
  await ensureLaneSchema(sql);
  const scope = sessionSqlScope(session);

  // 1. Purchase Booking (Loading Records)
  const pbIds = await sql`
    select plr.id from public.purchase_loading_records plr
    where plr.deleted_at is null and plr.loading_status <> 'cancelled' and coalesce(plr.loaded_quantity,0) > 0
      and ${sqlScopeCondition(sql, scope, "plr")}
      and not exists (
        select 1 from public.purchase_lane_loads l
        where l.source_type='purchase_booking' and l.source_id = plr.id and l.deleted_at is null
          and l.truck_number is not null and l.loading_date is not null
      )
    limit 500`;
  for (const r of pbIds) await ensureLaneFromLoadingRecord(sql, r.id, session);

  // 2. Local Purchase
  const lpIds = await sql`
    select lp.id from public.local_purchases lp
    where lp.deleted_at is null and ${sqlScopeCondition(sql, scope, "lp")}
      and not exists (
        select 1 from public.purchase_lane_loads l
        where l.source_type='local_purchase' and l.source_id = lp.id and l.deleted_at is null
          and l.truck_number is not null and l.loading_date is not null
      )
    limit 500`;
  for (const r of lpIds) await ensureLaneFromLocalPurchase(sql, r.id, session);

  // 3. Sales Booking
  const sbIds = await sql`
    select so.id from public.sales_orders so
    where so.deleted_at is null and coalesce(so.form_data->'form'->>'saleSource', so.form_data->>'saleSource', '') <> 'local'
      and ${sqlScopeCondition(sql, scope, "so")}
      and not exists (
        select 1 from public.purchase_lane_loads l
        where l.source_type='sales_booking' and l.source_id = so.id and l.deleted_at is null
          and l.truck_number is not null and l.loading_date is not null
      )
    limit 500`;
  for (const r of sbIds) await ensureLaneFromSalesOrder(sql, r.id, session);

  // 4. Local Sales
  const lsIds = await sql`
    select so.id from public.sales_orders so
    where so.deleted_at is null and coalesce(so.form_data->'form'->>'saleSource', so.form_data->>'saleSource', '') = 'local'
      and ${sqlScopeCondition(sql, scope, "so")}
      and not exists (
        select 1 from public.purchase_lane_loads l
        where l.source_type='local_sales' and l.source_id = so.id and l.deleted_at is null
          and l.truck_number is not null and l.loading_date is not null
      )
    limit 500`;
  for (const r of lsIds) await ensureLaneFromLocalSale(sql, r.id, session);
}

// ───────────────────────────── queries ─────────────────────────────

export type LaneFilters = { status?: string; q?: string; purchaseOrderId?: string; sourceType?: string; sourceId?: string; limit?: number };

// Read the actual financial routing history, not the last physical lane destination.
function expenseDestinationSql(sql: Sql, laneId: Sql, currentDestination: Sql) {
  return sql`coalesce(
    (select case when ev.event_type = 'bill_expenses_routed' then 'bill_expenses' else 'general_expenses' end
      from public.purchase_lane_events ev
      where ev.lane_load_id = ${laneId}
        -- a load sent back to the P/S General Transfer Journal (nothing was posted) starts its routing afresh
        and ev.created_at > coalesce((select max(rj.created_at) from public.purchase_lane_events rj
          where rj.lane_load_id = ${laneId} and rj.event_type = 'returned_to_journal'), '-infinity'::timestamptz)
        and (
        ev.event_type = 'bill_expenses_routed' or
        (ev.event_type = 'transferred_destination' and ev.detail->>'transferType' in ('general_purchase_expenses', 'general_sales_expenses'))
      ) order by ev.created_at desc, ev.id desc limit 1),
    case when ${currentDestination} in ('general_purchase_expenses', 'general_sales_expenses') then 'general_expenses' end,
    case when exists (
      select 1 from public.purchase_lane_expenses e where e.lane_load_id = ${laneId}
        and e.deleted_at is null and e.status = 'confirmed' and e.bill_expense_line_id is not null
    ) then 'bill_expenses' end
  )`;
}

function reviewedLaneExpenseSql(sql: Sql, laneId: Sql) {
  return sql`exists (select 1 from public.purchase_lane_expenses e where e.lane_load_id = ${laneId}
    and e.deleted_at is null and e.status in ('confirmed', 'reviewed'))`;
}

type LaneBillReadScope = { country_id: string | null; country_branch_id: string | null; city_branch_id: string | null };

function laneFinanceReader(session: ErpSession, resource: "purchases" | "sales") {
  if (!session.isSuperAdmin && session.canViewFinancials !== true) return null;
  const scoped = { ...session };
  try {
    authorizeLaneBillRead(scoped, { resource, action: "read" });
    return scoped;
  } catch {
    return null;
  }
}

/** Expense bills saved on the given Bill Expenses rows; none where the link column has not arrived yet (migration 20261272). */
async function savedExpenseBills(sql: Sql, beIds: unknown[]): Promise<Record<string, any>[]> {
  if (!beIds.length) return [];
  try {
    return await sql`
      select b.id, b.bill_expense_id, b.serial_no, b.expense_kind, b.bill_date, b.created_at, b.base_currency, b.transferred_to_roznamcha,
             coalesce((select sum(bl.grand_amount) from public.expenses_bill_lines bl where bl.bill_id = b.id), 0) as total
      from public.expenses_bills b
      where b.bill_expense_id = any(${beIds}::uuid[]) and b.deleted_at is null
      order by b.created_at asc, b.id asc`;
  } catch { return []; }
}

/** Expense bill types of those rows that were saved without an amount (migration 20261290). */
async function pendingExpenseTypes(sql: Sql, beIds: unknown[]): Promise<Record<string, any>[]> {
  if (!beIds.length || (await sql`select to_regclass('public.bill_expense_pending_bills') is not null as ok`)[0]?.ok !== true) return [];
  return await sql`
    select id, bill_expense_id, lane_id, expense_kind, type_label, status, expenses_bill_id, created_at from public.bill_expense_pending_bills
    where bill_expense_id = any(${beIds}::uuid[]) and status in ('pending', 'completed') order by seq asc`;
}

async function warehouseTransfersIfInstalled(sql: Sql, session: ErpSession, f: LaneFilters) {
  const installed = (await sql`select to_regclass('public.goods_transfers') is not null as ok`)[0]?.ok === true;
  return installed ? await listWarehouseTransferJournal(sql, session, f) : [];
}

export async function listLaneLoads(session: ErpSession, f: LaneFilters = {}) {
  return withReadPg(async (sql: Sql) => {
    // No automatic lane creation: a lane record is created only by the explicit Transfer action (transferFromSources).
    const term = f.q?.trim();
    const purchaseReader = laneFinanceReader(session, "purchases");
    const salesReader = laneFinanceReader(session, "sales");
    const rows = await sql`
      select l.*,
             case when po_scope.id is not null then to_jsonb(po_scope)
                  when lp_scope.id is not null then to_jsonb(lp_scope)
                  when so_scope.id is not null then to_jsonb(so_scope)
                  else null end as _financial_source_scope,
             coalesce(c.name, '') as country_name,
             coalesce(c.iso2, '') as country_iso2,
             coalesce(oc.name, ob.name, cb.name, '') as branch_name,
             coalesce(cb.name, '') as owner_country_branch_name, coalesce(ci.name, '') as owner_city_branch_name,
             (select count(*)::int from public.purchase_lane_events ev where ev.lane_load_id = l.id) as history_count,
             (select count(*)::int from public.purchase_lane_expenses e where e.lane_load_id = l.id and e.deleted_at is null) as expense_count,
             (select coalesce(sum(e.amount),0) from public.purchase_lane_expenses e where e.lane_load_id = l.id and e.deleted_at is null and e.status <> 'cancelled') as expense_total,
             expense_route.destination as expense_transfer_destination,
             -- read-only display fields for the journal (owner design 18-Dec-2026): when / by whom the load went to Expenses,
             -- the bill's DR / CR accounts and the goods' size / brand. Nothing here is written.
             expense_ev.created_at as expense_routed_at,
             expense_ev.actor_name as expense_routed_by,
             expense_ev.detail->>'billExpenseId' as expense_bill_id,
             src_view.dr_name, src_view.dr_no, src_view.cr_name, src_view.cr_no, src_view.goods_size, src_view.goods_brand, src_view.goods_origin, src_view.goods_hs, src_view.made_by, src_view.made_by_code,
             coalesce(oc.code, ob.code, cb.code, '') as branch_code,
             src_view.sa_serial, src_view.country_serial_no, src_view.branch_serial_no, src_view.entry_serial_no,
             case when expense_route.destination is not null or ${reviewedLaneExpenseSql(sql, sql`l.id`)}
               then 'transferred' else 'pending' end as expense_status,
             coalesce(
               case
                 when l.source_type = 'purchase_booking' then (select coalesce(po.payment_status, po.form_data->'form'->>'paymentStatus') from public.purchase_orders po where po.id = po_scope.id)
                 when l.source_type = 'local_purchase' then (select case when lp.remaining_balance is not null and lp.remaining_balance <= 0.01 then 'completed' else 'pending' end from public.local_purchases lp where lp.id = lp_scope.id)
                 when l.source_type in ('sales_booking', 'local_sales') then (select coalesce(so.payment_status, 'pending') from public.sales_orders so where so.id = so_scope.id)
                 else 'pending'
               end,
               'pending'
             ) as payment_status,
             coalesce(l.remaining_quantity, 0) as remaining_quantity,
             -- what was really loaded: the saved column goes down when loaded goods are sold (lib/purchases/loaded-quantity.ts)
             greatest(coalesce(l.loaded_quantity, 0), coalesce((select nullif(regexp_replace(coalesce(lr.report_payload->>'loadedQuantity', ''), '[^0-9.]', '', 'g'), '')::numeric
               from public.purchase_loading_records lr where l.source_type = 'purchase_booking' and lr.id = l.source_id), 0)) as loaded_quantity,
             -- the payment option chosen on the bill (read-only, carried to the journal row)
             case
               when l.source_type = 'purchase_booking' then (select nullif(coalesce(po.form_data->'form'->>'paymentType', po.form_data->'form'->>'paymentCondition', po.form_data->>'paymentType'), '') from public.purchase_orders po where po.id = po_scope.id)
               when l.source_type = 'local_purchase' then (select nullif(lp.payment_mode, '') from public.local_purchases lp where lp.id = lp_scope.id)
               else (select nullif(coalesce(so.form_data->'form'->>'paymentType', so.form_data->'form'->>'paymentCondition', so.form_data->>'paymentType'), '') from public.sales_orders so where so.id = so_scope.id)
             end as payment_condition,
             case
               when l.source_type = 'purchase_booking' then (select nullif(po.form_data->'form'->>'advancePercent', '') from public.purchase_orders po where po.id = po_scope.id)
               when l.source_type = 'local_purchase' then (select lp.advance_percentage::text from public.local_purchases lp where lp.id = lp_scope.id)
               else (select nullif(so.form_data->'form'->>'advancePercent', '') from public.sales_orders so where so.id = so_scope.id)
             end as payment_advance_percent
      from public.purchase_lane_loads l
      left join lateral (select po.id, po.country_id, po.country_branch_id, po.city_branch_id
        from public.purchase_orders po where l.source_type = 'purchase_booking' and po.id = l.purchase_order_id and po.deleted_at is null) po_scope on true
      left join lateral (select lp.id, lp.country_id, lp.country_branch_id, lp.city_branch_id
        from public.local_purchases lp where l.source_type = 'local_purchase' and lp.id = coalesce(l.local_purchase_id, l.source_id) and lp.deleted_at is null) lp_scope on true
      left join lateral (select so.id, so.country_id, so.country_branch_id, so.city_branch_id
        from public.sales_orders so where l.source_type in ('sales_booking', 'local_sales') and so.id = coalesce(l.sales_order_id, l.source_id) and so.deleted_at is null) so_scope on true
      left join public.countries c on c.id = coalesce(l.country_id, l.owner_country_id)
      left join public.country_branches ob on ob.id = coalesce(l.country_branch_id, l.owner_country_branch_id)
      left join public.city_branches oc on oc.id = coalesce(l.city_branch_id, l.owner_city_branch_id)
      left join public.country_branches cb on cb.id = l.owner_country_branch_id
      left join public.city_branches ci on ci.id = l.owner_city_branch_id
      cross join lateral (
        select ${expenseDestinationSql(sql, sql`l.id`, sql`l.transfer_destination`)} as destination
      ) expense_route
      left join lateral (
        select ev.created_at, ev.actor_name, ev.detail
        from public.purchase_lane_events ev
        where ev.lane_load_id = l.id
          and ev.created_at > coalesce((select max(rj.created_at) from public.purchase_lane_events rj
            where rj.lane_load_id = l.id and rj.event_type = 'returned_to_journal'), '-infinity'::timestamptz)
          and (ev.event_type = 'bill_expenses_routed'
            or (ev.event_type = 'transferred_destination' and ev.detail->>'transferType' in ('general_purchase_expenses', 'general_sales_expenses')))
        order by ev.created_at desc, ev.id desc limit 1
      ) expense_ev on true
      left join lateral (
        select
          coalesce(nullif(po.form_data->'form'->>'purchaseAccountName', ''), lp_dr.name, nullif(so.form_data->'form'->>'customerName', ''), so_dr.name) as dr_name,
          coalesce(nullif(po.form_data->'form'->>'purchaseAccountNo', ''), nullif(lp.purchase_account_no, ''), so_dr.code) as dr_no,
          coalesce(nullif(po.form_data->'form'->>'salesAccountName', ''), lp_cr.name, nullif(lp.supplier_name, ''), nullif(so.form_data->'form'->>'salesAccountName', ''), so_cr.name) as cr_name,
          coalesce(nullif(po.form_data->'form'->>'salesAccountNo', ''), nullif(lp.sales_account_no, ''), nullif(so.form_data->'form'->>'salesAccountNo', '')) as cr_no,
          coalesce(nullif(po.form_data->'goodsEntries'->0->>'size', ''), nullif(lp.size, ''), nullif(so.form_data->'goodsEntries'->0->>'size', '')) as goods_size,
          coalesce(nullif(po.form_data->'goodsEntries'->0->>'brand', ''), nullif(lp.brand, ''), nullif(so.form_data->'goodsEntries'->0->>'brand', '')) as goods_brand,
          coalesce(nullif(po.form_data->'goodsEntries'->0->>'origin', ''), nullif(lp.origin_country_name, ''), nullif(so.form_data->'goodsEntries'->0->>'origin', '')) as goods_origin,
          coalesce(nullif(po.form_data->'goodsEntries'->0->>'hsCode', ''), nullif(so.form_data->'goodsEntries'->0->>'hsCode', '')) as goods_hs,
          made.full_name as made_by, made.user_code as made_by_code,
          coalesce(nullif(po.super_admin_serial_number, ''), nullif(po.super_admin_serial, ''), nullif(lp.super_admin_serial, ''), nullif(so.super_admin_serial_number, ''), nullif(so.super_admin_serial, '')) as sa_serial,
          coalesce(nullif(po.country_transaction_serial_number, ''), nullif(po.country_serial, ''), nullif(lp.country_serial, ''), nullif(so.country_transaction_serial_number, ''), nullif(so.country_serial, '')) as country_serial_no,
          coalesce(nullif(po.branch_transaction_serial_number, ''), nullif(po.branch_serial, ''), nullif(lp.branch_serial, ''), nullif(so.branch_transaction_serial_number, ''), nullif(so.branch_serial, '')) as branch_serial_no,
          coalesce(nullif(po.entry_serial, ''), nullif(lp.entry_serial, ''), nullif(so.entry_serial, '')) as entry_serial_no
        from (select 1) one
        left join public.purchase_orders po on po.id = po_scope.id
        left join public.local_purchases lp on lp.id = lp_scope.id
        left join public.sales_orders so on so.id = so_scope.id
        left join public.profiles made on made.id = coalesce(po.created_by, lp.created_by, so.created_by)
        left join lateral (select ea.name from public.enterprise_accounts ea
          where nullif(lp.purchase_account_no, '') is not null and (ea.code = lp.purchase_account_no or ea.account_number = lp.purchase_account_no) limit 1) lp_dr on true
        left join lateral (select ea.name from public.enterprise_accounts ea
          where nullif(lp.sales_account_no, '') is not null and (ea.code = lp.sales_account_no or ea.account_number = lp.sales_account_no) limit 1) lp_cr on true
        left join lateral (select ea.name, ea.code from public.enterprise_accounts ea
          where so.id is not null and ea.id::text = so.form_data->'form'->>'customerAccountId' limit 1) so_dr on true
        left join lateral (select ea.name from public.enterprise_accounts ea
          where so.id is not null and nullif(so.form_data->'form'->>'salesAccountNo', '') is not null
            and (ea.code = so.form_data->'form'->>'salesAccountNo' or ea.account_number = so.form_data->'form'->>'salesAccountNo') limit 1) so_cr on true
      ) src_view on true
      where l.deleted_at is null and ${laneScopeSql(sql, session, "l")}
        ${f.status && (LANE_STATUSES as readonly string[]).includes(f.status) ? sql`and l.lane_status = ${f.status}` : sql``}
        ${f.purchaseOrderId ? sql`and l.purchase_order_id = ${f.purchaseOrderId}::uuid` : sql``}
        ${f.sourceType ? sql`and l.source_type = ${f.sourceType}` : sql``}
        ${f.sourceId ? sql`and l.source_id = ${f.sourceId}::uuid` : sql``}
        ${term ? sql`and (l.purchase_ref_no ilike ${"%" + term + "%"} or l.container_number ilike ${"%" + term + "%"} or l.bl_number ilike ${"%" + term + "%"} or l.supplier_name ilike ${"%" + term + "%"} or l.goods_name ilike ${"%" + term + "%"})` : sql``}
      order by l.updated_at desc
      limit ${Math.min(Math.max(f.limit ?? 300, 1), 1000)}`;
    // Purchase rows: total / paid / balance from the SAME rule the Transfer action enforces (one lookup per bill).
    // A lane's destination/agent access is not permission to see the originating bill's money.
    const financeRows = rows.filter((r: Record<string, any>) => {
      const source = r._financial_source_scope as LaneBillReadScope | null;
      delete r._financial_source_scope;
      const reader = r.source_type === "purchase_booking" || r.source_type === "local_purchase" ? purchaseReader : salesReader;
      const allowed = !!(source && reader && recordInSessionScope(reader, source));
      r.payment_details_visible = allowed;
      if (allowed) return true;
      for (const key of ["pay_currency", "pay_total", "pay_paid", "pay_outstanding", "payment_status", "payment_condition", "payment_advance_percent", "expense_total"]) {
        delete r[key];
      }
      return false;
    });
    // What the rows need besides themselves is read side by side: payments, saved expense bills, pending bill types, warehouse transfers.
    const beIds = [...new Set(rows.map((r: Record<string, any>) => r.expense_bill_id).filter((v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v as string)))];
    const showWarehouse = !f.purchaseOrderId && (!f.sourceType || f.sourceType === "local_purchase") &&
      (!f.status || f.status === "in_transit" || f.status === "arrived" || f.status === "completed");
    const [payByBill, savedBills, pendingTypes, warehouseTransfers] = await Promise.all([
      purchasePaymentsForRows(sql, financeRows), savedExpenseBills(sql, beIds), pendingExpenseTypes(sql, beIds),
      showWarehouse ? warehouseTransfersIfInstalled(sql, session, f) : Promise.resolve([] as Awaited<ReturnType<typeof listWarehouseTransferJournal>>),
    ]);
    for (const r of financeRows) {
      if (r.source_type !== "purchase_booking" && r.source_type !== "local_purchase") continue;
      const key = r.source_type === "purchase_booking" ? `pb:${r.purchase_order_id}` : `lp:${r.local_purchase_id ?? r.source_id}`;
      const p = (r.source_type === "purchase_booking" ? payByBill.get(`pl:${r.source_id}`) : null) ?? payByBill.get(key);
      if (p && p.total > 0) {
        r.pay_currency = p.currency; r.pay_total = Math.round(p.total * 100) / 100;
        r.pay_paid = Math.round(Math.min(p.paid, p.total) * 100) / 100; r.pay_outstanding = transferOutstanding(p.total, p.paid);
        // the status says what the payments say; a credit bill's saved balance column starts at 0 although nothing was paid
        if (r.source_type === "local_purchase") r.payment_status = r.pay_outstanding <= 0.01 ? "completed" : r.pay_paid > 0.01 ? "partial" : "pending";
      }
    }
    // Expense bills saved on each load's Bill Expenses row (owner 19-Dec-2026: each one is a TX in the journal).
    // Read-only; the amount is shown only to a reader of the bill's money. A database without the link column shows none.
    const billsByBe = new Map<string, Record<string, any>[]>();
    for (const b of savedBills) billsByBe.set(String(b.bill_expense_id), [...(billsByBe.get(String(b.bill_expense_id)) ?? []), b]);
    // Types saved without an amount yet (migration 20261290); a completed one keeps its own name and load here.
    const typesByBe = new Map<string, Record<string, any>[]>();
    for (const b of pendingTypes) typesByBe.set(String(b.bill_expense_id), [...(typesByBe.get(String(b.bill_expense_id)) ?? []), b]);
    const laneIds = new Set<string>(rows.map((r: Record<string, any>) => String(r.id)));
    for (const r of rows as Record<string, any>[]) {
      r.expense_bills = laneExpenseBills(r, laneIds, billsByBe.get(String(r.expense_bill_id ?? "")) ?? [], typesByBe.get(String(r.expense_bill_id ?? "")) ?? [], Boolean(r.payment_details_visible));
    }
    const summary: Record<string, number> = {};
    for (const s of LANE_STATUSES) summary[s] = 0;
    for (const r of rows) summary[r.lane_status] = (summary[r.lane_status] ?? 0) + 1;
    const laneStock = rows.filter((r: any) => r.lane_status !== "completed").reduce((a: number, r: any) => a + num(r.lane_stock_qty), 0);
    // Project the existing Goods Transfer journal into this screen, without minting a lane,
    // duplicating any stock mutation, or including historic amounts in the lane stock total.
    return { rows, summary, laneStockQty: laneStock, warehouseTransfers };
  });
}

export async function getLaneLoad(session: ErpSession, id: string) {
  return withReadPg(async (sql: Sql) => {
    const l = (await sql`select * from public.purchase_lane_loads where id = ${id}::uuid and deleted_at is null and ${laneScopeSql(sql, session, "purchase_lane_loads")}`)[0];
    if (!l) return null;
    const [events, expenses] = await Promise.all([
      sql`select * from public.purchase_lane_events where lane_load_id = ${id}::uuid order by created_at desc limit 200`,
      sql`select * from public.purchase_lane_expenses where lane_load_id = ${id}::uuid and deleted_at is null order by created_at desc`,
    ]);
    return { load: l, events, expenses, canAct: canAct(session, l) };
  });
}

/** Lane state per loading record, for the Action column on the Purchase Loading page. */
export async function laneStatesForLoadingRecords(session: ErpSession, loadingRecordIds: string[]) {
  type LaneState = { id: string; lane_status: string; leg_no: number; owner_type: string; ownerChanged: boolean; current_location: string | null; assigned_to: string | null; disposition: string | null };
  if (!loadingRecordIds.length) return {} as Record<string, LaneState>;
  return withReadPg(async (sql: Sql) => {
    const rows = await sql`
      select l.id, l.source_id, l.lane_status, l.leg_no, l.owner_type, l.current_location, l.disposition,
             (l.owner_city_branch_id is distinct from l.city_branch_id or l.owner_country_branch_id is distinct from l.country_branch_id or l.owner_type <> 'branch') as owner_changed,
             coalesce(l.owner_agent_name, l.owner_user_name,
                      (select cb.name from public.city_branches cb where cb.id = l.owner_city_branch_id),
                      (select b.name from public.country_branches b where b.id = l.owner_country_branch_id)) as assigned_to
      from public.purchase_lane_loads l
      where l.deleted_at is null and l.source_type = 'purchase_booking' and l.source_id = ANY(${loadingRecordIds}::uuid[]) and ${laneScopeSql(sql, session, "l")}`;
    const out: Record<string, LaneState> = {};
    for (const r of rows) out[r.source_id] = { id: r.id, lane_status: r.lane_status, leg_no: r.leg_no, owner_type: r.owner_type, ownerChanged: Boolean(r.owner_changed), current_location: r.current_location ?? null, assigned_to: r.assigned_to ?? null, disposition: r.disposition ?? null };
    return out;
  });
}

// ───────────────────────────── transfer ─────────────────────────────

async function loadForUpdate(tx: Sql, session: ErpSession, id: string) {
  const l = (await tx`select * from public.purchase_lane_loads where id = ${id}::uuid and deleted_at is null for update`)[0];
  if (!l) throw fail("Load not found.", "NOT_FOUND", 404);
  if (!canAct(session, l)) throw fail("You are not responsible for this load, so you cannot change it.", "FORBIDDEN", 403);
  return l;
}

async function resolveTarget(tx: Sql, session: ErpSession, req: TransferRequest) {
  const t: { country: string | null; countryBranch: string | null; cityBranch: string | null; agentId: string | null; agentName: string | null; userId: string | null; userName: string | null } =
    { country: null, countryBranch: null, cityBranch: null, agentId: null, agentName: null, userId: null, userName: null };

  if (isModuleDestination(req.type)) {
    return t;
  }

  const branchFromCity = async (cityId: string) => {
    const r = (await tx`select id, country_id, country_branch_id from public.city_branches where id = ${cityId}::uuid and deleted_at is null`)[0];
    if (!r) throw fail("The selected city branch does not exist.", "TARGET_INVALID");
    return r;
  };
  const branchFromMain = async (mainId: string) => {
    const r = (await tx`select id, country_id from public.country_branches where id = ${mainId}::uuid and deleted_at is null`)[0];
    if (!r) throw fail("The selected main branch does not exist.", "TARGET_INVALID");
    return r;
  };

  if (req.type === "own_branch") {
    // "Own branch" = a branch the caller actually belongs to (a super admin may pick any).
    if (req.cityBranchId) {
      const r = await branchFromCity(req.cityBranchId);
      if (!session.isSuperAdmin && !inBranchScope(session, r.country_id, r.country_branch_id, r.id)) throw fail("That is not one of your own branches. Use 'Another country or city branch' to hand a load to a different branch.", "TARGET_FORBIDDEN", 403);
      t.country = r.country_id; t.countryBranch = r.country_branch_id; t.cityBranch = r.id;
    } else if (req.countryBranchId) {
      const r = await branchFromMain(req.countryBranchId);
      if (!session.isSuperAdmin && !inBranchScope(session, r.country_id, r.id, null)) throw fail("That is not one of your own branches. Use 'Another country or city branch' to hand a load to a different branch.", "TARGET_FORBIDDEN", 403);
      t.country = r.country_id; t.countryBranch = r.id;
    }
  } else if (req.type === "other_branch") {
    if (req.cityBranchId) {
      const r = await branchFromCity(req.cityBranchId);
      if (req.countryId && r.country_id !== req.countryId) throw fail("The branch does not belong to the selected country.", "TARGET_INVALID");
      t.country = r.country_id; t.countryBranch = r.country_branch_id; t.cityBranch = r.id;
    } else if (req.countryBranchId) {
      const r = await branchFromMain(req.countryBranchId);
      if (req.countryId && r.country_id !== req.countryId) throw fail("The branch does not belong to the selected country.", "TARGET_INVALID");
      t.country = r.country_id; t.countryBranch = r.id;
    }
  } else if (req.type === "internal_agent" || req.type === "external_agent") {
    if (req.agentId) {
      const a = (await tx`select id, name from public.clearing_agents where id = ${req.agentId}::uuid and deleted_at is null`)[0];
      if (!a) throw fail("The selected agent does not exist.", "TARGET_INVALID");
      t.agentId = a.id; t.agentName = a.name;
    } else t.agentName = String(req.agentName ?? "").trim() || null;
    if (req.cityBranchId) { const r = await branchFromCity(req.cityBranchId); t.country = r.country_id; t.countryBranch = r.country_branch_id; t.cityBranch = r.id; }
    else if (req.countryBranchId) { const r = await branchFromMain(req.countryBranchId); t.country = r.country_id; t.countryBranch = r.id; }
    else if (req.countryId) t.country = req.countryId;
  } else if (req.type === "other_user") {
    const u = (await tx`select id, full_name from public.profiles where id = ${req.userId}::uuid and deleted_at is null`)[0];
    if (!u) throw fail("The selected user does not exist.", "TARGET_INVALID");
    t.userId = u.id; t.userName = u.full_name;
    const a = (await tx`select country_id, country_branch_id, city_branch_id from public.user_role_assignments where user_id = ${u.id}::uuid order by city_branch_id nulls last limit 1`)[0];
    if (a) { t.country = a.country_id; t.countryBranch = a.country_branch_id; t.cityBranch = a.city_branch_id; }
  } else if (req.type === "self_managed") {
    t.userId = session.userId; t.userName = session.fullName ?? null;
    t.country = session.countryIds[0] ?? null; t.countryBranch = session.countryBranchIds[0] ?? null; t.cityBranch = session.cityBranchIds[0] ?? null;
  }
  // A branch / agent hand-over may also name the responsible user at the receiving end (a real profile; optional).
  if (["own_branch", "other_branch", "internal_agent", "external_agent"].includes(req.type) && req.userId) {
    const u = (await tx`select id, full_name from public.profiles where id = ${req.userId}::uuid and deleted_at is null`)[0];
    if (!u) throw fail("The selected responsible user does not exist.", "TARGET_INVALID");
    t.userId = u.id; t.userName = u.full_name;
  }
  return t;
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Server-side payment rule for every transfer: the bill's FULL purchase balance must be settled AND posted.
 * Uses the same ledger-verified payment rule as the Loading gate (verifiedPaid): unposted or unverified rows do not count.
 * If anything is still unpaid the transfer is refused and the exact outstanding amount is returned.
 * Sales sources are not gated by this rule.
 */
export async function assertTransferPaymentSettled(tx: Sql, l: Record<string, any>) {
  const p = await purchaseTransferPayment(tx, l);
  if (!p) return;
  const { billNo, currency, total, paid } = p;
  if (!(total > 0)) throw fail(`Bill ${billNo} has no purchase amount, so its payment cannot be verified. Transfer blocked.`, "PAYMENT_UNVERIFIED", 409);
  const outstanding = transferOutstanding(total, paid);
  if (outstanding > 0.005) {
    throw fail(`Transfer blocked: bill ${billNo} still has ${money(outstanding)} ${currency} unpaid. Settle and post the full balance before transferring.`, "PAYMENT_NOT_SETTLED", 409,
      { billNo, outstanding, currency, total: Math.round(total * 100) / 100, paid: Math.round(paid * 100) / 100 });
  }
}

/**
 * The purchase bill's total and ledger-verified paid amount, exactly as the transfer payment rule counts them
 * (null for sales sources). Shared by the transfer gate and the journal rows, so a row never shows a different balance
 * from the one the Transfer action enforces.
 */
export async function purchaseTransferPayment(tx: Sql, l: Record<string, any>): Promise<{ billNo: string; currency: string; total: number; paid: number } | null> {
  if (l.source_type !== "purchase_booking" && l.source_type !== "local_purchase") return null;
  const fallbackNo = l.purchase_ref_no || l.loading_record_no || l.container_number || String(l.id).slice(0, 8);
  let billNo = fallbackNo;
  let currency = "";
  let total = 0;
  let paid = 0;
  if (l.source_type === "purchase_booking") {
    let poId: string | null = l.purchase_order_id ?? null;
    if (!poId) {
      const plr = (await tx`select purchase_order_id from public.purchase_loading_records where id = ${l.source_id}::uuid`)[0];
      poId = plr?.purchase_order_id ?? null;
    }
    const row = poId ? (await tx`
      select po.id, po.purchase_order_no, po.currency_code, po.purchase_currency, po.exchange_rate, po.order_total, po.total_goods_original, po.form_data, c.currency_code as country_currency
      from public.purchase_orders po left join public.countries c on c.id = po.country_id
      where po.id = ${poId}::uuid and po.deleted_at is null`)[0] : null;
    if (!row) throw fail(`Bill ${fallbackNo}: its purchase order was not found (it may be deleted), so its payment cannot be verified. Transfer blocked.`, "PAYMENT_UNVERIFIED", 409);
    const payments = await tx`select amount, exchange_rate, kind, status, currency_code, posted_to_journal, roznamcha_entry_id, debit_ledger_id, credit_ledger_id, loading_record_id::text as loading_record_id, base_currency_amount, to_jsonb(pop)->>'applied_purchase_amount' as applied_purchase_amount from public.purchase_order_payments pop where purchase_order_id = ${poId}::uuid and deleted_at is null`;
    // Advance / Endorsement bills: a loading goes on once its OWN share is paid and posted (not the whole bill)
    const loadings = await tx`select id::text as id, loaded_quantity, net_weight, report_payload, created_at from public.purchase_loading_records where purchase_order_id = ${poId}::uuid and deleted_at is null order by created_at asc, id asc`;
    const own = loadingTransferPayment({ po: row as never, payments: payments as never, loadings: loadings as never, loadingId: String(l.source_id), billNo: String(row.purchase_order_no || fallbackNo) });
    if (own) return own;
    ({ billNo, currency, total, paid } = bookingPayment(row, payments, fallbackNo));
  } else {
    const lpId = l.local_purchase_id ?? l.source_id;
    const lp = (await tx`select id, purchase_currency, local_currency, exchange_rate, purchase_cost, manual_bill_no, entry_serial from public.local_purchases where id = ${lpId}::uuid and deleted_at is null`)[0];
    if (!lp) throw fail(`Bill ${fallbackNo} was not found, so its payment cannot be verified. Transfer blocked.`, "PAYMENT_UNVERIFIED", 409);
    const payments = await tx`select amount, exchange_rate, kind, status, currency_code, posted_to_journal, roznamcha_entry_id, debit_ledger_id, credit_ledger_id from public.purchase_order_payments where local_purchase_id = ${lp.id}::uuid and deleted_at is null`;
    ({ billNo, currency, total, paid } = localPurchasePayment(lp, payments, fallbackNo));
  }
  return { billNo, currency, total, paid };
}

/** Purchase Booking: bill total (resolvePurchaseAmounts) and ledger-verified settled amount (verifiedPaid). */
function bookingPayment(row: Record<string, any>, payments: unknown[], fallbackNo: string) {
  const order = { ...row, form_data: typeof row.form_data === "string" ? JSON.parse(row.form_data) : row.form_data };
  const currency = String(row.currency_code || "USD").toUpperCase();
  const total = resolvePurchaseAmounts(order as never).totalPurchaseFC;
  const baseCcy = String(row.country_currency || currency).toUpperCase();
  const rateToBase = currency === baseCcy ? 1 : Number(row.exchange_rate) > 0 ? Number(row.exchange_rate) : 1;
  const v = verifiedPaid(payments as never, currency, rateToBase);
  return { billNo: String(row.purchase_order_no || fallbackNo), currency, total, paid: v.settledFC }; // settledFC already includes advance, remaining and credit once
}

/** Local Purchase: purchase cost and ledger-verified advance + settled amount. */
function localPurchasePayment(lp: Record<string, any>, payments: unknown[], fallbackNo: string) {
  const currency = String(lp.purchase_currency || lp.local_currency || "USD").toUpperCase();
  const baseCcy = String(lp.local_currency || currency).toUpperCase();
  const rateToBase = currency === baseCcy ? 1 : Number(lp.exchange_rate) > 0 ? Number(lp.exchange_rate) : 1;
  const v = verifiedPaid(payments as never, currency, rateToBase);
  return { billNo: String(lp.manual_bill_no || lp.entry_serial || fallbackNo), currency, total: Number(lp.purchase_cost) || 0, paid: v.advanceFC + v.settledFC };
}

/** Bulk version for the journal list: 4 queries in all, same formulas as the Transfer payment rule. */
async function purchasePaymentsForRows(sql: Sql, rows: Record<string, any>[]) {
  const poIds = [...new Set(rows.filter((r) => r.source_type === "purchase_booking" && r.purchase_order_id).map((r) => String(r.purchase_order_id)))];
  const lpIds = [...new Set(rows.filter((r) => r.source_type === "local_purchase").map((r) => String(r.local_purchase_id ?? r.source_id)))];
  const out = new Map<string, { currency: string; total: number; paid: number }>();
  if (poIds.length) {
    const [pos, pays, plrs] = await Promise.all([sql`
      select po.id, po.purchase_order_no, po.currency_code, po.purchase_currency, po.exchange_rate, po.order_total, po.total_goods_original, po.form_data, c.currency_code as country_currency
      from public.purchase_orders po left join public.countries c on c.id = po.country_id
      where po.id = any(${poIds}::uuid[]) and po.deleted_at is null`,
      sql`select purchase_order_id, amount, exchange_rate, kind, status, currency_code, posted_to_journal, roznamcha_entry_id, debit_ledger_id, credit_ledger_id, loading_record_id::text as loading_record_id, base_currency_amount, to_jsonb(pop)->>'applied_purchase_amount' as applied_purchase_amount from public.purchase_order_payments pop where purchase_order_id = any(${poIds}::uuid[]) and deleted_at is null`,
      sql`select id::text as id, purchase_order_id::text as purchase_order_id, loaded_quantity, net_weight, report_payload, created_at from public.purchase_loading_records where purchase_order_id = any(${poIds}::uuid[]) and deleted_at is null order by created_at asc, id asc`]);
    for (const po of pos) {
      try { const p = bookingPayment(po, pays.filter((x: any) => String(x.purchase_order_id) === String(po.id)), ""); out.set(`pb:${po.id}`, p); } catch { /* row keeps its status badge */ }
      // per-loading figure of every load of this bill (Advance / Endorsement bills): a load is judged on its own share
      const myPays = pays.filter((x: any) => String(x.purchase_order_id) === String(po.id));
      const myLoads = plrs.filter((x: any) => String(x.purchase_order_id) === String(po.id));
      for (const r of rows) {
        if (r.source_type !== "purchase_booking" || String(r.purchase_order_id) !== String(po.id)) continue;
        try {
          const own = loadingTransferPayment({ po: po as never, payments: myPays as never, loadings: myLoads as never, loadingId: String(r.source_id), billNo: String(po.purchase_order_no || "") });
          if (own) out.set(`pl:${r.source_id}`, own);
        } catch { /* keeps the whole-bill figure */ }
      }
    }
  }
  if (lpIds.length) {
    const [lps, pays] = await Promise.all([sql`select id, purchase_currency, local_currency, exchange_rate, purchase_cost, manual_bill_no, entry_serial from public.local_purchases where id = any(${lpIds}::uuid[]) and deleted_at is null`,
      sql`select local_purchase_id, amount, exchange_rate, kind, status, currency_code, posted_to_journal, roznamcha_entry_id, debit_ledger_id, credit_ledger_id from public.purchase_order_payments where local_purchase_id = any(${lpIds}::uuid[]) and deleted_at is null`]);
    for (const lp of lps) {
      try { const p = localPurchasePayment(lp, pays.filter((x: any) => String(x.local_purchase_id) === String(lp.id)), ""); out.set(`lp:${lp.id}`, p); } catch { /* row keeps its status badge */ }
    }
  }
  return out;
}

/** Unpaid amount of a bill: total minus the ledger-verified settled amount, never below zero, rounded to cents. */
export function transferOutstanding(total: number, paid: number): number {
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

/** Why a load cannot be transferred again, or null when the transfer may proceed. */
export function duplicateTransferReason(l: Record<string, any>, req: TransferRequest, target: Record<string, any>): string | null {
  const label = l.container_number || l.purchase_ref_no || String(l.id).slice(0, 8);
  if (l.lane_status === "transfer_pending") {
    return `Load ${label} was already handed over and is waiting to be accepted. It cannot be transferred again.`;
  }
  const sameDestination = l.transfer_destination === req.type &&
    (l.owner_country_branch_id ?? null) === (target.countryBranch ?? null) &&
    (l.owner_city_branch_id ?? null) === (target.cityBranch ?? null) &&
    (l.owner_agent_id ?? null) === (target.agentId ?? null) &&
    (l.owner_user_id ?? null) === (target.userId ?? null);
  return sameDestination ? `Load ${label} is already at this destination. Choose a different destination.` : null;
}

/** A load cannot be transferred twice: it is already waiting for acceptance, or it is already at this destination. */
function assertNotDuplicateTransfer(l: Record<string, any>, req: TransferRequest, target: Record<string, any>) {
  const reason = duplicateTransferReason(l, req, target);
  if (reason) throw fail(reason, "DUPLICATE_TRANSFER", 409);
}

/** Transfer one or more existing lane loads (all-or-nothing). Writes an audit event per load; nothing else. */
export async function transferLoads(session: ErpSession, ids: string[], req: TransferRequest) {
  const problems = transferProblems(req);
  if (problems.length) throw fail("The transfer is incomplete: " + problems.join(", "), "TRANSFER_INCOMPLETE", 422, { problems });
  if (!ids.length || ids.some((i) => !uuidRe.test(i))) throw fail("Select at least one load.", "NO_LOADS");
  return withLocalPg(async (sql: Sql) => sql.begin(async (tx: Sql) => applyTransfer(tx, session, ids, req)));
}

/**
 * Transfer from bills that have no lane record yet. The Transfer action creates the lane record itself, in the SAME
 * transaction as the payment gate and the transfer: if the balance is not settled or the transfer is refused,
 * neither the lane record nor the transfer is written.
 */
export async function transferFromSources(
  session: ErpSession,
  sources: Array<{ sourceType: "purchase_booking" | "local_purchase"; sourceId: string }>,
  req: TransferRequest,
) {
  const problems = transferProblems(req);
  if (problems.length) throw fail("The transfer is incomplete: " + problems.join(", "), "TRANSFER_INCOMPLETE", 422, { problems });
  if (!sources.length || sources.some((s) => !uuidRe.test(s.sourceId))) throw fail("Select at least one bill.", "NO_LOADS");
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const ids: string[] = [];
      for (const s of sources) {
        const ensured = s.sourceType === "purchase_booking"
          ? await ensureLaneFromLoadingRecord(tx, s.sourceId, session)
          : await ensureLaneFromLocalPurchase(tx, s.sourceId, session);
        if (!ensured) throw fail("That bill was not found, or it has no loaded quantity yet, so it cannot be transferred.", "SOURCE_NOT_FOUND", 404);
        ids.push(ensured.id);
      }
      return applyTransfer(tx, session, [...new Set(ids)], req);
    })
  );
}

async function expenseRouteEvidence(tx: Sql, l: Record<string, any>) {
  const laneId = tx`${l.id}::uuid`;
  const [proof] = await tx`select
    ${expenseDestinationSql(tx, laneId, tx`${l.transfer_destination ?? null}::text`)} as destination,
    ${reviewedLaneExpenseSql(tx, laneId)} as reviewed`;
  return proof as { destination: "bill_expenses" | "general_expenses" | null; reviewed: boolean };
}

/** Route an existing lane to its existing Bill Expenses record. A lane event is the receipt.
 * This never creates an expense, posts money, moves stock, or changes which branch owns the load. */
export async function routeLaneToBillExpenses(session: ErpSession, id: string) {
  assertFinancialAccess(session);
  authorize(session, { resource: "reports", action: "read" });
  return withLocalPg(async (sql: Sql) => sql.begin(async (tx: Sql) => {
    const l = await loadForUpdate(tx, session, id);
    const sourceId = l.source_type === "purchase_booking" ? l.purchase_order_id
      : l.source_type === "local_purchase" ? l.local_purchase_id ?? l.source_id
      : l.source_type === "sales_booking" || l.source_type === "local_sales" ? l.sales_order_id ?? l.source_id
      : null;
    if (!sourceId) throw fail("The original bill could not be verified.", "SOURCE_NOT_FOUND", 404);
    assertBillExpenseModuleAllowed(session, l.source_type);
    const [bill] = await tx`select be.id from public.bill_expenses be
      where be.source_module = ${l.source_type} and be.source_id = ${sourceId}::uuid
        and be.deleted_at is null and be.eligibility = 'active'
        and ${sqlScopeCondition(tx, sessionSqlScope(session), "be")}
      for share`;
    if (!bill) throw fail("The source bill is not eligible for Bill Expenses or is outside your scope.", "BILL_EXPENSE_UNAVAILABLE", 404);
    const prior = await expenseRouteEvidence(tx, l);
    if (prior.destination === "bill_expenses") return { billExpenseId: String(bill.id) };
    if (prior.destination || prior.reviewed) throw fail("This load already has an expense transfer or reviewed expense.", "DUPLICATE_TRANSFER", 409);
    if (l.lane_status === "completed" || l.lane_status === "transfer_pending") {
      throw fail("This load cannot be transferred in its current state.", "BAD_STATE", 409);
    }
    // Owner, 1 Jan 2027: the payment lock is for branches. Super Admin and Country Admin (own country) add expense bills at any time; what was unpaid is kept in the event.
    const free = mayAddExpenseBillUnpaid(session), pay = free ? await purchaseTransferPayment(tx, l) : null, unpaid = pay ? transferOutstanding(pay.total, pay.paid) : 0;
    if (!free) await assertTransferPaymentSettled(tx, l);
    await addEvent(tx, l, {
      type: "bill_expenses_routed", from: l.lane_status, to: l.lane_status,
      detail: { transferType: "bill_expenses", billExpenseId: String(bill.id), sourceId, ...(unpaid > 0.005 ? { unpaidAtRouting: unpaid, currency: pay?.currency } : {}) },
    }, session);
    return { billExpenseId: String(bill.id) };
  }));
}

async function applyTransfer(tx: Sql, session: ErpSession, ids: string[], req: TransferRequest) {
  const target = await resolveTarget(tx, session, req);
  const results: Array<{ id: string; from: string; to: string }> = [];
  for (const id of [...new Set(ids)]) {
    const l = await loadForUpdate(tx, session, id);
    if (l.lane_status === "completed") throw fail(`Load ${l.container_number || l.purchase_ref_no} is completed and cannot be transferred.`, "LOAD_COMPLETED");
    assertNotDuplicateTransfer(l, req, target);
    if (req.type === "general_purchase_expenses" || req.type === "general_sales_expenses") {
      const prior = await expenseRouteEvidence(tx, l);
      if (prior.destination || prior.reviewed) throw fail("This load already has an expense transfer or reviewed expense.", "DUPLICATE_TRANSFER", 409);
    }
    await assertTransferPaymentSettled(tx, l);
    const isMod = isModuleDestination(req.type);
        const needsAccept = transferNeedsAcceptance(req.type);
        const to: LaneStatus = needsAccept ? "transfer_pending" : "assigned";
        const prevOwner = { type: l.owner_type, countryBranchId: l.owner_country_branch_id, cityBranchId: l.owner_city_branch_id, agent: l.owner_agent_name, user: l.owner_user_name };
        const ownerType = isMod ? "module" : (req.type === "own_branch" || req.type === "other_branch" ? "branch" : req.type === "other_user" ? "user" : req.type === "self_managed" ? "self" : req.type);
        const destLocation = isMod ? (req.expectedLocation || req.type) : (req.expectedLocation ?? null);
        await tx`
          update public.purchase_lane_loads set
            lane_status = ${to},
            owner_type = ${ownerType},
            owner_country_id = ${target.country}, owner_country_branch_id = ${target.countryBranch}, owner_city_branch_id = ${target.cityBranch},
            owner_agent_id = ${target.agentId}, owner_agent_name = ${target.agentName},
            owner_user_id = ${target.userId}, owner_user_name = ${target.userName},
            responsibility = ${req.responsibility ?? (isMod ? "custody" : null)},
            expected_location = ${destLocation},
            transfer_destination = ${req.type},
            updated_at = now()
          where id = ${id}::uuid`;
        await addEvent(tx, l, {
          type: isMod ? "transferred_destination" : "transferred", from: l.lane_status, to,
          detail: {
            transferType: req.type, responsibility: req.responsibility ?? (isMod ? "custody" : null), expectedLocation: destLocation, note: req.note ?? null,
            from: prevOwner,
            to: { type: req.type, ...target },
            destinationRoute: isMod ? destinationRoute(req.type, l.source_type, l.purchase_ref_no) : undefined,
            settlement: req.type === "own_branch" || req.type === "other_branch" ? "inter_branch" : "none",
          },
        }, session);
    results.push({ id, from: l.lane_status, to });
  }
  return results;
}

/** The receiver (or whoever manages the load for an agent) accepts the hand-over. */
export async function acceptTransfer(session: ErpSession, id: string, note?: string | null) {
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const l = await loadForUpdate(tx, session, id);
      if (l.lane_status !== "transfer_pending") throw fail("Only a load in 'Transfer Pending' can be accepted.", "BAD_STATE");
      await tx`update public.purchase_lane_loads set lane_status = 'assigned', updated_at = now() where id = ${id}::uuid`;
      await addEvent(tx, l, { type: "accepted", from: "transfer_pending", to: "assigned", detail: { note: note ?? null } }, session);
      return { id, from: "transfer_pending", to: "assigned" };
    })
  );
}

export async function changeStatus(session: ErpSession, id: string, to: string, note?: string | null) {
  if (!(LANE_STATUSES as readonly string[]).includes(to)) throw fail("Unknown lane status.", "BAD_STATUS");
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const l = await loadForUpdate(tx, session, id);
      if (!canMoveStatus(l.lane_status as LaneStatus, to as LaneStatus)) throw fail(`A load cannot move from '${l.lane_status}' to '${to}'.`, "BAD_TRANSITION");
      await tx`
        update public.purchase_lane_loads set lane_status = ${to},
          current_location = case when ${to} = 'arrived' then coalesce(destination_text, current_location) else current_location end,
          updated_at = now()
        where id = ${id}::uuid`;
      if (to === "arrived" && l.source_type === "purchase_booking") {
        await tx`update public.purchase_loading_records set actual_arrival_date = coalesce(actual_arrival_date, current_date), updated_at = now() where id = ${l.source_id}::uuid`;
      }
      await addEvent(tx, l, { type: "status_changed", from: l.lane_status, to, detail: { note: note ?? null } }, session);
      return { id, from: l.lane_status, to };
    })
  );
}

// ───────────────────────────── final disposition ─────────────────────────────

async function resolveGoodsId(tx: Sql, l: Record<string, any>, explicit?: string | null): Promise<string | null> {
  if (explicit && uuidRe.test(explicit)) return explicit;
  if (l.goods_id) return l.goods_id;
  if (l.purchase_order_id) {
    const it = (await tx`select product_id from public.purchase_order_items where purchase_order_id = ${l.purchase_order_id}::uuid and product_id is not null order by created_at asc limit 1`)[0];
    if (it?.product_id) return it.product_id;
  }
  if (l.source_type === "local_purchase") {
    const lp = (await tx`select goods_id from public.local_purchases where id = ${l.source_id}::uuid`)[0];
    if (lp?.goods_id) return lp.goods_id;
  }
  return null;
}

export type DispositionRequest = { kind: Disposition; warehouseId?: string | null; goodsId?: string | null; nextDestination?: string | null; note?: string | null };

export async function chooseDisposition(session: ErpSession, id: string, req: DispositionRequest) {
  const problems = dispositionProblems({ kind: req.kind, warehouseId: req.warehouseId, nextDestination: req.nextDestination });
  if (problems.length) throw fail("The disposition is incomplete: " + problems.join(", "), "DISPOSITION_INCOMPLETE", 422, { problems });
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const l = await loadForUpdate(tx, session, id);
      if (l.disposition_final) throw fail("This load already has a confirmed final disposition. Nothing was changed (stock is never reduced twice).", "ALREADY_DISPOSED", 409);
      if (!canChooseDisposition(l.lane_status as LaneStatus)) throw fail("The final disposition can be chosen only after customs clearance (or when 'Final Disposition Pending').", "BAD_STATE");
      const out = dispositionOutcome(req.kind);
      let stockMovementId: string | null = null;
      const qtyInLane = num(l.lane_stock_qty);

      if (out.stockEffect === "warehouse_in") {
        if (l.source_type === "local_purchase") {
          // Serialize legacy receiving with the Local Purchase Goods Transfer writer.
          // A managed bill has one stock ledger; receiving it here would add a second inventory mirror.
          const purchaseId = l.local_purchase_id ?? l.source_id;
          await tx`select id from public.local_purchases where id = ${purchaseId}::uuid for update`;
          const [schema] = await tx`select to_regclass('public.purchase_lots') is not null as managed`;
          if (schema?.managed) {
            const [managed] = await tx`select id from public.purchase_lots where local_purchase_id = ${purchaseId}::uuid limit 1`;
            if (managed) throw fail("This bill has managed lots. Receive its stock in Local Purchase → Goods Transfer, not from the lane.", "MANAGED_WAREHOUSE_RECEIPT", 409);
          }
        }
        const wh = (await tx`select id, country_id from public.warehouses where id = ${req.warehouseId}::uuid and deleted_at is null`)[0];
        if (!wh) throw fail("The selected warehouse does not exist.", "WAREHOUSE_INVALID");
        if (l.source_type === "local_purchase") {
          const [got] = await tx`select 1 as x from public.goods_transfers where local_purchase_id = ${l.local_purchase_id ?? l.source_id}::uuid
            and status not in ('cancelled', 'returned', 'draft') and transport->>'flow' in ('warehouse', 'stock', 'export') limit 1`;
          if (got) throw fail("These goods were already received from the bill's Transfer & Verification page. Nothing was changed (stock is never added twice).", "ALREADY_RECEIVED", 409);
        }
        const goodsId = await resolveGoodsId(tx, l, req.goodsId);
        if (!goodsId && qtyInLane > 0) throw fail("No goods item is linked to this load. Choose the goods item to book into the warehouse.", "GOODS_REQUIRED", 422);
        if (qtyInLane > 0 && goodsId) {
          const r = await stockInToWarehouse(tx, {
            goodsId, warehouseId: wh.id, quantity: qtyInLane,
            scope: { countryId: l.owner_country_id ?? l.country_id, countryBranchId: l.owner_country_branch_id ?? l.country_branch_id, cityBranchId: l.owner_city_branch_id ?? l.city_branch_id },
            referenceNo: l.loading_record_no || l.purchase_ref_no, purchaseOrderId: l.purchase_order_id,
            loadingRecordId: l.source_type === "purchase_booking" ? l.source_id : null,
            userId: session.userId, remarks: req.note ?? "Purchase Lane — final disposition: warehouse",
          });
          stockMovementId = r.stockMovementId;
          if (l.source_type === "purchase_booking") {
            // keep the loading record's own receiving columns in step so the older Destination Receiving screen cannot receive it again
            await tx`update public.purchase_loading_records set received_quantity = coalesce(received_quantity,0) + ${qtyInLane}, received_at = now(), received_by = ${session.userId}::uuid,
                       receiving_warehouse_id = ${wh.id}::uuid, receiving_goods_id = ${goodsId}::uuid, loading_status = 'received', shipment_status = 'received', updated_at = now()
                     where id = ${l.source_id}::uuid`;
          }
        }
      }

      const newStatus = out.status;
      await tx`
        update public.purchase_lane_loads set
          lane_status = ${newStatus},
          disposition = ${req.kind}, disposition_final = ${out.final}, disposition_at = now(), disposition_by = ${session.userId}::uuid,
          disposition_warehouse_id = ${req.kind === "warehouse" ? req.warehouseId ?? null : null}, disposition_note = ${req.note ?? null},
          stock_movement_id = coalesce(${stockMovementId}, stock_movement_id),
          lane_stock_qty = ${out.final ? 0 : qtyInLane},
          leg_no = leg_no + ${out.newLeg ? 1 : 0},
          expected_location = ${req.kind === "continue_transit" ? req.nextDestination ?? null : null},
          updated_at = now()
        where id = ${id}::uuid`;
      await addEvent(tx, l, {
        type: "disposition", from: l.lane_status, to: newStatus,
        detail: { kind: req.kind, final: out.final, quantity: qtyInLane, warehouseId: req.warehouseId ?? null, nextDestination: req.nextDestination ?? null, stockMovementId, note: req.note ?? null,
                  // loading / lane never creates revenue; a sale/delivery completes in Sales
                  revenueCreated: false },
      }, session);

      const completed = await recomputePurchaseCompletion(tx, l, session);
      return { id, status: newStatus, disposition: req.kind, final: out.final, stockMovementId, purchaseCompleted: completed };
    })
  );
}

/** Marks the purchase "Final Purchase Completed" once EVERY live load is finally disposed and nothing is left to load. */
async function recomputePurchaseCompletion(tx: Sql, l: Record<string, any>, session: ErpSession): Promise<boolean> {
  if (l.source_type !== "purchase_booking" || !l.purchase_order_id) return false;
  const loads = await tx`select lane_status, disposition_final from public.purchase_lane_loads where purchase_order_id = ${l.purchase_order_id}::uuid and deleted_at is null`;
  const po = (await tx`select form_data from public.purchase_orders where id = ${l.purchase_order_id}::uuid for update`)[0];
  if (!po) return false;
  const fd = po.form_data || {};
  const wf = fd.workflow || {};
  const remaining = remainingToLoad(num(wf.totalQuantity ?? fd.totals?.totalQuantity), num(wf.loadedQuantity));
  const done = purchaseIsFinallyCompleted(loads) && remaining <= 0;
  if (done && wf.lifecycleStatus !== "Final Purchase Completed") {
    wf.lifecycleStatus = "Final Purchase Completed";
    wf.finalPurchaseCompleted = true;
    wf.finalPurchaseCompletedAt = new Date().toISOString();
    fd.workflow = wf;
    await tx`update public.purchase_orders set form_data = ${tx.json(fd as never)} where id = ${l.purchase_order_id}::uuid`;
    await addEvent(tx, l, { type: "purchase_completed", detail: { purchaseOrderId: l.purchase_order_id, loads: loads.length } }, session);
  }
  return done;
}

// ───────────────────────────── expenses ─────────────────────────────

export type ExpenseRequest = {
  expenseType: string; amount: number; currency: string; description?: string | null;
  payeeType: "external_agent" | "internal_branch" | "internal_agent" | "other";
  payeeAgentId?: string | null; payeeName?: string | null; payeeCountryBranchId?: string | null; payeeCityBranchId?: string | null;
};
const EXPENSE_TYPES = ["transport", "port", "customs", "clearing", "detention", "handling", "other"];

export async function addExpense(session: ErpSession, loadId: string, req: ExpenseRequest) {
  if (!EXPENSE_TYPES.includes(req.expenseType)) throw fail("Unknown expense type.", "BAD_EXPENSE_TYPE");
  if (!(Number(req.amount) >= 0) || !Number.isFinite(Number(req.amount))) throw fail("Enter a valid amount.", "BAD_AMOUNT");
  if (!/^[A-Za-z]{3}$/.test(req.currency || "")) throw fail("Enter a 3-letter currency code.", "BAD_CURRENCY");
  const settlement = req.payeeType === "internal_branch" ? "inter_branch" : req.payeeType === "other" ? "none" : "agent_payable";
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const l = await loadForUpdate(tx, session, loadId);
      const row = (await tx`
        insert into public.purchase_lane_expenses (lane_load_id, purchase_order_id, source_type, source_id, bl_number, container_number,
          expense_type, description, amount, currency, payee_type, payee_agent_id, payee_name, payee_country_branch_id, payee_city_branch_id, settlement, status, created_by)
        values (${loadId}::uuid, ${l.purchase_order_id}, ${l.source_type}, ${l.source_id}::uuid, ${l.bl_number}, ${l.container_number},
          ${req.expenseType}, ${req.description ?? null}, ${Number(req.amount)}, ${req.currency.toUpperCase()}, ${req.payeeType}, ${req.payeeAgentId ?? null}, ${req.payeeName ?? null},
          ${req.payeeCountryBranchId ?? null}, ${req.payeeCityBranchId ?? null}, ${settlement}, 'draft', ${session.userId}::uuid)
        returning *`)[0];
      await addEvent(tx, l, { type: "expense_added", detail: { expenseId: row.id, type: req.expenseType, amount: Number(req.amount), currency: req.currency.toUpperCase(), settlement } }, session);
      return row;
    })
  );
}

export async function advanceExpense(session: ErpSession, expenseId: string, action: "review" | "confirm" | "cancel") {
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const e = (await tx`select * from public.purchase_lane_expenses where id = ${expenseId}::uuid and deleted_at is null for update`)[0];
      if (!e) throw fail("Expense not found.", "NOT_FOUND", 404);
      const l = await loadForUpdate(tx, session, e.lane_load_id);
      if (action === "review") {
        if (e.status !== "draft") throw fail("Only a draft expense can be reviewed.", "BAD_STATE");
        await tx`update public.purchase_lane_expenses set status = 'reviewed', reviewed_by = ${session.userId}::uuid, reviewed_at = now(), updated_at = now() where id = ${expenseId}::uuid`;
        await addEvent(tx, l, { type: "expense_reviewed", detail: { expenseId } }, session);
        return { id: expenseId, status: "reviewed" };
      }
      if (action === "cancel") {
        if (e.status === "confirmed" && e.bill_expense_line_id) throw fail("A confirmed expense that already has a bill line cannot be cancelled here — void it in Bill Expenses.", "BAD_STATE");
        await tx`update public.purchase_lane_expenses set status = 'cancelled', updated_at = now() where id = ${expenseId}::uuid`;
        await addEvent(tx, l, { type: "expense_cancelled", detail: { expenseId } }, session);
        return { id: expenseId, status: "cancelled" };
      }
      // confirm — only a REVIEWED expense; an agent payable is created (UNPOSTED) only now
      if (e.status !== "reviewed") throw fail("Review the expense before confirming it.", "REVIEW_FIRST");
      let billLineId: string | null = null;
      let billId: string | null = null;
      let registerMissing = false;
      if (e.settlement === "agent_payable") {
        const srcModule = e.source_type === "local_purchase" ? "local_purchase" : "purchase_booking";
        const srcId = e.source_type === "local_purchase" ? e.source_id : e.purchase_order_id;
        const header = srcId ? (await tx`select id from public.bill_expenses where source_module = ${srcModule} and source_id = ${srcId}::uuid and deleted_at is null limit 1`)[0] : null;
        if (header) {
          billId = header.id;
          const serial = num((await tx`select coalesce(max(row_serial),0) m from public.bill_expense_lines where bill_expense_id = ${header.id}::uuid`)[0]?.m) + 1;
          const details = `Purchase Lane · ${e.expense_type}${e.description ? " · " + e.description : ""} · BL ${e.bl_number || "-"} · Container ${e.container_number || "-"} · payee ${e.payee_name || "agent"}`;
          const line = (await tx`
            insert into public.bill_expense_lines (bill_expense_id, row_serial, expense_type, details, currency, amount, exchange_rate, local_amount, tax_pct, tax_amount, grand_amount, posting_status, created_by)
            values (${header.id}::uuid, ${serial}, ${e.expense_type}, ${details}, ${e.currency}, ${e.amount}, 1, ${e.amount}, 0, 0, ${e.amount}, 'unposted', ${session.userId}::uuid)
            returning id`)[0];
          billLineId = line.id;
          await tx`update public.bill_expenses set expense_total = coalesce(expense_total,0) + ${e.amount}, expense_count = coalesce(expense_count,0) + 1, updated_at = now() where id = ${header.id}::uuid`;
        } else registerMissing = true;
      }
      await tx`update public.purchase_lane_expenses set status = 'confirmed', confirmed_by = ${session.userId}::uuid, confirmed_at = now(), bill_expense_line_id = ${billLineId}, bill_expense_id = ${billId}, updated_at = now() where id = ${expenseId}::uuid`;
      await addEvent(tx, l, { type: "expense_confirmed", detail: { expenseId, settlement: e.settlement, billExpenseLineId: billLineId, registerMissing, posted: false } }, session);
      return { id: expenseId, status: "confirmed", settlement: e.settlement, billExpenseLineId: billLineId, registerMissing };
    })
  );
}

/** Lane stock + payables snapshot for a purchase: loaded vs remaining quantity, lane vs warehouse stock — and the (untouched) payable. */
export async function purchaseLaneSummary(session: ErpSession, purchaseOrderId: string) {
  return withLocalPg(async (sql: Sql) => {
    const loads = await sql`select * from public.purchase_lane_loads l where l.purchase_order_id = ${purchaseOrderId}::uuid and l.deleted_at is null and ${laneScopeSql(sql, session, "l")}`;
    const po = (await sql`select order_total, advance_paid, remaining_paid, remaining_due, credit_amount, payment_status, form_data from public.purchase_orders where id = ${purchaseOrderId}::uuid`)[0];
    const wf = po?.form_data?.workflow ?? {};
    return {
      loads: loads.length,
      laneStockQty: loads.filter((x: any) => x.lane_status !== "completed").reduce((a: number, x: any) => a + num(x.lane_stock_qty), 0),
      loadedQuantity: num(wf.loadedQuantity),
      remainingToLoad: remainingToLoad(num(wf.totalQuantity), num(wf.loadedQuantity)),
      finalPurchaseCompleted: Boolean(wf.finalPurchaseCompleted),
      payable: po ? { orderTotal: num(po.order_total), advancePaid: num(po.advance_paid), remainingPaid: num(po.remaining_paid), remainingDue: num(po.remaining_due), paymentStatus: po.payment_status } : null,
    };
  });
}

export { isFinalDisposition };

// ───────────────────────────── Sales Booking loading → lane (owner 06-Dec-2026) ─────────────────────────────

/**
 * One lane record per SALES loading (sales_loading_records row), exactly like a purchase loading record: source_type
 * 'sales_booking', source_id = the loading record, sales_order_id = its booking. So "10 containers, 2 loaded → transfer 2"
 * moves only those 2: the lane settlement values each loading by its own quantity. Loading never posts to the ledger.
 */
export async function ensureLaneFromSalesLoadingRecord(sql: Sql, recordId: string, session: ErpSession): Promise<{ id: string; created: boolean } | null> {
  const rows = await sql`
    insert into public.purchase_lane_loads (
      source_type, source_id, sales_order_id, purchase_ref_no, loading_record_no, supplier_name, goods_name,
      bl_number, container_number, container_type, loading_date, loaded_quantity, unit, gross_weight, tare_weight, net_weight,
      origin_text, destination_text, transport_mode, lane_status, current_location, owner_type,
      owner_country_id, owner_country_branch_id, owner_city_branch_id, lane_stock_qty,
      country_id, country_branch_id, city_branch_id, created_by)
    select
      -- Local Sales loadings use the same loading table; their lane source is 'local_sales' (owner 09-Dec-2026).
      case when ${sqlLocalSalesSource(sql, sql`so.form_data`)} then 'local_sales' else 'sales_booking' end,
      slr.id, so.id, so.sales_order_no, 'LE-' || lpad(slr.entry_no::text, 6, '0'),
      coalesce(so.customer_name, so.form_data->'form'->>'salesAccountName'),
      (select string_agg(distinct nullif(g->>'goods', ''), ', ') from jsonb_array_elements(slr.goods) g),
      nullif(slr.details->>'bl', ''), slr.container_number, slr.container_type, slr.loading_date,
      (select coalesce(sum((g->>'quantity')::numeric), 0) from jsonb_array_elements(slr.goods) g),
      (select max(nullif(g->>'unit', '')) from jsonb_array_elements(slr.goods) g),
      (select nullif(sum(coalesce((g->>'gross')::numeric, 0)), 0) from jsonb_array_elements(slr.goods) g),
      nullif(slr.details->>'tare', '')::numeric,
      (select nullif(sum(coalesce((g->>'net')::numeric, 0)), 0) from jsonb_array_elements(slr.goods) g),
      concat_ws(', ', nullif(slr.details->>'loadingPort', ''), nullif(slr.details->>'loadingCountry', '')),
      concat_ws(', ', nullif(slr.details->>'receivedPort', ''), nullif(slr.details->>'receivedCountry', '')),
      nullif(slr.details->>'transportMode', ''),
      case when slr.received_date is not null then 'arrived' else 'loaded' end,
      nullif(slr.details->>'loadingPort', ''), 'branch',
      so.country_id, so.country_branch_id, so.city_branch_id,
      (select coalesce(sum((g->>'quantity')::numeric), 0) from jsonb_array_elements(slr.goods) g),
      so.country_id, so.country_branch_id, so.city_branch_id, ${session.userId}::uuid
    from public.sales_loading_records slr
    join public.sales_orders so on so.id = slr.sales_order_id and so.deleted_at is null
    where slr.id = ${recordId}::uuid
    on conflict (source_type, source_id) where deleted_at is null
    do update set
      loaded_quantity = excluded.loaded_quantity, lane_stock_qty = case when purchase_lane_loads.transfer_destination is null then excluded.lane_stock_qty else purchase_lane_loads.lane_stock_qty end,
      container_number = excluded.container_number, container_type = excluded.container_type, bl_number = excluded.bl_number,
      gross_weight = excluded.gross_weight, tare_weight = excluded.tare_weight, net_weight = excluded.net_weight,
      origin_text = excluded.origin_text, destination_text = excluded.destination_text, loading_date = excluded.loading_date, updated_at = now()
    returning id, source_type, (xmax = 0) as created`;
  if (!rows[0]) return null;
  if (rows[0].created) await addEvent(sql, { id: rows[0].id }, { type: "loaded", to: "loaded", detail: { source: rows[0].source_type, salesLoadingRecordId: recordId } }, session);
  return { id: rows[0].id, created: Boolean(rows[0].created) };
}

/**
 * Why a module routing of a Sales loading can no longer be changed: something was already recorded against it (a lane
 * expense, a Bill Expenses routing) or the load moved on. Null = it can go back to the P/S General Transfer Journal.
 */
export async function salesRerouteBlocker(tx: Sql, l: Record<string, any>): Promise<string | null> {
  if (!l.transfer_destination || !isModuleDestination(l.transfer_destination)) return null;
  if (l.lane_status !== "assigned") return "LOAD_MOVED_ON";
  const [proof] = await tx`select
    exists (select 1 from public.purchase_lane_expenses e where e.lane_load_id = ${l.id}::uuid and e.deleted_at is null and e.status <> 'cancelled') as has_expense,
    exists (select 1 from public.purchase_lane_events ev where ev.lane_load_id = ${l.id}::uuid and ev.event_type = 'bill_expenses_routed'
      and ev.created_at > coalesce((select max(rj.created_at) from public.purchase_lane_events rj
        where rj.lane_load_id = ${l.id}::uuid and rj.event_type = 'returned_to_journal'), '-infinity'::timestamptz)) as bill_routed`;
  if (proof?.has_expense) return "EXPENSE_RECORDED";
  if (proof?.bill_routed) return "BILL_EXPENSES_ROUTED";
  return null;
}

/**
 * Send a Sales loading's lane record back to the P/S General Transfer Journal (status Loaded / Arrived, no destination,
 * owned by the bill's own branch) — only while nothing was recorded in the module it had been routed to. Audit event only;
 * it never posts to the ledger, moves stock or changes a payment.
 */
async function returnSalesLaneToJournal(tx: Sql, session: ErpSession, laneId: string, note?: string | null) {
  const l = await loadForUpdate(tx, session, laneId);
  if (!l.transfer_destination) return { id: laneId, from: l.lane_status, to: l.lane_status, unchanged: true };
  const blocker = await salesRerouteBlocker(tx, l);
  if (blocker) throw fail("Something was already recorded for this loading in its destination, so its transfer cannot be changed.", blocker, 409);
  const [src] = await tx`select received_date from public.sales_loading_records where id = ${l.source_id}::uuid`;
  const to: LaneStatus = src?.received_date ? "arrived" : "loaded";
  await tx`
    update public.purchase_lane_loads set
      lane_status = ${to}, owner_type = 'branch',
      owner_country_id = country_id, owner_country_branch_id = country_branch_id, owner_city_branch_id = city_branch_id,
      owner_agent_id = null, owner_agent_name = null, owner_user_id = null, owner_user_name = null,
      responsibility = null, expected_location = null, transfer_destination = null, updated_at = now()
    where id = ${laneId}::uuid`;
  // Stamped just before now(): a re-route writes its new transfer event in this same transaction (same now()), and that
  // event must count as AFTER the return so the new routing is recognised.
  await tx`
    insert into public.purchase_lane_events (lane_load_id, purchase_order_id, event_type, from_status, to_status, detail, actor_id, actor_name, created_at)
    values (${l.id}::uuid, ${l.purchase_order_id ?? null}, 'returned_to_journal', ${l.lane_status}, ${to},
      ${tx.json({ previousDestination: l.transfer_destination, note: note ?? null } as never)}, ${session.userId}::uuid, ${session.fullName ?? null},
      now() - interval '1 millisecond')`;
  return { id: laneId, from: l.lane_status, to, unchanged: false };
}

/**
 * Transfer ONE Sales loading (creates its lane record in the same transaction). Same rules / audit events as the lane screen.
 * A loading already routed to a module (Expenses, Remaining Payment, JC, PC) with nothing recorded there yet can be
 * re-routed: it first returns to the journal, then goes to the new destination — all in one transaction.
 */
export async function transferSalesLoading(session: ErpSession, recordId: string, req: TransferRequest) {
  const problems = transferProblems(req);
  if (problems.length) throw fail("The transfer is incomplete: " + problems.join(", "), "TRANSFER_INCOMPLETE", 422, { problems });
  if (!uuidRe.test(recordId)) throw fail("Select a loading.", "NO_LOADS");
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const ensured = await ensureLaneFromSalesLoadingRecord(tx, recordId, session);
      if (!ensured) throw fail("That loading was not found, so it cannot be transferred.", "SOURCE_NOT_FOUND", 404);
      const [current] = await tx`select transfer_destination from public.purchase_lane_loads where id = ${ensured.id}::uuid`;
      if (current?.transfer_destination && isModuleDestination(current.transfer_destination) && current.transfer_destination !== req.type) {
        await returnSalesLaneToJournal(tx, session, ensured.id, req.note ?? null);
      }
      const [result] = await applyTransfer(tx, session, [ensured.id], req);
      return { ...result, laneId: ensured.id };
    })
  );
}

/**
 * "Send to P/S General Transfer Journal" (owner 09-Dec-2026): the loading enters the journal WITHOUT a destination, so it
 * is transferred onward (Sales Expenses, Remaining Payment, branch …) from the journal itself. A loading that was routed
 * to a module with nothing recorded there yet comes back to the journal.
 */
export async function sendSalesLoadingToJournal(session: ErpSession, recordId: string, note?: string | null) {
  if (!uuidRe.test(recordId)) throw fail("Select a loading.", "NO_LOADS");
  return withLocalPg(async (sql: Sql) =>
    sql.begin(async (tx: Sql) => {
      const ensured = await ensureLaneFromSalesLoadingRecord(tx, recordId, session);
      if (!ensured) throw fail("That loading was not found, so it cannot be transferred.", "SOURCE_NOT_FOUND", 404);
      const [current] = await tx`select transfer_destination, lane_status from public.purchase_lane_loads where id = ${ensured.id}::uuid`;
      if (current?.transfer_destination && !isModuleDestination(current.transfer_destination)) {
        throw fail("This loading was handed to a branch, agent or user. Change it from the P/S General Transfer Journal.", "HANDED_OVER", 409);
      }
      const result = await returnSalesLaneToJournal(tx, session, ensured.id, note);
      return { ...result, laneId: ensured.id, created: ensured.created };
    })
  );
}

type SalesLaneState = { laneId: string; laneStatus: string; transferDestination: string | null; assignedTo: string | null; rerouteLocked: boolean };
/** Lane state of Sales loadings (by loading record id) — the Loading History shows where each one went. */
export async function laneStatesForSalesLoadingRecords(sql: Sql, recordIds: string[]) {
  if (!recordIds.length) return {} as Record<string, SalesLaneState>;
  const rows = await sql`
    select l.id, l.source_id, l.lane_status, l.transfer_destination,
      (l.lane_status = 'completed'
        or exists (select 1 from public.purchase_lane_expenses e where e.lane_load_id = l.id and e.deleted_at is null and e.status <> 'cancelled')
        or exists (select 1 from public.purchase_lane_events ev where ev.lane_load_id = l.id and ev.event_type = 'bill_expenses_routed'
          and ev.created_at > coalesce((select max(rj.created_at) from public.purchase_lane_events rj
            where rj.lane_load_id = l.id and rj.event_type = 'returned_to_journal'), '-infinity'::timestamptz))) as reroute_locked,
      coalesce(l.owner_agent_name, l.owner_user_name,
        (select cb.name from public.city_branches cb where cb.id = l.owner_city_branch_id),
        (select b.name from public.country_branches b where b.id = l.owner_country_branch_id)) as assigned_to
    from public.purchase_lane_loads l
    where l.deleted_at is null and l.source_type in ('sales_booking', 'local_sales') and l.source_id = any(${recordIds}::uuid[])`;
  const out: Record<string, SalesLaneState> = {};
  for (const r of rows) out[String(r.source_id)] = { laneId: String(r.id), laneStatus: String(r.lane_status), transferDestination: r.transfer_destination ?? null, assignedTo: r.assigned_to ?? null, rerouteLocked: Boolean(r.reroute_locked) };
  return out;
}
