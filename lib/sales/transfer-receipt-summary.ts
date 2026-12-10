import type { Sql } from "postgres";

/**
 * Posted customer receipts of transferred Sales bills (advance + total received, in the bill's final currency),
 * excluding the bill's own transfer posting. Same rules as the Sales Order register
 * (`app/api/erp/sales/orders/route.ts`) so every screen shows one figure.
 */
export async function readTransferReceiptSummaries(sql: Sql, orders: Array<{ id: string; form_data?: unknown }>) {
  const form = (o: { form_data?: unknown }) => {
    const v = o.form_data;
    if (typeof v === "string") { try { return JSON.parse(v); } catch { return {}; } }
    return (v ?? {}) as Record<string, any>;
  };
  const ids = orders.filter((o) => form(o)?.transferTrace?.paymentId || form(o)?.transferVerification?.journalId).map((o) => o.id);
  const out = new Map<string, { advance: unknown; received: unknown }>();
  if (!ids.length) return out;
  const rows = await sql`
    select p.sales_order_id,
           case when count(p.payment_kind) filter (where p.payment_kind = 'advance' and p.received is null) = 0
                then coalesce(sum(p.received) filter (where p.payment_kind = 'advance'), 0) end as advance,
           case when count(p.payment_kind) filter (where p.received is null) = 0
                then coalesce(sum(p.received), 0) end as received
    from (
      select o.id as sales_order_id, p.payment_kind,
             case when upper(p.currency_code) = upper(o.currency_code) then p.amount else p.base_currency_amount end as received
      from sales_orders o
      left join sales_order_payments p on p.sales_order_id = o.id
        and p.status = 'posted' and p.deleted_at is null
        and p.payment_kind <> 'booking'
        and p.id::text is distinct from o.form_data->'transferTrace'->>'paymentId'
        and p.roznamcha_entry_id::text is distinct from o.form_data->'transferVerification'->>'journalId'
        and p.roznamcha_entry_id is not null
        and exists (select 1 from public.roznamcha_entries r where r.id = p.roznamcha_entry_id
          and r.status = 'posted' and r.deleted_at is null
          and coalesce(r.operational_domain, 'business') = 'business')
      where o.id = any(${ids}::uuid[])
    ) p
    group by p.sales_order_id`;
  for (const r of rows) out.set(String(r.sales_order_id), { advance: r.advance, received: r.received });
  return out;
}
