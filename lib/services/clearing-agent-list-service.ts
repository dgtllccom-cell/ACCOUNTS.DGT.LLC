import { withReadPg } from "@/lib/db/local-postgres";

export type AgentPlace = { country_name: string | null; branch_name: string | null; created_by_name: string | null };
/** Country of every agent, and who entered it in which branch. The list still opens when these cannot be read. */
export async function agentPlaces(ids: string[]): Promise<Map<string, AgentPlace>> {
  if (!ids.length) return new Map();
  try {
    const rows = await withReadPg(async (sql) => sql`
      select a.id, c.name as country_name, p.full_name as created_by_name, r.branch_name
      from public.clearing_agents a
      left join public.countries c on c.id = a.head_office_country_id
      left join public.profiles p on p.id = a.created_by
      left join lateral (
        select coalesce(cb.name, mb.name) as branch_name from public.user_role_assignments u
        left join public.city_branches cb on cb.id = u.city_branch_id left join public.country_branches mb on mb.id = u.country_branch_id
        where u.user_id = a.created_by and u.deleted_at is null and coalesce(cb.name, mb.name) is not null
        order by u.is_active desc, u.created_at limit 1) r on true
      where a.id = any(${ids}::uuid[])`);
    return new Map((rows as unknown as Array<AgentPlace & { id: string }>).map((r) => [String(r.id), { country_name: r.country_name, branch_name: r.branch_name, created_by_name: r.created_by_name }]));
  } catch (e) { console.warn("Agent list: countries and branches could not be read.", e); return new Map(); }
}
