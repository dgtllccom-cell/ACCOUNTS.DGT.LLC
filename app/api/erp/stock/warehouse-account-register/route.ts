export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { warehouseLotMetrics } from "@/lib/stock/warehouse-register-lots";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource, warehouseRegisterRecordScope } from "@/lib/stock/warehouse-register-scope";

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
    authorizeApiScope(session, { resource: "inventory", action: "read" });
    const sp = request.nextUrl.searchParams;
    const q = querySchema.parse(Object.fromEntries(sp.entries()));

    const isSuperAdmin = (session.roles ?? []).includes("super_admin") || isGlobalSession(session);
    const isCountryAdmin = (session.roles ?? []).includes("country_admin");
    const data = await withLocalPg(async (sql) => {
      const source = warehouseRegisterSource(sql);
      const scopeCondition = warehouseRegisterScope(sql, session);
      const accountNumber = warehouseAccountNumber(sql);
      const movementScope = warehouseRegisterRecordScope(sql, session, "sm");
      const balanceScope = warehouseRegisterRecordScope(sql, session, "pib");
      const historyDates = sql`
        ${q.dateFrom ? sql`AND sm.movement_date::date >= ${q.dateFrom}::date` : sql``}
        ${q.dateTo ? sql`AND sm.movement_date::date <= ${q.dateTo}::date` : sql``}`;
      const lotMetrics = warehouseLotMetrics(sql, session, sql`w.id`, q);
      const quantityTotals = sql`
        SELECT coalesce(sum(pib.quantity_on_hand), 0) AS remaining_stock,
               coalesce(sum(pib.quantity_reserved), 0) AS reserved_stock,
               coalesce(sum(pib.quantity_available), 0) AS available_stock,
               count(DISTINCT pu.unit_code)::int AS unit_count,
               bool_or(pib.unit_id IS NULL OR pu.unit_code IS NULL) AS unknown_unit,
               CASE WHEN count(DISTINCT pu.unit_code) = 1
                 AND NOT bool_or(pib.unit_id IS NULL OR pu.unit_code IS NULL)
                 THEN min(pu.unit_code) END AS inventory_unit
        FROM public.product_inventory_balances pib
        LEFT JOIN public.product_units pu ON pu.id = pib.unit_id
        WHERE pib.warehouse_id = w.id
          AND (pib.quantity_on_hand <> 0 OR pib.quantity_reserved <> 0)
          ${balanceScope}`;
      const countryFilter = q.countryId ? sql`AND c.id = ${q.countryId}::uuid` : sql``;
      const type = q.warehouseType?.toLowerCase();
      const typeFilter = type === "warehouse"
        ? sql`AND coalesce(w.warehouse_type, '') NOT ILIKE '%cold%'`
        : type && type !== "all" ? sql`AND w.warehouse_type ILIKE ${"%" + type + "%"}` : sql``;
      const searchFilter = q.search
        ? sql`AND (lower(w.warehouse_name) LIKE ${"%" + q.search.toLowerCase() + "%"} OR lower(coalesce(${accountNumber}, '')) LIKE ${"%" + q.search.toLowerCase() + "%"} OR lower(coalesce(account.code, '')) LIKE ${"%" + q.search.toLowerCase() + "%"})`
        : sql``;

      const rows = await sql`
        SELECT
          w.id::text AS warehouse_id,
          coalesce(${accountNumber}, '') AS account_no,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          coalesce(c.name, '') AS country_name,
          coalesce(to_jsonb(c)->>'flag_emoji', '') AS country_flag,
          c.id::text AS country_id,
          coalesce(cb.name, '') AS main_branch_name,
          account.country_branch_id::text AS country_branch_id,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          account.city_branch_id::text AS city_branch_id,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          coalesce(w.warehouse_code, '') AS warehouse_code,
          movements.total_stock_in, movements.total_stock_out, movements.last_movement_date,
          inventory.remaining_stock, inventory.reserved_stock, inventory.available_stock,
          inventory.inventory_unit, inventory.unknown_unit, inventory.unit_count,
          lots.gross_weight_kg, lots.net_weight_kg, lots.lot_totals_by_unit
        ${source}
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(sm.quantity) FILTER (WHERE sm.movement_type = 'STOCK_IN'), 0) AS total_stock_in,
                 coalesce(sum(sm.quantity) FILTER (WHERE sm.movement_type IN ('STOCK_OUT', 'TRANSFER')), 0) AS total_stock_out,
                 max(sm.movement_date) AS last_movement_date
          FROM public.stock_movements sm
          WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL
            ${movementScope} ${historyDates}
        ) movements ON true
        LEFT JOIN LATERAL (${quantityTotals}) inventory ON true
        LEFT JOIN LATERAL (${lotMetrics}) lots ON true
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}
          ${searchFilter}
        ORDER BY c.name NULLS LAST, w.warehouse_name, w.id
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;

      const countResult = await sql`
        SELECT count(*)::int AS total
        ${source}
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}
          ${searchFilter}`;

      // Same scope, search and history window as the rows, before pagination.
      const [summary] = await sql`
        WITH scoped AS (
          SELECT w.id
          ${source}
          WHERE w.deleted_at IS NULL ${scopeCondition} ${countryFilter} ${typeFilter} ${searchFilter}
        ), grouped AS (
          SELECT v.unit, sum(v.transit) AS transit, sum(v.received) AS received, sum(v.dispatched) AS dispatched,
                 sum(v.remaining) AS remaining, sum(v.available) AS available, sum(v.reserved) AS reserved
          FROM scoped w
          CROSS JOIN LATERAL (${lotMetrics}) lots
          CROSS JOIN LATERAL jsonb_to_recordset(lots.lot_totals_by_unit)
            AS v(unit text, transit numeric, received numeric, dispatched numeric, remaining numeric, available numeric, reserved numeric)
          GROUP BY v.unit
        )
        SELECT (SELECT count(*)::int FROM scoped) AS total_warehouses,
               coalesce(jsonb_agg(to_jsonb(grouped) ORDER BY grouped.unit), '[]'::jsonb) AS lot_totals_by_unit
        FROM grouped`;

      // Filter options
      const countries = await sql`
        SELECT DISTINCT c.id::text AS id, c.name, coalesce(to_jsonb(c)->>'flag_emoji', '') AS flag_emoji
        ${source}
        WHERE w.deleted_at IS NULL AND c.id IS NOT NULL ${scopeCondition}
        ORDER BY c.name`;

      return { rows, total: countResult[0]?.total ?? 0, summary: summary ?? {}, countries };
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
        lotTotalsByUnit: data.summary.lot_totals_by_unit ?? [],
      },
      filterOptions: { countries: data.countries },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
