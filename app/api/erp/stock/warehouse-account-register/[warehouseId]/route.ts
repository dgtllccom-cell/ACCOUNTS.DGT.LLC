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
import { describeWarehouseReceiptMovements } from "@/lib/stock/warehouse-account-receipt-ledger";
import { computeWarehouseSummaryBundle } from "@/lib/services/warehouse-charges-server";
import { listPendingInboundForWarehouse } from "@/lib/services/warehouse-inbound-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const querySchema = z.object({
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  movementType: z.string().trim().max(60).optional(),
  goods: z.string().trim().max(120).optional(),
  purchaseBill: z.string().trim().max(140).optional(),
  lotKey: z.string().trim().max(240).optional(),
  page: z.coerce.number().int().min(1).default(1),
  lotPage: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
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
      const movementLedger = sql`
        WITH ledger AS (
          SELECT sm.id::text AS id, sm.super_admin_serial, sm.country_serial, sm.branch_serial, sm.entry_serial,
                 sm.movement_type, sm.movement_date, sm.quantity, ${movementCost} AS unit_cost, ${movementAmount} AS total_amount,
                 sm.reference_no, sm.notes, coalesce(g.goods_name, '') AS goods_name,
                 -- brand / size: the goods variation, else the purchase lot's own (local purchase lots carry them)
                 coalesce(nullif(concat_ws(' / ', nullif(gv.brand, ''), nullif(gv.size, '')), ''),
                          concat_ws(' / ', nullif(nullif(trim(to_jsonb(lot)->>'brand'), ''), '-'), nullif(nullif(trim(to_jsonb(lot)->>'size'), ''), '-'))) AS variation_name,
                 coalesce(po.purchase_order_no, lane.purchase_ref_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))) AS purchase_bill_no,
                 coalesce(journal.unit, lane.unit, lot.unit_name, 'UNIT') AS unit,
                 coalesce(to_jsonb(lot)->>'lot_no', lot.lot_ref, '') AS lot_no,
                 coalesce(nullif(lane.vehicle_number, ''), nullif(lane.container_number, ''),
                          nullif(to_jsonb(transfer)->'transport'->>'vehicleNo', ''), '') AS container_or_truck,
                 coalesce(lane.seal_no, '') AS seal_no,
                 -- weights: the loading lane, else the local purchase's own gross / net in proportion to this movement's quantity
                 coalesce(lane.gross_weight, CASE WHEN nullif(to_jsonb(lp)->>'numbers', '')::numeric > 0
                   THEN round((to_jsonb(lp)->>'total_gross_weight')::numeric * sm.quantity / (to_jsonb(lp)->>'numbers')::numeric, 2) END) AS gross_kg,
                 coalesce(lane.net_weight, CASE WHEN nullif(to_jsonb(lp)->>'numbers', '')::numeric > 0
                   THEN round((to_jsonb(lp)->>'net_weight')::numeric * sm.quantity / (to_jsonb(lp)->>'numbers')::numeric, 2) END) AS net_kg,
                 coalesce(sale.customer_name, CASE WHEN sm.movement_type = 'STOCK_OUT' THEN '' END, p.full_name, sm.notes, '') AS party_name,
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
                        THEN 'out' END AS qty_direction,
                 -- where the goods came from (supplier of the purchase) and the sale's invoice type, for the IN / OUT panels
                 -- the seller: supplier name, else the seller account of the local purchase (sales_account_no → account name · code)
                 coalesce(nullif(trim(to_jsonb(lp)->>'supplier_name'), ''), seller.label, '') AS source_party,
                 coalesce(sale.invoice_type, '') AS invoice_type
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
            -- a sale / issue out carries its lot only in the notes ("sale: LOT-2612-000002 out"): read it so the
            -- goods-out shows its lot and links back to the goods-in receipt of the same lot (owner 27-Dec-2026)
            WHERE (lot.id = transfer.lot_id OR lot.lot_ref = sm.reference_no
                   OR lot.lot_ref = substring(coalesce(sm.notes, '') from '(LOT-[A-Za-z0-9-]+)')) ${lotScope}
            ORDER BY (lot.id = transfer.lot_id) DESC NULLS LAST, (lot.lot_ref = sm.reference_no) DESC NULLS LAST, lot.id LIMIT 1
          ) lot ON true
          -- the customer of a sale / goods issue (never the logged-in user who saved the movement)
          LEFT JOIN LATERAL (
            SELECT coalesce(nullif(trim(so.customer_name), ''), nullif(trim(to_jsonb(cust)->>'name'), '')) AS customer_name,
                   coalesce(to_jsonb(so)->>'invoice_type', '') AS invoice_type
            FROM public.sales_orders so
            LEFT JOIN public.enterprise_accounts cust ON cust.id = so.customer_account_id
            WHERE sm.movement_type = 'STOCK_OUT' AND so.sales_order_no = sm.reference_no AND so.deleted_at IS NULL
            ORDER BY so.created_at DESC LIMIT 1
          ) sale ON true
          LEFT JOIN public.local_purchases lp ON lp.id = coalesce(journal.local_purchase_id, transfer.local_purchase_id, lot.local_purchase_id) AND lp.deleted_at IS NULL
          LEFT JOIN LATERAL (
            SELECT concat_ws(' · ', nullif(to_jsonb(sa)->>'name', ''), nullif(to_jsonb(lp)->>'sales_account_no', '')) AS label
            FROM public.enterprise_accounts sa
            WHERE nullif(to_jsonb(lp)->>'sales_account_no', '') IS NOT NULL
              AND (sa.code = to_jsonb(lp)->>'sales_account_no' OR to_jsonb(sa)->>'account_number' = to_jsonb(lp)->>'sales_account_no')
            ORDER BY sa.id LIMIT 1
          ) seller ON true
          WHERE sm.warehouse_id = ${warehouseId}::uuid AND sm.deleted_at IS NULL ${movementScope}

          UNION ALL

          SELECT j.id::text AS id, NULL, NULL, NULL, NULL, 'WAREHOUSE_CONFIRMATION', j.confirmed_at,
                 j.quantity, NULL, NULL, j.transfer_no, j.remarks, j.goods_name, '',
                 coalesce(po.purchase_order_no, coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8))), j.unit,
                 '', j.transfer_no, '', NULL::numeric, NULL::numeric, coalesce(p.full_name, ''), coalesce(p.full_name, ''), j.created_at,
                 NULL::text, NULL::text, NULL::text,
                 coalesce(nullif(trim(to_jsonb(lp)->>'supplier_name'), ''), ''), ''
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
                 transfer.qty, NULL, NULL, transfer.transfer_no, transfer.notes, lot.goods_name,
                 concat_ws(' / ', nullif(nullif(trim(to_jsonb(lot)->>'brand'), ''), '-'), nullif(nullif(trim(to_jsonb(lot)->>'size'), ''), '-')),
                 coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), 'LP-' || left(lp.id::text, 8)), lot.unit_name,
                 coalesce(to_jsonb(lot)->>'lot_no', lot.lot_ref, ''), transfer.transfer_no, '', NULL::numeric, NULL::numeric, coalesce(p.full_name, ''), coalesce(p.full_name, ''), transfer.created_at,
                 lot.id::text, lot.lot_ref,
                 CASE WHEN EXISTS (SELECT 1 FROM public.lot_movements lm
                   WHERE lm.lot_id = lot.id AND lm.transfer_id = transfer.id AND lm.to_warehouse_id = transfer.dest_warehouse_id
                     AND lm.from_warehouse_id IS DISTINCT FROM transfer.dest_warehouse_id AND lm.to_state = 'available' AND lm.qty = transfer.qty
                 ) THEN 'in' END,
                 coalesce(nullif(trim(to_jsonb(lp)->>'supplier_name'), ''), ''), ''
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
            -- A same-warehouse confirmation moves nothing: when the lot's goods already came into THIS warehouse
            -- (under any earlier transfer of the same lot), the receipt row is the only row to show — the empty
            -- "WAREHOUSE_CONFIRMATION" line (e.g. GT-2026-000021 after GT-2026-000020) is not a load.
            AND NOT (
              transfer.source_warehouse_id = transfer.dest_warehouse_id
              AND EXISTS (
                SELECT 1 FROM public.stock_movements sm
                WHERE sm.warehouse_id = transfer.dest_warehouse_id
                  AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
                  AND (sm.reference_no = lot.lot_ref OR sm.reference_no IN (
                    SELECT earlier.transfer_no FROM public.goods_transfers earlier
                    WHERE earlier.lot_id = transfer.lot_id AND earlier.id <> transfer.id
                  ))
              )
            )
            -- Confirming goods in the warehouse that already received them moves nothing:
            -- the receipt row (booked under the lot reference) is the only row to show.
            AND NOT (
              coalesce(to_jsonb(transfer)->'transport'->>'flow', '') IN ('warehouse', 'stock')
              AND transfer.source_warehouse_id = transfer.dest_warehouse_id
              AND EXISTS (
                SELECT 1 FROM public.stock_movements sm
                WHERE sm.warehouse_id = transfer.dest_warehouse_id AND sm.reference_no = lot.lot_ref
                  AND sm.movement_type = 'STOCK_IN' AND sm.deleted_at IS NULL
              )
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
        FROM ledger m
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

      const pendingInbound = await listPendingInboundForWarehouse(sql, warehouseId);
      const totalCharges = chargeBundle?.summary
        ? Number(chargeBundle.summary.months.reduce((sum, m) => sum + Number(m.totalAmount || 0), 0).toFixed(2))
        : null;
      const totalPaid = chargeBundle?.summary
        ? Number(chargeBundle.summary.months.reduce((sum, m) => sum + Number(m.paidAmount || 0), 0).toFixed(2))
        : null;
      const remainingPayment = chargeBundle?.summary
        ? Number(chargeBundle.summary.allMonthsTotalDue.toFixed(2))
        : null;

      return {
        warehouse: { ...warehouse, capacity: chargeBundle?.rates?.capacity ?? null },
        activeLots,
        activeLotTotal: activeLotCount?.total ?? 0,
        lotMetrics,
        stockSummary,
        stockDates: { dateIn: dateSummary?.date_in ?? null, dateOut: dateSummary?.date_out ?? null },
        balanceSummary,
        movements: datedMovements,
        laneLoads,
        pendingInbound,
        financialSummary: chargeBundle?.summary
          ? {
              currency: chargeBundle.summary.currency || warehouse.currency || "AED",
              totalCharges,
              totalPaid,
              remainingPayment,
            }
          : null,
        total: countRow?.total ?? 0,
        chargesSummary: chargeBundle?.summary ?? null,
        traceability: receiptProjection.traceability,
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
      financialSummary: data.financialSummary,
      pendingInbound: data.pendingInbound,
      canConfirmReceipt: session.isSuperAdmin || hasRolePermission(session, "warehouses", "update"),
      traceability: data.traceability,
      stockDates: data.stockDates,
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
