/** What the clearing registers show beside an order and is kept elsewhere: the customer's contact, who entered it, and the bill the customer pays. Read only. */
import { withReadPg } from "@/lib/db/local-postgres";
import type { OrderExpenseBill } from "@/lib/clearing/order-expense-bills";

type Rec = Record<string, any>;
const STATUS: Record<string, OrderExpenseBill["status"]> = { draft: "draft", submitted: "with_admin", approved: "with_admin", posted: "posted", paid: "posted" };

/** A row of clearing_customer_bills in the shape of the registers. Its DR is the customer's account and its CR the shipping income; both are set by the bill's own posting. */
export function customerBillOf(b: Rec): Partial<OrderExpenseBill> & { billId: string } {
  const total = Number(b.grand_total) || 0;
  return {
    billId: String(b.id), key: "invoice", type: "invoice", status: STATUS[b.status] ?? "draft", amount: total > 0 ? String(total) : "", baseCurrency: b.currency_code || "", date: String(b.bill_day ?? "").slice(0, 10),
    serials: { superAdmin: b.super_admin_serial || "", country: b.country_serial || "", branch: b.branch_serial || "", entry: b.bill_no },
    debit: b.customer_account_id ? { id: b.customer_account_id, code: b.customer_account_number || "", name: b.customer_name || "" } : null, credit: { id: "", code: "", name: "Shipping income" },
    sentAt: b.submitted_at ?? undefined, postedAt: b.posted_at ?? undefined, branchId: b.city_branch_id ?? undefined, branchName: b.branch_name ?? undefined, countryName: b.country_name ?? undefined, remarks: b.remarks ?? undefined
  };
}

export async function withRegisterFacts<T extends Rec>(orders: T[], opts: { bills: boolean }): Promise<T[]> {
  if (!orders.length) return orders;
  const ids = orders.map((o) => String(o.id)), people = [...new Set(orders.map((o) => o.customer_id).filter(Boolean).map(String))], users = [...new Set(orders.map((o) => o.created_by).filter(Boolean).map(String))];
  const facts = await withReadPg(async (sql) => {
    const [customers, authors, places, bills, accounts] = await Promise.all([
      people.length ? sql`select id, company_name, coalesce(nullif(mobile, ''), whatsapp) as phone, email, address from public.customers where id = any(${people}::uuid[])` : [],
      users.length ? sql`select id, full_name from public.profiles where id = any(${users}::uuid[])` : [],
      sql`select o.id, coalesce(cb.name, mb.name) as branch_name, c.name as branch_country from public.clearing_customer_orders o left join public.city_branches cb on cb.id = o.city_branch_id left join public.country_branches mb on mb.id = o.country_branch_id left join public.countries c on c.id = coalesce(cb.country_id, mb.country_id, o.country_id) where o.id = any(${ids}::uuid[])`,
      opts.bills ? sql`
        select l.order_id as for_order, b.*, b.bill_date::text as bill_day, cb.name as branch_name, c.name as country_name
        from (select order_id, bill_id from public.clearing_customer_bill_orders where order_id = any(${ids}::uuid[])
              union select order_id, id from public.clearing_customer_bills where order_id = any(${ids}::uuid[]) and deleted_at is null) l
        join public.clearing_customer_bills b on b.id = l.bill_id and b.deleted_at is null and b.status <> 'cancelled'
        left join public.city_branches cb on cb.id = b.city_branch_id left join public.countries c on c.id = b.country_id
        order by b.created_at` : [],
      people.length ? sql`select customer_id, coalesce(nullif(code, ''), account_number) as code from public.enterprise_accounts where customer_id = any(${people}::uuid[]) and deleted_at is null order by created_at desc` : []
    ]);
    const by = (rows: any, key = "id") => new Map<string, Rec>((rows as Rec[]).map((r) => [String(r[key]), r]));
    return { customers: by(customers), authors: by(authors), places: by(places), bills: by(bills, "for_order"), accounts: by(accounts, "customer_id") };
  }).catch((e) => { console.warn("Clearing register: contacts and customer bills could not be read.", e); return null; });
  if (!facts) return orders;
  return orders.map((o) => {
    const c = facts.customers.get(String(o.customer_id)), bill = facts.bills.get(String(o.id));
    return { ...o, customer_phone: c?.phone ?? null, customer_email: c?.email ?? null, customer_address: c?.address ?? null, customer_company: c?.company_name ?? null, created_by_name: facts.authors.get(String(o.created_by))?.full_name ?? null, branch_name: facts.places.get(String(o.id))?.branch_name ?? null, branch_country: facts.places.get(String(o.id))?.branch_country ?? null, customer_account_no: facts.accounts.get(String(o.customer_id))?.code ?? null, ...(bill ? { customer_bill: customerBillOf(bill) } : {}) };
  });
}
