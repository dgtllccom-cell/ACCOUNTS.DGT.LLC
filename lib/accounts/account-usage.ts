import { withLocalPg } from "@/lib/db/local-postgres";

export type AccountUsage = { key: string; side: string; records: number; last: string | null };
/** Module of a posted Roznamcha entry, from the source it was posted with. */
export function usageKey(module: string, type: string): string {
  const x = `${module} ${type}`.toLowerCase();
  if (/payment|receipt/.test(x)) return /advance/.test(x) ? "advance" : /remain|final|credit|endorse|local/.test(x) ? "remaining" : "roznamcha";
  if (/local[_ ]?purchase/.test(x)) return "local_purchase";
  if (/local[_ ]?sale/.test(x)) return "local_sales";
  if (/purchase/.test(x)) return "purchase_booking";
  return /sale/.test(x) ? "sales_booking" : "roznamcha";
}
export function foldUsage(rows: { module: string; type: string; n: number; dr: boolean; cr: boolean; last: string | null }[]): AccountUsage[] {
  const out = new Map<string, { n: number; dr: boolean; cr: boolean; last: string | null }>();
  for (const r of rows) for (const key of [usageKey(r.module, r.type), "ledger"]) {
    const was = out.get(key) ?? { n: 0, dr: false, cr: false, last: null };
    out.set(key, { n: was.n + Number(r.n), dr: was.dr || r.dr, cr: was.cr || r.cr, last: !was.last || (r.last && r.last > was.last) ? r.last : was.last });
  }
  return [...out].map(([key, x]) => ({ key, side: [x.dr && "DR", x.cr && "CR"].filter(Boolean).join(" / "), records: x.n, last: x.last }));
}
/** Read only: how often each module posted to this account. The caller has already checked that the user may see the account. */
export async function accountUsage(accountId: string): Promise<AccountUsage[]> {
  const rows = await withLocalPg(async (sql) => sql<{ module: string; type: string; n: number; dr: boolean; cr: boolean; last: string | null }[]>`
    select coalesce(e.source_module, '') as module, coalesce(e.source_transaction_type, '') as type, count(distinct e.id)::int as n,
           bool_or(coalesce(l.debit, 0) > 0) as dr, bool_or(coalesce(l.credit, 0) > 0) as cr, max(e.entry_date)::text as last
    from public.roznamcha_lines l join public.roznamcha_entries e on e.id = l.roznamcha_entry_id
    left join public.ledgers g on g.id = l.ledger_id
    where coalesce(l.enterprise_account_id, g.enterprise_account_id) = ${accountId}::uuid and e.deleted_at is null and e.posted_at is not null
    group by 1, 2`);
  return foldUsage([...(rows ?? [])]);
}
