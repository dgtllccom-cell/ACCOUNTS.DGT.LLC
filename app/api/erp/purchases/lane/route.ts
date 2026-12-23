export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, authorizeLogistics, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { ApiClientError } from "@/lib/api/response";
import { documentScope } from "@/lib/sales/loading-sql";
import { writeAuditLog } from "@/lib/api/supabase";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { TRANSFER_TYPES } from "@/lib/purchases/lane-rules";
import { getRequestLanguage } from "@/lib/i18n/server";
import { insertPendingExpenseBill } from "@/lib/expenses/pending-expense-bills";
import {
  ensureLaneSchema, ensureLaneFromLoadingRecord, ensureLaneFromLocalPurchase, ensureLaneFromSalesOrder, ensureLaneFromLocalSale, ensureLaneFromSalesLoadingRecord,
  laneStatesForLoadingRecords, listLaneLoads, routeLaneToBillExpenses, transferFromSources, transferLoads,
} from "@/lib/services/purchase-lane-service";

const uuid = z.string().uuid();

/**
 * GET  /api/erp/purchases/lane                      -> the General Purchase Lane (scope-limited; older loads join on first look)
 * GET  /api/erp/purchases/lane?loadingRecordIds=a,b -> lane state of those loading rows (Action column on the Loading page)
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeLogistics(session, { action: "read" });
    void (await getRequestLanguage(request.nextUrl.searchParams.get("lang"))); // language contract: lane rows carry codes and numbers only
    const sp = request.nextUrl.searchParams;
    const ids = (sp.get("loadingRecordIds") ?? "").split(",").map((s) => s.trim()).filter((s) => uuid.safeParse(s).success);
    if (ids.length) return apiOk({ states: await laneStatesForLoadingRecords(session, ids) });
    const data = await listLaneLoads(session, {
      status: sp.get("status") || undefined,
      q: sp.get("q") || undefined,
      purchaseOrderId: uuid.safeParse(sp.get("purchaseOrderId")).success ? sp.get("purchaseOrderId")! : undefined,
      sourceType: sp.get("sourceType") || undefined,
      sourceId: uuid.safeParse(sp.get("sourceId")).success ? sp.get("sourceId")! : undefined,
      limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
    });
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}

const transferSchema = z.object({
  type: z.enum(TRANSFER_TYPES),
  countryId: uuid.nullish(),
  countryBranchId: uuid.nullish(),
  cityBranchId: uuid.nullish(),
  agentId: uuid.nullish(),
  agentName: z.string().trim().max(200).nullish(),
  userId: uuid.nullish(),
  expectedLocation: z.string().trim().max(240).nullish(),
  responsibility: z.string().trim().max(40).nullish(),
  note: z.string().trim().max(1000).nullish(),
});
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("route_bill_expenses"), laneId: uuid }),
  // Transfer form → "Save to Expenses": an expense bill type without an amount (owner 23-Dec-2026). The amount is entered when
  // the bill is opened in Purchase / Sales Expenses. Routing, payment rule, scope and audit are those of route_bill_expenses.
  z.object({
    action: z.literal("add_pending_expense_bill"), laneId: uuid,
    bill: z.object({
      kind: z.string().trim().min(1).max(60), typeLabel: z.string().trim().min(1).max(120),
      partyMode: z.enum(["direct", "own_office", "others"]).optional(), partyLabel: z.string().trim().max(240).nullish(),
      countryId: uuid.nullish(), countryBranchId: uuid.nullish(), cityBranchId: uuid.nullish(), agentUserId: uuid.nullish(), accountId: uuid.nullish(),
    }),
  }),
  z.object({ action: z.literal("ensure"), loadingRecordId: uuid.optional(), localPurchaseId: uuid.optional(), salesOrderId: uuid.optional() }),
  // "Send to P/S Journal" from the Local Purchase / Local Sales loading screens: only a LOADED bill in the caller's scope.
  z.object({ action: z.literal("send_loaded"), localPurchaseId: uuid.optional(), salesLoadingRecordIds: z.array(uuid).min(1).max(100).optional() }),
  z.object({ action: z.literal("transfer"), ids: z.array(uuid).min(1).max(200), transfer: transferSchema }),
  // Transfer from a bill that has no lane record yet: the server creates the lane record and applies the payment rule.
  z.object({
    action: z.literal("transfer_sources"),
    sources: z.array(z.object({ sourceType: z.enum(["purchase_booking", "local_purchase"]), sourceId: uuid })).min(1).max(50),
    transfer: transferSchema,
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeLogistics(session, { action: "update" });
    const body = bodySchema.parse(await request.json());
    if (body.action === "route_bill_expenses") return apiOk(await routeLaneToBillExpenses(session, body.laneId));
    if (body.action === "add_pending_expense_bill") {
      const { billExpenseId } = await routeLaneToBillExpenses(session, body.laneId);
      const pending = await withLocalPg((sql) => insertPendingExpenseBill(sql, billExpenseId, body.laneId, body.bill, session.userId || null));
      await writeAuditLog({ action: "create", entityTable: "bill_expense_pending_bills", entityId: pending?.id ?? null, before: null, after: { laneId: body.laneId, billExpenseId, bill: body.bill }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
      return apiOk({ billExpenseId, pending });
    }
    if (body.action === "ensure") {
      const out = await withLocalPg(async (sql) => {
        await ensureLaneSchema(sql);
        if (body.loadingRecordId) return ensureLaneFromLoadingRecord(sql, body.loadingRecordId, session);
        if (body.localPurchaseId) return ensureLaneFromLocalPurchase(sql, body.localPurchaseId, session);
        if (body.salesOrderId) {
          return await ensureLaneFromLocalSale(sql, body.salesOrderId, session)
            ?? await ensureLaneFromSalesOrder(sql, body.salesOrderId, session);
        }
        return null;
      });
      return apiOk({ lane: out });
    }
    if (body.action === "send_loaded") {
      const lanes: Array<{ id: string; created: boolean }> = await withLocalPg(async (sql) => sql.begin(async (tx) => {
        await ensureLaneSchema(tx);
        const scope = sessionSqlScope(session);
        const out: Array<{ id: string; created: boolean }> = [];
        if (body.localPurchaseId) {
          authorizeApiScope(session, { resource: "purchases", action: "update" });
          // A Local Purchase enters the journal only after at least one loading entry was saved.
          const [lp] = await tx`
            select lp.id from public.local_purchases lp
            where lp.id = ${body.localPurchaseId}::uuid and lp.deleted_at is null and (${sqlScopeCondition(tx, scope, "lp")})
              and (jsonb_array_length(coalesce(lp.loading_details->'entries', '[]'::jsonb)) > 0 or lp.loading_status in ('partial', 'completed'))`;
          if (!lp) throw new ApiClientError("This Local Purchase is not loaded yet (or is not in your scope), so it cannot be sent to the P/S General Transfer Journal.", { status: 409, code: "NOT_LOADED" });
          const r = await ensureLaneFromLocalPurchase(tx, lp.id, session);
          if (r) out.push(r);
        }
        if (body.salesLoadingRecordIds?.length) {
          authorizeApiScope(session, { resource: "sales", action: "update" });
          const recs = await tx`
            select l.id from public.sales_loading_records l join public.sales_orders o on o.id = l.sales_order_id
            where l.id = any(${body.salesLoadingRecordIds}::uuid[]) and o.deleted_at is null
              and (${sqlScopeCondition(tx, scope, "o")}) and (${documentScope(tx, "local")})`;
          if (recs.length !== new Set(body.salesLoadingRecordIds).size) throw new ApiClientError("One or more Local Sales loadings were not found in your scope, so nothing was sent.", { status: 404, code: "LOADING_NOT_FOUND" });
          for (const rec of recs) { const r = await ensureLaneFromSalesLoadingRecord(tx, rec.id, session); if (r) out.push(r); }
        }
        if (!out.length) throw new ApiClientError("Choose a loaded bill to send.", { status: 422, code: "NO_LOADS" });
        return out;
      })) ?? [];
      await writeAuditLog({ action: "update", entityTable: "purchase_lane_loads", entityId: lanes[0]?.id ?? null, before: null, after: { sendLoaded: { localPurchaseId: body.localPurchaseId ?? null, salesLoadingRecordIds: body.salesLoadingRecordIds ?? [] }, laneIds: lanes.map((l) => l.id) }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
      return apiOk({ lanes });
    }
    if (body.action === "transfer_sources") {
      const results = await transferFromSources(session, body.sources, body.transfer as never);
      await writeAuditLog({ action: "update", entityTable: "purchase_lane_loads", entityId: results[0]?.id ?? null, before: null, after: { transfer: body.transfer, sources: body.sources, ids: results.map((r: { id: string }) => r.id) }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
      return apiOk({ results });
    }
    const results = await transferLoads(session, body.ids, body.transfer as never);
    await writeAuditLog({ action: "update", entityTable: "purchase_lane_loads", entityId: body.ids[0] ?? null, before: null, after: { transfer: body.transfer, ids: body.ids }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    return apiOk({ results });
  } catch (error) {
    return handleApiError(error);
  }
}
