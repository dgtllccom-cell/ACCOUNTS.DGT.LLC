import { withLocalPg } from "@/lib/db/local-postgres";

/** Adds the saved local purchase bill to its journal entries (read-only, only for entries already in the viewer's scope). */
export async function attachLocalPurchaseSource<T extends Record<string, any>>(entries: T[]): Promise<T[]> {
  const ids = [...new Set(entries.filter((e) => e.source_module === "local_purchase" && e.source_transaction_id).map((e) => String(e.source_transaction_id)))];
  if (!ids.length) return entries;
  const rows = await withLocalPg(async (sql) => sql`
    select id, goods_name, supplier_name, numbers, quantity_name, total_gross_weight, net_weight,
           purchase_cost, purchase_currency, final_cost, local_currency
    from public.local_purchases where id = any(${ids}::uuid[])
  `).catch(() => null);
  const byId = new Map((rows || []).map((row: any) => [String(row.id), row]));
  return entries.map((e) => {
    const purchase = e.source_module === "local_purchase" ? byId.get(String(e.source_transaction_id)) : null;
    return purchase ? { ...e, local_purchase: purchase } : e;
  });
}
