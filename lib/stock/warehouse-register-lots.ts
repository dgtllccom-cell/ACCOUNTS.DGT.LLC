import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";

type Sql = ReturnType<typeof postgres>;
type WarehouseRef = string | postgres.PendingQuery<postgres.Row[]>;

/**
 * A receiving branch may read the stock at its authorized warehouse even when the
 * lot belongs to the source branch. Require the immutable receipt/correction at this
 * endpoint and its server-written destination scope; a dispatch target alone is
 * not a receipt. Do not apply this helper outside an authorized warehouse query.
 */
export function warehouseLotEndpointScope(
  sql: Sql,
  session: ErpSession,
  warehouse: WarehouseRef,
  historyAt?: postgres.PendingQuery<postgres.Row[]>,
) {
  const scope = sessionSqlScope(session);
  if (scope.kind === "all") return sql``;
  const originalLotScope = sqlScopeCondition(sql, scope, "lot");
  if (scope.kind === "none" || scope.kind === "country") return sql`AND ${originalLotScope}`;
  const destinationScope = sqlScopeCondition(sql, scope, "proven_transfer", { prefix: "dest_" });
  return sql`AND (${originalLotScope} OR EXISTS (
    SELECT 1
    FROM public.lot_movements proven_receipt
    JOIN public.goods_transfers proven_transfer ON proven_transfer.id = proven_receipt.transfer_id
      AND proven_transfer.lot_id = lot.id AND proven_transfer.dest_warehouse_id = ${warehouse}::uuid
      AND proven_transfer.dest_country_id = lot.country_id
    WHERE proven_receipt.lot_id = lot.id AND proven_receipt.to_warehouse_id = ${warehouse}::uuid
      AND proven_receipt.from_warehouse_id IS DISTINCT FROM proven_receipt.to_warehouse_id
      AND proven_receipt.movement_type IN ('warehouse_receipt', 'warehouse_correction')
      AND ${destinationScope}
      ${historyAt ? sql`AND proven_receipt.created_at <= ${historyAt}` : sql``}
  ))`;
}

/**
 * Current quantities come from the conserved lot slots, never completed transfer
 * header quantities. Attribute a transit slot only to its dispatch warehouse,
 * not to both endpoints. Keep each warehouse/state/UOM distinct throughout.
 */
export function warehouseLotStateQuery(sql: Sql, session: ErpSession, warehouse: WarehouseRef) {
  return sql`
    SELECT ls.lot_id, ls.state, ls.rack_bin, ls.qty, ls.updated_at, ls.location_label,
           lot.lot_ref, lot.local_purchase_id, lot.unit_name, lot.qty_purchased, lot.goods_name,
           nullif(lot.gross_weight_kg, 0) * ls.qty / lot.qty_purchased AS gross_kg,
           nullif(lot.net_weight_kg, 0) * ls.qty / lot.qty_purchased AS net_kg,
           transit.transfer_no AS transit_transfer_no
    FROM public.lot_stock ls
    JOIN public.purchase_lots lot ON lot.id = ls.lot_id
    LEFT JOIN public.goods_transfers transit ON ls.state = 'in_transit'
      AND ls.reference_id = transit.id AND transit.lot_id = lot.id
    WHERE ls.qty > 0 AND (
      (ls.state IN ('available', 'reserved', 'loading') AND ls.warehouse_id = ${warehouse}::uuid) OR
      (ls.state = 'in_transit' AND transit.source_warehouse_id = ${warehouse}::uuid)
    )
    ${warehouseLotEndpointScope(sql, session, warehouse)}
  `;
}

export function warehouseLotMetrics(
  sql: Sql, session: ErpSession, warehouse: WarehouseRef, dates: { dateFrom?: string; dateTo?: string } = {},
) {
  const states = warehouseLotStateQuery(sql, session, warehouse);
  return sql`
    WITH states AS (${states}),
    movements AS (
      SELECT lot.unit_name AS unit, lm.qty,
             lm.to_warehouse_id = ${warehouse}::uuid AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id AS received,
             lm.from_warehouse_id = ${warehouse}::uuid AND (lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id OR lm.movement_type = 'sale') AS dispatched
      FROM public.lot_movements lm
      JOIN public.purchase_lots lot ON lot.id = lm.lot_id
      WHERE (lm.to_warehouse_id = ${warehouse}::uuid OR lm.from_warehouse_id = ${warehouse}::uuid)
      ${warehouseLotEndpointScope(sql, session, warehouse, sql`lm.created_at`)}
      ${dates.dateFrom ? sql`AND (lm.created_at AT TIME ZONE 'UTC')::date >= ${dates.dateFrom}::date` : sql``}
      ${dates.dateTo ? sql`AND (lm.created_at AT TIME ZONE 'UTC')::date <= ${dates.dateTo}::date` : sql``}
    ),
    units AS (
      SELECT unit_name AS unit, qty, state, false AS received, false AS dispatched FROM states
      UNION ALL
      SELECT unit, qty, NULL::text AS state, received, dispatched FROM movements
    ),
    grouped AS (
      SELECT unit, coalesce(sum(qty) FILTER (WHERE state = 'in_transit'), 0) AS transit,
             coalesce(sum(qty) FILTER (WHERE state <> 'in_transit'), 0) AS remaining,
             coalesce(sum(qty) FILTER (WHERE state = 'available'), 0) AS available,
             coalesce(sum(qty) FILTER (WHERE state = 'reserved'), 0) AS reserved,
             coalesce(sum(qty) FILTER (WHERE received), 0) AS received,
             coalesce(sum(qty) FILTER (WHERE dispatched), 0) AS dispatched
      FROM units GROUP BY unit
    )
    SELECT (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.unit), '[]'::jsonb)
            FROM grouped t) AS lot_totals_by_unit,
           CASE WHEN count(*) FILTER (WHERE state <> 'in_transit' AND gross_kg IS NULL) = 0
                THEN sum(gross_kg) FILTER (WHERE state <> 'in_transit') END AS gross_weight_kg,
           CASE WHEN count(*) FILTER (WHERE state <> 'in_transit' AND net_kg IS NULL) = 0
                THEN sum(net_kg) FILTER (WHERE state <> 'in_transit') END AS net_weight_kg
    FROM states
  `;
}

