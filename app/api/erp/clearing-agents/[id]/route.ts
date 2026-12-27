import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession, type ErpSession } from "@/lib/auth/session";
import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { uuidSchema } from "@/lib/api/erp-validation";
import { clearingAgentsRepository } from "@/lib/repositories/clearing-agents-repository";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames, wantsRawRecord } from "@/lib/i18n/localize-records";

async function localizeClearingAgent(clearingAgent: any, lang: ReturnType<typeof normalizeLanguage>) {
  if (!clearingAgent) return clearingAgent;
  const [resolved] = await localizeRecordNames([clearingAgent], "clearing_agents", "name", lang);
  return resolved;
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireErpSession();

    const params = await context.params;
    const id = uuidSchema.parse(params.id);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    let clearingAgent = await clearingAgentsRepository.getById(id);
    if (!wantsRawRecord(request)) clearingAgent = await localizeClearingAgent(clearingAgent, lang);
    return apiOk({ clearingAgent });
  } catch (error) {
    return handleApiError(error);
  }
}

/** A login that is bound to its own agents may change only those, and deletes none. */
const foreign = (session: ErpSession, id: string) => isClearingMenu(session) && !session.clearingAgentIds.includes(id);

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = await context.params;
    const id = uuidSchema.parse(params.id);
    if (foreign(session, id)) return apiError("FORBIDDEN", "This agent belongs to another login.", 403);
    const body = await request.json();
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    if (body.personId && body.companyId) {
      return apiError("VALIDATION_ERROR", "A clearing agent can be linked to a Person or a Company, not both.", 400);
    }

    await clearingAgentsRepository.update(id, body);
    let clearingAgent = await clearingAgentsRepository.getById(id);
    if (!wantsRawRecord(request)) clearingAgent = await localizeClearingAgent(clearingAgent, lang);
    return apiOk({ clearingAgent });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return PATCH(request, context);
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    if (isClearingMenu(session)) return apiError("FORBIDDEN", "This login cannot delete an agent.", 403);
    const params = await context.params;
    const id = uuidSchema.parse(params.id);

    await clearingAgentsRepository.softDelete(id);
    return apiOk({ success: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
