import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { documentScope } from "@/lib/sales/loading-sql";
import { reviewedSalesSettlement } from "@/lib/sales/payment-workflow";
import { laneSettlementPreview } from "@/lib/services/lane-settlement-preview";
import { parseJsonish } from "@/lib/stock-journal/model";

/**
 * What a transferred Sales loading still owes (owner 06-Dec-2026: "10 containers, 2 loaded → Remaining pays 2"). READ ONLY.
 * Uses the same allocation as the P/S Transit Lane: the advance is spread over the contract by quantity, remaining receipts
 * settle loadings oldest first. Returned in the bill's APPROVED receipt currency (the Remaining journal's currency), so the
 * Remaining Payment form can offer exactly this amount; the payments API still re-checks it against the amount due.
 */
export const dynamic = "force-dynamic";
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "read" });
    const id = z.string().uuid().parse((await params).id);
    const scope = sessionSqlScope(session);
    const row = await withReadPg(async (sql) => {
      const [r] = await sql`
        select l.id, l.entry_no, l.container_number, l.goods, o.id as order_id, o.sales_order_no, o.form_data,
          lane.id as lane_id, lane.transfer_destination
        from public.sales_loading_records l join public.sales_orders o on o.id = l.sales_order_id
        left join public.purchase_lane_loads lane on lane.source_type = 'sales_booking' and lane.source_id = l.id and lane.deleted_at is null
        where l.id = ${id}::uuid and o.deleted_at is null and o.ledger_posting_status in ('posted', 'transferred')
          and (${sqlScopeCondition(sql, scope, "o")}) and (${documentScope(sql, "booking")})`;
      return r as Record<string, any> | undefined;
    });
    if (!row) throw new ApiClientError("This loading is not available.", { status: 404, code: "LOADING_NOT_FOUND" });
    const quantity = (Array.isArray(row.goods) ? row.goods : []).reduce((s: number, g: any) => s + (Number(g?.quantity) || 0), 0);
    const base = { recordId: id, salesOrderNo: String(row.sales_order_no), loadingNo: `LE-${String(row.entry_no).padStart(6, "0")}`, container: row.container_number, quantity, transferred: Boolean(row.transfer_destination), transferDestination: row.transfer_destination ?? null };
    if (!row.lane_id) return apiOk({ ...base, payable: null, reason: "NOT_TRANSFERRED" });
    const preview = await laneSettlementPreview(session, { source_type: "sales_booking", sales_order_id: row.order_id, source_id: id, purchase_ref_no: row.sales_order_no });
    const state = preview?.loadings.find((l: { id: string }) => l.id === id);
    const approved = reviewedSalesSettlement(parseJsonish(row.form_data)?.transferTrace?.settlement);
    if (!preview || !state || state.outstanding == null || !approved) return apiOk({ ...base, payable: null, reason: preview ? "PAYMENT_UNKNOWN" : "NO_SETTLEMENT" });
    // Booking-currency (original) amounts → the approved receipt currency at the bill's own approved ratio.
    const toFinal = approved.final / approved.original;
    return apiOk({
      ...base, currency: approved.currency, contractQuantity: preview.totalQuantity,
      value: round2(state.value * toFinal), advanceAllocated: round2((state.advanceAllocated ?? 0) * toFinal), paid: round2((state.paid ?? 0) * toFinal),
      payable: round2(state.outstanding * toFinal), complete: Boolean(state.complete),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return handleApiError(error); }
}
