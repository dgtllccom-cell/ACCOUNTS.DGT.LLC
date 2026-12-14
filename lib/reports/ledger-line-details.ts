/**
 * What kind of entry a ledger statement line is, and its bill number. Display only: nothing here is written back.
 */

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
