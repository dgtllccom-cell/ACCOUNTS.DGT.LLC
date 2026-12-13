/* eslint-disable @typescript-eslint/no-explicit-any */
import { withLocalPg } from "@/lib/db/local-postgres";

/**
 * Read-only: shows each local-currency line at the approved Daily Exchange Rate of its entry date,
 * including lines posted earlier with another rate. Stored rows are not changed.
 */
export async function applyDailyUsdRates<T extends Record<string, any>>(entries: T[]): Promise<T[]> {
  const ids = entries.flatMap((e) => (e.roznamcha_lines || []).map((l: any) => String(l.id)));
  if (!ids.length) return entries;
  const rows = await withLocalPg(async (sql) => sql`
    select l.id, public.roznamcha_daily_rate(e.country_id, e.country_branch_id, e.entry_date::date, l.currency, l.debit > 0) as rate
    from public.roznamcha_lines l join public.roznamcha_entries e on e.id = l.roznamcha_entry_id
    where l.id = any(${ids}::uuid[])
  `).catch(() => null);
  const rates = new Map((rows || []).map((r: any) => [String(r.id), Number(r.rate || 0)]));
  return entries.map((e) => ({
    ...e,
    roznamcha_lines: (e.roznamcha_lines || []).map((l: any) => {
      const rate = rates.get(String(l.id)) || 0;
      if (rate <= 0) return l;
      const amount = Number(l.debit || 0) + Number(l.credit || 0);
      return { ...l, usd_rate: rate, usd_amount: Math.round((amount / rate) * 10000) / 10000, daily_rate_applied: true };
    })
  }));
}
