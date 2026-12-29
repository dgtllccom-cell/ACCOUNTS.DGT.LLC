/* eslint-disable @typescript-eslint/no-explicit-any -- raw postgres rows */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { loadStockJournal } from "@/lib/services/stock-journal-service";
import { billUsd, cashBankCategoryCodesSql, cashBankPrefilterSql, classifyCashBank, num, rateMap, toUsd } from "@/lib/dashboard/money";

/**
 * Super Admin dashboard figures — READ ONLY, live records, all countries.
 * Money is USD. The stored total_goods_usd is NOT used (it is saved unconverted on many bills): each bill's LOCAL value
 * (total_goods_local, else order_total) is converted with the latest Daily USD Rate of its country's currency; receivable /
 * payable are the open share of that value (unit of remaining_due / remaining_amount detected — lib/dashboard/money.ts).
 * Cash / bank = ledgers of cash/bank accounts (category B/C, B, … or a bank link — classifyCashBank), converted the same way.
 * A currency with no rate is NOT guessed — it is listed in `fin.unconverted`. A figure with no source stays 0 / empty.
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

      // every bill once (local value + what is needed for its open share); money is worked out in TS — see lib/dashboard/money.ts
      const bills = await q(sql`
        select 'po' k, p.country_id, upper(coalesce(nullif(trim(co.currency_code), ''), nullif(trim(p.currency_code), ''), '')) currency, p.created_at,
          p.total_goods_local, p.order_total, p.total_goods_original, p.remaining_due remaining,
          (coalesce(p.advance_paid, 0) + coalesce(p.remaining_paid, 0) + coalesce(p.credit_amount, 0)) paid
        from purchase_orders p left join countries co on co.id = p.country_id where p.deleted_at is null
        union all
        select 'so', s.country_id, upper(coalesce(nullif(trim(co.currency_code), ''), nullif(trim(s.currency_code), ''), '')), s.created_at,
          s.total_goods_local, s.order_total, s.total_goods_original, s.remaining_amount, coalesce(s.paid_amount, 0)
        from sales_orders s left join countries co on co.id = s.country_id where s.deleted_at is null
      `);

      const rates = await q(sql`
        select distinct on (upper(currency_code)) upper(currency_code) currency, coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0))::float8 rate, rate_date
        from daily_usd_rates
        where deleted_at is null and currency_code is not null and coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0)) is not null
        order by upper(currency_code), (superseded_at is null) desc, rate_date desc, effective_from desc nulls last, created_at desc
      `);
      const rateOf = rateMap(rates as any[]);

      const cbCodes = await q(cashBankCategoryCodesSql(sql));
      const cashBank = await q(sql`
        select ea.category, ea.name, l.name ledger_name, ea.bank_id, ea.kind, upper(coalesce(nullif(trim(l.currency), ''), ea.currency, 'USD')) currency,
               coalesce(sum(l.current_balance), 0)::float8 balance
        from ledgers l join enterprise_accounts ea on ea.id = l.enterprise_account_id
        where l.deleted_at is null and ea.deleted_at is null and ${cashBankPrefilterSql(sql, "ea", "l")}
        group by 1, 2, 3, 4, 5, 6
      `);
      let cash = 0, bank = 0;
      const unconverted = new Set<string>();
      const extraCodes = (cbCodes as any[]).map((r) => String(r.code));
      for (const r of cashBank as any[]) {
        const kind = classifyCashBank({ category: r.category, name: r.name, ledgerName: r.ledger_name, bankId: r.bank_id, kind: r.kind }, extraCodes);
        const bal = num(r.balance);
        if (!kind || !bal) continue;
        const usd = toUsd(bal, String(r.currency), rateOf);
        if (usd === null) {
          unconverted.add(String(r.currency));
          continue;
        }
        if (kind === "bank") bank += usd;
        else cash += usd;
      }

      const monthly = await q(sql`
        select extract(year from m)::int y, (extract(month from m)::int - 1) mo
        from generate_series(date_trunc('month', now() at time zone 'utc') - interval '11 months', date_trunc('month', now() at time zone 'utc'), interval '1 month') m order by m
      `);

      const countries = await q(sql`
        select co.id, co.name, upper(co.iso2) iso2, co.currency_code,
          ((select count(*) from country_branches b where b.deleted_at is null and b.country_id = co.id) + (select count(*) from city_branches b where b.deleted_at is null and b.country_id = co.id))::int branches,
          (select count(distinct user_id) from user_role_assignments u where u.is_active = true and u.deleted_at is null and u.country_id = co.id)::int users,
          (select count(*) from customers cu where cu.deleted_at is null and cu.country_id = co.id)::int customers,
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

      return { c, online, bills, rates, rateOf, cash, bank, unconverted, monthly, countries, apprCount, approvals, rozCount, roz, live };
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

    // bills → USD (local value ÷ the country currency's Daily USD Rate; see lib/dashboard/money.ts)
    const now = new Date();
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const lastMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
    const yearStart = Date.UTC(now.getUTCFullYear(), 0, 1);
    const f = { sales: 0, purchase: 0, sales_m: 0, sales_lm: 0, purchase_m: 0, purchase_lm: 0, sales_y: 0, purchase_y: 0, receivable: 0, payable: 0 };
    const byCountry = new Map<string, { sales: number; purchase: number; receivable: number }>();
    const byMonth = new Map<string, { sales: number; purchases: number }>();
    const unconverted = new Set<string>(data.unconverted);
    for (const r of data.bills as any[]) {
      const b = billUsd({ totalGoodsLocal: r.total_goods_local, orderTotal: r.order_total, totalGoodsOriginal: r.total_goods_original, remaining: r.remaining, paid: r.paid, currency: r.currency }, data.rateOf);
      if (b.total === null || b.openUsd === null) {
        if (b.local) unconverted.add(String(r.currency || "—"));
        continue;
      }
      const sale = r.k === "so";
      const t = new Date(r.created_at instanceof Date ? r.created_at : String(r.created_at ?? "")).getTime();
      const ym = Number.isFinite(t) ? `${new Date(t).getUTCFullYear()}-${new Date(t).getUTCMonth()}` : "";
      const cRow = byCountry.get(String(r.country_id)) ?? { sales: 0, purchase: 0, receivable: 0 };
      const mRow = byMonth.get(ym) ?? { sales: 0, purchases: 0 };
      if (sale) {
        f.sales += b.total; f.receivable += b.openUsd; cRow.sales += b.total; cRow.receivable += b.openUsd; mRow.sales += b.total;
        if (t >= monthStart) f.sales_m += b.total;
        else if (t >= lastMonthStart) f.sales_lm += b.total;
        if (t >= yearStart) f.sales_y += b.total;
      } else {
        f.purchase += b.total; f.payable += b.openUsd; cRow.purchase += b.total; mRow.purchases += b.total;
        if (t >= monthStart) f.purchase_m += b.total;
        else if (t >= lastMonthStart) f.purchase_lm += b.total;
        if (t >= yearStart) f.purchase_y += b.total;
      }
      byCountry.set(String(r.country_id), cRow);
      if (ym) byMonth.set(ym, mRow);
    }

    const c: any = data.c ?? {};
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
        unconverted: [...unconverted].sort()
      },
      monthly: (data.monthly as any[]).map((r) => {
        const m = byMonth.get(`${num(r.y)}-${num(r.mo)}`);
        return { year: num(r.y), month: num(r.mo), sales: m?.sales ?? 0, purchases: m?.purchases ?? 0 };
      }),
      countries: (data.countries as any[]).map((r) => ({
        id: String(r.id), name: String(r.name ?? ""), iso2: r.iso2 ?? null, currency: r.currency_code ?? null,
        branches: num(r.branches), users: num(r.users), customers: num(r.customers), sales: byCountry.get(String(r.id))?.sales ?? 0,
        purchase: byCountry.get(String(r.id))?.purchase ?? 0, receivable: byCountry.get(String(r.id))?.receivable ?? 0, inTransit: num(r.in_transit)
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
