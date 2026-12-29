import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { requireErpSession } from "@/lib/auth/session";
import { bulkNameComponents } from "@/lib/services/name-dictionary-service";
import { canApproveNames } from "@/lib/name-dictionary/permissions";

const schema = z.object({ action: z.enum(["approve", "reject"]), ids: z.array(z.string().uuid()).min(1).max(200) });

/** POST: bulk approve / reject (approvers only; the screen asks for confirmation first). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!canApproveNames(session)) return apiError("FORBIDDEN", "Only a dictionary approver can approve names.", 403);
    const body = schema.parse(await request.json());
    const result = await bulkNameComponents(body.ids, body.action, session.userId);
    await auditApiAction(request, { action: `name_dictionary.bulk_${body.action}`, entityTable: "name_dictionary_components", entityId: null, after: { count: body.ids.length, ...result } });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
