import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { uuidSchema } from "@/lib/api/erp-validation";
import { assertCompanyAccess } from "@/lib/services/company-master-service";
import { getCompanyBranchesView } from "@/lib/services/company-detail-views-service";

/** Company branches popup (owner brief p.11) — read-only, scoped to the caller through assertCompanyAccess. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "companies", action: "read" });
    const p = await context.params;
    const id = uuidSchema.parse(p.id);
    await assertCompanyAccess(session, id);
    return apiOk(await getCompanyBranchesView(id));
  } catch (error) {
    return handleApiError(error);
  }
}
