/**
 * Account → linked companies. ONE place for "which companies belong to this account", used by Sales Loading (bill
 * parties) and Purchase Loading (DR / CR company, Notify Party, Importer, Exporter). A company belongs to an account
 * through public.account_companies, as the account's own company (enterprise_accounts.company_id), or as one of the companies linked on
 * Account Setup (enterprise_accounts.linked_companies, which is where that screen saves them). Read only.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = any;

export type LinkedAccount = { id: string; no: string; name: string; branch: string; companyId: string | null };
export type CompanyLite = { id: string; name: string; country: string; city: string };

/** The account with this number / code (oldest first when two share it), or null. */
export async function accountByNumber(sql: Sql, no: string): Promise<LinkedAccount | null> {
  if (!no) return null;
  const [a] = await sql`
    select ea.id::text as id, coalesce(ea.account_number, ea.code, '') as no, ea.name, ea.company_id::text as company_id,
      coalesce(cb.name, mb.name, '') as branch
    from public.enterprise_accounts ea
    left join public.city_branches cb on cb.id = ea.city_branch_id
    left join public.country_branches mb on mb.id = ea.country_branch_id
    where (ea.account_number = ${no} or ea.code = ${no}) and ea.deleted_at is null
    order by ea.created_at limit 1`;
  return a ? { id: a.id, no, name: a.name, branch: a.branch, companyId: a.company_id } : null;
}

/** Companies linked to each account id (account_companies + own company + Account Setup links), de-duplicated. */
export async function accountCompanies(sql: Sql, accountIds: string[]): Promise<Record<string, CompanyLite[]>> {
  if (!accountIds.length) return {};
  const rows = await sql`
    select x.account_id::text as account_id, c.id::text as id, coalesce(c.legal_name, c.name) as name,
      coalesce(c.country_name, '') as country, coalesce(c.city_name, '') as city
    from (
      select ac.account_id, ac.company_id, ac.created_at from public.account_companies ac where ac.account_id = any(${accountIds}::uuid[])
      union
      select ea.id, ea.company_id, ea.created_at from public.enterprise_accounts ea where ea.id = any(${accountIds}::uuid[]) and ea.company_id is not null
      union
      select k.id, k.company_id::uuid, k.created_at from (
        select ea.id, ea.created_at, coalesce(nullif(l.item->>'id', ''), l.item->>'companyId') as company_id
        from public.enterprise_accounts ea
        cross join lateral jsonb_array_elements(case when jsonb_typeof(ea.linked_companies) = 'array' then ea.linked_companies else '[]'::jsonb end) as l(item)
        where ea.id = any(${accountIds}::uuid[])
      ) k where k.company_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) x join public.companies c on c.id = x.company_id and c.deleted_at is null
    order by x.created_at nulls last, name`;
  const out: Record<string, CompanyLite[]> = {};
  for (const r of rows) {
    const list = (out[r.account_id] ??= []);
    if (!list.some((c) => c.id === r.id)) list.push({ id: r.id, name: r.name, country: r.country, city: r.city });
  }
  return out;
}

/** True when the company is one of the account's linked companies. */
export function companyBelongs(companies: Record<string, CompanyLite[]>, accountId: string | null | undefined, companyId: string) {
  return Boolean(accountId && (companies[accountId] ?? []).some((c) => c.id === companyId));
}
