/* eslint-disable @typescript-eslint/no-explicit-any -- raw postgres rows */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { loadStockJournal } from "@/lib/services/stock-journal-service";

/**
 * Super Admin dashboard figures — READ ONLY, live records, all countries.
 * Money is USD: orders use the USD value each order stores (total_goods_usd); open balances take the same share of that USD value
 * as the open part of the order; cash / bank ledgers are converted with the latest Daily USD Rate of their currency (a currency
 * with no rate is NOT guessed — it is listed in `fin.unconverted`). A figure with no source stays 0 / empty.
 */
export type SuperAdminDashboardData = {
  error: string | null;
  counts: {
    countries: number; countryCodes: string[]; branches: number; mainBranches: number; cityBranches: number;
    users: number; onlineNow: number; customers: number; customersThisMonth: number; suppliers: number; supplierCountries: number;
    purchaseBills: number; purchaseOpen: number;
  };
  fin: {
    sales: number; purchase: number; salesThisMonth: number; salesLastMonth: number; purchaseThisMonth: number; purchaseLastMonth: number;
    receivable: number; payable: number; cash: number; bank: number; profitYear: number; unconverted: string[];
  };
  /** last 12 months, oldest first; month = 0..11 */
  monthly: Array<{ year: number; month: number; sales: number; purchases: number }>;
  countries: Array<{ id: string; name: string; iso2: string | null; currency: string | null; branches: number; users: number; customers: number; sales: number; purchase: number; receivable: number; inTransit: number }>;
  stock: { booked: number; transit: number; receiving: number; warehouse: number; sold: number } | null;
  approvals: { total: number; items: Array<{ id: string; requestNo: string | null; action: string; target: string | null; createdAt: string }> };
  roz: { total: number; items: Array<{ id: string; no: string | null; createdAt: string; branch: string | null; category: string | null; narration: string | null; debit: number; credit: number; currency: string | null }> };
  rates: Array<{ currency: string; rate: number; date: string | null }>;
  live: Array<{ userId: string; name: string | null; code: string | null; lastSeen: string }>;
};

export const EMPTY_SUPER_ADMIN_DATA: SuperAdminDashboardData = {
  error: null,
  counts: { countries: 0, countryCodes: [], branches: 0, mainBranches: 0, cityBranches: 0, users: 0, onlineNow: 0, customers: 0, customersThisMonth: 0, suppliers: 0, supplierCountries: 0, purchaseBills: 0, purchaseOpen: 0 },
  fin: { sales: 0, purchase: 0, salesThisMonth: 0, salesLastMonth: 0, purchaseThisMonth: 0, purchaseLastMonth: 0, receivable: 0, payable: 0, cash: 0, bank: 0, profitYear: 0, unconverted: [] },
  monthly: [],
  countries: [],
  stock: null,
  approvals: { total: 0, items: [] },
  roz: { total: 0, items: [] },
  rates: [],
  live: []
};

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : "");

