/**
 * Company Setup dashboard (owner brief 04-Dec-2026, pages 3–5): three top cards, the Branches & users table and the
 * Where-used matrix. Read-only, aggregated from the live tables; scoped to the caller:
 *   Super Admin — all countries · Country Admin — own countries · Branch Admin — own city branches only.
 */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";

export const USAGE_FORMS = ["purchase", "local_purchase", "accounts", "bank", "journal", "warehouse"] as const;
export type UsageForm = (typeof USAGE_FORMS)[number];

export type DashboardScope = { all: boolean; countryIds: string[]; cityBranchIds: string[] | null };

export function dashboardScope(session: ErpSession): DashboardScope {
  if (session.isSuperAdmin) return { all: true, countryIds: [], cityBranchIds: null };
  const countryLevel = (session.roles ?? []).some((r) => isCountryLevelRole(r));
  return { all: false, countryIds: session.countryIds ?? [], cityBranchIds: countryLevel ? null : session.cityBranchIds ?? [] };
}

export type CompanyDashboard = {
  branches: { countryId: string; countryName: string; items: { id: string; level: "main" | "city"; name: string; companyId: string | null; companyName: string | null; users: { name: string; role: string }[]; warehouses: number; status: string }[] }[];
  countries: { countryId: string; countryName: string; companies: number; branches: number; customers: number; warehouses: number; users: number }[];
  totals: { companies: number; branches: number; users: number; warehouses: number; working: number; notUsed: number; timesUsed: number; expiring30: number };
  formTotals: Record<UsageForm, number>;
  usage: { companyId: string; name: string; companyType: string | null; counts: Record<UsageForm, number>; total: number }[];
};

const zero = (): Record<UsageForm, number> => ({ purchase: 0, local_purchase: 0, accounts: 0, bank: 0, journal: 0, warehouse: 0 });

