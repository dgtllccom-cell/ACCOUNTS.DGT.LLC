import { withReadPg } from "@/lib/db/local-postgres";

/** Audit only, never replace original stored usd_rate / usd_amount. The caller
 * has already authorized Roznamcha READ, scoped rows and checked canViewUsd.
 * Exact date + effective and creation times protect historic entries from new rates.
 */
export async function addPostedRateAudit<T extends Record<string, any>>(entries: T[]): Promise<T[]> {
  const ids = entries.flatMap(e => (e.roznamcha_lines || []).map((l: any) => String(l.id)));
  if (!ids.length) return entries;
  const rateRows = await withReadPg(sql => sql`
    select l.id::text, case when upper(l.currency)='USD' then 1
      when l.debit>0 then r.debit_rate else r.credit_rate end as posting_rate,
      r.effective_from::text as rate_effective_from
    from public.roznamcha_lines l join public.roznamcha_entries e on e.id=l.roznamcha_entry_id
    join public.countries c on c.id=e.country_id
    left join lateral (
      select coalesce(d.debit_rate,d.buying_rate) as debit_rate,coalesce(d.credit_rate,d.selling_rate) as credit_rate,d.effective_from
      from public.daily_usd_rates d where d.country_id=e.country_id
        and upper(d.currency_code)=upper(c.currency_code) and upper(l.currency)=upper(c.currency_code)
        and (d.country_branch_id is null or d.country_branch_id=e.country_branch_id)
        and d.rate_date=e.entry_date::date and d.effective_from<=e.posted_at and d.created_at<=e.posted_at
        and (d.deleted_at is null or d.deleted_at>e.posted_at)
      order by (d.country_branch_id is not null) desc,d.effective_from desc,d.id desc limit 1
    ) r on true
    where l.id=any(${ids}::uuid[]) and e.status='posted' and e.posted_at is not null
  `).catch(()=>null);
  const byId = new Map((rateRows ?? []).map(row=>[String(row.id),row]));
  return entries.map(e=>({...e,roznamcha_lines:(e.roznamcha_lines||[]).map((l:any)=>{
    const row=byId.get(String(l.id));
    const rate=Number(row?.posting_rate ?? 0);
    const amount=Number(l.debit||0)+Number(l.credit||0);
    return {...l, posting_rate: Number.isFinite(rate)&&rate>0?rate:null,
      posting_usd: Number.isFinite(rate)&&rate>0?Math.round(amount/rate*10000)/10000:null,
      posting_rate_effective_from: row?.rate_effective_from ?? null};
  })}));
}
