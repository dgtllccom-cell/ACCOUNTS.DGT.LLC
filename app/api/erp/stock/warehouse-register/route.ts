export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, recordInSessionScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { warehouseDashboard, warehouseRegisterView } from "@/lib/stock/warehouse-register-dashboard";
import { loadBalance } from "@/lib/services/stock-balance-report-service";
import { buildDestinationGroups, buildPurchaseRows, destinationTotals, type CurrentLotPosition, type RawLaneLoad, type RawTransfer } from "@/lib/stock/purchase-movements";
import { loadTotals, normalizeBalanceRow, normalizeLoadRow, registerTotals } from "@/lib/stock/warehouse-register";

import { receivedLotPositions } from "./received-positions";

const PURCHASE_SOURCES = ["purchase_booking", "local_purchase"];

/**
 * GET /api/erp/stock/warehouse-register -> warehouse stock balances, every Purchase Booking and Local Purchase with its lot entries,
 * loading entries and stock transfer entries, and the Destination & Re-Export register (read-only), limited to the caller's scope.
 * Reads product_inventory_balances, the Stock Balance Report model (loadBalance), purchase_lane_loads, journal_stock_transfers and
 * goods_transfers. Writes nothing.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "purchases", action: "read", countryId: null, countryBranchId: null, cityBranchId: null });
    // language contract: warehouse, goods, purchase and branch names are business data, returned as saved; labels are translated in the page.
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const scope = sessionSqlScope(session);
    const view = warehouseRegisterView(session, scope, request.nextUrl.searchParams.get("viewRole"));
    if (!view) return apiError("FORBIDDEN", "This register scope is not available for your login.", 403);
    const loc = view.location;
    const inView = (r: { country_id?: unknown; country_branch_id?: unknown; city_branch_id?: unknown }) =>
      (!loc.countryId || r.country_id === loc.countryId) &&
      (!loc.countryBranchId || r.country_branch_id === loc.countryBranchId) &&
      (!loc.cityBranchId || r.city_branch_id === loc.cityBranchId);
    const inDashboardScope = (r: Record<string, unknown>) => recordInSessionScope(session, r as never) && inView(r);
    const viewSql = (sql: Parameters<typeof sqlScopeCondition>[0], alias: string) => sql`
      ${!loc.countryId ? sql`true` : sql`${sql.unsafe(alias + ".country_id")} = ${loc.countryId}::uuid`}
      and ${!loc.countryBranchId ? sql`true` : sql`${sql.unsafe(alias + ".country_branch_id")} = ${loc.countryBranchId}::uuid`}
      and ${!loc.cityBranchId ? sql`true` : sql`${sql.unsafe(alias + ".city_branch_id")} = ${loc.cityBranchId}::uuid`}`;
    const detailLocation = session.assignments?.length === 1 ? session.assignments[0] : loc;

    // Purchase bills are scope-filtered in SQL by loadBalance (main). The register displays its source branch metadata; do not
    // carry foreign source-bill details into a narrower role view. Lot positions are read only for these visible bills (PR #491).
    const fetched = await loadBalance(session, { lang, ...loc, excludeLegacyShortage: true });
    const bills = fetched.bills.filter(b => inDashboardScope({ country_id: b.countryId, country_branch_id: b.countryBranchId, city_branch_id: b.cityBranchId }));
    const bookingIds = bills.filter(b => b.type === "booking").map(b => b.id);
    const localIds = bills.filter(b => b.type === "local").map(b => b.id);

    const db = await withLocalPg(async (sql) => {
      const balanceRows = await sql`
        with managed as (
          select sl.warehouse_id, l.goods_id, coalesce(a.country_id, w.country_id) as country_id,
                 a.country_branch_id, a.city_branch_id, nullif(btrim(l.unit_name), '') as unit,
                 min(l.goods_name) as goods_name, sum(sl.qty) as on_hand,
                 coalesce(sum(sl.qty) filter (where sl.state = 'reserved'),0) as reserved,
                 coalesce(sum(sl.qty) filter (where sl.state = 'available'),0) as available
          from public.lot_stock sl
          join public.purchase_lots l on l.id = sl.lot_id
          join public.local_purchases lp on lp.id = l.local_purchase_id and lp.deleted_at is null
          join public.warehouses w on w.id = sl.warehouse_id and w.deleted_at is null
          left join public.enterprise_accounts a on a.id = w.account_id and a.deleted_at is null
          where sl.qty > 0 and sl.state in ('available','reserved','loading')
            and ${sqlScopeCondition(sql, scope, "l")} and ${viewSql(sql, "l")}
            and ${sqlScopeCondition(sql, scope, "lp")} and ${viewSql(sql, "lp")}
            and ${sqlScopeCondition(sql, scope, "a")} and ${viewSql(sql, "a")}
          group by sl.warehouse_id, l.goods_id, coalesce(a.country_id, w.country_id),
                   a.country_branch_id, a.city_branch_id, nullif(btrim(l.unit_name), '')
        ), managed_unit_hint as (
          select warehouse_id, goods_id, min(unit) as unit, sum(on_hand) as on_hand,
                 sum(reserved) as reserved, sum(available) as available
          from managed where goods_id is not null
          group by warehouse_id, goods_id
          having count(*) filter (where unit is null) = 0 and count(distinct lower(unit)) = 1
        ), balances as (
          -- A pooled row may already mirror the lot. Its quantity is never added to its mirror.
          -- Infer a missing unit only if the whole pooled position agrees with one recorded lot unit.
          select b.warehouse_id, b.product_id as goods_id, g.goods_name,
                 b.country_id, b.country_branch_id, b.city_branch_id,
                 b.quantity_on_hand, b.quantity_reserved, b.quantity_available,
                 coalesce(nullif(btrim(u.unit_name), ''), h.unit) as inventory_unit
          from public.product_inventory_balances b
          join public.goods g on g.id = b.product_id and g.deleted_at is null
          left join public.product_units u on u.id = b.unit_id
          left join managed_unit_hint h on h.warehouse_id = b.warehouse_id and h.goods_id = b.product_id
            and h.on_hand = b.quantity_on_hand and h.reserved = b.quantity_reserved and h.available = b.quantity_available
          where ${sqlScopeCondition(sql, scope, "b")} and ${viewSql(sql, "b")}
          union all
          select m.warehouse_id, m.goods_id, m.goods_name, m.country_id, m.country_branch_id, m.city_branch_id,
                 m.on_hand, m.reserved, m.available, m.unit
          from managed m
          where not exists (
            select 1 from public.product_inventory_balances projected
            where projected.product_id = m.goods_id and projected.warehouse_id = m.warehouse_id
          )
        )
        select b.warehouse_id::text as warehouse_id,
               coalesce(w.warehouse_name, w.name_en, '') as warehouse_name,
               b.goods_id::text as goods_id,
               coalesce(b.goods_name, '') as goods_name,
               coalesce(c.name, '') as country_name,
               b.country_id, b.country_branch_id, b.city_branch_id,
               coalesce(cb.name, '') as country_branch_name,
               coalesce(cib.name, cib.city_name, '') as city_branch_name,
               coalesce(cb.code, '') as country_branch_code,
               coalesce(cib.code, '') as city_branch_code,
               b.quantity_on_hand, b.quantity_reserved, b.quantity_available, b.inventory_unit
        from balances b
        join public.warehouses w on w.id = b.warehouse_id and w.deleted_at is null
        left join public.countries c on c.id = b.country_id
        left join public.country_branches cb on cb.id = b.country_branch_id
        left join public.city_branches cib on cib.id = b.city_branch_id
        order by warehouse_name, goods_name, b.goods_id, b.inventory_unit
        limit 1000`;

      // Purchase sources only: Sales Booking / Local Sales loads share this table and are not purchase stock.
      const loadRows = await sql`
        select l.id::text as id, l.source_type, l.source_id::text as source_id,
               l.purchase_order_id::text as purchase_order_id, l.local_purchase_id::text as local_purchase_id,
               -- Local Purchase loads are saved without a loading date: the lane row's own creation time is when the load entered the lane.
               l.purchase_ref_no, l.loading_record_no, coalesce(l.loading_date, l.created_at::date) as loading_date, l.goods_name,
               l.loaded_quantity, l.unit, l.gross_weight, l.net_weight, l.disposition, l.transfer_destination, l.destination_text,
               l.lane_status, l.lane_stock_qty,
               coalesce(dw.warehouse_name, '') as disposition_warehouse_name,
               l.country_id, l.country_branch_id, l.city_branch_id,
               coalesce(c.name, '') as country_name,
               coalesce(cb.name, '') as country_branch_name,
               coalesce(cb.code, '') as country_branch_code,
               coalesce(cib.name, cib.city_name, '') as city_branch_name,
               coalesce(cib.code, '') as city_branch_code
        from public.purchase_lane_loads l
        left join public.warehouses dw on dw.id = l.disposition_warehouse_id
        left join public.countries c on c.id = l.country_id
        left join public.country_branches cb on cb.id = l.country_branch_id
        left join public.city_branches cib on cib.id = l.city_branch_id
        where l.deleted_at is null and l.source_type = any(${PURCHASE_SOURCES}::text[])
          and ${sqlScopeCondition(sql, scope, "l")} and ${viewSql(sql, "l")}
        order by l.purchase_ref_no, l.loading_record_no nulls last, l.loading_date nulls last
        limit 2000`;

      const stockTransfers = await sql`
        select j.id::text as id, 'stock' as journal, j.transfer_no, j.purchase_order_id::text as purchase_order_id,
               j.local_purchase_id::text as local_purchase_id, j.loading_record_id::text as loading_record_id, j.line_key,
               null::text as lot_ref, j.destination_type as destination, j.status, j.quantity, j.unit,
               coalesce(j.issued_at::date, j.confirmed_at::date, j.transfer_date) as transfer_date, j.goods_name,
               coalesce(w.warehouse_name, '') as warehouse_name, coalesce(j.customer_name, j.sales_order_no, '') as party_name
        from public.journal_stock_transfers j
        left join public.warehouses w on w.id = j.warehouse_id
        where j.deleted_at is null and ${sqlScopeCondition(sql, scope, "j")} and ${viewSql(sql, "j")}
        order by j.created_at desc, j.id
        limit 5000`;

      // The Goods Transfer Journal may not be installed on every database yet.
      const hasGoodsTransfers = (await sql`select to_regclass('public.goods_transfers') is not null as ok`)[0]?.ok === true;
      const goodsTransfers = hasGoodsTransfers
        ? await sql`
          select t.id::text as id, 'goods' as journal, t.transfer_no, null::text as purchase_order_id,
                 t.local_purchase_id::text as local_purchase_id, null::text as loading_record_id, null::text as line_key,
                 pl.lot_ref, case when t.transport->>'flow' = 'export' then 'export' else t.purpose end as destination, t.status, t.qty as quantity, pl.unit_name as unit,
                 coalesce(t.completed_at::date, t.created_at::date) as transfer_date, pl.goods_name,
                 coalesce(w.warehouse_name, '') as warehouse_name, coalesce(t.provider_name, '') as party_name
          from public.goods_transfers t
          join public.purchase_lots pl on pl.id = t.lot_id
          left join public.warehouses w on w.id = t.dest_warehouse_id
          where ${sqlScopeCondition(sql, scope, "pl")} and ${viewSql(sql, "pl")}
          order by t.created_at desc, t.id
          limit 5000`
        : [];

      const positions = hasGoodsTransfers && localIds.length
        ? await sql`
          select pl.local_purchase_id::text as local_purchase_id, pl.lot_ref,
                 s.id::text as slot_id, s.state, s.qty as quantity, pl.qty_purchased as purchased_quantity,
                 pl.unit_name as unit, pl.goods_name, pl.gross_weight_kg, pl.net_weight_kg,
                 w.warehouse_name, s.location_label, coalesce(active.transfer_no, last_arrival.reference_no) as transfer_no,
                 coalesce(active.created_at, last_arrival.created_at, s.updated_at) as position_date
          from public.purchase_lots pl
          left join public.lot_stock s on s.lot_id = pl.id and s.qty > 0
          left join public.warehouses w on w.id = s.warehouse_id
          left join public.goods_transfers active on active.id = s.reference_id and active.lot_id = pl.id
          left join lateral (
            select m.reference_no, m.created_at
            from public.lot_movements m
            where s.warehouse_id is not null and m.lot_id = pl.id and m.to_warehouse_id = s.warehouse_id
              and m.to_rack_bin = s.rack_bin and m.to_state = 'available' and m.transfer_id is not null
              and m.movement_type <> 'hold'
            order by m.created_at desc, m.id desc
            limit 1
          ) last_arrival on true
          where pl.local_purchase_id = any(${localIds}::uuid[]) and pl.source_lot_id is null
          `
        : [];

      const receivedPositions = hasGoodsTransfers ? await receivedLotPositions(sql, session) : [];

      const loadingDates = await sql`
        select plr.id::text as id, coalesce(plr.loaded_at::date, plr.created_at::date) as loading_date
        from public.purchase_loading_records plr
        where plr.deleted_at is null and ${sqlScopeCondition(sql, scope, "plr")} and ${viewSql(sql, "plr")}`;

      const [profile] = await sql`
        select coalesce(p.full_name, '') as user_name, coalesce(p.user_code, '') as user_code,
          coalesce(c.name, '') as country_name, coalesce(cb.name, '') as main_branch_name,
          coalesce(cib.name, cib.city_name, cb.name, '') as branch_name, coalesce(cib.code, cb.code, '') as branch_code
        from (values (${session.userId}::uuid)) actor(id)
        left join public.profiles p on p.id = actor.id and p.deleted_at is null
        left join public.city_branches cib on cib.id = ${detailLocation?.cityBranchId ?? null}::uuid
        left join public.country_branches cb on cb.id = coalesce(cib.country_branch_id, ${detailLocation?.countryBranchId ?? null}::uuid)
        left join public.countries c on c.id = coalesce(cb.country_id, ${detailLocation?.countryId ?? null}::uuid)`;
      return { balanceRows, loadRows, transfers: [...stockTransfers, ...goodsTransfers], loadingDates, profile, positions, receivedPositions,
        limited: balanceRows.length === 1000 || loadRows.length === 2000 || stockTransfers.length === 5000 || goodsTransfers.length === 5000 };

    });
    if (!db) throw new Error("Unable to load the stock database.");

    const scopedBalances = (db.balanceRows as Record<string, unknown>[]).filter(inDashboardScope);
    const balances = scopedBalances.map(normalizeBalanceRow);
    const scopedLoads = (db.loadRows as Record<string, unknown>[]).filter(inDashboardScope);
    const loads = scopedLoads.map(normalizeLoadRow);

    // Purchase bills are scope-filtered in SQL by loadBalance; transfers and loadings only attach to bills the caller can see.
    const attribution = view.role === "branch_admin" ? await withLocalPg(async (sql) => {
      const bookings = bookingIds.length ? await sql`
        select b.id as bill_id, b.created_by as creator_id, p.full_name as creator_name
        from public.purchase_orders b left join public.profiles p on p.id = b.created_by and p.deleted_at is null
        where b.id = any(${bookingIds}::uuid[]) and b.deleted_at is null and ${sqlScopeCondition(sql, scope, "b")} and ${viewSql(sql, "b")}` : [];
      const locals = localIds.length ? await sql`
        select b.id as bill_id, b.created_by as creator_id, p.full_name as creator_name
        from public.local_purchases b left join public.profiles p on p.id = b.created_by and p.deleted_at is null
        where b.id = any(${localIds}::uuid[]) and b.deleted_at is null and ${sqlScopeCondition(sql, scope, "b")} and ${viewSql(sql, "b")}` : [];
      const available = localIds.length ? await sql`
        select l.local_purchase_id as bill_id, l.unit_name as unit, sum(sl.qty) as quantity
        from public.lot_stock sl join public.purchase_lots l on l.id = sl.lot_id
        join public.warehouses w on w.id = sl.warehouse_id and w.deleted_at is null
        join public.enterprise_accounts a on a.id = w.account_id and a.deleted_at is null
        where l.local_purchase_id = any(${localIds}::uuid[]) and sl.state = 'available' and sl.qty > 0
          and ${sqlScopeCondition(sql, scope, "a")} and ${viewSql(sql, "a")}
        group by l.local_purchase_id, l.unit_name` : [];
      return { creators: [...bookings, ...locals], available };
    }) : null;
    const dashboard = warehouseDashboard(view.role, bills, scopedBalances, scopedLoads, attribution?.creators ?? [], attribution?.available ?? []);
    const salesSession = { ...session };
    let canReadSales = true;
    try {
      authorizeApiScope(salesSession, { resource: "sales", action: "read", countryId: null, countryBranchId: null, cityBranchId: null });
    } catch (e) {
      if (!(e instanceof ErpPermissionError)) throw e;
      canReadSales = false;
    }
    const salesScope = sessionSqlScope(salesSession);
    const linkedSaleIds = canReadSales ? [...new Set(bills.flatMap(b => b.sales.filter(s => s.linked && s.salesOrderId).map(s => s.salesOrderId as string)))] : [];
    const visibleSales = linkedSaleIds.length ? await withLocalPg(async (sql) => sql`
      select so.id::text as id from public.sales_orders so
      where so.id = any(${linkedSaleIds}::uuid[]) and so.deleted_at is null and ${sqlScopeCondition(sql, salesScope, "so")} and ${viewSql(sql, "so")}`
    ) : [];
    const verifiedSaleIds = new Set((visibleSales ?? []).map(s => String(s.id)));
    const salesCounts = canReadSales
      ? new Map(bills.map(b => [b.id, new Set(b.sales.filter(s => s.linked && s.salesOrderId && verifiedSaleIds.has(s.salesOrderId)).map(s => s.salesOrderId)).size]))
      : new Map<string, number>();
    const dates: Record<string, string> = {};
    for (const r of db.loadingDates as Record<string, unknown>[]) {
      const d = r.loading_date instanceof Date ? r.loading_date.toISOString().slice(0, 10) : String(r.loading_date ?? "").slice(0, 10);
      if (d) dates[String(r.id)] = d;
    }
    const purchases = buildPurchaseRows(bills, scopedLoads as unknown as RawLaneLoad[], db.transfers as unknown as RawTransfer[], dates).map(b => ({ ...b, salesCount: salesCounts.get(b.billId) }));
    const destinations = buildDestinationGroups(purchases, db.positions as unknown as CurrentLotPosition[], db.receivedPositions);

    return apiOk({
      role: view.role,
      registerRoleOptions: view.options,
      registerContext: {
        userName: db.profile?.user_name || session.fullName || "", userCode: db.profile?.user_code ?? "",
        roleName: session.roles[0] ?? "", countryName: db.profile?.country_name ?? "",
        mainBranchName: db.profile?.main_branch_name ?? "", branchName: db.profile?.branch_name ?? "", branchCode: db.profile?.branch_code ?? "",
      },
      registerGroups: dashboard.groups,
      registerStockByUnit: dashboard.stockByUnit,
      registerCoverage: { limited: db.limited || bookingIds.length >= 2000 || localIds.length >= 2000,
        missingStockUnits: dashboard.missingStockUnits, userAvailabilityIsManagedOnly: view.role === "branch_admin" },
      rows: balances,
      totals: registerTotals(balances),
      loads,
      loadTotals: loadTotals(loads),
      purchases,
      destinations,
      destinationTotals: destinationTotals(destinations),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
