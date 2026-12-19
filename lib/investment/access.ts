/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Investment accounts (issue #753) — the ONE server-side access rule of the application.
 *
 * Every decision is made by the database functions of migration 20261279 (the same ones RLS and the posting trigger use), so a
 * screen, an export and a direct API call always get the same answer. Reading, posting and administration are separate rights:
 *   - the account's own branch, or a branch granted under the account's visibility mode, may read it;
 *   - a posting grant (per branch, per direction) never shows the ledger;
 *   - users without history access see only the current business date of the entry's country.
 * Everything here fails closed: if the decision cannot be read, the request fails instead of showing the row.
 */
import type { ErpSession } from "@/lib/auth/session";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AccessSession = Pick<ErpSession, "isSuperAdmin" | "userId">;
export type InvestmentAccess = { canRead: boolean; canViewHistory: boolean; canManage: boolean };
export type InvestmentIdKind = "account" | "ledger" | "entry";

const NONE = "00000000-0000-0000-0000-000000000000";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actor = (session: AccessSession) => (UUID.test(session.userId ?? "") ? session.userId : NONE);

/** SQL: the account in `column` is not an Investment account, or this user may read it. */
export function sqlInvestmentAccountVisible(sql: any, session: AccessSession, column: string) {
  return session.isSuperAdmin ? sql`true` : sql`public.investment_account_visible(${actor(session)}::uuid, ${sql.unsafe(column)})`;
}

/** SQL: this user reads the Investment account in `column` (widens a domain or country filter for exactly that account). */
export function sqlInvestmentAccountReadable(sql: any, session: AccessSession, column: string) {
  return session.isSuperAdmin ? sql`false` : sql`public.investment_account_readable(${actor(session)}::uuid, ${sql.unsafe(column)})`;
}

/** SQL: the Roznamcha entry in `column` has no Investment line, or every one of them may be shown to this user now. */
export function sqlInvestmentEntryVisible(sql: any, session: AccessSession, column: string) {
  return session.isSuperAdmin ? sql`true` : sql`public.investment_entry_visible(${actor(session)}::uuid, ${sql.unsafe(column)})`;
}

/** The ids of this kind that must NOT be shown to the login. */
export async function hiddenInvestmentIds(session: AccessSession, kind: InvestmentIdKind, ids: Array<string | null | undefined>): Promise<Set<string>> {
  const list = [...new Set(ids.filter((v): v is string => Boolean(v) && UUID.test(v as string)))];
  if (session.isSuperAdmin || !list.length) return new Set();
  const viaPg = await withReadPg(async (sql) => sql`select id::text as id from public.investment_hidden_ids(${actor(session)}::uuid, ${kind}, ${list}::uuid[])`);
  let rows = viaPg as any[] | null;
  if (!rows) {
    const { data, error } = await (createSupabaseAdminClient() as any).rpc("investment_hidden_ids", { p_user: actor(session), p_kind: kind, p_ids: list });
    if (error) throw new Error(error.message);
    rows = data ?? [];
  }
  return new Set((rows ?? []).map((r: any) => String(typeof r === "string" ? r : r.id)));
}

/** Drops the rows whose account / ledger / entry must not be shown. `idOf` may return null (the row is kept). */
export async function filterInvestmentRows<T>(session: AccessSession, kind: InvestmentIdKind, rows: T[] | null | undefined, idOf: (row: T) => string | null | undefined): Promise<T[]> {
  const all = rows ?? [];
  if (session.isSuperAdmin || !all.length) return all;
  const hidden = await hiddenInvestmentIds(session, kind, all.map(idOf));
  return hidden.size ? all.filter((r) => !hidden.has(String(idOf(r) ?? ""))) : all;
}

export async function assertInvestmentVisible(session: AccessSession, kind: InvestmentIdKind, id: string | null | undefined) {
  if ((await hiddenInvestmentIds(session, kind, [id])).size) {
    throw new ErpPermissionError("This Investment account is outside your authorized ledger visibility.");
  }
}

/** null when the account is not an Investment account. */
export async function getInvestmentAccess(sql: any, session: AccessSession, accountId: string): Promise<InvestmentAccess | null> {
  const rows = await sql`
    select public.is_investment_account(${accountId}::uuid) as investment, x.can_read, x.can_view_history, x.can_manage
    from public.investment_account_access(${actor(session)}::uuid, ${accountId}::uuid) x`;
  if (!rows[0]?.investment) return null;
  if (session.isSuperAdmin) return { canRead: true, canViewHistory: true, canManage: true };
  return { canRead: Boolean(rows[0].can_read), canViewHistory: Boolean(rows[0].can_view_history), canManage: Boolean(rows[0].can_manage) };
}

export type InvestmentPostingLine = { accountId: string | null | undefined; currency: string; debit: number; credit: number };
/**
 * Posting check for one line. Returns false when the account is not an Investment account (the normal branch rules apply) and
 * true when the line is authorized. Throws otherwise. The database trigger repeats the branch + direction + currency check.
 */
export async function authorizeInvestmentPosting(
  sql: any, session: AccessSession | null | undefined, line: InvestmentPostingLine,
  source: { countryId: string | null; countryBranchId: string | null | undefined; cityBranchId: string | null | undefined }
): Promise<boolean> {
  if (!line.accountId) return false;
  const rows = await sql`select public.is_investment_account(ea.id) as investment, upper(ea.currency) as currency from public.enterprise_accounts ea where ea.id = ${line.accountId}::uuid`;
  if (!rows[0]?.investment) return false;
  if (!session) throw new ErpPermissionError("An Investment account can be posted only by a signed-in user.");
  if (String(line.currency ?? "").toUpperCase() !== rows[0].currency) {
    throw new Error(`This Investment account is kept in ${rows[0].currency}. Enter the amount in ${rows[0].currency}.`);
  }
  if (session.isSuperAdmin) return true;
  for (const direction of ["debit", "credit"] as const) {
    if (!(line[direction] > 0)) continue;
    const ok = await sql`select public.investment_can_post(${actor(session)}::uuid, ${line.accountId}::uuid, ${source.countryId ?? null}::uuid, ${source.countryBranchId ?? null}::uuid, ${source.cityBranchId ?? null}::uuid, ${direction}) as ok`;
    if (!ok[0]?.ok) throw new ErpPermissionError(`Your branch is not authorized to post a ${direction} to this Investment account.`);
  }
  return true;
}