export async function getCompanyDashboard(session: ErpSession): Promise<CompanyDashboard | null> {
  const scope = dashboardScope(session);
  return withLocalPg(async (sql) => {
    const countryFilter = scope.all ? sql`true` : sql`c.country_id = any(${scope.countryIds}::uuid[])`;
    const companies = (await sql`
      select c.id, coalesce(c.legal_name, c.name) as name, c.company_type, c.country_id, c.license_expiry_date
      from public.companies c
      where c.deleted_at is null and (${countryFilter})
    `) as any[];

    const branchFilterMain = scope.all ? sql`true` : sql`cb.country_id = any(${scope.countryIds}::uuid[])`;
    const branchFilterCity = scope.all ? sql`true`
      : scope.cityBranchIds ? sql`cb.id = any(${scope.cityBranchIds}::uuid[])`
      : sql`cb.country_id = any(${scope.countryIds}::uuid[])`;
    const mains = scope.cityBranchIds ? [] : ((await sql`
      select cb.id, cb.name, cb.country_id, co.name as country_name, cb.company_id, coalesce(cm.legal_name, cm.name) as company_name, coalesce(cb.status, 'active') as status
      from public.country_branches cb join public.countries co on co.id = cb.country_id
      left join public.companies cm on cm.id = cb.company_id
      where cb.deleted_at is null and (${branchFilterMain})`) as any[]);
    const cities = (await sql`
      select cb.id, cb.name, cb.country_id, co.name as country_name, cb.company_id, coalesce(cm.legal_name, cm.name) as company_name, coalesce(cb.status, 'active') as status
      from public.city_branches cb join public.countries co on co.id = cb.country_id
      left join public.companies cm on cm.id = cb.company_id
      where cb.deleted_at is null and (${branchFilterCity})`) as any[];

    const branchIds = [...mains, ...cities].map((b) => b.id);
    const users = branchIds.length ? ((await sql`
      select coalesce(ura.city_branch_id, ura.country_branch_id) as branch_id, ura.role, coalesce(p.full_name, p.user_code, '—') as name
      from public.user_role_assignments ura left join public.profiles p on p.id = ura.user_id
      where ura.deleted_at is null and coalesce(ura.is_active, true)
        and coalesce(ura.city_branch_id, ura.country_branch_id) = any(${branchIds}::uuid[])`) as any[]) : [];
    const companyIds = companies.map((c) => c.id);
    const whByCompany = companyIds.length ? ((await sql`
      select company_id, count(*)::int as n from public.warehouses where deleted_at is null and company_id = any(${companyIds}::uuid[]) group by company_id`) as any[]) : [];
    const custByCountry = scope.all || scope.countryIds.length ? ((await sql`
      select country_id, count(*)::int as n from public.customers where deleted_at is null and (${scope.all ? sql`true` : sql`country_id = any(${scope.countryIds}::uuid[])`}) group by country_id`) as any[]) : [];

    const counts = async (q: any) => new Map<string, number>(((await q) as any[]).map((r) => [r.company_id, Number(r.n)]));
    const ids = companyIds.length ? companyIds : ["00000000-0000-0000-0000-000000000000"];
    const [purchase, localPurchase, accounts, bank, journal, warehouse] = await Promise.all([
      counts(sql`select supplier_company_id as company_id, count(*)::int n from public.purchase_orders where supplier_company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
      counts(sql`select company_id, count(*)::int n from public.local_purchases where company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
      counts(sql`select company_id, count(*)::int n from public.enterprise_accounts where company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
      counts(sql`select owner_company_id as company_id, count(*)::int n from public.banks where owner_company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
      counts(sql`select company_id, count(*)::int n from public.journal_entries where company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
      counts(sql`select company_id, count(*)::int n from public.warehouses where company_id = any(${ids}::uuid[]) and deleted_at is null group by 1`),
    ]);
    const maps: Record<UsageForm, Map<string, number>> = { purchase, local_purchase: localPurchase, accounts, bank, journal, warehouse };

    const usage = companies.map((c) => {
      const cnt = zero();
      for (const f of USAGE_FORMS) cnt[f] = maps[f].get(c.id) ?? 0;
      return { companyId: c.id, name: c.name, companyType: c.company_type ?? null, counts: cnt, total: USAGE_FORMS.reduce((s, f) => s + cnt[f], 0) };
    }).sort((a, b) => b.total - a.total);
    const formTotals = zero();
    for (const u of usage) for (const f of USAGE_FORMS) formTotals[f] += u.counts[f];

    const usersByBranch = new Map<string, { name: string; role: string }[]>();
    for (const u of users) usersByBranch.set(u.branch_id, [...(usersByBranch.get(u.branch_id) ?? []), { name: u.name, role: u.role }]);
    const whMap = new Map<string, number>(whByCompany.map((r) => [r.company_id, Number(r.n)]));
    const byCountry = new Map<string, CompanyDashboard["branches"][number]>();
    const push = (b: any, level: "main" | "city") => {
      const g: CompanyDashboard["branches"][number] = byCountry.get(b.country_id) ?? { countryId: b.country_id, countryName: b.country_name, items: [] };
      g.items.push({ id: b.id, level, name: b.name, companyId: b.company_id, companyName: b.company_name, users: usersByBranch.get(b.id) ?? [], warehouses: b.company_id ? whMap.get(b.company_id) ?? 0 : 0, status: b.status });
      byCountry.set(b.country_id, g);
    };
    mains.forEach((b) => push(b, "main"));
    cities.forEach((b) => push(b, "city"));
    const branches = [...byCountry.values()];

    const custMap = new Map<string, number>(custByCountry.map((r) => [r.country_id, Number(r.n)]));
    const countries = branches.map((g) => {
      const cos = companies.filter((c) => c.country_id === g.countryId);
      return {
        countryId: g.countryId, countryName: g.countryName, companies: cos.length, branches: g.items.length,
        customers: custMap.get(g.countryId) ?? 0,
        warehouses: cos.reduce((s, c) => s + (whMap.get(c.id) ?? 0), 0),
        users: g.items.reduce((s, b) => s + b.users.length, 0),
      };
    });

    const in30 = Date.now() + 30 * 86400000;
    const totals = {
      companies: companies.length,
      branches: branches.reduce((s, g) => s + g.items.length, 0),
      users: users.length,
      warehouses: [...whMap.values()].reduce((s, n) => s + n, 0),
      working: usage.filter((u) => u.total > 0).length,
      notUsed: usage.filter((u) => u.total === 0).length,
      timesUsed: usage.reduce((s, u) => s + u.total, 0),
      expiring30: companies.filter((c) => c.license_expiry_date && new Date(c.license_expiry_date).getTime() <= in30).length,
    };
    return { branches, countries, totals, formTotals, usage };
  });
}

/** One use of a company (owner brief p.10): no amounts, no entry numbers beyond the record's own name. */
export type CompanyUse = { date: string | null; form: UsageForm; partyType: string; partyName: string | null; userName: string | null; userRole: string | null; branch: string | null };

/**
 * Where a company is used — read-only, newest first, at most 500 rows. The caller has already passed
 * assertCompanyAccess (role scope) for this company.
 */
export async function getCompanyUses(companyId: string): Promise<CompanyUse[]> {
  const rows = await withLocalPg(async (sql) => (await sql`
    with u as (
      select created_at, 'purchase'::text form, 'supplier'::text party_type, entry_serial::text party_name, created_by, coalesce(city_branch_id, country_branch_id) branch_id
        from public.purchase_orders where supplier_company_id = ${companyId}::uuid and deleted_at is null
      union all select created_at, 'local_purchase', 'supplier', supplier_name, created_by, coalesce(city_branch_id, country_branch_id)
        from public.local_purchases where company_id = ${companyId}::uuid and deleted_at is null
      union all select created_at, 'accounts', 'account', name, created_by, coalesce(city_branch_id, country_branch_id)
        from public.enterprise_accounts where company_id = ${companyId}::uuid and deleted_at is null
      union all select created_at, 'bank', 'bank_account', bank_name, null::uuid, null::uuid
        from public.banks where owner_company_id = ${companyId}::uuid and deleted_at is null
      union all select created_at, 'journal', 'transfer', entry_no::text, null::uuid, branch_id
        from public.journal_entries where company_id = ${companyId}::uuid and deleted_at is null
      union all select created_at, 'warehouse', 'warehouse', warehouse_name, created_by, null::uuid
        from public.warehouses where company_id = ${companyId}::uuid and deleted_at is null
    )
    select u.created_at as date, u.form, u.party_type, u.party_name,
           coalesce(p.full_name, p.user_code) as user_name,
           (select ura.role from public.user_role_assignments ura where ura.user_id = u.created_by and ura.deleted_at is null order by ura.created_at limit 1) as user_role,
           coalesce(cb.name, mb.name) as branch
    from u
    left join public.profiles p on p.id = u.created_by
    left join public.city_branches cb on cb.id = u.branch_id
    left join public.country_branches mb on mb.id = u.branch_id
    order by u.created_at desc nulls last
    limit 500`) as any[]);
  return (rows ?? []).map((r) => ({
    date: r.date ? new Date(r.date).toISOString().slice(0, 10) : null, form: r.form, partyType: r.party_type, partyName: r.party_name ?? null,
    userName: r.user_name ?? null, userRole: r.user_role ?? null, branch: r.branch ?? null,
  }));
}