export async function loadSuperAdminDashboard(session: ErpSession): Promise<SuperAdminDashboardData> {
  try {
    const data = await withLocalPg(async (sql) => {
      const q = async <T = any>(p: Promise<unknown>, fallback: T[] = []): Promise<T[]> => {
        try {
          return (await p) as T[];
        } catch {
          return fallback;
        }
      };

      const [c] = await q(sql`
        select
          (select count(*) from countries where deleted_at is null)::int countries,
          (select coalesce(array_agg(upper(iso2) order by name) filter (where iso2 is not null), '{}') from countries where deleted_at is null) country_codes,
          (select count(*) from country_branches where deleted_at is null)::int main_branches,
          (select count(*) from city_branches where deleted_at is null)::int city_branches,
          (select count(distinct user_id) from user_role_assignments where is_active = true and deleted_at is null)::int users,
          (select count(*) from customers where deleted_at is null)::int customers,
          (select count(*) from customers where deleted_at is null and created_at >= date_trunc('month', now()))::int customers_month,
          (select count(*) from companies where deleted_at is null)::int suppliers,
          (select count(distinct country_id) from companies where deleted_at is null)::int supplier_countries,
          (select count(*) from purchase_orders where deleted_at is null)::int purchase_bills,
          (select count(*) from purchase_orders where deleted_at is null and coalesce(remaining_due, 0) > 0)::int purchase_open
      `);
      const [online] = await q(sql`select count(*)::int n from dgt_presence where coalesce(status, 'online') <> 'offline' and last_seen_at > now() - interval '5 minutes'`, [{ n: 0 }]);

      const [f] = await q(sql`
        with so as (select * from sales_orders where deleted_at is null), po as (select * from purchase_orders where deleted_at is null)
        select
          (select coalesce(sum(total_goods_usd), 0) from so)::float8 sales,
          (select coalesce(sum(total_goods_usd), 0) from po)::float8 purchase,
          (select coalesce(sum(total_goods_usd), 0) from so where created_at >= date_trunc('month', now()))::float8 sales_m,
          (select coalesce(sum(total_goods_usd), 0) from so where created_at >= date_trunc('month', now()) - interval '1 month' and created_at < date_trunc('month', now()))::float8 sales_lm,
          (select coalesce(sum(total_goods_usd), 0) from po where created_at >= date_trunc('month', now()))::float8 purchase_m,
          (select coalesce(sum(total_goods_usd), 0) from po where created_at >= date_trunc('month', now()) - interval '1 month' and created_at < date_trunc('month', now()))::float8 purchase_lm,
          (select coalesce(sum(total_goods_usd), 0) from so where created_at >= date_trunc('year', now()))::float8 sales_y,
          (select coalesce(sum(total_goods_usd), 0) from po where created_at >= date_trunc('year', now()))::float8 purchase_y,
          (select coalesce(sum(case when order_total > 0 then coalesce(total_goods_usd, 0) * greatest(order_total - coalesce(paid_amount, 0), 0) / order_total else 0 end), 0) from so)::float8 receivable,
          (select coalesce(sum(case when order_total > 0 then coalesce(total_goods_usd, 0) * least(greatest(coalesce(remaining_due, 0), 0), order_total) / order_total else 0 end), 0) from po)::float8 payable
      `);

      const rates = await q(sql`
        select distinct on (upper(currency_code)) upper(currency_code) currency, coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0))::float8 rate, rate_date
        from daily_usd_rates
        where deleted_at is null and currency_code is not null and coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0)) is not null
        order by upper(currency_code), (superseded_at is null) desc, rate_date desc, effective_from desc nulls last, created_at desc
      `);
      const rateOf = new Map<string, number>(rates.map((r: any) => [String(r.currency), num(r.rate)]));
      rateOf.set("USD", 1);

      const cashBank = await q(sql`
        select case when ea.bank_id is not null then 'bank' else 'cash' end kind, upper(coalesce(nullif(trim(l.currency), ''), ea.currency, 'USD')) currency,
               coalesce(sum(l.current_balance), 0)::float8 balance
        from ledgers l join enterprise_accounts ea on ea.id = l.enterprise_account_id
        where l.deleted_at is null and ea.deleted_at is null
          and (ea.bank_id is not null or ea.name ilike '%cash%' or coalesce(ea.category, '') ilike '%cash%')
        group by 1, 2
      `);
      let cash = 0, bank = 0;
      const unconverted = new Set<string>();
      for (const r of cashBank as any[]) {
        const bal = num(r.balance);
        if (!bal) continue;
        const rate = rateOf.get(String(r.currency));
        if (!rate) {
          unconverted.add(String(r.currency));
          continue;
        }
        if (r.kind === "bank") bank += bal / rate;
        else cash += bal / rate;
      }

      const monthly = await q(sql`
        with months as (select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m)
        select extract(year from m)::int y, (extract(month from m)::int - 1) mo,
          coalesce((select sum(total_goods_usd) from sales_orders where deleted_at is null and created_at >= m and created_at < m + interval '1 month'), 0)::float8 sales,
          coalesce((select sum(total_goods_usd) from purchase_orders where deleted_at is null and created_at >= m and created_at < m + interval '1 month'), 0)::float8 purchases
        from months order by m
      `);

      const countries = await q(sql`
        select co.id, co.name, upper(co.iso2) iso2, co.currency_code,
          ((select count(*) from country_branches b where b.deleted_at is null and b.country_id = co.id) + (select count(*) from city_branches b where b.deleted_at is null and b.country_id = co.id))::int branches,
          (select count(distinct user_id) from user_role_assignments u where u.is_active = true and u.deleted_at is null and u.country_id = co.id)::int users,
          (select count(*) from customers cu where cu.deleted_at is null and cu.country_id = co.id)::int customers,
          (select coalesce(sum(total_goods_usd), 0) from sales_orders s where s.deleted_at is null and s.country_id = co.id)::float8 sales,
          (select coalesce(sum(total_goods_usd), 0) from purchase_orders p where p.deleted_at is null and p.country_id = co.id)::float8 purchase,
          (select coalesce(sum(case when order_total > 0 then coalesce(total_goods_usd, 0) * greatest(order_total - coalesce(paid_amount, 0), 0) / order_total else 0 end), 0) from sales_orders s where s.deleted_at is null and s.country_id = co.id)::float8 receivable,
          (select count(*) from purchase_loading_records r where r.deleted_at is null and r.country_id = co.id and r.loading_status = 'loaded')::int in_transit
        from countries co where co.deleted_at is null order by co.name
      `);

      const [apprCount] = await q(sql`select count(*)::int n from approval_requests where deleted_at is null and status = 'pending'`, [{ n: 0 }]);
      const approvals = await q(sql`
        select id, request_no, action::text action, target_table, created_at from approval_requests
        where deleted_at is null and status = 'pending' order by created_at desc limit 6
      `);

      const [rozCount] = await q(sql`select count(*)::int n from roznamcha_entries where deleted_at is null and entry_date = current_date`, [{ n: 0 }]);
      const roz = await q(sql`
        select e.id, coalesce(e.super_admin_serial, e.super_admin_serial_number, e.voucher_no, e.journal_no) no, e.created_at,
          coalesce(cib.name, cb.name, co.name) branch, coalesce(e.entry_category, e.source_module) category, e.narration,
          coalesce(sum(l.debit), 0)::float8 debit, coalesce(sum(l.credit), 0)::float8 credit,
          coalesce(e.original_currency_code, max(l.currency)) currency
        from roznamcha_entries e
        left join roznamcha_lines l on l.roznamcha_entry_id = e.id
        left join city_branches cib on cib.id = e.city_branch_id
        left join country_branches cb on cb.id = e.country_branch_id
        left join countries co on co.id = e.country_id
        where e.deleted_at is null and e.entry_date = current_date
        group by e.id, cib.name, cb.name, co.name
        order by e.created_at desc limit 8
      `);

      const live = await q(sql`
        select p.id user_id, p.full_name, p.user_code, d.last_seen_at
        from dgt_presence d join profiles p on p.id = d.user_id
        where coalesce(d.status, 'online') <> 'offline' and d.last_seen_at > now() - interval '5 minutes' and p.deleted_at is null
        order by d.last_seen_at desc limit 8
      `);

      return { c, online, f, rates, cash, bank, unconverted, monthly, countries, apprCount, approvals, rozCount, roz, live };
    });
    if (!data) return { ...EMPTY_SUPER_ADMIN_DATA, error: "Database not available" };

    let stock: SuperAdminDashboardData["stock"] = null;
    try {
      const sj = await loadStockJournal(session, { stage: "all", page: 1, limit: 1 });
      const sm = (sj as any)?.summary;
      if (sm) {
        stock = {
          booked: num(sm.booking?.qty),
          transit: num(sm.transit?.qty),
          receiving: num(sm.receivingCustoms?.qty),
          warehouse: num(sm.availableMixed?.qty),
          sold: num(sm.soldExported?.qty)
        };
      }
    } catch {
      stock = null;
    }

    const c: any = data.c ?? {};
    const f: any = data.f ?? {};
    return {
      error: null,
      counts: {
        countries: num(c.countries),
        countryCodes: Array.isArray(c.country_codes) ? c.country_codes.map(String) : [],
        branches: num(c.main_branches) + num(c.city_branches),
        mainBranches: num(c.main_branches),
        cityBranches: num(c.city_branches),
        users: num(c.users),
        onlineNow: num((data.online as any)?.n),
        customers: num(c.customers),
        customersThisMonth: num(c.customers_month),
        suppliers: num(c.suppliers),
        supplierCountries: num(c.supplier_countries),
        purchaseBills: num(c.purchase_bills),
        purchaseOpen: num(c.purchase_open)
      },
      fin: {
        sales: num(f.sales),
        purchase: num(f.purchase),
        salesThisMonth: num(f.sales_m),
        salesLastMonth: num(f.sales_lm),
        purchaseThisMonth: num(f.purchase_m),
        purchaseLastMonth: num(f.purchase_lm),
        receivable: num(f.receivable),
        payable: num(f.payable),
        cash: data.cash,
        bank: data.bank,
        profitYear: num(f.sales_y) - num(f.purchase_y),
        unconverted: [...data.unconverted].sort()
      },
      monthly: (data.monthly as any[]).map((r) => ({ year: num(r.y), month: num(r.mo), sales: num(r.sales), purchases: num(r.purchases) })),
      countries: (data.countries as any[]).map((r) => ({
        id: String(r.id), name: String(r.name ?? ""), iso2: r.iso2 ?? null, currency: r.currency_code ?? null,
        branches: num(r.branches), users: num(r.users), customers: num(r.customers), sales: num(r.sales), purchase: num(r.purchase),
        receivable: num(r.receivable), inTransit: num(r.in_transit)
      })),
      stock,
      approvals: {
        total: num((data.apprCount as any)?.n),
        items: (data.approvals as any[]).map((r) => ({ id: String(r.id), requestNo: r.request_no ?? null, action: String(r.action ?? ""), target: r.target_table ?? null, createdAt: iso(r.created_at) }))
      },
      roz: {
        total: num((data.rozCount as any)?.n),
        items: (data.roz as any[]).map((r) => ({
          id: String(r.id), no: r.no ?? null, createdAt: iso(r.created_at), branch: r.branch ?? null, category: r.category ?? null,
          narration: r.narration ?? null, debit: num(r.debit), credit: num(r.credit), currency: r.currency ?? null
        }))
      },
      rates: (data.rates as any[]).map((r) => ({ currency: String(r.currency), rate: num(r.rate), date: r.rate_date ? iso(r.rate_date).slice(0, 10) : null })).filter((r) => r.currency !== "USD"),
      live: (data.live as any[]).map((r) => ({ userId: String(r.user_id), name: r.full_name ?? null, code: r.user_code ?? null, lastSeen: iso(r.last_seen_at) }))
    };
  } catch (error) {
    return { ...EMPTY_SUPER_ADMIN_DATA, error: error instanceof Error ? error.message : "Unable to load the live database." };
  }
}
