import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { assertFinancialAccess } from "@/lib/permissions/middleware";
import { getInvestmentSettings, saveInvestmentSettings } from "@/lib/investment/service";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

const saveSchema = z.object({
  visibility: z.enum(["own_branch", "selected_branches", "all_authorized"]),
  grants: z.array(z.object({
    countryId: z.string().uuid(),
    cityBranchId: z.string().uuid().nullable(),
    canRead: z.boolean(),
    canPostDebit: z.boolean(),
    canPostCredit: z.boolean(),
    canViewHistory: z.boolean()
  })).max(500)
});

export async function GET(_request: NextRequest, context: Context) {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    const id = z.string().uuid().parse((await context.params).id);
    return apiOk(await getInvestmentSettings(session, id));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest, context: Context) {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    const id = z.string().uuid().parse((await context.params).id);
    const body = saveSchema.parse(await request.json());
    return apiOk(await saveInvestmentSettings(session, id, body.visibility, body.grants));
  } catch (error) {
    return handleApiError(error);
  }
}
