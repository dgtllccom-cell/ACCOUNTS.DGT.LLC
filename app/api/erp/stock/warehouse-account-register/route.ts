export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";
import { computeWarehouseSummaryBundle } from "@/lib/services/warehouse-charges-server";

const querySchema = z.object({
  countryId: z.string().uuid().optional(),
  warehouseType: z.string().trim().max(60).optional(),
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const sp = request.nextUrl.searchParams;
    const q = querySchema.parse(Object.fromEntries(sp.entries()));

    const isSuperAdmin = (session.roles ?? []).includes("super_admin") || isGlobalSession(session);
    const isCountryAdmin = (session.roles ?? []).includes("country_admin");
    const data = await withLocalPg(async (sql) => {
      const source = warehouseRegisterSource(sql);
      const scopeCondition = warehouseRegisterScope(sql, session);
      const accountNumber = warehouseAccountNumber(sql);
      const countryFilter = q.countryId ? sql`AND c.id = ${q.countryId}::uuid` : sql``;
      const type = q.warehouseType?.toLowerCase();
      const typeFilter = type === "warehouse"
        ? sql`AND coalesce(w.warehouse_type, '') NOT ILIKE '%cold%'`
        : type && type !== "all" ? sql`AND w.warehouse_type ILIKE ${"%" + type + "%"}` : sql``;
      const dateFilterIn = sql`
        ${q.dateFrom ? sql`AND sm.movement_date::date >= ${q.dateFrom}::date` : sql``}
        ${q.dateTo ? sql`AND sm.movement_date::date <= ${q.dateTo}::date` : sql``}
      `;
      const searchFilter = q.search
        ? sql`AND (
            lower(w.warehouse_name) LIKE ${"%" + q.search.toLowerCase() + "%"}
            OR lower(coalesce(${accountNumber}, '')) LIKE ${"%" + q.search.toLowerCase() + "%"}
            OR lower(coalesce(account.code, '')) LIKE ${"%" + q.search.toLowerCase() + "%"}
            OR EXISTS (
              SELECT 1 FROM public.stock_movements smg
              LEFT JOIN public.goods gg ON gg.id = smg.goods_id
              LEFT JOIN public.purchase_lots plg ON plg.lot_ref = smg.reference_no
              WHERE smg.warehouse_id = w.id AND smg.deleted_at IS NULL
                AND (
                  lower(coalesce(gg.goods_name, '')) LIKE ${"%" + q.search.toLowerCase() + "%"}
                  OR lower(coalesce(plg.lot_no, plg.lot_ref, smg.reference_no, '')) LIKE ${"%" + q.search.toLowerCase() + "%"}
                )
            )
          )`
        : sql``;

      const rows = await sql`
        SELECT
          w.id::text AS warehouse_id,
          account.id::text AS account_id,
          coalesce(account.name, w.warehouse_name) AS account_name,
          coalesce(${accountNumber}, '') AS account_no,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          coalesce(c.name, '') AS country_name,
          coalesce(to_jsonb(c)->>'flag_emoji', '') AS country_flag,
          c.id::text AS country_id,
          coalesce(c.currency_code, 'AED') AS currency,
          coalesce(cb.name, '') AS main_branch_name,
          account.country_branch_id::text AS country_branch_id,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          account.city_branch_id::text AS city_branch_id,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          coalesce(w.warehouse_code, '') AS warehouse_code,
          -- Distinct goods names (strictly separate from warehouse_name)
          coalesce((
            SELECT string_agg(DISTINCT g.goods_name, ' · ' ORDER BY g.goods_name)
            FROM public.stock_movements sm
            JOIN public.goods g ON g.id = sm.goods_id
            WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL AND g.goods_name IS NOT NULL AND trim(g.goods_name) <> ''
          ), '') AS goods_names,
          -- Distinct lot numbers in this warehouse
          coalesce((
            SELECT string_agg(DISTINCT nullif(coalesce(lot.lot_no, lot.lot_ref), ''), ' · ')
            FROM public.stock_movements sm
            JOIN public.purchase_lots lot ON lot.lot_ref = sm.reference_no
            WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL
          ), '') AS lot_nos,
          -- Stock IN: sum of STOCK_IN movements
          coalesce((
            SELECT sum(sm.quantity)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
            ${dateFilterIn}
          ), 0) AS total_stock_in,
          -- Stock OUT: sum of STOCK_OUT movements
          coalesce((
            SELECT sum(sm.quantity)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_OUT' AND sm.deleted_at IS NULL
            ${dateFilterIn}
          ), 0) AS total_stock_out,
          -- Balances from product_inventory_balances
          coalesce((
            SELECT sum(pib.quantity_on_hand)
            FROM public.product_inventory_balances pib
            WHERE pib.warehouse_id = w.id
          ), 0) AS remaining_stock,
          coalesce((
            SELECT sum(pib.quantity_reserved)
            FROM public.product_inventory_balances pib
            WHERE pib.warehouse_id = w.id
          ), 0) AS reserved_stock,
          coalesce((
            SELECT sum(pib.quantity_available)
            FROM public.product_inventory_balances pib
            WHERE pib.warehouse_id = w.id
          ), 0) AS available_stock,
          -- Last movement date & time
          (
            SELECT max(sm.movement_date)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL
          ) AS last_movement_date,
          -- Gross / Net weight from lane loads
          coalesce((
            SELECT sum(pll.gross_weight)
            FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = w.id AND pll.disposition_final AND pll.disposition = 'warehouse' AND pll.deleted_at IS NULL
          ), 0) AS gross_weight_kg,
          coalesce((
            SELECT sum(pll.net_weight)
            FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = w.id AND pll.disposition_final AND pll.disposition = 'warehouse' AND pll.deleted_at IS NULL
          ), 0) AS net_weight_kg
        ${source}
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}
          ${searchFilter}
        ORDER BY c.name NULLS LAST, w.warehouse_name
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;

      const enrichedRows = await Promise.all(
        rows.map(async (r: any) => {
          try {
            const bundle = await computeWarehouseSummaryBundle(sql, r.warehouse_id, r.account_id ?? null, {
              dateFrom: q.dateFrom,
              dateTo: q.dateTo,
              fallbackCurrency: r.currency || "AED",
            });
            return {
              ...r,
              currency: bundle.summary.currency,
              charges_this_month: bundle.summary.thisMonth.totalAmount,
              due_all_months: bundle.summary.allMonthsTotalDue,
            };
          } catch {
            return {
              ...r,
              charges_this_month: 0,
              due_all_months: 0,
            };
          }
        })
      );

      const countResult = await sql`
        SELECT count(*)::int AS total
        ${source}
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}
          ${searchFilter}`;

      // Summary cards across ALL (scope-filtered) warehouses
      const summary = await sql`
        SELECT
          count(*)::int AS total_warehouses,
          coalesce(sum((
            SELECT sum(sm.quantity) FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
            ${dateFilterIn}
          )), 0) AS total_stock_in,
          coalesce(sum((
            SELECT sum(sm.quantity) FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_OUT' AND sm.deleted_at IS NULL
            ${dateFilterIn}
          )), 0) AS total_stock_out,
          coalesce(sum((
            SELECT sum(pib.quantity_on_hand) FROM public.product_inventory_balances pib
            WHERE pib.warehouse_id = w.id
          )), 0) AS remaining_stock
        ${source}
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}`;

      // Filter options
      const countries = await sql`
        SELECT DISTINCT c.id::text AS id, c.name, coalesce(to_jsonb(c)->>'flag_emoji', '') AS flag_emoji
        ${source}
        WHERE w.deleted_at IS NULL AND c.id IS NOT NULL ${scopeCondition}
        ORDER BY c.name`;

      return {
        rows: enrichedRows,
        total: countResult[0]?.total ?? 0,
        summary: summary[0] ?? {},
        countries,
      };
    });

    if (!data) throw new Error("Unable to load warehouse data.");

    const role: string = isSuperAdmin ? "super_admin" : isCountryAdmin ? "country_admin" : "branch_admin";

    return apiOk({
      role,
      rows: data.rows,
      pagination: {
        page: q.page,
        limit: q.limit,
        totalRecords: data.total,
        totalPages: Math.max(1, Math.ceil(data.total / q.limit)),
      },
      summary: {
        totalWarehouses: data.summary.total_warehouses ?? 0,
        totalStockIn: Number(data.summary.total_stock_in ?? 0),
        totalStockOut: Number(data.summary.total_stock_out ?? 0),
        remainingStock: Number(data.summary.remaining_stock ?? 0),
        totalChargesDue: Number(
          (data.rows ?? []).reduce((sum: number, r: any) => sum + Number(r.due_all_months ?? 0), 0).toFixed(2)
        ),
      },
      filterOptions: { countries: data.countries },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
