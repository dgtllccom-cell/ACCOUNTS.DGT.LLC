import { withLocalPg } from "@/lib/db/local-postgres";
import { ledgerBillMatches, ledgerBillSource, projectLedgerBill, restrictLedgerBillCurrency, LEDGER_BILL_TABLES } from "@/lib/reports/detailed-ledger-source";

/**
 * Adds the saved bill (goods, quantity, weights, total) to the booking entries of a Roznamcha report. Read-only, only for entries
 * already in the viewer's scope, and only when the entry points at that bill by its id in the same country and branch.
 */
export async function attachSourceBills<T extends Record<string, any>>(entries: T[], canSeeForeignMoney: boolean): Promise<T[]> {
  const wanted = entries.map((e) => (e.source_transaction_id ? ledgerBillSource(e) : null));
  if (!wanted.some(Boolean)) return entries;
  const docs = new Map<string, Record<string, unknown>>();
  await withLocalPg(async (sql) => {
    for (const table of Object.keys(LEDGER_BILL_TABLES) as (keyof typeof LEDGER_BILL_TABLES)[]) {
      const ids = [...new Set(entries.filter((_, i) => wanted[i] === table).map((e) => String(e.source_transaction_id)))];
      if (!ids.length) continue;
      const rows = await sql`select ${sql(LEDGER_BILL_TABLES[table].split(","))} from ${sql(`public.${table}`)} where id = any(${ids}::uuid[]) and deleted_at is null`;
      for (const row of rows as any[]) docs.set(String(row.id), row);
    }
    return true;
  }).catch(() => null);
  return entries.map((e, i) => {
    const doc = wanted[i] ? docs.get(String(e.source_transaction_id)) : undefined;
    if (!wanted[i] || !doc || !ledgerBillMatches(e, doc)) return e;
    const currency = String(e.roznamcha_lines?.[0]?.currency ?? "");
    return { ...e, source_bill: restrictLedgerBillCurrency(projectLedgerBill(wanted[i]!, doc), currency, canSeeForeignMoney) };
  });
}
