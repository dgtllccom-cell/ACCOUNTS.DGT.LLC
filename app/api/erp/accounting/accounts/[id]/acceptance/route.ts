import { NextRequest } from "next/server";
import { z } from "zod";
import { auditApiAction } from "@/lib/api/audit";
import { uuidSchema } from "@/lib/api/erp-validation";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { decideAccount, inTwoStageChain, mayAcceptAccount, readWaitingAccount } from "@/lib/approval/account-acceptance";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";
import { rowInSessionDomain } from "@/lib/permissions/domain-scope";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const noDb = () => new ApiClientError("Accepting an account needs the database connection.", { status: 503, code: "DB_REQUIRED" });

/** GET: does this account wait to be accepted, who prepared it, and may this login decide? */
export async function GET(request: NextRequest, context: Ctx) {
  try {
    const session = await requireErpSession();
    const id = uuidSchema.parse((await context.params).id);
    const found = await withReadPg(async (sql) => ({ a: await readWaitingAccount(sql, id) }));
    if (!found) throw noDb();
    const a = found.a;
    if (!a || !rowInSessionDomain(session, a.operational_domain)) throw new ApiClientError("Account not found.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
    authorizeApiScope(session, { resource: "accounts", action: "read", countryId: a.country_id, cityBranchId: a.city_branch_id });
    // names follow the viewer's language; the saved name stays when it cannot be resolved
    const names = { id: a.id, requested_by: a.requested_by, name: a.name, requested_by_name: a.requested_by_name };
    const [shown] = await localizeJoinedNames([names], await getRequestLanguage(request.nextUrl.searchParams.get("lang")), [
      { idField: "id", nameField: "name", table: "enterprise_accounts", field: "name" },
      { idField: "requested_by", nameField: "requested_by_name", table: "profiles", field: "full_name" }
    ]).catch(() => [names]);
    return apiOk({ accountId: a.id, code: a.code, name: shown.name, waiting: a.status === "pending_approval", inChain: inTwoStageChain(a), canDecide: mayAcceptAccount(session, a), preparedBy: shown.requested_by_name, preparedAt: a.created_at,
      country: a.country_name ?? null, branch: a.branch_name ?? null, domain: a.operational_domain ?? null, category: a.category ?? null, contacts: Array.isArray(a.contacts) ? a.contacts : [], address: a.full_address ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { action: "accept" | "reject", note? } */
export async function POST(request: NextRequest, context: Ctx) {
  try {
    const session = await requireErpSession();
    const id = uuidSchema.parse((await context.params).id);
    const body = z.object({ action: z.enum(["accept", "reject"]), note: z.string().trim().max(500).optional().nullable() }).parse(await request.json());
    const done = await withLocalPg((sql) => decideAccount(sql, session, id, body.action === "accept", body.note || null));
    if (!done) throw noDb();
    await auditApiAction(request, { action: `account.${body.action}`, entityTable: "enterprise_accounts", entityId: id, before: { status: done.before.status }, after: { status: done.status, note: body.note ?? null } });
    return apiOk({ accountId: id, status: done.status });
  } catch (error) {
    return handleApiError(error);
  }
}
