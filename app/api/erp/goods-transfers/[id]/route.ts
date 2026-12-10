export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/api/supabase";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { assertWarehouseTransferAccess } from "@/lib/services/warehouse-transfer-access";
import { advanceExportStock, cancelTransfer, postCostOfSales, receiveTransfer } from "@/lib/services/goods-transfer-service";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("receive"), rack: z.string().trim().max(120).optional(), unloading: z.object({
    receivedDate: z.string().length(10), unloadingDate: z.string().length(10), details: z.string().trim().max(2000).optional(),
  }).optional() }),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().min(3, "A reason is required.").max(2000) }),
  z.object({ action: z.literal("reverse_warehouse"), stockAtSourceConfirmed: z.boolean().optional(), reason: z.string().trim().min(3, "A reason is required.").max(2000) }),
  z.object({ action: z.literal("advance"), to: z.enum(["loading", "in_transit"]) }),
  z.object({ action: z.literal("post_cost"), cogsLedgerId: z.string().uuid() }),
]);

/** Receive an In Transit warehouse transfer, or cancel/return a transfer (audited reversal movement). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    z.string().uuid().parse(id);
    const body = bodySchema.parse(await request.json());

    const result = await withLocalPg(async (sql) => {
      const [t] = await sql`
        select t.id, t.dest_country_id, t.transport, p.country_id, p.country_branch_id, p.city_branch_id
        from public.goods_transfers t join public.local_purchases p on p.id = t.local_purchase_id where t.id = ${id}::uuid`;
      if (!t) throw new ApiClientError("Transfer not found.", { status: 404, code: "TRANSFER_NOT_FOUND" });
      // A warehouse receipt is authorized against the real destination inside the same
      // transaction (including assigned branch and warehouse), not merely its country.
      const sourceScope = {
        countryId: t.country_id, countryBranchId: t.country_branch_id, cityBranchId: t.city_branch_id ?? null,
      };
      if (body.action !== "receive") {
        // Cancelling a Transfer & Verification move is a posting-level action (main); other changes are updates.
        authorizeApiScope(session, {
          resource: "purchases", action: body.action === "post_cost" || (body.action === "cancel" && t.transport?.flow) ? "post" : "update", ...sourceScope,
        });
      }
      if (body.action === "reverse_warehouse") {
        authorizeApiScope(session, { resource: "approvals", action: "approve", ...sourceScope });
      }
      return sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;
        if (body.action === "receive") return receiveTransfer(tx, id, {
          rack: body.rack, unloading: body.unloading, userId: session.userId,
          authorizeWarehouse: (wh) => assertWarehouseTransferAccess(session, wh),
        });
        if (body.action === "cancel") return cancelTransfer(tx, id, { reason: body.reason, userId: session.userId });
        if (body.action === "reverse_warehouse") return cancelTransfer(tx, id, {
          reason: body.reason, userId: session.userId, warehouseReversal: true, stockAtSourceConfirmed: body.stockAtSourceConfirmed,
          authorizeWarehouse: (wh) => assertWarehouseTransferAccess(session, wh, { approval: true }),
        });
        if (body.action === "advance") return { transfer: await advanceExportStock(tx, { transferId: id, to: body.to, userId: session.userId }) };
        return postCostOfSales(tx, { transferId: id, cogsLedgerId: body.cogsLedgerId, userId: session.userId });
      });
    });
    if (!(result as any)?.replayed) {
      await writeAuditLog({ action: `goods_transfer_${body.action}`, entityTable: "goods_transfers", entityId: id, before: null, after: { action: body.action, ...(body as object) }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    }
    if (body.action === "receive" && result && "transfer" in result) {
      // A receiving branch is authorized for the destination stock movement,
      // not for the origin purchase, driver contact, routing notes, or cost data.
      const transfer = result.transfer;
      return apiOk({
        transfer: { id: transfer.id, transfer_no: transfer.transfer_no, status: transfer.status },
        replayed: "replayed" in result && result.replayed === true,
      });
    }
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
