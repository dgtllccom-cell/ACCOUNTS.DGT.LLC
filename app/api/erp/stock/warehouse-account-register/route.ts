export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { warehouseLotEndpointScope, warehouseLotMetrics } from "@/lib/stock/warehouse-register-lots";
import { computeWarehouseSummaryBundle } from "@/lib/services/warehouse-charges-server";
import { countPendingInboundByWarehouse } from "@/lib/services/warehouse-inbound-server";
import { hasRolePermission, isGlobalSession } from "@/lib/permissions/middleware";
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
    // Charge projections currently read the whole warehouse, not the record-level branch.
    const canReadWholeWarehouseCharges = isGlobalSession(session) && !session.isShippingScoped &&
      (session.isSuperAdmin || (session.canViewFinancials && hasRolePermission(session, "reports", "read")));
    const data = await withLocalPg(async (sql) => {
      const source = warehouseRegisterSource(sql);
      const scopeCondition = warehouseRegisterScope(sql, session);
      const accountNumber = warehouseAccountNumber(sql);
      const movementScope = warehouseRegisterRecordScope(sql, session, "sm");
      const balanceScope = warehouseRegisterRecordScope(sql, session, "pib");
      const lotScope = warehouseLotEndpointScope(sql, session, sql`w.id`);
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
      const receiptGoods = sql`
        SELECT nullif(g.goods_name, '') AS goods_name, nullif(sm.reference_no, '') AS ref
        FROM public.stock_movements sm
        LEFT JOIN public.goods g ON g.id = sm.goods_id
        WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL ${movementScope}
      `;
      const lotGoods = sql`
        SELECT DISTINCT nullif(lot.goods_name, '') AS goods_name,
               coalesce(nullif(to_jsonb(lot)->>'lot_no', ''), nullif(lot.lot_ref, '')) AS lot_no
        FROM public.purchase_lots lot
        WHERE (EXISTS (
          SELECT 1 FROM public.lot_stock ls WHERE ls.lot_id = lot.id AND ls.warehouse_id = w.id AND ls.qty > 0
        ) OR EXISTS (
          SELECT 1 FROM public.lot_movements lm
          WHERE lm.lot_id = lot.id AND w.id IN (lm.from_warehouse_id, lm.to_warehouse_id)
        )) ${lotScope}
      `;
      const searchNeedle = "%" + (q.search ?? "").toLowerCase() + "%";
      const searchFilter = q.search
        ? sql`AND (
            lower(w.warehouse_name) LIKE ${searchNeedle}
            OR lower(coalesce(${accountNumber}, '')) LIKE ${searchNeedle}
            OR lower(coalesce(account.code, '')) LIKE ${searchNeedle}
            OR EXISTS (SELECT 1 FROM (${receiptGoods}) g
              WHERE lower(coalesce(g.goods_name, '')) LIKE ${searchNeedle} OR lower(coalesce(g.ref, '')) LIKE ${searchNeedle})
            OR EXISTS (SELECT 1 FROM (${lotGoods}) g
              WHERE lower(coalesce(g.goods_name, '')) LIKE ${searchNeedle} OR lower(coalesce(g.lot_no, '')) LIKE ${searchNeedle})
          )`
        : sql``;

      const rows = await sql`
        SELECT
          w.id::text AS warehouse_id,
          account.id::text AS account_id,
          coalesce(nullif(account.name, ''), w.warehouse_name) AS account_name,
          coalesce(${accountNumber}, '') AS account_no,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          coalesce(c.name, '') AS country_name,
          coalesce(to_jsonb(c)->>'flag_emoji', '') AS country_flag,
          c.id::text AS country_id,
          coalesce(nullif(to_jsonb(c)->>'currency_code', ''), 'AED') AS currency,
          coalesce(cb.name, '') AS main_branch_name,
          account.country_branch_id::text AS country_branch_id,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          account.city_branch_id::text AS city_branch_id,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          coalesce(w.warehouse_code, '') AS warehouse_code,
          coalesce((SELECT string_agg(DISTINCT names.goods_name, ' · ' ORDER BY names.goods_name)
            FROM (SELECT goods_name FROM (${receiptGoods}) g UNION SELECT goods_name FROM (${lotGoods}) l) names), '') AS goods_names,
          coalesce((SELECT string_agg(DISTINCT l.lot_no, ' · ' ORDER BY l.lot_no) FROM (${lotGoods}) l), '') AS lot_nos,
          movements.last_movement_date,
          movements.first_movement_date,
          inventory.remaining_stock AS inventory_remaining_stock,
          inventory.reserved_stock AS inventory_reserved_stock,
          inventory.available_stock AS inventory_available_stock,
          inventory.inventory_unit, inventory.unknown_unit, inventory.unit_count,
          lots.gross_weight_kg, lots.net_weight_kg, lots.lot_totals_by_unit
        ${source}
        LEFT JOIN LATERAL (
          SELECT max(sm.movement_date) AS last_movement_date, min(sm.movement_date) AS first_movement_date
          FROM public.stock_movements sm
          WHERE sm.warehouse_id = w.id AND sm.deleted_at IS NULL
            ${movementScope}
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

      const pendingCounts = await countPendingInboundByWarehouse(
        sql,
        rows.map((r: any) => String(r.warehouse_id)),
      );

      const enrichedRows = await Promise.all(rows.map(async (r) => {
        const units = Array.isArray(r.lot_totals_by_unit) ? r.lot_totals_by_unit : [];
        const single = units.length === 1 && units[0].unit ? units[0] : null;
        const inventoryKnown = Boolean(r.inventory_unit) && !r.unknown_unit;
        const bundle = canReadWholeWarehouseCharges
          ? await computeWarehouseSummaryBundle(sql, r.warehouse_id, r.account_id ?? null, {
              dateFrom: q.dateFrom, dateTo: q.dateTo, fallbackCurrency: r.currency,
            }).catch(() => null)
          : null;
        const totalChargesAllMonths = bundle
          ? Number(bundle.summary.months.reduce((sum, m) => sum + Number(m.totalAmount || 0), 0).toFixed(2))
          : null;
        const totalPaidAllMonths = bundle
          ? Number(bundle.summary.months.reduce((sum, m) => sum + Number(m.paidAmount || 0), 0).toFixed(2))
          : null;
        const remainingPayment = bundle ? Number(bundle.summary.allMonthsTotalDue.toFixed(2)) : null;
        const { inventory_remaining_stock, inventory_reserved_stock, inventory_available_stock, ...row } = r;
        return {
          ...row,
          total_stock_in: single?.received ?? null,
          total_stock_out: single?.dispatched ?? null,
          remaining_stock: units.length ? single?.remaining ?? null : inventoryKnown ? inventory_remaining_stock : null,
          reserved_stock: units.length ? single?.reserved ?? null : inventoryKnown ? inventory_reserved_stock : null,
          available_stock: units.length ? single?.available ?? null : inventoryKnown ? inventory_available_stock : null,
          currency: bundle?.summary.currency ?? r.currency,
          charges_this_month: bundle?.summary.thisMonth.totalAmount ?? null,
          due_all_months: remainingPayment,
          total_charges_all_months: totalChargesAllMonths,
          total_paid_all_months: totalPaidAllMonths,
          remaining_payment: remainingPayment,
          pending_inbound_count: pendingCounts.get(String(r.warehouse_id)) ?? 0,
        };
      }));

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

      return { rows: enrichedRows, total: countResult[0]?.total ?? 0, summary: summary ?? {}, countries };
    });

    if (!data) throw new Error("Unable to load warehouse data.");

    const role: string = isSuperAdmin ? "super_admin" : isCountryAdmin ? "country_admin" : "branch_admin";

    const unitTotals = Array.isArray(data.summary.lot_totals_by_unit) ? data.summary.lot_totals_by_unit : [];
    const single = unitTotals.length === 1 && unitTotals[0].unit ? unitTotals[0] : null;
    const dueRows = data.rows.filter((r) => r.due_all_months != null);
    const dueCurrencies = new Set(dueRows.map((r) => r.currency));
    const hasSingleChargeCurrency = dueRows.length > 0 && dueRows.length === data.rows.length &&
      dueCurrencies.size === 1 && Boolean(dueRows[0].currency);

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
        lotTotalsByUnit: unitTotals,
        totalStockIn: single?.received ?? null,
        totalStockOut: single?.dispatched ?? null,
        remainingStock: single?.remaining ?? null,
        // Preserve the historical page-level charge field without combining currencies.
        totalChargesDue: hasSingleChargeCurrency
          ? Number(dueRows.reduce((sum, row) => sum + Number(row.due_all_months), 0).toFixed(2))
          : null,
        totalCharges: hasSingleChargeCurrency
          ? Number(dueRows.reduce((sum, row) => sum + Number(row.total_charges_all_months ?? 0), 0).toFixed(2))
          : null,
        totalPaid: hasSingleChargeCurrency
          ? Number(dueRows.reduce((sum, row) => sum + Number(row.total_paid_all_months ?? 0), 0).toFixed(2))
          : null,
        remainingPayment: hasSingleChargeCurrency
          ? Number(dueRows.reduce((sum, row) => sum + Number(row.remaining_payment ?? 0), 0).toFixed(2))
          : null,
        chargesDueCurrency: hasSingleChargeCurrency ? dueRows[0].currency : null,
        pendingInboundCount: data.rows.reduce((sum, row) => sum + Number(row.pending_inbound_count ?? 0), 0),
      },
      filterOptions: { countries: data.countries },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
