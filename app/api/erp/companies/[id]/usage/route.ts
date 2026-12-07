import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { uuidSchema } from "@/lib/api/erp-validation";
import { assertCompanyAccess } from "@/lib/services/company-master-service";
import { getCompanyUses } from "@/lib/services/company-dashboard-service";

/** Where a company is used (owner brief p.10) — read-only, scoped to the caller. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "companies", action: "read" });
    const id = uuidSchema.parse((await context.params).id);
    await assertCompanyAccess(session, id);
    return apiOk({ uses: await getCompanyUses(id) });
  } catch (error) {
    return handleApiError(error);
  }
}
