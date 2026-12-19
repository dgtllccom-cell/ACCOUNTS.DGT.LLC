import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorize, assertFinancialAccess } from "@/lib/permissions/middleware";
import { listInvestmentAccounts } from "@/lib/investment/service";

export const dynamic = "force-dynamic";

/** Investment accounts this login may read, post to or administer (issue #753). */
export async function GET() {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    authorize(session, { resource: "roznamcha", action: "read" });
    return apiOk({ accounts: await listInvestmentAccounts(session) });
  } catch (error) {
    return handleApiError(error);
  }
}
