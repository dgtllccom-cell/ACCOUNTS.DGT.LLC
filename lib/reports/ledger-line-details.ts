/**
 * How a ledger statement line is described and converted to USD. Display only: nothing here is written back.
 */

export type DailyUsdRate = { rate_date: string; currency_code: string; debit_rate: unknown; credit_rate: unknown; country_id?: string | null };

/**
 * Units of the line's currency per 1 USD. A rate recorded on the line wins; many entries carry the placeholder 1 for a
 * non-USD currency, and then the daily USD rate of that date (or the latest before it) is used. Null when neither exists.
 */
export function resolveUsdRate(
  line: { currency: string; storedRate: number; date: string; side: "debit" | "credit"; countryId?: string | null },
  rates: DailyUsdRate[],
): number | null {
  const currency = String(line.currency || "").toUpperCase();
  if (currency === "USD") return 1;
  if (line.storedRate > 0 && Math.abs(line.storedRate - 1) > 1e-9) return line.storedRate;
  const day = String(line.date || "").slice(0, 10);
  const usable = rates
    .filter((r) => String(r.currency_code).toUpperCase() === currency && String(r.rate_date).slice(0, 10) <= day)
    .sort((a, b) => String(b.rate_date).localeCompare(String(a.rate_date)));
  if (!usable.length) return null;
  const sameDay = usable.filter((r) => String(r.rate_date).slice(0, 10) === String(usable[0].rate_date).slice(0, 10));
  const pick = sameDay.find((r) => r.country_id && r.country_id === line.countryId) ?? sameDay[0];
  const rate = Number(line.side === "debit" ? pick.debit_rate : pick.credit_rate);
  return rate > 0 ? rate : null;
}

export type LedgerEntryCategory = "purchase_booking" | "local_purchase" | "sales" | "cash" | "bank" | "opening" | "other";

export function ledgerEntryCategory(sourceModule: string | null | undefined, sourceType: string | null | undefined, sourceTable: string): LedgerEntryCategory {
  if (sourceTable === "ledger_posting_batches") return "opening";
  const module = String(sourceModule || "").toLowerCase();
  const type = String(sourceType || "").toLowerCase();
  if (module === "local_purchase" || type.startsWith("local_purchase")) return "local_purchase";
  if (module === "purchase" || type.startsWith("purchase")) return "purchase_booking";
  if (module === "sales" || type.startsWith("sales")) return "sales";
  if (type.startsWith("bank")) return "bank";
  if (module === "cash_entry" || type.startsWith("cash")) return "cash";
  return "other";
}

/** "AE-001-0007 / DUBAI-0007" names one bill twice; the statement shows its bill number once. */
export function ledgerBillNo(sourceReference: string | null | undefined): string | null {
  const first = String(sourceReference || "").split(" / ")[0].trim();
  return first || null;
}
