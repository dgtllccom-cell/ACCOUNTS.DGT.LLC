/**
 * Ledger access requests (owner rule 1-Jan-2027).
 *
 * A login sees its own branch's / country's accounts whole; on any other account only the entries its own branch / country
 * made. To see another account whole it asks for it, in ONE form for the business and the shipping/clearing side:
 *   • a branch-level login asking about an account of its own country → the Country Admin decides;
 *   • anything else (a country-level login, or an account of another country) → the Super Admin decides.
 * The approver sets the last day; until then the account is shown whole to that login, afterwards the limit comes back by itself.
 *
 * No new table: a request is a row of the Transfer & Handover Center (inter_country_transfers, transfer_type 'other',
 * source_table 'ledgers', metadata.kind 'ledger_access'), so it shows in that inbox with its sender / receiver scope.
 */
import { ApiClientError } from "@/lib/api/response";
import type { ErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { createHandoverTransfer } from "@/lib/services/inter-country-transfer-service";

export const LEDGER_ACCESS_KIND = "ledger_access";
export type LedgerAccessApprover = "country" | "super";

type AccountScope = { ledgerId: string; accountId: string | null; code: string; name: string; countryId: string | null; countryBranchId: string | null; cityBranchId: string | null };

/** Who decides a request of this login about this account. */
const COUNTRY_ROLES = ["country_admin", "business_super_admin"];
const isCountryLevel = (roles: readonly string[] | null | undefined) => (roles ?? []).some((r) => COUNTRY_ROLES.includes(String(r)));

export function ledgerAccessApprover(session: Pick<ErpSession, "roles" | "countryIds">, account: Pick<AccountScope, "countryId">): LedgerAccessApprover {
  const branchLevel = !isCountryLevel(session.roles as string[]);
  const sameCountry = Boolean(account.countryId && (session.countryIds ?? []).includes(account.countryId));
  return branchLevel && sameCountry ? "country" : "super";
}

/** May this login decide this request? Country requests: a Country Admin of that country (or the Super Admin); Super requests: the Super Admin only. */
export function mayDecideLedgerAccess(session: Pick<ErpSession, "isSuperAdmin" | "roles" | "countryIds">, approver: LedgerAccessApprover, countryId: string | null): boolean {
  if (session.isSuperAdmin) return true;
  if (approver !== "country" || !countryId) return false;
  return isCountryLevel(session.roles as string[]) && (session.countryIds ?? []).includes(countryId);
}

async function readAccountScope(ledgerId: string): Promise<AccountScope | null> {
  const rows = await withLocalPg((sql: any) => sql`
    select l.id as ledger_id, ea.id as account_id, coalesce(ea.code, l.code) as code, coalesce(ea.name, l.name) as name,
           coalesce(ea.country_id, l.country_id) as country_id, coalesce(ea.country_branch_id, l.country_branch_id) as country_branch_id,
           coalesce(ea.city_branch_id, l.city_branch_id) as city_branch_id
    from public.ledgers l
    left join public.enterprise_accounts ea on ea.id = l.enterprise_account_id and ea.deleted_at is null
    where l.id = ${ledgerId}::uuid and l.deleted_at is null
    limit 1`);
  const r = (rows as any[] | null)?.[0];
  return r ? { ledgerId: r.ledger_id, accountId: r.account_id, code: r.code, name: r.name, countryId: r.country_id, countryBranchId: r.country_branch_id, cityBranchId: r.city_branch_id } : null;
}

/** The ledgers this login may currently see whole through an approved request (approved and not past its last day). */
export async function grantedLedgerIds(userId: string, ledgerIds: string[]): Promise<Set<string>> {
  if (!userId || !ledgerIds.length) return new Set();
  const rows = await withLocalPg((sql: any) => sql`
    select distinct t.source_id::text as ledger_id
    from public.inter_country_transfers t
    where t.deleted_at is null and t.transfer_type = 'other' and t.source_table = 'ledgers'
      and t.metadata->>'kind' = ${LEDGER_ACCESS_KIND} and t.status = 'accepted'
      and coalesce(t.sender_user_id, t.created_by) = ${userId}::uuid
      and t.source_id = any(${ledgerIds}::uuid[])
      and (t.metadata->>'validUntil') is not null and current_date <= (t.metadata->>'validUntil')::date`);
  return new Set(((rows as any[] | null) ?? []).map((r) => String(r.ledger_id)));
}

async function firstSuperAdminId(): Promise<string | null> {
  const rows = await withLocalPg((sql: any) => sql`
    select ura.user_id from public.user_role_assignments ura
    where ura.role::text = 'super_admin' and ura.is_active = true and ura.deleted_at is null
    order by ura.created_at asc limit 1`);
  return ((rows as any[] | null)?.[0]?.user_id as string) ?? null;
}

/** Ask to see a ledger whole. One open request per login and ledger. */
export async function requestLedgerAccess(session: ErpSession, ledgerId: string, reason: string) {
  if (session.isSuperAdmin) throw new ApiClientError("The Super Admin already sees every ledger.", { status: 400, code: "NOT_NEEDED" });
  const account = await readAccountScope(ledgerId);
  if (!account) throw new ApiClientError("Ledger not found.", { status: 404, code: "LEDGER_NOT_FOUND" });
  const open = await withLocalPg((sql: any) => sql`
    select id from public.inter_country_transfers
    where deleted_at is null and transfer_type = 'other' and source_table = 'ledgers' and source_id = ${ledgerId}::uuid
      and metadata->>'kind' = ${LEDGER_ACCESS_KIND} and status = 'pending' and coalesce(sender_user_id, created_by) = ${session.userId}::uuid
    limit 1`);
  if ((open as any[] | null)?.length) throw new ApiClientError("A request for this ledger is already waiting.", { status: 409, code: "ALREADY_REQUESTED" });

  const approver = ledgerAccessApprover(session, account);
  const ownCountry = (session.countryIds ?? [])[0] ?? account.countryId;
  if (!ownCountry) throw new ApiClientError("Your login has no country.", { status: 400, code: "NO_COUNTRY" });
  const receiverUserId = approver === "super" ? await firstSuperAdminId() : null;
  return await createHandoverTransfer({
    session,
    transferType: "other",
    sourceTable: "ledgers",
    sourceId: ledgerId,
    sourceCountryId: ownCountry,
    sourceCountryBranchId: (session.countryBranchIds ?? [])[0] ?? null,
    sourceCityBranchId: (session.cityBranchIds ?? [])[0] ?? null,
    // country requests go to the Country Admin of the requester's country (country level, no branch); super requests to the Super Admin
    destCountryId: approver === "country" ? (account.countryId as string) : ownCountry,
    destCountryBranchId: null,
    destCityBranchId: null,
    receiverUserId,
    narration: `Ledger access: ${account.code} · ${account.name}`,
    remarks: reason || null,
    metadata: {
      kind: LEDGER_ACCESS_KIND, approver, ledgerId, accountId: account.accountId, accountCode: account.code, accountName: account.name,
      accountCountryId: account.countryId, accountCityBranchId: account.cityBranchId,
      requestedTask: `Ledger access · ${account.code}`, targetUrl: `/dashboard/ledger/detailed?account=${encodeURIComponent(account.code)}`,
    },
  });
}

/** Before the Transfer Center accepts a ledger-access row: the approver's right and the last day, then the day is saved on it. */
export async function checkAndStampLedgerAccess(session: ErpSession, row: { id: string; metadata?: any }, validUntil: string | null | undefined) {
  const m = row.metadata ?? {};
  if (m.kind !== LEDGER_ACCESS_KIND) return;
  if (!mayDecideLedgerAccess(session, m.approver === "country" ? "country" : "super", m.accountCountryId ?? null)) {
    throw new ApiClientError(m.approver === "country" ? "Only the Country Admin or the Super Admin can approve this ledger request." : "Only the Super Admin can approve this ledger request.", { status: 403, code: "FORBIDDEN" });
  }
  const day = String(validUntil ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ApiClientError("Choose the last day this ledger may be seen.", { status: 400, code: "VALID_UNTIL_REQUIRED" });
  if (day < new Date().toISOString().slice(0, 10)) throw new ApiClientError("The last day cannot be in the past.", { status: 400, code: "VALID_UNTIL_PAST" });
  await withLocalPg((sql: any) => sql`
    update public.inter_country_transfers
    set metadata = coalesce(metadata, '{}'::jsonb) || ${JSON.stringify({ validFrom: new Date().toISOString().slice(0, 10), validUntil: day, approvedBy: session.userId })}::jsonb, updated_at = now()
    where id = ${row.id}::uuid and status = 'pending'`);
}

/** A Country Admin may not reject a Super-level request either (same rule as approving). */
export function checkLedgerAccessDecider(session: ErpSession, row: { metadata?: any }) {
  const m = row.metadata ?? {};
  if (m.kind !== LEDGER_ACCESS_KIND) return;
  if (!mayDecideLedgerAccess(session, m.approver === "country" ? "country" : "super", m.accountCountryId ?? null)) {
    throw new ApiClientError("You cannot decide this ledger request.", { status: 403, code: "FORBIDDEN" });
  }
}
