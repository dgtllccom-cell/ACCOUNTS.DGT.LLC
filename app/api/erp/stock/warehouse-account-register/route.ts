export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isGlobalSession } from "@/lib/permissions/middleware";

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
    const sessionCountryId: string | null = (session as Record<string, unknown>).countryId as string | null ?? null;
    const sessionBranchId: string | null = (session as Record<string, unknown>).countryBranchId as string | null ?? null;

    const data = await withLocalPg(async (sql) => {
      // Build scope filter
      const scopeCondition = isSuperAdmin
        ? sql``
        : isCountryAdmin && sessionCountryId
        ? sql`AND w.country_id = ${sessionCountryId}::uuid`
        : sessionBranchId
        ? sql`AND w.country_branch_id = ${sessionBranchId}::uuid`
        : sql`AND 1=0`;

      const countryFilter = q.countryId ? sql`AND w.country_id = ${q.countryId}::uuid` : sql``;
      const typeFilter = q.warehouseType && q.warehouseType !== "all"
        ? sql`AND lower(coalesce(w.warehouse_type, '')) LIKE ${"%" + q.warehouseType.toLowerCase() + "%"}`
        : sql``;
      const searchFilter = q.search
        ? sql`AND (lower(w.warehouse_name) LIKE ${"%" + q.search.toLowerCase() + "%"} OR lower(coalesce(w.account_no, '')) LIKE ${"%" + q.search.toLowerCase() + "%"})`
        : sql``;

      const rows = await sql`
        SELECT
          w.id::text AS warehouse_id,
          coalesce(w.account_no, 'WH-???') AS account_no,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          coalesce(c.name, '') AS country_name,
          coalesce(c.flag_emoji, '') AS country_flag,
          w.country_id::text AS country_id,
          coalesce(cb.name, '') AS main_branch_name,
          w.country_branch_id::text AS country_branch_id,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          w.city_branch_id::text AS city_branch_id,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          coalesce(w.warehouse_code, '') AS warehouse_code,
          -- Stock IN: sum of STOCK_IN movements
          coalesce((
            SELECT sum(sm.quantity)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
            ${q.dateTo ? sql`AND sm.movement_date::date <= ${q.dateTo}::date` : sql``}
          ), 0) AS total_stock_in,
          -- Stock OUT: sum of STOCK_OUT movements
          coalesce((
            SELECT sum(sm.quantity)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_OUT' AND sm.deleted_at IS NULL
            ${q.dateTo ? sql`AND sm.movement_date::date <= ${q.dateTo}::date` : sql``}
          ), 0) AS total_stock_out,
          -- Gross/Net weight from product_inventory_balances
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
          -- Last movement date
          (
            SELECT max(sm.movement_date)
            FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL
          ) AS last_movement_date,
          -- Gross weight from lane loads
          coalesce((
            SELECT sum(pll.gross_weight)
            FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = w.id AND pll.deleted_at IS NULL
          ), 0) AS gross_weight_kg,
          coalesce((
            SELECT sum(pll.net_weight)
            FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = w.id AND pll.deleted_at IS NULL
          ), 0) AS net_weight_kg
        FROM public.warehouses w
        LEFT JOIN public.countries c ON c.id = w.country_id
        LEFT JOIN public.country_branches cb ON cb.id = w.country_branch_id
        LEFT JOIN public.city_branches cib ON cib.id = w.city_branch_id
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}
          ${searchFilter}
        ORDER BY c.name NULLS LAST, w.warehouse_name
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;

      const countResult = await sql`
        SELECT count(*)::int AS total
        FROM public.warehouses w
        LEFT JOIN public.countries c ON c.id = w.country_id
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
          )), 0) AS total_stock_in,
          coalesce(sum((
            SELECT sum(sm.quantity) FROM public.stock_movements sm
            WHERE sm.warehouse_id = w.id AND sm.movement_type = 'STOCK_OUT' AND sm.deleted_at IS NULL
          )), 0) AS total_stock_out,
          coalesce(sum((
            SELECT sum(pib.quantity_on_hand) FROM public.product_inventory_balances pib
            WHERE pib.warehouse_id = w.id
          )), 0) AS remaining_stock
        FROM public.warehouses w
        WHERE w.deleted_at IS NULL
          ${scopeCondition}
          ${countryFilter}
          ${typeFilter}`;

      // Filter options
      const countries = await sql`
        SELECT DISTINCT c.id::text AS id, c.name, coalesce(c.flag_emoji, '') AS flag_emoji
        FROM public.warehouses w
        JOIN public.countries c ON c.id = w.country_id
        WHERE w.deleted_at IS NULL ${scopeCondition}
        ORDER BY c.name`;

      return { rows, total: countResult[0]?.total ?? 0, summary: summary[0] ?? {}, countries };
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
      },
      filterOptions: { countries: data.countries },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
