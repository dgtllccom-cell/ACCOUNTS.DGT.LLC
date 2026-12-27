export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { localizeRecordFields } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";
import { businessShippingHandoverService } from "@/lib/services/business-shipping-handover-service";
import { handoverScope as scopeOf, mayReceive, maySend } from "@/lib/api/handover-access";


const idSchema = z.object({ id: z.string().uuid() });
const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal("cancel") }),
]);

/** One request, as the shipping side may see it, for the login that enters its order. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    mayReceive(session);
    const { id } = idSchema.parse(await ctx.params), row = await businessShippingHandoverService.forEntry(id, scopeOf(session));
    if (!row) return apiError("NOT_FOUND", "This request was not found.", 404);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const [handover] = await localizeRecordFields<any>([row], "business_shipping_handovers", ["approved_by_name"], lang).catch(() => [row]);
    return apiOk({ handover });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = idSchema.parse(await ctx.params);
    const body = patchSchema.parse(await request.json());
    const scope = scopeOf(session);
    const actorName = session.fullName ?? null;

    if (body.action === "approve") {
      // the receiving (shipping/clearing) side accepts the handover
      mayReceive(session);
      return apiOk({ result: await businessShippingHandoverService.approve(id, scope, session.userId, actorName) });
    }
    if (body.action === "reject") {
      mayReceive(session);
      return apiOk({ result: await businessShippingHandoverService.reject(id, body.reason || "Rejected by shipping.", scope, session.userId, actorName) });
    }
    maySend(session);
    return apiOk({ result: await businessShippingHandoverService.cancel(id, scope, session.userId) });
  } catch (error) {
    return handleApiError(error);
  }
}
