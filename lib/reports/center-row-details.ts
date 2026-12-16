/**
 * What the Reports Center table shows beside a record: its serials (global, country, branch, entry), the time it was made and who made it.
 * Read only for the rows already chosen inside the login's scope, by id, from a fixed list of tables. A record posted to the ledger without
 * its own serials carries those of its posting. Nothing is invented: a serial that was never given stays empty.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { CenterRow } from "@/lib/reports/center-totals";

const TABLES = ["purchase_orders", "local_purchases", "sales_orders", "purchase_order_payments", "sales_order_payments", "roznamcha_entries", "clearing_customer_orders", "shipping_bl_records", "clearing_payment_bills", "clearing_bill_customer_charges", "customer_receipts"];
const s = (v: unknown) => (v == null ? "" : String(v).trim());

export async function addRowDetails(sql: any, rows: CenterRow[]): Promise<CenterRow[]> {
  const ids = new Map<string, string[]>();
  for (const r of rows) if (TABLES.includes(r.source.table)) ids.set(r.source.table, [...(ids.get(r.source.table) ?? []), r.source.id]);
  const found = new Map<string, any>();
  await Promise.all([...ids].map(async ([table, list]) => {
    const details: any[] = await sql`
      with picked as (select t.id, to_jsonb(t) j from ${sql.unsafe(table)} t where t.id = any(${list}::uuid[]))
      select p.id::text id, p.j->>'created_at' created_at,
        coalesce(p.j->>'super_admin_serial_number', re.super_admin_serial_number::text) g,
        coalesce(p.j->>'country_transaction_serial_number', p.j->>'country_serial_number', re.country_transaction_serial_number::text) c,
        coalesce(p.j->>'branch_transaction_serial_number', p.j->>'branch_serial_number', re.branch_transaction_serial_number::text) b,
        p.j->>'journal_serial_no' e,
        coalesce(p.j->'form_data'->'form'->'transferAudit'->>'userName', p.j->'form_data'->'form'->>'userName', pr.full_name) made_by
      from picked p
      left join roznamcha_entries re on re.id::text = p.j->>'roznamcha_entry_id' and re.deleted_at is null
      left join profiles pr on pr.id = re.created_by`;
    for (const d of details) found.set(`${table}:${d.id}`, d);
  }));
  return rows.map((r) => {
    const d = found.get(`${r.source.table}:${r.source.id}`);
    if (!d) return r;
    const journal = s(d.e);
    // a bill shown by a piece of its id takes its journal number instead
    const entryNo = journal && r.entryNo === r.source.id.slice(0, 8).toUpperCase() ? journal : r.entryNo;
    return { ...r, entryNo, userName: r.userName || s(d.made_by), createdAt: s(d.created_at), serials: { global: s(d.g), country: s(d.c), branch: s(d.b), entry: journal || entryNo } };
  });
}

/** The day the "daily entries" card speaks of: today, or the last day of the chosen period when that is earlier. */
export const centerDay = (today: string, to?: string) => (to && to < today ? to : today);
