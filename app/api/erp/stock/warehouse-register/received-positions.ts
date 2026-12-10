import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";
import type { ReceivedLotPosition } from "@/lib/stock/purchase-movements";

type Sql = ReturnType<typeof postgres>;

/**
 * A receiving branch can see current stock at its authorized warehouse, not the
 * other branch's bill or stock elsewhere. A planned destination, draft transfer,
 * or foreign lot slot by itself does not prove a receipt.
 */
export async function receivedLotPositions(sql: Sql, session: ErpSession): Promise<ReceivedLotPosition[]> {
  const scope = sessionSqlScope(session);
  // Same-country warehouse transfers do not add data to country/global bill scope.
  if (scope.kind !== "countryBranch" && scope.kind !== "cityBranch") return [];

  const rows = await sql`
    WITH placement AS (
      SELECT s.id AS slot_id, s.lot_id, s.state, s.qty,
             CASE WHEN s.state = 'available' THEN s.warehouse_id ELSE outbound.source_warehouse_id END AS warehouse_id,
             outbound.id AS outbound_id, outbound.transfer_no AS outbound_no, outbound.created_at AS outbound_at
        FROM public.lot_stock s
        LEFT JOIN public.goods_transfers outbound ON s.state = 'in_transit'
          AND outbound.id = s.reference_id AND outbound.lot_id = s.lot_id
          AND outbound.purpose = 'dgt_warehouse' AND outbound.status = 'in_transit'
          AND EXISTS (
            SELECT 1 FROM public.lot_movements dispatched
            WHERE dispatched.transfer_id = outbound.id AND dispatched.lot_id = s.lot_id
              AND dispatched.from_warehouse_id = outbound.source_warehouse_id
              AND dispatched.to_state = 'in_transit' AND dispatched.movement_type = 'dispatch'
          )
        WHERE s.qty > 0 AND s.state IN ('available', 'in_transit')
    )
    SELECT p.slot_id::text AS slot_id, p.state, p.qty AS quantity,
           lot.lot_ref, lot.qty_purchased AS purchased_quantity, lot.unit_name AS unit,
           lot.goods_name, lot.gross_weight_kg, lot.net_weight_kg,
           CASE WHEN p.state = 'available' THEN w.warehouse_name END AS warehouse_name,
           coalesce(p.outbound_no, receipt.transfer_no) AS transfer_no,
           coalesce(p.outbound_at, receipt.created_at) AS position_date,
           coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), '')) AS purchase_no
    ${warehouseRegisterSource(sql)}
    JOIN placement p ON p.warehouse_id = w.id
    JOIN public.purchase_lots lot ON lot.id = p.lot_id AND lot.source_lot_id IS NULL
    JOIN public.local_purchases lp ON lp.id = lot.local_purchase_id AND lp.deleted_at IS NULL
    JOIN LATERAL (
      SELECT proved.transfer_no, movement.created_at
      FROM public.lot_movements movement
      JOIN public.goods_transfers proved ON proved.id = movement.transfer_id
        AND proved.lot_id = lot.id AND proved.local_purchase_id = lot.local_purchase_id
        AND proved.dest_warehouse_id = w.id AND proved.dest_country_id = lot.country_id
      WHERE movement.lot_id = lot.id AND movement.to_warehouse_id = w.id
        AND movement.from_warehouse_id IS DISTINCT FROM w.id
        AND movement.to_state = 'available'
        AND movement.movement_type IN ('warehouse_receipt', 'warehouse_correction')
        AND (p.outbound_id IS NULL OR movement.created_at <= p.outbound_at)
        AND ${sqlScopeCondition(sql, scope, "proved", { prefix: "dest_" })}
      ORDER BY movement.created_at DESC, movement.id DESC
      LIMIT 1
    ) receipt ON true
    WHERE w.deleted_at IS NULL
      AND c.id = lot.country_id
      AND (${sqlScopeCondition(sql, scope, "lot")}) IS NOT TRUE
      ${warehouseRegisterScope(sql, session)}
  `;
  return rows as unknown as ReceivedLotPosition[];
}
