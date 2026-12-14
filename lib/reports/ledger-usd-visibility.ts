/**
 * Ledger reports: USD / exchange-rate figures are Super Admin only (owner PDF, Ledger + Roznamcha packages:
 * "Country Admin and Branch Admin must never receive USD data from the server — check the API response, not only the screen").
 * Applied to the ledger statement and general-report API responses. Local-currency figures are untouched.
 */
export const LEDGER_USD_KEYS: ReadonlySet<string> = new Set(["openingBalanceUsd", 
  "usdRate", "usdAmount", "usdDebit", "usdCredit", "usdBalance",
  "dailyUsdDebit", "dailyUsdCredit", "dailyUsdBalance",
  "usd_rate", "usd_amount",
]);

/** Returns the payload without any USD / rate fields (deep). Super Admin gets it back untouched. */
export function stripLedgerUsd<T>(payload: T, allowed: boolean): T {
  if (allowed) return payload;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (LEDGER_USD_KEYS.has(k)) continue;
        out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(payload) as T;
}
