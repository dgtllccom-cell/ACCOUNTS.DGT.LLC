/* eslint-disable @typescript-eslint/no-explicit-any */
import { withLocalPg } from "@/lib/db/local-postgres";

/** The same lines, with the local-currency ones valued at the approved Daily Exchange Rate. Read-only. */
export async function applyDailyRatesToLines<T extends Record<string, any>>(lines: T[]): Promise<T[]> {
  const ids = lines.map((l) => String(l.id));
  if (!ids.length) return lines;
  const rows = await withLocalPg(async (sql) => sql`
    select l.id, public.roznamcha_daily_rate(e.country_id, e.country_branch_id, e.entry_date::date, l.currency, l.debit > 0) as rate
    from public.roznamcha_lines l join public.roznamcha_entries e on e.id = l.roznamcha_entry_id
    where l.id = any(${ids}::uuid[])
  `).catch(() => null);
  const rates = new Map((rows || []).map((r: any) => [String(r.id), Number(r.rate || 0)]));
  return lines.map((l) => {
    const rate = rates.get(String(l.id)) || 0;
    if (rate <= 0) return l;
    const amount = Number(l.debit || 0) + Number(l.credit || 0);
    return { ...l, usd_rate: rate, usd_amount: Math.round((amount / rate) * 10000) / 10000, daily_rate_applied: true };
  });
}

/**
 * Read-only: shows each local-currency line at the approved Daily Exchange Rate of its entry date,
 * including lines posted earlier with another rate. Stored rows are not changed.
 */
export async function applyDailyUsdRates<T extends Record<string, any>>(entries: T[]): Promise<T[]> {
  const rated = await applyDailyRatesToLines(entries.flatMap((e) => (e.roznamcha_lines || []) as Record<string, any>[]));
  const byId = new Map(rated.map((l) => [String(l.id), l]));
  return entries.map((e) => ({ ...e, roznamcha_lines: (e.roznamcha_lines || []).map((l: any) => byId.get(String(l.id)) ?? l) }));
}

/** Who may see USD figures: the same rule as the Roznamcha journal. */
export function canViewUsd(session: { isSuperAdmin?: boolean; roles: string[]; permissions: string[] }) {
  return Boolean(
    session.isSuperAdmin ||
    session.roles.some((r) => ["super_admin", "business_super_admin", "shipping_super_admin", "super_admin_reports"].includes(r)) ||
    session.permissions.some((p) => p === "*:*" || p === "view_usd_reporting" || p === "usd_reporting")
  );
}
