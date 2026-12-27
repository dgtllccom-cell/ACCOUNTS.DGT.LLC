import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { NextRequest } from "next/server";
import { apiCreated, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { clearingAgentsRepository } from "@/lib/repositories/clearing-agents-repository";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import { translateMasterRecord } from "@/lib/services/translation-trigger-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();

    const query = request.nextUrl.searchParams.get("q");
    const limit = request.nextUrl.searchParams.get("limit");
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const result = isClearingMenu(session)
      ? { clearingAgents: (await Promise.all(session.clearingAgentIds.map((id) => clearingAgentsRepository.getById(id)))).filter(Boolean) }
      : await clearingAgentsRepository.search({ query, limit: limit ? Number(limit) : 100 });

    let clearingAgents: any[] = (result as any).clearingAgents ?? [];
    if (isClearingMenu(session)) clearingAgents = clearingAgents.filter((agent) => session.clearingAgentIds.includes(agent.id));
    if (Array.isArray(clearingAgents) && clearingAgents.length > 0) {
      clearingAgents = await localizeRecordNames<any>(clearingAgents, "clearing_agents", "name", lang);
    }

    return apiOk({ ...(result as any), clearingAgents, ...(isClearingMenu(session) ? { total: clearingAgents.length } : {}) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    // Was fully anonymous ("allow fallback userId if unauthenticated demo") —
    // no permission string exists yet for this resource to gate on safely
    // without guessing which roles should be excluded, so the minimal,
    // non-breaking fix is requiring a real session, matching every other
    // creation endpoint in this codebase.
    const session = await requireErpSession();

    const body = await request.json();
    if (!body?.name || !String(body.name).trim()) {
      return apiError("VALIDATION_ERROR", "name is required", 400);
    }
    if (body.personId && body.companyId) {
      return apiError("VALIDATION_ERROR", "A clearing agent can be linked to a Person or a Company, not both.", 400);
    }

    const clearingAgentId = await clearingAgentsRepository.create({
      name: body.name,
      personId: body.personId ?? null,
      companyId: body.companyId ?? null,
      headOfficeCountryId: body.headOfficeCountryId ?? null,
      contactPerson: body.contactPerson ?? null,
      phone: body.phone ?? null,
      email: body.email ?? null,
      status: body.status ?? "active",
      notes: body.notes ?? null,
      originalLanguage: body.originalLanguage || "en",
      createdBy: session.userId
    });

    await translateMasterRecord(
      "clearing_agents",
      clearingAgentId,
      { name: body.name },
      body.originalLanguage || "en",
      session.userId
    );

    return apiCreated({ clearingAgentId });
  } catch (error) {
    return handleApiError(error);
  }
}
