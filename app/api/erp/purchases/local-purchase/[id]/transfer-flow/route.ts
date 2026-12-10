export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/api/supabase";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { receiveGoods, reverseLoading, reverseReceive } from "@/lib/services/local-purchase-transfer-flow-service";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("receive"),
    kind: z.enum(["warehouse", "stock", "export"]),
    items: z.array(z.object({ lotId: uuid, qty: z.coerce.number().min(0), shortQty: z.coerce.number().min(0).default(0) })).min(1).max(200),
    netWt: z.coerce.number().min(0).nullable().default(null),
    date,
    note: z.string().trim().min(1).max(250),
    warehouseId: uuid.nullable().optional(),
    exportCountryId: uuid.nullable().optional(),
    border: z.string().max(120).optional(),
    truck: z.string().max(80).optional(),
    key: z.string().trim().min(8).max(100),
  }),
  z.object({ action: z.literal("reverse"), transferId: uuid, reason: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("reverse_loading"), entryId: z.string().min(1).max(80), reason: z.string().trim().min(3).max(500) }),
]);

/** Loading → Warehouse / Export / Stock for one Local Purchase, and the approved reversal. Never posts finances. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    uuid.parse(id);
    const body = bodySchema.parse(await request.json());
    const userId = session.userId;

    const result = await withLocalPg(async (sql) => {
      const [p] = await sql`select country_id, country_branch_id, city_branch_id from public.local_purchases where id = ${id}::uuid and deleted_at is null`;
      if (!p) throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "purchases", action: body.action === "receive" ? "update" : "post",
        countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
      });
      return sql.begin(async (tx) => {
        if (body.action === "receive") return receiveGoods(tx, id, { ...body, userId });
        if (body.action === "reverse") return reverseReceive(tx, id, body.transferId, { reason: body.reason, userId });
        return reverseLoading(tx, id, body.entryId, { reason: body.reason, userId });
      });
    });
    if (!(result as { replayed?: boolean } | null)?.replayed) {
      await writeAuditLog({ action: `local_purchase_flow_${body.action}`, entityTable: "local_purchases", entityId: id, before: null, after: body as object, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    }
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
