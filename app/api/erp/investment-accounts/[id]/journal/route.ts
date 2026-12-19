import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorize, assertFinancialAccess } from "@/lib/permissions/middleware";
import { getInvestmentJournal } from "@/lib/investment/service";

export const dynamic = "force-dynamic";
const date = z.string().date().nullable().catch(null);

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    authorize(session, { resource: "roznamcha", action: "read" });
    const id = z.string().uuid().parse((await context.params).id);
    const q = request.nextUrl.searchParams;
    return apiOk(await getInvestmentJournal(session, id, date.parse(q.get("from")), date.parse(q.get("to"))));
  } catch (error) {
    return handleApiError(error);
  }
}
