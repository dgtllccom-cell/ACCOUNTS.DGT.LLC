/**
 * Company profile detail views (owner brief pp.11–13): Branches popup, User view, Owner 4-step view.
 * Read-only. The caller passes assertCompanyAccess for the company first; the owner and the user are only returned when they
 * belong to that company. Secrets (passwords) are never selected.
 */
import { withReadPg } from "@/lib/db/local-postgres";
import { ApiClientError } from "@/lib/api/response";

/** withReadPg returns null when no database is configured; a detail view then fails loudly instead of showing nothing. */
async function must<T>(fn: Parameters<typeof withReadPg<T>>[0]): Promise<T> {
  const r = await withReadPg(fn);
  if (r === null || r === undefined) throw new ApiClientError("Database is not available.", { status: 503, code: "DB_UNAVAILABLE" });
  return r as T;
}

export type BranchCard = { id: string; level: "main" | "city"; name: string; city: string | null; country: string | null; address: string | null; phone: string | null; companyName: string | null; users: { id: string; name: string; role: string }[]; warehouses: number };
export type CompanyBranchesView = { country: { name: string; branches: number; mainBranches: number; cityBranches: number; users: number; warehouses: number; companies: number; customerCompanies: number } | null; branches: BranchCard[] };

export async function getCompanyBranchesView(companyId: string): Promise<CompanyBranchesView> {
  return must(async (sql) => {
    const [co] = (await sql`select c.id, coalesce(c.legal_name, c.name) as name, c.country_id, co.name as country_name from public.companies c left join public.countries co on co.id = c.country_id where c.id = ${companyId}::uuid and c.deleted_at is null`) as any[];
    if (!co) throw new ApiClientError("Company not found.", { status: 404, code: "NOT_FOUND" });
    const mains = (await sql`select b.id, b.name, b.address, b.phone, ci.name as city from public.country_branches b left join public.cities ci on ci.id = b.city_id where b.company_id = ${companyId}::uuid and b.deleted_at is null order by b.name`) as any[];
    const cities = (await sql`select b.id, b.name, b.address, b.phone, coalesce(ci.name, b.city_name) as city from public.city_branches b left join public.cities ci on ci.id = b.city_id where b.company_id = ${companyId}::uuid and b.deleted_at is null order by b.name`) as any[];
    const ids = [...mains, ...cities].map((b) => b.id);
    const users = ids.length ? ((await sql`
      select coalesce(ura.city_branch_id, ura.country_branch_id) as branch_id, ura.user_id as id, ura.role, coalesce(p.full_name, p.user_code, '—') as name
      from public.user_role_assignments ura left join public.profiles p on p.id = ura.user_id
      where ura.deleted_at is null and coalesce(ura.is_active, true) and coalesce(ura.city_branch_id, ura.country_branch_id) = any(${ids}::uuid[])`) as any[]) : [];
    const [wh] = (await sql`select count(*)::int as n from public.warehouses where company_id = ${companyId}::uuid and deleted_at is null`) as any[];
    const [cc] = co.country_id ? ((await sql`select count(*)::int as companies, count(*) filter (where company_type = 'customer')::int as customer_companies from public.companies where country_id = ${co.country_id}::uuid and deleted_at is null`) as any[]) : [{ companies: 0, customer_companies: 0 }];
    const byBranch = new Map<string, { id: string; name: string; role: string }[]>();
    for (const u of users) byBranch.set(u.branch_id, [...(byBranch.get(u.branch_id) ?? []), { id: u.id, name: u.name, role: u.role }]);
    const card = (b: any, level: "main" | "city"): BranchCard => ({ id: b.id, level, name: b.name, city: b.city ?? null, country: co.country_name ?? null, address: b.address ?? null, phone: b.phone ?? null, companyName: co.name, users: byBranch.get(b.id) ?? [], warehouses: wh?.n ?? 0 });
    const branches = [...mains.map((b) => card(b, "main")), ...cities.map((b) => card(b, "city"))];
    return {
      country: co.country_name ? { name: co.country_name, branches: branches.length, mainBranches: mains.length, cityBranches: cities.length, users: users.length, warehouses: wh?.n ?? 0, companies: cc?.companies ?? 0, customerCompanies: cc?.customer_companies ?? 0 } : null,
      branches,
    };
  });
}

export type UserView = {
  id: string; userCode: string | null; name: string; role: string | null; active: boolean; since: string | null;
  branch: string | null; branchLevel: "main" | "city" | null; country: string | null; city: string | null; phone: string | null;
  used: { date: string | null; company: string; form: string; partyName: string | null }[];
};

