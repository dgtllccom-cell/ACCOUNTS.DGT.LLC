import { NextRequest } from "next/server";
import { z } from "zod";
import { auditApiAction } from "@/lib/api/audit";
import { enterpriseAccountCreateSchema, uuidSchema } from "@/lib/api/erp-validation";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { listAccountDrafts, saveAccountDraft } from "@/lib/accounts/account-form-drafts";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
const noDb = () => new ApiClientError("Saving a filled form needs the database connection.", { status: 503, code: "DB_REQUIRED" });

/** GET: the filled New Account forms that wait, in the scope of this login. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "accounts", action: "read" });
    const found = await withReadPg(async (sql) => ({ rows: await listAccountDrafts(sql, session) }));
    if (!found) throw noDb();
    const rows = found.rows.map((d) => {
      const b = d.draft_payload?.body ?? {};
      return { id: d.id, name: String(b.name ?? ""), country_id: d.country_id, country_name: d.country_name, city_branch_id: d.city_branch_id, branch_name: d.branch_name, created_by: d.created_by, created_by_name: d.created_by_name, category: b.category ?? null, domain: d.operational_domain, contacts: Array.isArray(b.contacts) ? b.contacts : [], createdAt: d.created_at };
    });
    const shown = await localizeJoinedNames(rows, await getRequestLanguage(request.nextUrl.searchParams.get("lang")), [
      { idField: "country_id", nameField: "country_name", table: "countries", field: "name" },
      { idField: "city_branch_id", nameField: "branch_name", table: "city_branches", field: "name" },
      { idField: "created_by", nameField: "created_by_name", table: "profiles", field: "full_name" }
    ]).catch(() => rows);
    return apiOk({ rows: shown });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { id?, body, form }: keep a filled form. It makes no account. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const input = z.object({ id: uuidSchema.optional().nullable(), body: z.record(z.any()), form: z.record(z.any()) }).parse(await request.json());
    const body = enterpriseAccountCreateSchema.parse(input.body);
    authorizeApiScope(session, { resource: "accounts", action: "create", countryId: body.countryId, countryBranchId: body.countryBranchId, cityBranchId: body.cityBranchId });
    const saved = await withLocalPg((sql) => saveAccountDraft(sql, session, { body: input.body, form: input.form }, input.id));
    if (!saved) throw noDb();
    await auditApiAction(request, { action: "account.form_saved", entityTable: "document_intake_drafts", entityId: saved.id, after: { name: body.name } });
    return apiOk(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
