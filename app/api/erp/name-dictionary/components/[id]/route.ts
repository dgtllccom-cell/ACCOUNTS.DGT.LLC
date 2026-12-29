import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { requireErpSession } from "@/lib/auth/session";
import { NameDictionaryError, approveNameComponent, rejectNameComponent, updateNameComponent } from "@/lib/services/name-dictionary-service";
import { canApproveNames } from "@/lib/name-dictionary/permissions";

const schema = z.object({
  action: z.enum(["approve", "reject", "update"]),
  forms: z.object({ en: z.string().max(120).optional(), ur: z.string().max(120).optional(), fa: z.string().max(120).optional(), ar: z.string().max(120).optional(), ps: z.string().max(120).optional() }).optional(),
  reason: z.string().max(300).optional()
});

/** POST: approve (optionally with corrected spellings), save corrected spellings (update) or reject an entry. Approvers only. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    if (!canApproveNames(session)) return apiError("FORBIDDEN", "Only a dictionary approver can approve names.", 403);
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError("INVALID_ID", "Invalid id", 400);
    const body = schema.parse(await request.json());
    try {
      if (body.action === "approve") await approveNameComponent(id, session.userId, body.forms);
      else if (body.action === "update") await updateNameComponent(id, session.userId, body.forms ?? {});
      else await rejectNameComponent(id, session.userId, body.reason ?? null);
    } catch (e) {
      if (e instanceof NameDictionaryError) return apiError(e.code, e.message, e.status);
      throw e;
    }
    await auditApiAction(request, { action: `name_dictionary.${body.action}`, entityTable: "name_dictionary_components", entityId: id, after: body });
    return apiOk({ id, action: body.action });
  } catch (error) {
    return handleApiError(error);
  }
}
