export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { warehouseLotEndpointScope, warehouseManagedLotDetails, warehouseLotMetrics } from "@/lib/stock/warehouse-register-lots";
import { hasRolePermission, isGlobalSession } from "@/lib/permissions/middleware";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource, warehouseRegisterRecordScope } from "@/lib/stock/warehouse-register-scope";
import { computeWarehouseSummaryBundle } from "@/lib/services/warehouse-charges-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const querySchema = z.object({
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  movementType: z.string().trim().max(60).optional(),
  goods: z.string().trim().max(120).optional(),
  purchaseBill: z.string().trim().max(140).optional(),
  page: z.coerce.number().int().min(1).default(1),
  lotPage: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ warehouseId: string }> }
) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "inventory", action: "read" });
    const { warehouseId } = await params;
    if (!UUID.test(warehouseId)) return apiError("INVALID_ID", "A valid warehouse ID is required", 400);

    const sp = request.nextUrl.searchParams;
    const q = querySchema.parse(Object.fromEntries(sp.entries()));

    const isSuperAdmin = (session.roles ?? []).includes("super_admin") || isGlobalSession(session);
    const isCountryAdmin = (session.roles ?? []).includes("country_admin");
    const canReadFinancials = !session.isShippingScoped && (session.isSuperAdmin ||
      (session.canViewFinancials && hasRolePermission(session, "reports", "read")));
    // Charge projections currently read the whole warehouse, not the record-level branch.
    const canReadWholeWarehouseCharges = canReadFinancials && isGlobalSession(session);
    const data = await withLocalPg(async (sql) => {
      const source = warehouseRegisterSource(sql);
      const scopeCondition = warehouseRegisterScope(sql, session);
      const accountNumber = warehouseAccountNumber(sql);
      const linkedLedger = canReadFinancials
        ? sql`(
            SELECT min(linked_ledger.id::text)
            FROM public.ledgers linked_ledger
            WHERE linked_ledger.enterprise_account_id = account.id
              AND linked_ledger.deleted_at IS NULL AND linked_ledger.is_active IS NOT FALSE
              ${warehouseRegisterRecordScope(sql, session, "linked_ledger")}
            HAVING count(*) = 1
          )` : sql`null::text`;
      const movementScope = warehouseRegisterRecordScope(sql, session, "sm");
      const balanceScope = warehouseRegisterRecordScope(sql, session, "pib");
      const journalScope = warehouseRegisterRecordScope(sql, session, "j");
      const lotScope = warehouseLotEndpointScope(sql, session, warehouseId);
      const originalLotScope = warehouseRegisterRecordScope(sql, session, "lot");
      const laneScope = warehouseRegisterRecordScope(sql, session, "pll");
      // Load warehouse detail
      const [warehouse] = await sql`
        SELECT
          w.id::text AS warehouse_id,
          account.id::text AS account_id,
          coalesce(nullif(account.name, ''), w.warehouse_name) AS account_name,
          coalesce(${accountNumber}, '') AS account_no,
          ${linkedLedger} AS linked_ledger_id,
          w.warehouse_name,
          coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
          w.full_address,
          w.contact_number,
          w.status,
          w.owner_name,
          w.warehouse_code,
          c.id::text AS country_id,
          account.country_branch_id::text AS country_branch_id,
          account.city_branch_id::text AS city_branch_id,
          coalesce(c.name, '') AS country_name,
          coalesce(to_jsonb(c)->>'flag_emoji', '') AS country_flag,
          coalesce(nullif(to_jsonb(c)->>'currency_code', ''), 'AED') AS currency,
          coalesce(cb.name, '') AS main_branch_name,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          w.created_at
        ${source}
        WHERE w.id = ${warehouseId}::uuid AND w.deleted_at IS NULL ${scopeCondition}`;

      if (!warehouse) return null;

      // Legacy inventory balances mirror managed stock, so never add them to the lot totals.
      const [stockSummary] = await sql`
        SELECT max(sm.movement_date) AS last_movement
        FROM public.stock_movements sm
        WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL ${movementScope}`;
      const [balanceSummary] = await sql`
        SELECT
          coalesce(sum(pib.quantity_on_hand), 0) AS remaining,
          coalesce(sum(pib.quantity_reserved), 0) AS reserved,
          coalesce(sum(pib.quantity_available), 0) AS available,
          count(DISTINCT pib.product_id)::int AS product_count,
          CASE WHEN count(DISTINCT pu.unit_code) = 1
            AND NOT bool_or(pib.unit_id IS NULL OR pu.unit_code IS NULL)
            THEN min(pu.unit_code) END AS inventory_unit
        FROM public.product_inventory_balances pib
        LEFT JOIN public.product_units pu ON pu.id = pib.unit_id
        WHERE pib.warehouse_id = ${warehouseId}::uuid ${balanceScope}
          AND (pib.quantity_on_hand <> 0 OR pib.quantity_reserved <> 0)`;

      const dateFromF = q.dateFrom ? sql`AND (m.movement_date AT TIME ZONE 'UTC')::date >= ${q.dateFrom}::date` : sql``;
      const dateToF = q.dateTo ? sql`AND (m.movement_date AT TIME ZONE 'UTC')::date <= ${q.dateTo}::date` : sql``;
      const typeF = q.movementType && q.movementType !== "all"
        ? sql`AND m.movement_type = ${q.movementType.toUpperCase()}`
        : sql``;
      const goodsF = q.goods ? sql`AND (m.goods_name ILIKE ${"%" + q.goods + "%"} OR m.purchase_bill_no ILIKE ${"%" + q.goods + "%"} OR m.reference_no ILIKE ${"%" + q.goods + "%"})` : sql``;
      const billF = q.purchaseBill
        ? sql`AND (m.purchase_bill_no ILIKE ${"%" + q.purchaseBill + "%"}
                    OR m.reference_no ILIKE ${"%" + q.purchaseBill + "%"})`
        : sql``;

      const movementCost = canReadFinancials ? sql`nullif(to_jsonb(sm)->>'unit_cost', '')::numeric` : sql`NULL::numeric`;
      const movementAmount = canReadFinancials ? sql`nullif(to_jsonb(sm)->>'total_amount', '')::numeric` : sql`NULL::numeric`;

      // Prefer explicit source links. A journal stock confirmation can exist without
      // another physical move when the receipt was already at this warehouse.
      const movementsQuery = sql`
        WITH ledger AS (
          SELECT sm.id::text AS id, sm.super_admin_serial, sm.country_serial, sm.branch_serial, sm.entry_serial,
                 sm.movement_type, sm.movement_date, sm.quantity, ${movementCost} AS unit_cost, ${movementAmount} AS total_amount,
                 sm.reference_no, sm.notes, coalesce(g.goods_name, '') AS goods_name,
                 concat_ws(' / ', nullif(gv.brand, ''), nullif(gv.size, '')) AS variation_name,
                 coalesce(po.purchase_order_no, lane.purchase_ref_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))) AS purchase_bill_no,
                 coalesce(journal.unit, lane.unit, lot.unit_name, 'UNIT') AS unit,
                 coalesce(to_jsonb(lot)->>'lot_no', lot.lot_ref, '') AS lot_no,
                 coalesce(nullif(lane.vehicle_number, ''), nullif(lane.container_number, ''),
                          nullif(to_jsonb(transfer)->'transport'->>'vehicleNo', ''), '') AS container_or_truck,
                 coalesce(lane.seal_no, '') AS seal_no,
                 coalesce(lane.gross_weight, 0) AS gross_kg,
                 coalesce(lane.net_weight, 0) AS net_kg,
                 coalesce(p.full_name, sm.notes, '') AS party_name,
                 coalesce(p.full_name, '') AS created_by_name, sm.created_at,
                 CASE WHEN sm.movement_type = 'STOCK_IN' THEN 'in'
                      WHEN sm.movement_type = 'STOCK_OUT' OR
                        (sm.movement_type = 'TRANSFER' AND (transfer.source_warehouse_id = sm.warehouse_id OR journal.is_warehouse_issue)) THEN 'out'
                      END AS warehouse_direction
          FROM public.stock_movements sm
          LEFT JOIN public.goods g ON g.id = sm.goods_id
          LEFT JOIN public.goods_variations gv ON gv.id = sm.goods_variation_id
          LEFT JOIN public.profiles p ON p.id = sm.created_by
          LEFT JOIN LATERAL (
            SELECT j.purchase_order_id, j.local_purchase_id, j.unit,
                   j.issue_stock_movement_id = sm.id AND j.source_warehouse_id = sm.warehouse_id AS is_warehouse_issue
            FROM public.journal_stock_transfers j
            WHERE j.deleted_at IS NULL ${journalScope} AND
                  (j.confirm_stock_movement_id = sm.id OR j.issue_stock_movement_id = sm.id
                   OR (j.transfer_no = sm.reference_no AND sm.warehouse_id IN (j.warehouse_id, j.source_warehouse_id)))
            ORDER BY (j.confirm_stock_movement_id = sm.id OR j.issue_stock_movement_id = sm.id) DESC NULLS LAST, j.id
            LIMIT 1
          ) journal ON true
          LEFT JOIN LATERAL (
            SELECT pll.purchase_ref_no, pll.unit, pll.gross_weight, pll.net_weight,
                   to_jsonb(pll)->>'vehicle_number' AS vehicle_number,
                   to_jsonb(pll)->>'container_number' AS container_number,
                   to_jsonb(pll)->>'seal_no' AS seal_no
            FROM public.purchase_lane_loads pll
            WHERE pll.deleted_at IS NULL ${laneScope} AND
                  (pll.stock_movement_id = sm.id OR
                   (pll.source_type = 'purchase_booking' AND pll.source_id = sm.loading_record_id))
            ORDER BY (pll.stock_movement_id = sm.id) DESC NULLS LAST, pll.id
            LIMIT 1
          ) lane ON true
          LEFT JOIN public.purchase_orders po ON po.id = coalesce(sm.purchase_order_id, journal.purchase_order_id)
          LEFT JOIN LATERAL (
            SELECT candidate.*
            FROM public.goods_transfers candidate
            JOIN public.purchase_lots lot ON lot.id = candidate.lot_id
            WHERE candidate.transfer_no = sm.reference_no
              AND sm.warehouse_id IN (candidate.dest_warehouse_id, candidate.source_warehouse_id) ${lotScope}
            ORDER BY candidate.id LIMIT 1
          ) transfer ON true
          LEFT JOIN LATERAL (
            SELECT lot.*
            FROM public.purchase_lots lot
            WHERE (lot.id = transfer.lot_id OR lot.lot_ref = sm.reference_no) ${lotScope}
            ORDER BY (lot.id = transfer.lot_id) DESC NULLS LAST, lot.id LIMIT 1
          ) lot ON true
          LEFT JOIN public.local_purchases lp ON lp.id = coalesce(journal.local_purchase_id, transfer.local_purchase_id, lot.local_purchase_id)
          WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL ${movementScope}

          UNION ALL

          SELECT j.id::text AS id, NULL, NULL, NULL, NULL, 'WAREHOUSE_CONFIRMATION', j.confirmed_at,
                 j.quantity, NULL, NULL, j.transfer_no, j.remarks, j.goods_name, '',
                 coalesce(po.purchase_order_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))), j.unit,
                 '', '', '', NULL::numeric, NULL::numeric, coalesce(p.full_name, ''), coalesce(p.full_name, ''), j.created_at, 'none'
          FROM public.journal_stock_transfers j
          LEFT JOIN public.purchase_orders po ON po.id = j.purchase_order_id
          LEFT JOIN public.local_purchases lp ON lp.id = j.local_purchase_id
          LEFT JOIN public.profiles p ON p.id = j.confirmed_by
          WHERE j.warehouse_id = ${warehouseId}::uuid AND j.destination_type = 'warehouse'
            AND j.status IN ('confirmed', 'issued') AND j.deleted_at IS NULL
            AND j.confirm_stock_movement_id IS NULL ${journalScope}

          UNION ALL

          SELECT transfer.id::text AS id, NULL, NULL, NULL, NULL, 'WAREHOUSE_CONFIRMATION',
                 coalesce(transfer.completed_at, transfer.created_at),
                 transfer.qty, NULL, NULL, transfer.transfer_no, transfer.notes, lot.goods_name, '',
                 coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8)), lot.unit_name,
                 coalesce(to_jsonb(lot)->>'lot_no', lot.lot_ref, ''),
                 coalesce(to_jsonb(transfer)->'transport'->>'vehicleNo', ''), '', NULL::numeric, NULL::numeric, coalesce(p.full_name, ''), coalesce(p.full_name, ''), transfer.created_at, 'none'
          FROM public.goods_transfers transfer
          JOIN public.purchase_lots lot ON lot.id = transfer.lot_id
          JOIN public.local_purchases lp ON lp.id = transfer.local_purchase_id
          LEFT JOIN public.profiles p ON p.id = transfer.created_by
          WHERE transfer.dest_warehouse_id = ${warehouseId}::uuid
            AND transfer.purpose IN ('own_warehouse', 'dgt_warehouse')
            AND transfer.status IN ('received', 'completed') ${originalLotScope}
            AND NOT EXISTS (
              SELECT 1 FROM public.stock_movements sm
              WHERE sm.warehouse_id = transfer.dest_warehouse_id AND sm.reference_no = transfer.transfer_no
                AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
            )
        )
        SELECT m.*
        FROM ledger m
        WHERE true ${dateFromF} ${dateToF} ${typeF} ${goodsF} ${billF}`;
      const movements = await sql`
        ${movementsQuery}
        ORDER BY m.movement_date DESC, m.created_at DESC, m.id DESC
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
      const [countRow] = await sql`SELECT count(*)::int AS total FROM (${movementsQuery}) filtered`;

      // Lane loads (stock received from purchases) for this warehouse
      const laneLoads = await sql`
        SELECT
          pll.id::text AS id,
          pll.purchase_ref_no,
          pll.loading_record_no,
          pll.created_at::date AS loading_date,
          pll.goods_name,
          pll.loaded_quantity,
          pll.unit,
          pll.gross_weight,
          pll.net_weight,
          pll.lane_status,
          pll.source_type
        FROM public.purchase_lane_loads pll
        WHERE pll.disposition_warehouse_id = ${warehouseId}::uuid AND pll.deleted_at IS NULL ${laneScope}
        ORDER BY pll.created_at DESC
        LIMIT 500`;

      const lotDetails = warehouseManagedLotDetails(sql, session, warehouseId);
      const lotFilter = q.goods
        ? sql`AND (d.goods_name ILIKE ${"%" + q.goods + "%"} OR d.purchase_bill_no ILIKE ${"%" + q.goods + "%"} OR d.transfer_no ILIKE ${"%" + q.goods + "%"})`
        : sql``;
      const lotBillFilter = q.purchaseBill ? sql`AND d.purchase_bill_no ILIKE ${"%" + q.purchaseBill + "%"}` : sql``;
      const activeLots = await sql`
        SELECT * FROM (${lotDetails}) d WHERE true ${lotFilter} ${lotBillFilter}
        ORDER BY (d.remaining_qty > 0 OR d.in_transit_qty > 0) DESC, d.last_movement_at DESC NULLS LAST, d.id
        LIMIT ${q.limit} OFFSET ${(q.lotPage - 1) * q.limit}`;
      const [activeLotCount] = await sql`SELECT count(*)::int AS total FROM (${lotDetails}) d WHERE true ${lotFilter} ${lotBillFilter}`;
      const [lotMetrics] = await warehouseLotMetrics(sql, session, warehouseId, q);
      const chargeBundle = canReadWholeWarehouseCharges ? await computeWarehouseSummaryBundle(sql, warehouseId, warehouse.account_id ?? null, {
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        fallbackCurrency: warehouse.currency || "AED",
      }).catch(() => null) : null;

      return {
        warehouse: { ...warehouse, capacity: chargeBundle?.rates?.capacity ?? null },
        activeLots,
        activeLotTotal: activeLotCount?.total ?? 0,
        lotMetrics,
        stockSummary,
        balanceSummary,
        movements,
        laneLoads,
        total: countRow?.total ?? 0,
        chargesSummary: chargeBundle?.summary ?? null,
        traceability: chargeBundle
          ? {
              receipts: Object.fromEntries(chargeBundle.traceability.receiptsById.entries()),
              loadings: Object.fromEntries(chargeBundle.traceability.loadingsById.entries()),
            }
          : { receipts: {}, loadings: {} },
      };
    });

    if (!data) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);

    const role: string = isSuperAdmin ? "super_admin" : isCountryAdmin ? "country_admin" : "branch_admin";

    const units = Array.isArray(data.lotMetrics?.lot_totals_by_unit) ? data.lotMetrics.lot_totals_by_unit : [];
    const single = units.length === 1 && units[0].unit ? units[0] : null;
    const legacy = units.length === 0 && data.balanceSummary?.inventory_unit ? data.balanceSummary : null;

    return apiOk({
      role,
      warehouse: data.warehouse,
      summary: {
        totalIn: single?.received ?? null,
        totalOut: single?.dispatched ?? null,
        remaining: single?.remaining ?? (legacy ? Number(legacy.remaining) : null),
        reserved: single?.reserved ?? (legacy ? Number(legacy.reserved) : null),
        available: single?.available ?? (legacy ? Number(legacy.available) : null),
        lotTotalsByUnit: units,
        inventoryUnit: legacy?.inventory_unit ?? null,
        grossWeightKg: data.lotMetrics?.gross_weight_kg ?? null,
        netWeightKg: data.lotMetrics?.net_weight_kg ?? null,
        productCount: data.balanceSummary?.product_count ?? 0,
        lastMovement: data.stockSummary?.last_movement ?? null,
      },
      chargesSummary: data.chargesSummary,
      traceability: data.traceability,
      movements: data.movements,
      managedLots: data.activeLots,
      managedLotTotal: data.activeLotTotal,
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
