import { advanceChain, canDecideChainStage, chainOf } from "@/lib/approval/account-approval-chain";
import { ApiClientError } from "@/lib/api/response";
import type { ErpSession } from "@/lib/auth/session";
import { canApprove } from "@/lib/permissions/middleware";
import { rowInSessionDomain } from "@/lib/permissions/domain-scope";

/**
 * An account that waits to be accepted (status `pending_approval`): who may decide, and the decision itself.
 * It uses the existing approval_requests / approval_status_history records. A Shipping Line account with the two-stage chain is decided here
 * too, by the same rule as its own queue: each approver decides the stage of their role, a Super Admin decides all the stages that are left.
 */
export type WaitingAccount = { id: string; code: string; name: string; status: string; account_number: string; country_id: string | null; city_branch_id: string | null; operational_domain: string | null; request_id: string | null; request_status: string | null; after_data: unknown; reason: string | null; requested_by: string | null; requested_by_name: string | null; created_at: string; country_name?: string | null; branch_name?: string | null; category?: string | null; contacts?: unknown; full_address?: string | null };

export async function readWaitingAccount(sql: any, id: string, lock = false): Promise<WaitingAccount | null> {
  const rows = await sql`
    select ea.id, ea.code, ea.name, ea.status::text as status, ea.account_number, ea.country_id, ea.city_branch_id, ea.operational_domain, ea.created_at, ea.category, ea.contacts, ea.full_address,
           (select c.name from public.countries c where c.id = ea.country_id) as country_name, (select b.name from public.city_branches b where b.id = ea.city_branch_id) as branch_name,
           ar.id as request_id, ar.status::text as request_status, ar.after_data, ar.reason, p.id as requested_by, p.full_name as requested_by_name
    from public.enterprise_accounts ea
    left join public.approval_requests ar on ar.id = ea.approval_request_id and ar.deleted_at is null
    left join public.profiles p on p.id = coalesce(ar.requested_by, ea.created_by)
    where ea.id = ${id}::uuid and ea.deleted_at is null
    ${lock ? sql`for update of ea` : sql``}`;
  return rows[0] ?? null;
}

export const inTwoStageChain = (a: WaitingAccount) => Boolean(chainOf(a.after_data));

/** Owner rule 1-Jan-2027: a Branch Admin may accept the accounts of their own branch (Country and Super Admin as before). */
function branchAdminOfAccount(session: ErpSession, a: WaitingAccount): boolean {
  return (session.roles ?? []).includes("city_branch_admin") && Boolean(a.city_branch_id) && (session.cityBranchIds ?? []).includes(String(a.city_branch_id));
}

/** The stage a chain account waits for, when this login may decide it. */
function mayDecideStage(session: ErpSession, a: WaitingAccount): boolean {
  const chain = chainOf(a.after_data), stage = Number(chain?.approvalStage ?? 1), def = chain?.approvalChain?.find((x) => x.stage === stage);
  return Boolean(def) && a.request_status === "pending" && canDecideChainStage(session, def!.role, { country_id: a.country_id, requested_by: a.requested_by, operational_domain: a.operational_domain });
}

export function mayAcceptAccount(session: ErpSession, a: WaitingAccount): boolean {
  if (inTwoStageChain(a)) return a.status === "pending_approval" && rowInSessionDomain(session, a.operational_domain) && mayDecideStage(session, a);
  return a.status === "pending_approval" && rowInSessionDomain(session, a.operational_domain)
    && (canApprove(session, a.country_id, a.city_branch_id) || branchAdminOfAccount(session, a));
}

/** Accept: the account and its ledger become active. Reject: the account is archived and its ledger stays closed. One transaction. */
export async function decideAccount(sql: any, session: ErpSession, id: string, accept: boolean, note: string | null) {
  return await sql.begin(async (tx: any) => {
    const a = await readWaitingAccount(tx, id, true);
    if (!a) throw new ApiClientError("Account not found.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
    if (a.status !== "pending_approval") throw new ApiClientError("This account is not waiting to be accepted any more.", { status: 409, code: "ACCOUNT_NOT_WAITING" });
    if (!mayAcceptAccount(session, a)) throw new ApiClientError("You are not allowed to accept this account.", { status: 403, code: "FORBIDDEN" });
    const by = session.userId, decided = accept ? "approved" : "rejected";
    let chain = chainOf(a.after_data);
    while (accept && chain) {
      const stage = Number(chain.approvalStage ?? 1), { done, next } = advanceChain(chain, by, note);
      await tx`update public.approval_requests set after_data = ${tx.json(next)}, updated_at = now() where id = ${a.request_id}::uuid`;
      if (done) break;
      const label = chain.approvalChain?.find((x) => x.stage === stage)?.label ?? "approver";
      await tx`insert into public.approval_status_history (approval_request_id, from_status, to_status, actor_id, note) values (${a.request_id}::uuid, 'pending', 'pending', ${by}::uuid, ${`Stage ${stage} approved (${label}). Waiting for stage ${stage + 1}.${note ? ` ${note}` : ""}`})`;
      if (!session.isSuperAdmin) return { before: a, status: "pending_approval" };
      chain = next;
    }
    await tx`update public.enterprise_accounts set status = ${accept ? "active" : "archived"}, approved_by = ${accept ? by : null}::uuid, updated_at = now() where id = ${id}::uuid`;
    await tx`update public.ledgers set is_active = ${accept}, updated_at = now() where enterprise_account_id = ${id}::uuid and deleted_at is null`;
    if (a.request_id && a.request_status === "pending") {
      await tx`update public.approval_requests set status = ${decided}, approved_by = ${accept ? by : null}::uuid, rejected_by = ${accept ? null : by}::uuid, rejection_reason = ${accept ? null : note}, decided_at = now(), updated_at = now() where id = ${a.request_id}::uuid`;
      await tx`insert into public.approval_status_history (approval_request_id, from_status, to_status, actor_id, note) values (${a.request_id}::uuid, 'pending', ${decided}, ${by}::uuid, ${note})`;
    }
    await tx`insert into public.enterprise_account_history (enterprise_account_id, account_number, event_type, created_by, details)
      values (${id}::uuid, ${a.account_number}, ${accept ? "approved" : "approval_rejected"}, ${by}::uuid, ${tx.json({ approvalRequestId: a.request_id, approvalStatus: decided, decidedBy: by, note })})`;
    return { before: a, status: accept ? "active" : "archived" };
  });
}