/** Full history identifies receipts/dispatches; availability is the CURRENT lot quantity at this warehouse. */
export function warehouseManagedLotDetails(sql: Sql, session: ErpSession, warehouse: string) {
  const states = warehouseLotStateQuery(sql, session, warehouse);
  return sql`
    WITH states AS (${states}),
    history AS (
      SELECT lm.lot_id,
             coalesce(sum(lm.qty) FILTER (
               WHERE lm.to_warehouse_id = ${warehouse}::uuid
                 AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id), 0) AS received_qty,
             coalesce(sum(lm.qty) FILTER (
               WHERE lm.from_warehouse_id = ${warehouse}::uuid
                 -- a sale is recorded with the same warehouse on both ends; it still takes the goods out (owner 27-Dec-2026)
                 AND (lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id OR lm.movement_type = 'sale')), 0) AS dispatched_qty,
             max(lm.created_at) FILTER (
               WHERE lm.to_warehouse_id = ${warehouse}::uuid
                 AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id) AS arrival_at,
             (array_agg(CASE WHEN lm.movement_type = 'warehouse_receipt'
                   THEN to_jsonb(arrival_transfer)->'transport'->'unloading'->>'receivedDate' END
                 ORDER BY lm.created_at DESC, lm.id DESC) FILTER (
               WHERE lm.to_warehouse_id = ${warehouse}::uuid
                 AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id))[1] AS arrival_business_date
      FROM public.lot_movements lm
      JOIN public.purchase_lots lot ON lot.id = lm.lot_id
      LEFT JOIN public.goods_transfers arrival_transfer ON arrival_transfer.id = lm.transfer_id
        AND arrival_transfer.lot_id = lm.lot_id AND arrival_transfer.dest_warehouse_id = lm.to_warehouse_id
      WHERE (lm.to_warehouse_id = ${warehouse}::uuid OR lm.from_warehouse_id = ${warehouse}::uuid)
        ${warehouseLotEndpointScope(sql, session, warehouse, sql`lm.created_at`)}
      GROUP BY lm.lot_id
    ),
    current_state AS (
      SELECT lot_id, sum(qty) FILTER (WHERE state = 'available') AS available_qty,
             sum(qty) FILTER (WHERE state <> 'in_transit') AS remaining_qty,
             sum(qty) FILTER (WHERE state = 'in_transit') AS in_transit_qty,
             sum(gross_kg) FILTER (WHERE state <> 'in_transit') AS gross_kg,
             sum(net_kg) FILTER (WHERE state <> 'in_transit') AS net_kg,
             array_agg(DISTINCT state ORDER BY state) AS states,
             array_agg(DISTINCT rack_bin ORDER BY rack_bin) FILTER (WHERE rack_bin <> '') AS racks
      FROM states GROUP BY lot_id
    )
    SELECT lot.id::text AS id, lot.lot_ref, lot.goods_name, lot.unit_name,
           CASE WHEN ${sqlScopeCondition(sql, sessionSqlScope(session), "lot")} THEN lp.id::text END AS purchase_id,
           coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), '')) AS purchase_bill_no,
           latest.transfer_no, latest.movement_type, latest.created_by_name,
           coalesce(history.received_qty, 0) AS received_qty,
           coalesce(history.dispatched_qty, 0) AS dispatched_qty,
           coalesce(current_state.remaining_qty, 0) AS remaining_qty,
           coalesce(current_state.available_qty, 0) AS available_qty,
           coalesce(current_state.in_transit_qty, 0) AS in_transit_qty,
           current_state.gross_kg, current_state.net_kg,
           coalesce(current_state.states, '{}'::text[]) AS states,
           coalesce(current_state.racks, '{}'::text[]) AS racks,
           history.arrival_at, history.arrival_business_date, latest.created_at AS last_movement_at
    FROM (SELECT lot_id FROM history UNION SELECT lot_id FROM current_state) known
    JOIN public.purchase_lots lot ON lot.id = known.lot_id
    JOIN public.local_purchases lp ON lp.id = lot.local_purchase_id
    LEFT JOIN history ON history.lot_id = known.lot_id
    LEFT JOIN current_state ON current_state.lot_id = known.lot_id
    LEFT JOIN LATERAL (
      SELECT gt.transfer_no, lm.movement_type, lm.created_at, p.full_name AS created_by_name
      FROM public.lot_movements lm
      LEFT JOIN public.goods_transfers gt ON gt.id = lm.transfer_id AND gt.lot_id = lm.lot_id
      LEFT JOIN public.profiles p ON p.id = lm.created_by
      WHERE lm.lot_id = lot.id AND (lm.to_warehouse_id = ${warehouse}::uuid OR lm.from_warehouse_id = ${warehouse}::uuid)
        ${warehouseLotEndpointScope(sql, session, warehouse, sql`lm.created_at`)}
      ORDER BY lm.created_at DESC, lm.id DESC
      LIMIT 1
    ) latest ON true
  `;
}
