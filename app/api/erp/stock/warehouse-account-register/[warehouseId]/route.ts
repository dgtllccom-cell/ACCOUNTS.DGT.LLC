export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isGlobalSession } from "@/lib/permissions/middleware";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const querySchema = z.object({
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  movementType: z.string().trim().max(60).optional(),
  goods: z.string().trim().max(120).optional(),
  purchaseBill: z.string().trim().max(140).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ warehouseId: string }> }
) {
  try {
    const session = await requireErpSession();
    const { warehouseId } = await params;
    if (!UUID.test(warehouseId)) return apiError("INVALID_ID", "A valid warehouse ID is required", 400);

    const sp = request.nextUrl.searchParams;
    const q = querySchema.parse(Object.fromEntries(sp.entries()));

    const isSuperAdmin = (session.roles ?? []).includes("super_admin") || isGlobalSession(session);
    const isCountryAdmin = (session.roles ?? []).includes("country_admin");
    const sessionCountryId: string | null = (session as Record<string, unknown>).countryId as string | null ?? null;
    const sessionBranchId: string | null = (session as Record<string, unknown>).countryBranchId as string | null ?? null;

    const data = await withLocalPg(async (sql) => {
      // Load warehouse detail
      const [warehouse] = await sql`
        SELECT
          w.id::text AS warehouse_id,
          coalesce(w.account_no, 'WH-???') AS account_no,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          w.warehouse_code,
          w.country_id::text AS country_id,
          w.country_branch_id::text AS country_branch_id,
          w.city_branch_id::text AS city_branch_id,
          coalesce(c.name, '') AS country_name,
          coalesce(c.flag_emoji, '') AS country_flag,
          coalesce(cb.name, '') AS main_branch_name,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          w.created_at
        FROM public.warehouses w
        LEFT JOIN public.countries c ON c.id = w.country_id
        LEFT JOIN public.country_branches cb ON cb.id = w.country_branch_id
        LEFT JOIN public.city_branches cib ON cib.id = w.city_branch_id
        WHERE w.id = ${warehouseId}::uuid AND w.deleted_at IS NULL`;

      if (!warehouse) return null;

      // Scope check
      const wCountryId = String(warehouse.country_id ?? "");
      const wBranchId = String(warehouse.country_branch_id ?? "");
      if (!isSuperAdmin) {
        if (isCountryAdmin && sessionCountryId && wCountryId !== sessionCountryId) return null;
        if (!isCountryAdmin && sessionBranchId && wBranchId !== sessionBranchId) return null;
      }

      // Summary cards
      const [stockSummary] = await sql`
        SELECT
          coalesce(sum(CASE WHEN sm.movement_type = 'STOCK_IN' THEN sm.quantity ELSE 0 END), 0) AS total_in,
          coalesce(sum(CASE WHEN sm.movement_type = 'STOCK_OUT' THEN sm.quantity ELSE 0 END), 0) AS total_out,
          count(DISTINCT sm.id)::int AS total_movements,
          max(sm.movement_date) AS last_movement
        FROM public.stock_movements sm
        WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL`;

      const [balanceSummary] = await sql`
        SELECT
          coalesce(sum(pib.quantity_on_hand), 0) AS remaining,
          coalesce(sum(pib.quantity_reserved), 0) AS reserved,
          coalesce(sum(pib.quantity_available), 0) AS available,
          count(DISTINCT pib.product_id)::int AS product_count
        FROM public.product_inventory_balances pib
        WHERE pib.warehouse_id = ${warehouseId}::uuid`;

      // Filters
      const dateFromF = q.dateFrom ? sql`AND sm.movement_date::date >= ${q.dateFrom}::date` : sql``;
      const dateToF = q.dateTo ? sql`AND sm.movement_date::date <= ${q.dateTo}::date` : sql``;
      const typeF = q.movementType && q.movementType !== "all"
        ? sql`AND sm.movement_type = ${q.movementType.toUpperCase()}`
        : sql``;
      const goodsF = q.goods
        ? sql`AND lower(coalesce(g.goods_name, '')) LIKE ${"%" + q.goods.toLowerCase() + "%"}`
        : sql``;
      const billF = q.purchaseBill
        ? sql`AND lower(coalesce(sm.reference_no, '')) LIKE ${"%" + q.purchaseBill.toLowerCase() + "%"}`
        : sql``;

      // Stock movements ledger
      const movements = await sql`
        SELECT
          sm.id::text AS id,
          sm.super_admin_serial,
          sm.country_serial,
          sm.branch_serial,
          sm.entry_serial,
          sm.movement_type,
          sm.movement_date,
          sm.quantity,
          sm.unit_cost,
          sm.total_amount,
          sm.reference_no,
          sm.notes,
          coalesce(g.goods_name, '') AS goods_name,
          coalesce(gv.variation_name, '') AS variation_name,
          coalesce(p.full_name, p.username, '') AS created_by_name,
          sm.created_at
        FROM public.stock_movements sm
        LEFT JOIN public.goods g ON g.id = sm.goods_id
        LEFT JOIN public.goods_variations gv ON gv.id = sm.goods_variation_id
        LEFT JOIN public.profiles p ON p.id = sm.created_by
        WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL
          ${dateFromF} ${dateToF} ${typeF} ${goodsF} ${billF}
        ORDER BY sm.movement_date DESC, sm.created_at DESC
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;

      const [countRow] = await sql`
        SELECT count(*)::int AS total
        FROM public.stock_movements sm
        LEFT JOIN public.goods g ON g.id = sm.goods_id
        WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL
          ${dateFromF} ${dateToF} ${typeF} ${goodsF} ${billF}`;

      // Lane loads (stock received from purchases) for this warehouse
      const laneLoads = await sql`
        SELECT
          pll.id::text AS id,
          pll.purchase_ref_no,
          pll.loading_record_no,
          coalesce(pll.loading_date, pll.created_at::date) AS loading_date,
          pll.goods_name,
          pll.loaded_quantity,
          pll.unit,
          pll.gross_weight,
          pll.net_weight,
          pll.lane_status,
          pll.source_type
        FROM public.purchase_lane_loads pll
        WHERE pll.disposition_warehouse_id = ${warehouseId}::uuid AND pll.deleted_at IS NULL
        ORDER BY pll.loading_date DESC NULLS LAST
        LIMIT 500`;

      return {
        warehouse,
        stockSummary,
        balanceSummary,
        movements,
        laneLoads,
        total: countRow?.total ?? 0,
      };
    });

    if (!data) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);

    const role: string = isSuperAdmin ? "super_admin" : isCountryAdmin ? "country_admin" : "branch_admin";

    // Compute running balance
    const allMovements = [...(data.movements as Record<string, unknown>[])];
    let runningBalance = Number(data.balanceSummary?.remaining ?? 0);
    // Add back the visible movements' effect to get starting balance for the page
    // (movements are sorted DESC so we compute reverse)
    const enriched = allMovements.map((m) => {
      const qty = Number(m.quantity ?? 0);
      const isIn = m.movement_type === "STOCK_IN";
      const balance = runningBalance;
      runningBalance = isIn ? runningBalance - qty : runningBalance + qty;
      return { ...m, running_balance: balance };
    });

    return apiOk({
      role,
      warehouse: data.warehouse,
      summary: {
        totalIn: Number(data.stockSummary?.total_in ?? 0),
        totalOut: Number(data.stockSummary?.total_out ?? 0),
        remaining: Number(data.balanceSummary?.remaining ?? 0),
        reserved: Number(data.balanceSummary?.reserved ?? 0),
        available: Number(data.balanceSummary?.available ?? 0),
        productCount: data.balanceSummary?.product_count ?? 0,
        lastMovement: data.stockSummary?.last_movement ?? null,
      },
      movements: enriched,
      laneLoads: data.laneLoads,
      pagination: {
        page: q.page,
        limit: q.limit,
        totalRecords: data.total,
        totalPages: Math.max(1, Math.ceil(data.total / q.limit)),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
