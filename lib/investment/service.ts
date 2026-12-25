/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ErpSession } from "@/lib/auth/session";
import { ApiClientError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { hasRolePermission, ErpPermissionError } from "@/lib/permissions/middleware";
import { getInvestmentAccess, sqlInvestmentEntryVisible, type InvestmentAccess } from "@/lib/investment/access";

export type InvestmentVisibility = "own_branch" | "selected_branches" | "all_authorized";
export type InvestmentGrantInput = { countryId: string; cityBranchId: string | null; canRead: boolean; canPostDebit: boolean; canPostCredit: boolean; canViewHistory: boolean };

export async function investmentDb<T>(fn: (sql: any) => Promise<T>): Promise<T> {
  const out = await withLocalPg(async (sql) => ({ value: await fn(sql) }));
  if (!out) throw new ApiClientError("Investment accounts need the direct database connection.", { status: 503, code: "DATABASE_UNAVAILABLE" });
  return out.value;
}

const mayPost = (session: ErpSession) => session.isSuperAdmin || hasRolePermission(session, "roznamcha", "post");

/** Branches of this login that may post to the account, with the allowed directions. */
async function postingBranches(sql: any, session: ErpSession, accountId: string) {
  if (!mayPost(session)) return [];
  return await sql`
    select b.* from (
      select cb.id, cb.code, cb.name, cb.country_id, cb.country_branch_id, coalesce(cb.operational_domain, 'business') as domain,
             ${session.isSuperAdmin} or public.investment_can_post(${session.userId}::uuid, ${accountId}::uuid, cb.country_id, cb.country_branch_id, cb.id, 'debit') as debit,
             ${session.isSuperAdmin} or public.investment_can_post(${session.userId}::uuid, ${accountId}::uuid, cb.country_id, cb.country_branch_id, cb.id, 'credit') as credit
      from public.city_branches cb
      where cb.deleted_at is null and cb.status::text not in ('inactive', 'closed')
        and (${session.isSuperAdmin} or cb.id = any(${session.cityBranchIds ?? []}::uuid[]))
    ) b where b.debit or b.credit order by b.code`;
}

const accountColumns = (sql: any) => sql`
  ea.id, ea.code, ea.account_number, ea.name, ea.currency, ea.status::text as status, ea.operational_domain, ea.country_id, ea.city_branch_id, ea.investment_level,
  co.name as country_name, coalesce(cb.name, mb.name) as branch_name, coalesce(cb.code, mb.code) as branch_code, ea.full_address`;

export async function listInvestmentAccounts(session: ErpSession) {
  return investmentDb(async (sql) => {
    const rows = await sql`
      select ${accountColumns(sql)}, ea.current_balance,
             ${session.isSuperAdmin} or x.can_read as can_read, ${session.isSuperAdmin} or x.can_view_history as can_view_history, ${session.isSuperAdmin} or x.can_manage as can_manage
      from public.enterprise_accounts ea
      cross join lateral public.investment_account_access(${session.userId}::uuid, ea.id) x
      left join public.countries co on co.id = ea.country_id
      left join public.city_branches cb on cb.id = ea.city_branch_id
      left join public.country_branches mb on mb.id = ea.country_branch_id
      where ea.deleted_at is null and public.is_investment_account(ea.id)
      order by ea.code`;
    const out: any[] = [];
    for (const row of rows as any[]) {
      const rollup = row.investment_level === "country" || row.investment_level === "global";
      // Country / Global accounts take no direct entries: nobody posts to them and their balance is the sum of the branches below.
      const branches = row.status === "active" && !rollup ? await postingBranches(sql, session, row.id) : [];
      if (!row.can_read && !branches.length) continue;
      let balance = Number(row.current_balance ?? 0);
      if (rollup && row.can_read) {
        const [sum] = row.investment_level === "global"
          ? await sql`select coalesce(sum(usd_credit - usd_debit), 0) as net from public.investment_rollup_entries`
          : await sql`select coalesce(sum(credit - debit), 0) as net from public.investment_rollup_entries where country_account_id = ${row.id}::uuid`;
        balance = Number(sum?.net ?? 0);
      }
      // a posting right never discloses the balance
      out.push({ ...row, current_balance: row.can_read ? balance : null, posting_branches: branches });
    }
    return out;
  });
}

async function requireAccess(sql: any, session: ErpSession, id: string): Promise<InvestmentAccess> {
  const access = await getInvestmentAccess(sql, session, id);
  if (!access) throw new ApiClientError("Investment account not found.", { status: 404, code: "NOT_FOUND" });
  return access;
}

export async function getInvestmentSettings(session: ErpSession, id: string) {
  return investmentDb(async (sql) => {
    if (!(await requireAccess(sql, session, id)).canManage) throw new ErpPermissionError("Only an administrator of this account can open its permissions.");
    const [account] = await sql`select country_id, city_branch_id from public.enterprise_accounts where id = ${id}::uuid`;
    const [setting] = await sql`select ledger_visibility from public.investment_account_settings where enterprise_account_id = ${id}::uuid`;
    const grants = await sql`
      select g.country_id, g.city_branch_id, g.can_read, g.can_post_debit, g.can_post_credit, g.can_view_history
      from public.investment_account_grants g where g.enterprise_account_id = ${id}::uuid and g.revoked_at is null
        and (${session.isSuperAdmin} or g.country_id = ${account.country_id}::uuid)`;
    const branches = await sql`
      select cb.id, cb.code, cb.name, cb.country_id, co.name as country_name, coalesce(cb.operational_domain, 'business') as domain
      from public.city_branches cb join public.countries co on co.id = cb.country_id and co.deleted_at is null
      where cb.deleted_at is null and cb.status::text not in ('inactive', 'closed') and cb.id is distinct from ${account.city_branch_id}::uuid
        and (${session.isSuperAdmin} or cb.country_id = ${account.country_id}::uuid)
      order by co.name, cb.code`;
    return { visibility: (setting?.ledger_visibility ?? "own_branch") as InvestmentVisibility, grants, branches };
  });
}

/** Saves mode + grants together. A changed or removed grant is revoked (kept for history) and a new row is written. */
export async function saveInvestmentSettings(session: ErpSession, id: string, visibility: InvestmentVisibility, wanted: InvestmentGrantInput[]) {
  return investmentDb((sql) => sql.begin(async (tx: any) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"investment_access:" + id}))`;
    if (!(await requireAccess(tx, session, id)).canManage) throw new ErpPermissionError("Only an administrator of this account can change its permissions.");
    const [account] = await tx`select country_id from public.enterprise_accounts where id = ${id}::uuid`;
    const key = (c: string, b: string | null) => `${c}|${b ?? ""}`;
    const next = new Map<string, InvestmentGrantInput>();
    for (const g of wanted) {
      if (!(g.canRead || g.canPostDebit || g.canPostCredit)) continue;
      if (!session.isSuperAdmin && g.countryId !== account.country_id) throw new ErpPermissionError("Only the Global Super Admin can authorize a branch of another country.");
      if (g.cityBranchId) {
        const ok = await tx`select 1 from public.city_branches where id = ${g.cityBranchId}::uuid and country_id = ${g.countryId}::uuid and deleted_at is null`;
        if (!ok.length) throw new ApiClientError("The branch does not belong to the selected country.", { status: 422, code: "BRANCH_COUNTRY" });
      }
      next.set(key(g.countryId, g.cityBranchId), g);
    }
    await tx`
      insert into public.investment_account_settings (enterprise_account_id, ledger_visibility, updated_by) values (${id}::uuid, ${visibility}, ${session.userId}::uuid)
      on conflict (enterprise_account_id) do update set ledger_visibility = excluded.ledger_visibility, updated_by = excluded.updated_by, updated_at = now()
      where public.investment_account_settings.ledger_visibility is distinct from excluded.ledger_visibility`;
    const current = await tx`select * from public.investment_account_grants where enterprise_account_id = ${id}::uuid and revoked_at is null for update`;
    for (const row of current as any[]) {
      // a Country Admin never touches a cross-country grant made by the Super Admin
      if (!session.isSuperAdmin && row.country_id !== account.country_id) continue;
      const k = key(row.country_id, row.city_branch_id);
      const g = next.get(k);
      if (g && g.canRead === row.can_read && g.canPostDebit === row.can_post_debit && g.canPostCredit === row.can_post_credit && g.canViewHistory === row.can_view_history) { next.delete(k); continue; }
      await tx`update public.investment_account_grants set revoked_at = now(), revoked_by = ${session.userId}::uuid where id = ${row.id}::uuid`;
    }
    for (const g of next.values()) {
      await tx`
        insert into public.investment_account_grants (enterprise_account_id, country_id, city_branch_id, can_read, can_post_debit, can_post_credit, can_view_history, granted_by)
        values (${id}::uuid, ${g.countryId}::uuid, ${g.cityBranchId}, ${g.canRead}, ${g.canPostDebit}, ${g.canPostCredit}, ${g.canViewHistory}, ${session.userId}::uuid)`;
    }
    return { saved: true };
  }));
}

export async function getInvestmentJournal(session: ErpSession, id: string, from: string | null, to: string | null) {
  return investmentDb(async (sql) => {
    const access = await requireAccess(sql, session, id);
    // Without read access the list holds only what this user posted today; nobody without history access gets past dates.
    const history = access.canViewHistory;
    const [acct] = await sql`select investment_level from public.enterprise_accounts where id = ${id}::uuid`;
    if (access.canRead && (acct?.investment_level === "country" || acct?.investment_level === "global")) {
      // Roll-up account: every branch entry below it, with the day's dollar rate and the dollar amount.
      const rolled = await sql`
        select e.line_id::text as id, e.entry_date::text as entry_date, e.voucher_no, e.narration as description, e.debit, e.credit, e.currency,
               'business' as domain, e.country_name, e.branch_name, e.branch_code, null::text as user_name, e.usd_rate, e.usd_debit, e.usd_credit
        from public.investment_rollup_entries e
        where ${acct.investment_level === "global" ? sql`true` : sql`e.country_account_id = ${id}::uuid`}
          and (${from ? sql`e.entry_date >= ${from}::date` : sql`true`}) and (${to ? sql`e.entry_date <= ${to}::date` : sql`true`})
        order by e.entry_date desc, e.line_id limit 1000`;
      return { mode: "history" as const, entries: (rolled as any[]).map((r) => ({ ...r, debit: Number(r.debit ?? 0), credit: Number(r.credit ?? 0), usd_rate: r.usd_rate == null ? null : Number(r.usd_rate), usd_debit: Number(r.usd_debit ?? 0), usd_credit: Number(r.usd_credit ?? 0) })) };
    }
    const rows = await sql`
      select re.id::text as id, re.entry_date::text as entry_date, re.created_at, re.voucher_no, coalesce(nullif(rl.description, ''), re.narration) as description,
             rl.debit, rl.credit, rl.currency, coalesce(re.operational_domain, 'business') as domain, co.name as country_name,
             coalesce(cb.name, mb.name) as branch_name, coalesce(cb.code, mb.code) as branch_code, p.full_name as user_name
      from public.roznamcha_lines rl
      join public.roznamcha_entries re on re.id = rl.roznamcha_entry_id and re.deleted_at is null
      left join public.countries co on co.id = re.country_id
      left join public.city_branches cb on cb.id = re.city_branch_id
      left join public.country_branches mb on mb.id = re.country_branch_id
      left join public.profiles p on p.id = re.created_by
      where rl.enterprise_account_id = ${id}::uuid and coalesce(re.status::text, 'posted') <> 'cancelled'
        and ${sqlInvestmentEntryVisible(sql, session, "re.id")}
        and (${history && from ? sql`re.entry_date >= ${from}::date` : history ? sql`true` : sql`re.entry_date = public.investment_business_date(re.country_id)`})
        and (${history && to ? sql`re.entry_date <= ${to}::date` : sql`true`})
      order by re.entry_date desc, re.created_at desc limit 500`;
    return { mode: history ? "history" : "today", entries: (rows as any[]).map((r) => ({ ...r, debit: Number(r.debit ?? 0), credit: Number(r.credit ?? 0) })) };
  });
}
