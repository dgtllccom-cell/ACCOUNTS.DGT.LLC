export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";
import { describeWarehouseReceiptMovements } from "@/lib/stock/warehouse-account-receipt-ledger";
import { computeWarehouseSummaryBundle } from "@/lib/services/warehouse-charges-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const querySchema = z.object({
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  movementType: z.string().trim().max(60).optional(),
  goods: z.string().trim().max(120).optional(),
  purchaseBill: z.string().trim().max(140).optional(),
  lotKey: z.string().trim().max(240).optional(),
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
    const data = await withLocalPg(async (sql) => {
      const source = warehouseRegisterSource(sql);
      const scopeCondition = warehouseRegisterScope(sql, session);
      const accountNumber = warehouseAccountNumber(sql);
      // Load warehouse detail
      const [warehouse] = await sql`
        SELECT
          w.id::text AS warehouse_id,
          account.id::text AS account_id,
          coalesce(account.name, w.warehouse_name) AS account_name,
          coalesce(${accountNumber}, '') AS account_no,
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
          coalesce(c.currency_code, 'AED') AS currency,
          coalesce(cb.name, '') AS main_branch_name,
          coalesce(cib.name, cib.city_name, '') AS city_branch_name,
          w.created_at
        ${source}
        WHERE w.id = ${warehouseId}::uuid AND w.deleted_at IS NULL ${scopeCondition}`;

      if (!warehouse) return null;

      // Summary cards
      const [stockSummary] = await sql`
        SELECT
          coalesce(sum(CASE WHEN sm.movement_type = 'STOCK_IN' THEN sm.quantity ELSE 0 END), 0) AS total_in,
          coalesce(sum(CASE WHEN sm.movement_type = 'STOCK_OUT' THEN sm.quantity ELSE 0 END), 0) AS total_out,
          count(DISTINCT sm.id)::int AS total_movements,
          max(sm.movement_date) AS last_movement,
          coalesce((
            SELECT sum(pll.gross_weight) FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = ${warehouseId}::uuid AND pll.disposition_final AND pll.disposition = 'warehouse' AND pll.deleted_at IS NULL
          ), 0) AS gross_weight_kg,
          coalesce((
            SELECT sum(pll.net_weight) FROM public.purchase_lane_loads pll
            WHERE pll.disposition_warehouse_id = ${warehouseId}::uuid AND pll.disposition_final AND pll.disposition = 'warehouse' AND pll.deleted_at IS NULL
          ), 0) AS net_weight_kg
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

      const dateFromF = q.dateFrom ? sql`AND m.movement_date::date >= ${q.dateFrom}::date` : sql``;
      const dateToF = q.dateTo ? sql`AND m.movement_date::date <= ${q.dateTo}::date` : sql``;
      const typeF = q.movementType && q.movementType !== "all"
        ? sql`AND m.movement_type = ${q.movementType.toUpperCase()}`
        : sql``;
      const goodsF = q.goods ? sql`AND (m.goods_name ILIKE ${"%" + q.goods + "%"} OR m.purchase_bill_no ILIKE ${"%" + q.goods + "%"} OR m.reference_no ILIKE ${"%" + q.goods + "%"})` : sql``;
      const billF = q.purchaseBill
        ? sql`AND (m.purchase_bill_no ILIKE ${"%" + q.purchaseBill + "%"}
                    OR m.reference_no ILIKE ${"%" + q.purchaseBill + "%"})`
        : sql``;

      // Prefer explicit source links. A journal stock confirmation can exist without
      // another physical move when the receipt was already at this warehouse.
      const movementLedger = sql`
        WITH ledger AS (
          SELECT sm.id::text AS id, sm.super_admin_serial, sm.country_serial, sm.branch_serial, sm.entry_serial,
                 sm.movement_type, sm.movement_date, sm.quantity, sm.unit_cost, sm.total_amount,
                 sm.reference_no, sm.notes, coalesce(g.goods_name, '') AS goods_name,
                 concat_ws(' / ', nullif(gv.brand, ''), nullif(gv.size, '')) AS variation_name,
                 coalesce(po.purchase_order_no, lane.purchase_ref_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))) AS purchase_bill_no,
                 coalesce(journal.unit, lane.unit, lot.unit_name, 'UNIT') AS unit,
                 coalesce(lot.lot_no, lot.lot_ref, '') AS lot_no,
                 coalesce(nullif(lane.vehicle_number, ''), nullif(lane.container_number, ''), sm.reference_no, '') AS container_or_truck,
                 coalesce(lane.seal_no, '') AS seal_no,
                 lane.gross_weight AS gross_kg,
                 lane.net_weight AS net_kg,
                 coalesce(p.full_name, sm.notes, '') AS party_name,
                 coalesce(p.full_name, '') AS created_by_name, sm.created_at,
                 lot.id::text AS purchase_lot_id, lot.lot_ref AS billing_lot_ref,
                 CASE WHEN sm.movement_type = 'STOCK_IN' THEN 'in'
                      WHEN sm.movement_type = 'STOCK_OUT' THEN 'out'
                      WHEN sm.movement_type = 'TRANSFER' AND lot.id IS NOT NULL
                        AND EXISTS (SELECT 1 FROM public.lot_movements lm
                          WHERE lm.lot_id = lot.id AND lm.transfer_id = transfer.id
                            AND lm.from_warehouse_id = sm.warehouse_id AND lm.to_warehouse_id IS DISTINCT FROM sm.warehouse_id
                            AND lm.from_state IN ('available','reserved','loading') AND lm.qty = sm.quantity
                            AND lm.movement_type <> 'shortage')
                        THEN 'out' END AS qty_direction
          FROM public.stock_movements sm
          LEFT JOIN public.goods g ON g.id = sm.goods_id
          LEFT JOIN public.goods_variations gv ON gv.id = sm.goods_variation_id
          LEFT JOIN public.profiles p ON p.id = sm.created_by
          LEFT JOIN LATERAL (
            SELECT j.purchase_order_id, j.local_purchase_id, j.unit
            FROM public.journal_stock_transfers j
            WHERE j.deleted_at IS NULL AND
                  (j.confirm_stock_movement_id = sm.id OR j.issue_stock_movement_id = sm.id
                   OR (j.transfer_no = sm.reference_no AND sm.warehouse_id IN (j.warehouse_id, j.source_warehouse_id)))
            ORDER BY (j.confirm_stock_movement_id = sm.id OR j.issue_stock_movement_id = sm.id) DESC NULLS LAST, j.id
            LIMIT 1
          ) journal ON true
          LEFT JOIN LATERAL (
            SELECT l.purchase_ref_no, l.unit, l.gross_weight, l.net_weight,
                   to_jsonb(l)->>'vehicle_number' AS vehicle_number,
                   to_jsonb(l)->>'container_number' AS container_number,
                   to_jsonb(l)->>'seal_no' AS seal_no
            FROM public.purchase_lane_loads l
            WHERE l.deleted_at IS NULL AND
                  (l.stock_movement_id = sm.id OR
                   (l.source_type = 'purchase_booking' AND l.source_id = sm.loading_record_id))
            ORDER BY (l.stock_movement_id = sm.id) DESC NULLS LAST, l.id
            LIMIT 1
          ) lane ON true
          LEFT JOIN public.purchase_orders po ON po.id = coalesce(sm.purchase_order_id, journal.purchase_order_id)
          LEFT JOIN public.goods_transfers transfer
            ON transfer.transfer_no = sm.reference_no
            AND sm.warehouse_id IN (transfer.dest_warehouse_id, transfer.source_warehouse_id)
          LEFT JOIN public.purchase_lots lot ON lot.id = transfer.lot_id OR (transfer.id IS NULL AND lot.lot_ref = sm.reference_no)
          LEFT JOIN public.local_purchases lp ON lp.id = coalesce(journal.local_purchase_id, transfer.local_purchase_id, lot.local_purchase_id) AND lp.deleted_at IS NULL
          WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL

          UNION ALL

          SELECT j.id::text AS id, NULL, NULL, NULL, NULL, 'WAREHOUSE_CONFIRMATION', j.confirmed_at,
                 j.quantity, NULL, NULL, j.transfer_no, j.remarks, j.goods_name, '',
                 coalesce(po.purchase_order_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))), j.unit,
                 '', j.transfer_no, '', NULL, NULL, coalesce(p.full_name, ''), coalesce(p.full_name, ''), j.created_at,
                 NULL, NULL, NULL
          FROM public.journal_stock_transfers j
          LEFT JOIN public.purchase_orders po ON po.id = j.purchase_order_id
          LEFT JOIN public.local_purchases lp ON lp.id = j.local_purchase_id
          LEFT JOIN public.profiles p ON p.id = j.confirmed_by
          WHERE j.warehouse_id = ${warehouseId}::uuid AND j.destination_type = 'warehouse'
            AND j.status IN ('confirmed', 'issued') AND j.deleted_at IS NULL
            AND j.confirm_stock_movement_id IS NULL

          UNION ALL

          SELECT transfer.id::text AS id, NULL, NULL, NULL, NULL, 'WAREHOUSE_CONFIRMATION',
                 coalesce(transfer.completed_at, transfer.created_at),
                 transfer.qty, NULL, NULL, transfer.transfer_no, transfer.notes, lot.goods_name, '',
                 coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8)), lot.unit_name,
                 coalesce(lot.lot_no, lot.lot_ref, ''), transfer.transfer_no, '', NULL, NULL, coalesce(p.full_name, ''), coalesce(p.full_name, ''), transfer.created_at,
                 lot.id::text, lot.lot_ref,
                 CASE WHEN EXISTS (SELECT 1 FROM public.lot_movements lm
                   WHERE lm.lot_id = lot.id AND lm.transfer_id = transfer.id AND lm.to_warehouse_id = transfer.dest_warehouse_id
                     AND lm.from_warehouse_id IS DISTINCT FROM transfer.dest_warehouse_id AND lm.to_state = 'available' AND lm.qty = transfer.qty
                 ) THEN 'in' END
          FROM public.goods_transfers transfer
          JOIN public.purchase_lots lot ON lot.id = transfer.lot_id
          JOIN public.local_purchases lp ON lp.id = transfer.local_purchase_id
          LEFT JOIN public.profiles p ON p.id = transfer.created_by
          WHERE transfer.dest_warehouse_id = ${warehouseId}::uuid
            AND transfer.purpose IN ('own_warehouse', 'dgt_warehouse')
            AND transfer.status IN ('received', 'completed')
            AND NOT EXISTS (
              SELECT 1 FROM public.stock_movements sm
              WHERE sm.warehouse_id = transfer.dest_warehouse_id AND sm.reference_no = transfer.transfer_no
                AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
            )
        ),
        balances AS (
          SELECT ledger.*, ${balanceSummary?.remaining ?? 0}::numeric - coalesce(sum(
            CASE movement_type WHEN 'STOCK_IN' THEN quantity WHEN 'STOCK_OUT' THEN -quantity ELSE 0 END
          ) OVER (ORDER BY movement_date DESC, created_at DESC, id DESC
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS running_balance
          FROM ledger
        )`;
      const movementsQuery = sql`
        ${movementLedger}
        SELECT m.*
        FROM balances m
        WHERE true ${dateFromF} ${dateToF} ${typeF} ${goodsF} ${billF}`;
      const movements = await sql`
        ${movementsQuery}
        ORDER BY m.movement_date DESC, m.created_at DESC, m.id DESC
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`;
      const [countRow] = await sql`SELECT count(*)::int AS total FROM (${movementsQuery}) filtered`;
      // Card dates use physical history, not the filtered/paginated register list.
      const lotKey = q.lotKey?.toLowerCase();
      const lotDateFilter = lotKey
        ? sql`AND (lower(trim(l.billing_lot_ref)) = ${lotKey} OR lower(trim(l.lot_no)) = ${lotKey})`
        : sql``;
      const [dateSummary] = await sql`
        ${movementLedger},
        target_dates AS (
          SELECT max(l.movement_date) FILTER (WHERE l.qty_direction = 'in') AS date_in,
                 max(l.movement_date) FILTER (WHERE l.qty_direction = 'out') AS date_out,
                 count(DISTINCT l.purchase_lot_id) AS lot_count
          FROM ledger l
          WHERE l.qty_direction IN ('in', 'out') ${lotDateFilter}
        )
        SELECT CASE WHEN NOT ${Boolean(lotKey)} OR lot_count = 1 THEN date_in::date::text END AS date_in,
               CASE WHEN NOT ${Boolean(lotKey)} OR lot_count = 1 THEN date_out::date::text END AS date_out
        FROM target_dates`;
      const visibleLotIds = [...new Set(movements.map(m => m.purchase_lot_id).filter(Boolean))] as string[];
      const lotHistory = visibleLotIds.length ? await sql`
        ${movementLedger}
        SELECT * FROM ledger
        WHERE purchase_lot_id = any(${visibleLotIds}::text[]) AND (qty_direction IN ('in','out') OR movement_type = 'TRANSFER')
        ORDER BY movement_date ASC, created_at ASC, id ASC` : [];
      const receiptProjection = describeWarehouseReceiptMovements(lotHistory);
      const datedMovements = movements.map(({ purchase_lot_id, ...m }) => {
        void purchase_lot_id;
        return {
          ...m,
          quantity: Number(m.quantity),
          gross_kg: m.gross_kg == null ? null : Number(m.gross_kg),
          net_kg: m.net_kg == null ? null : Number(m.net_kg),
          date_in: m.qty_direction === "in" ? m.movement_date : receiptProjection.dateIn.get(String(m.id)) ?? null,
          date_out: m.qty_direction === "out" ? m.movement_date : receiptProjection.dateOut.get(String(m.id)) ?? null,
        };
      });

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
        WHERE pll.disposition_warehouse_id = ${warehouseId}::uuid AND pll.deleted_at IS NULL
        ORDER BY pll.created_at DESC
        LIMIT 500`;

      const chargeBundle = await computeWarehouseSummaryBundle(sql, warehouseId, warehouse.account_id ?? null, {
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        fallbackCurrency: warehouse.currency || "AED",
      }).catch(() => null);

      return {
        warehouse: {
          ...warehouse,
          capacity: chargeBundle?.rates?.capacity || "",
        },
        stockSummary,
        stockDates: { dateIn: dateSummary?.date_in ?? null, dateOut: dateSummary?.date_out ?? null },
        balanceSummary,
        movements: datedMovements,
        laneLoads,
        total: countRow?.total ?? 0,
        chargesSummary: chargeBundle?.summary ?? null,
        traceability: receiptProjection.traceability,
      };
    });

    if (!data) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);

    const role: string = isSuperAdmin ? "super_admin" : isCountryAdmin ? "country_admin" : "branch_admin";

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
        grossWeightKg: Number(data.stockSummary?.gross_weight_kg ?? 0),
        netWeightKg: Number(data.stockSummary?.net_weight_kg ?? 0),
      },
      chargesSummary: data.chargesSummary,
      traceability: data.traceability,
      stockDates: data.stockDates,
      movements: data.movements,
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