export async function getUserView(companyId: string, userId: string): Promise<UserView> {
  return must(async (sql) => {
    // the user must hold a role in a branch that belongs to this company
    const [r] = (await sql`
      select ura.user_id, ura.role, coalesce(ura.is_active, true) as active, ura.city_branch_id, ura.country_branch_id,
             p.full_name, p.user_code, p.created_at as since,
             cb.name as city_branch, cb.phone as city_phone, ci.name as city_name, mb.name as main_branch, mb.phone as main_phone, co.name as country
      from public.user_role_assignments ura
      left join public.profiles p on p.id = ura.user_id
      left join public.city_branches cb on cb.id = ura.city_branch_id
      left join public.country_branches mb on mb.id = coalesce(ura.country_branch_id, cb.country_branch_id)
      left join public.cities ci on ci.id = cb.city_id
      left join public.countries co on co.id = coalesce(cb.country_id, mb.country_id)
      where ura.user_id = ${userId}::uuid and ura.deleted_at is null
        and (cb.company_id = ${companyId}::uuid or mb.company_id = ${companyId}::uuid)
      order by ura.created_at limit 1`) as any[];
    if (!r) throw new ApiClientError("User not found for this company.", { status: 404, code: "NOT_FOUND" });
    const used = (await sql`
      with u as (
        select created_at, 'purchase'::text form, entry_serial::text party, supplier_company_id cid, created_by from public.purchase_orders where created_by = ${userId}::uuid and deleted_at is null
        union all select created_at, 'local_purchase', supplier_name, company_id, created_by from public.local_purchases where created_by = ${userId}::uuid and deleted_at is null
        union all select created_at, 'accounts', name, company_id, created_by from public.enterprise_accounts where created_by = ${userId}::uuid and deleted_at is null
        union all select created_at, 'warehouse', warehouse_name, company_id, created_by from public.warehouses where created_by = ${userId}::uuid and deleted_at is null
      )
      select u.created_at as date, u.form, u.party, coalesce(c.legal_name, c.name) as company
      from u join public.companies c on c.id = u.cid where u.cid = ${companyId}::uuid
      order by u.created_at desc nulls last limit 100`) as any[];
    return {
      id: r.user_id, userCode: r.user_code ?? null, name: r.full_name ?? r.user_code ?? "—", role: r.role ?? null, active: !!r.active,
      since: r.since ? new Date(r.since).toISOString().slice(0, 10) : null,
      branch: r.city_branch ?? r.main_branch ?? null, branchLevel: r.city_branch ? "city" : r.main_branch ? "main" : null,
      country: r.country ?? null, city: r.city_name ?? null, phone: r.city_phone ?? r.main_phone ?? null,
      used: used.map((x) => ({ date: x.date ? new Date(x.date).toISOString().slice(0, 10) : null, company: x.company, form: x.form, partyName: x.party ?? null })),
    };
  });
}

export type OwnerView = {
  id: string; code: string | null; name: string; firstName: string | null; lastName: string | null; fatherName: string | null; gender: string | null; active: boolean; hasPhoto: boolean; remarks: string | null;
  country: string | null; state: string | null; district: string | null; city: string | null; postalCode: string | null; address: string | null;
  contacts: { type: string; value: string }[]; created: string | null; updated: string | null; companies: { id: string; name: string }[];
  /** Identity documents are not held on the customer record in this ERP version, so none are listed. */
  identityDocuments: never[];
};

export async function getOwnerView(companyId: string): Promise<OwnerView> {
  return must(async (sql) => {
    const [c] = (await sql`select owner_person_id from public.companies where id = ${companyId}::uuid and deleted_at is null`) as any[];
    if (!c?.owner_person_id) throw new ApiClientError("This company has no linked owner.", { status: 404, code: "NOT_FOUND" });
    const [o] = (await sql`
      select cu.*, co.name as country_name, sp.name as state_name, d.name as district_name, ci.name as city_name, coalesce(d.postal_code, ci.zip_code) as postal
      from public.customers cu
      left join public.countries co on co.id = coalesce(cu.address_country_id, cu.country_id)
      left join public.states_provinces sp on sp.id = cu.state_province_id
      left join public.districts d on d.id = cu.district_id
      left join public.cities ci on ci.id = cu.city_id
      where cu.id = ${c.owner_person_id}::uuid and cu.deleted_at is null`) as any[];
    if (!o) throw new ApiClientError("Owner not found.", { status: 404, code: "NOT_FOUND" });
    const contacts = (await sql`select contact_type, contact_value from public.customer_contacts where customer_id = ${o.id}::uuid and deleted_at is null order by is_primary desc, created_at`) as any[];
    const owned = (await sql`select id, coalesce(legal_name, name) as name from public.companies where owner_person_id = ${o.id}::uuid and deleted_at is null order by 2`) as any[];
    const list = contacts.map((x) => ({ type: String(x.contact_type), value: String(x.contact_value) }));
    if (!list.length) {
      if (o.mobile) list.push({ type: "mobile", value: o.mobile });
      if (o.whatsapp) list.push({ type: "whatsapp", value: o.whatsapp });
      if (o.email) list.push({ type: "email", value: o.email });
    }
    return {
      id: o.id, code: o.person_code ?? null, name: o.customer_name, firstName: o.first_name ?? null, lastName: o.last_name ?? null, fatherName: o.father_name ?? null, gender: o.gender ?? null,
      active: o.is_active !== false, hasPhoto: !!o.photo_url, remarks: o.notes ?? null,
      country: o.country_name ?? null, state: o.state_name ?? null, district: o.district_name ?? null, city: o.city_name ?? null, postalCode: o.postal ?? null, address: o.address ?? null,
      contacts: list, created: o.created_at ? new Date(o.created_at).toISOString().slice(0, 10) : null, updated: o.updated_at ? new Date(o.updated_at).toISOString().slice(0, 10) : null,
      companies: owned.map((x) => ({ id: x.id, name: x.name })), identityDocuments: [],
    };
  });
}
