/** Document expiry chip (pure). expired = before today; expiring = within `warnDays` (default 30); valid = later; none = no date. */
export type ExpiryState = "none" | "valid" | "expiring" | "expired";

function day(d: string | Date): number {
  const x = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return Math.floor(x.getTime() / 86_400_000);
}

export function expiryState(expiry: string | Date | null | undefined, today: string | Date = new Date(), warnDays = 30): ExpiryState {
  if (!expiry) return "none";
  const e = day(expiry), t = day(today);
  if (!Number.isFinite(e) || !Number.isFinite(t)) return "none";
  if (e < t) return "expired";
  if (e <= t + warnDays) return "expiring";
  return "valid";
}

/** Days left until expiry (negative = days since it expired); null without a date. */
export function daysToExpiry(expiry: string | Date | null | undefined, today: string | Date = new Date()): number | null {
  if (!expiry) return null;
  const e = day(expiry), t = day(today);
  return Number.isFinite(e) && Number.isFinite(t) ? e - t : null;
}

/** Counts for the 3 page cards: valid / expiring within warnDays / expired. Items without a date count as valid when on file. */
export function expiryCounts(items: Array<{ expiry_date?: string | null; on_file?: boolean }>, today: string | Date = new Date(), warnDays = 30) {
  const out = { valid: 0, expiring: 0, expired: 0 };
  for (const it of items) {
    const st = expiryState(it.expiry_date ?? null, today, warnDays);
    if (st === "expired") out.expired++;
    else if (st === "expiring") out.expiring++;
    else if (st === "valid" || it.on_file) out.valid++;
  }
  return out;
}
