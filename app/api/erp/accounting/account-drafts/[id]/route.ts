import { NextRequest } from "next/server";
import { z } from "zod";
import { POST as createAccount } from "@/app/api/erp/accounting/accounts/route";
import { auditApiAction } from "@/lib/api/audit";
import { uuidSchema } from "@/lib/api/erp-validation";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { claimAccountDraft, discardAccountDraft, linkAccountDraft, listAccountDrafts, releaseAccountDraft } from "@/lib/accounts/account-form-drafts";
import { decideAccount, mayAcceptAccount, readWaitingAccount } from "@/lib/approval/account-acceptance";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { localizeJoinedNames, wantsRawRecord } from "@/lib/i18n/localize-records";
import { getRequestLanguage } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const noDb = () => new ApiClientError("Accepting a filled form needs the database connection.", { status: 503, code: "DB_REQUIRED" });

/** GET: one filled form. The edit form asks ?raw=1: it must hold the saved names, never a translation of them. */
export async function GET(request: NextRequest, context: Ctx) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "accounts", action: "read" });
    const id = uuidSchema.parse((await context.params).id);
    const found = await withReadPg(async (sql) => ({ d: (await listAccountDrafts(sql, session, id))[0] }));
    if (!found) throw noDb();
    if (!found.d) throw new ApiClientError("This filled form is not waiting any more.", { status: 404, code: "DRAFT_NOT_FOUND" });
    let form = found.d.draft_payload.form;
    if (!wantsRawRecord(request)) [form] = await localizeJoinedNames([form], await getRequestLanguage(request.nextUrl.searchParams.get("lang")), [{ idField: "linkedCompanyId", nameField: "linkedCompanyName", table: "companies", field: "name" }]).catch(() => [form]);
    return apiOk({ id, form });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST { action: "accept" | "discard" }. Accept makes the account through the same endpoint as the form, then accepts it when this login may.
 * A login without the accept right leaves the new account waiting in the pending table.
 */
export async function POST(request: NextRequest, context: Ctx) {
  try {
    const session = await requireErpSession();
    const id = uuidSchema.parse((await context.params).id);
    const { action } = z.object({ action: z.enum(["accept", "discard"]) }).parse(await request.json());
    authorizeApiScope(session, { resource: "accounts", action: "create" });
    if (action === "discard") {
      if (!(await withLocalPg(async (sql) => { await discardAccountDraft(sql, session, id); return true; }))) throw noDb();
      await auditApiAction(request, { action: "account.form_refused", entityTable: "document_intake_drafts", entityId: id });
      return apiOk({ id, status: "discarded" });
    }
    const draft = await withLocalPg((sql) => claimAccountDraft(sql, session, id));
    if (!draft) throw noDb();
    const res = await createAccount(new NextRequest("http://internal/api/erp/accounting/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft.draft_payload.body) }))
      .catch((e: unknown) => e as Error);
    const json: any = res instanceof Error ? { error: { message: res.message } } : await res.json().catch(() => null);
    const accountId = json?.data?.accountId as string | undefined;
    if (!accountId) {
      await withLocalPg(async (sql) => { await releaseAccountDraft(sql, id); return true; });
      throw new ApiClientError(json?.error?.message || "The account was not made.", { status: res instanceof Error ? 500 : res.status >= 400 ? res.status : 500, code: "ACCOUNT_NOT_MADE" });
    }
    const status = await withLocalPg(async (sql) => {
      await linkAccountDraft(sql, id, accountId);
      const a = await readWaitingAccount(sql, accountId);
      return a && mayAcceptAccount(session, a) ? (await decideAccount(sql, session, accountId, true, null)).status : a?.status ?? "pending_approval";
    });
    await auditApiAction(request, { action: "account.form_accepted", entityTable: "enterprise_accounts", entityId: accountId, after: { draftId: id, status } });
    return apiOk({ id, accountId, accountNumber: json.data.accountNumber ?? null, status });
  } catch (error) {
    return handleApiError(error);
  }
}
