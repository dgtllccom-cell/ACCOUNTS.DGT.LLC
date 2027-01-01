import { randomUUID } from "node:crypto";
import { ApiClientError } from "@/lib/api/response";
import type { ErpSession } from "@/lib/auth/session";
import { intakeScopeFromSession } from "@/lib/document-intelligence/scope";

/**
 * A filled New Account form that is not an account yet (owner, 1 Jan 2027). It is kept in the existing draft tables (document_intake_*),
 * stands in the pending table of Account Setup, and becomes an account only when a person accepts it. No account, ledger or number exists before.
 */
export const ACCOUNT_FORM_MODULE = "account_form";
export type AccountFormDraft = { id: string; draft_no: string; operational_domain: string; country_id: string | null; city_branch_id: string | null; draft_payload: { body: Record<string, any>; form: Record<string, any> }; status: string; created_by: string | null; created_by_name: string | null; created_at: string; country_name?: string | null; branch_name?: string | null };

function inScope(sql: any, session: ErpSession) {
  const scope = intakeScopeFromSession(session);
  const parts = [sql`d.deleted_at is null and d.target_module = ${ACCOUNT_FORM_MODULE}`];
  if (scope.domain) parts.push(sql`d.operational_domain = ${scope.domain}`);
  if (scope.countryIds) parts.push(sql`d.country_id = any(${scope.countryIds}::uuid[])`);
  if (scope.cityBranchIds) parts.push(sql`d.city_branch_id = any(${scope.cityBranchIds}::uuid[])`);
  return parts.reduce((a, p, i) => (i === 0 ? p : sql`${a} and ${p}`));
}

export async function listAccountDrafts(sql: any, session: ErpSession, id?: string): Promise<AccountFormDraft[]> {
  return sql`
    select d.id, d.draft_no, d.operational_domain, d.country_id, d.city_branch_id, d.draft_payload, d.status, d.created_by, d.created_by_name, d.created_at,
           (select c.name from public.countries c where c.id = d.country_id) as country_name, (select b.name from public.city_branches b where b.id = d.city_branch_id) as branch_name
    from public.document_intake_drafts d
    where ${inScope(sql, session)} and d.status = 'prepared' ${id ? sql`and d.id = ${id}::uuid` : sql``}
    order by d.created_at desc limit 200`;
}

/** Save a new draft, or write over the one that is open. */
export async function saveAccountDraft(sql: any, session: ErpSession, payload: { body: any; form: any }, id?: string | null): Promise<{ id: string }> {
  const b = payload.body, domain = b.operationalDomain === "shipping" ? "shipping" : "business";
  if (id) {
    const [found] = await listAccountDrafts(sql, session, id);
    if (!found) throw new ApiClientError("This filled form is not waiting any more.", { status: 409, code: "DRAFT_NOT_WAITING" });
    await sql`update public.document_intake_drafts set operational_domain = ${domain}, country_id = ${b.countryId ?? null}::uuid, country_branch_id = ${b.countryBranchId ?? null}::uuid, city_branch_id = ${b.cityBranchId ?? null}::uuid,
      draft_payload = ${sql.json(payload)}, currency = ${b.currency ?? null}, updated_at = now() where id = ${id}::uuid and status = 'prepared'`;
    return { id };
  }
  const no = `AF-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`, by = session.userId, name = session.fullName ?? null;
  return sql.begin(async (tx: any) => {
    // the draft tables hang on a job row; it is closed at once so that the document queue does not show it
    const [job] = await tx`insert into public.document_intake_jobs (job_no, operational_domain, country_id, country_branch_id, city_branch_id, uploaded_by, uploaded_by_name, upload_method, original_filename, mime_type, storage_key, status, target_module, deleted_at)
      values (${no}, ${domain}, ${b.countryId ?? null}, ${b.countryBranchId ?? null}, ${b.cityBranchId ?? null}, ${by}, ${name}, 'web', 'account-form', 'application/json', 'account-form', 'draft_ready', ${ACCOUNT_FORM_MODULE}, now()) returning id`;
    const [d] = await tx`insert into public.document_intake_drafts (job_id, draft_no, operational_domain, target_module, country_id, country_branch_id, city_branch_id, link_mode, draft_payload, currency, status, created_by, created_by_name)
      values (${job.id}, ${no}, ${domain}, ${ACCOUNT_FORM_MODULE}, ${b.countryId ?? null}, ${b.countryBranchId ?? null}, ${b.cityBranchId ?? null}, 'new_record', ${tx.json(payload)}, ${b.currency ?? null}, 'prepared', ${by}, ${name}) returning id`;
    return { id: d.id as string };
  });
}

/** Take the draft for one decision, so that two clicks cannot make two accounts. */
export async function claimAccountDraft(sql: any, session: ErpSession, id: string): Promise<AccountFormDraft> {
  const [d] = await listAccountDrafts(sql, session, id);
  const taken = d ? await sql`update public.document_intake_drafts set status = 'consumed', consumed_by = ${session.userId}, consumed_by_name = ${session.fullName ?? null}, consumed_at = now(), updated_at = now() where id = ${id}::uuid and status = 'prepared' returning id` : [];
  if (!taken.length) throw new ApiClientError("This filled form is not waiting any more.", { status: 409, code: "DRAFT_NOT_WAITING" });
  return d;
}
export const releaseAccountDraft = (sql: any, id: string) => sql`update public.document_intake_drafts set status = 'prepared', consumed_by = null, consumed_by_name = null, consumed_at = null, updated_at = now() where id = ${id}::uuid and consumed_source_id is null`;
export const linkAccountDraft = (sql: any, id: string, accountId: string) => sql`update public.document_intake_drafts set consumed_source_module = 'enterprise_accounts', consumed_source_id = ${accountId}::uuid, updated_at = now() where id = ${id}::uuid`;
export async function discardAccountDraft(sql: any, session: ErpSession, id: string) {
  const [d] = await listAccountDrafts(sql, session, id);
  if (!d) throw new ApiClientError("This filled form is not waiting any more.", { status: 409, code: "DRAFT_NOT_WAITING" });
  await sql`update public.document_intake_drafts set status = 'discarded', discarded_reason = 'Refused in Account Setup', updated_at = now() where id = ${id}::uuid and status = 'prepared'`;
}
