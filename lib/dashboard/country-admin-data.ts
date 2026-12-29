/* eslint-disable @typescript-eslint/no-explicit-any -- raw postgres rows */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { loadStockJournal } from "@/lib/services/stock-journal-service";
import { sqlInvestmentAccountVisible, sqlInvestmentEntryVisible } from "@/lib/investment/access";
import { billLocalValue, billOpenShare, cashBankCategoryCodesSql, cashBankPrefilterSql, classifyCashBank, convert, num, rateMap } from "@/lib/dashboard/money";

/**
 * Country Admin dashboard figures — READ ONLY, live records of ONE country (owner design 28 Dec 2026).
 * Money is the country's own currency:
 *   - sales / purchase bills: the local value each bill stores (total_goods_local, else order_total — both are in the branch's local currency);
 *   - receivable / payable: the open share of each bill applied to its local value; the unit of remaining_amount / remaining_due
 *     (purchase or local currency — both occur) is detected by billOpenShare (lib/dashboard/money.ts);
 *   - cash / bank: ledgers of cash/bank accounts (category B/C, B, … or a bank link — classifyCashBank);
 *   - cash / bank ledgers: converted through the latest Daily USD Rates (ledger currency → USD → country currency). A currency
 *     with no saved rate is NOT guessed — it is listed in `fin.unconverted`.
 * A figure with no source stays 0 / empty. Investment accounts / entries follow the shared visibility rule.
 */
export type CountryBranchRow = {
  id: string; type: "main" | "city"; name: string; code: string | null; city: string | null;
  users: number; sales: number; purchase: number; receivable: number; cashBank: number;
};

export type CountryAdminDashboardData = {
  error: string | null;
  country: { id: string; name: string; iso2: string | null; currency: string };
  counts: {
    branches: number; mainBranches: number; cityBranches: number; users: number; onlineNow: number;
    customers: number; customersThisMonth: number; suppliers: number; supplierCountries: number;
    purchaseBills: number; purchaseOpen: number; salesBills: number; salesOpen: number;
  };
  fin: {
    sales: number; purchase: number; salesThisMonth: number; salesLastMonth: number; purchaseThisMonth: number; purchaseLastMonth: number;
    receivable: number; payable: number; cash: number; bank: number; profitYear: number; unconverted: string[];
  };
  monthly: Array<{ year: number; month: number; sales: number; purchases: number }>;
  branches: CountryBranchRow[];
  stock: { booked: number; transit: number; receiving: number; warehouse: number; sold: number } | null;
  approvals: { total: number; items: Array<{ id: string; requestNo: string | null; action: string; target: string | null; createdAt: string; branch: string | null }> };
  roz: { total: number; items: Array<{ id: string; no: string | null; createdAt: string; branch: string | null; category: string | null; narration: string | null; debit: number; credit: number; currency: string | null }> };
  rates: Array<{ currency: string; rate: number; date: string | null }>;
  live: Array<{ userId: string; name: string | null; code: string | null; lastSeen: string }>;
};

export const emptyCountryAdminData = (country?: Partial<CountryAdminDashboardData["country"]>): CountryAdminDashboardData => ({
  error: null,
  country: { id: country?.id ?? "", name: country?.name ?? "", iso2: country?.iso2 ?? null, currency: country?.currency ?? "" },
  counts: { branches: 0, mainBranches: 0, cityBranches: 0, users: 0, onlineNow: 0, customers: 0, customersThisMonth: 0, suppliers: 0, supplierCountries: 0, purchaseBills: 0, purchaseOpen: 0, salesBills: 0, salesOpen: 0 },
  fin: { sales: 0, purchase: 0, salesThisMonth: 0, salesLastMonth: 0, purchaseThisMonth: 0, purchaseLastMonth: 0, receivable: 0, payable: 0, cash: 0, bank: 0, profitYear: 0, unconverted: [] },
  monthly: [],
  branches: [],
  stock: null,
  approvals: { total: 0, items: [] },
  roz: { total: 0, items: [] },
  rates: [],
  live: []
});

/** Countries a dashboard may be opened for (only countries that have at least one branch). */
export async function loadDashboardCountries(): Promise<Array<{ id: string; name: string; currency_code: string }>> {
  try {
    const rows = await withLocalPg(async (sql) => sql`
      select c.id, c.name, coalesce(c.currency_code, '') currency_code
      from countries c
      where c.deleted_at is null
        and (exists (select 1 from country_branches cb where cb.country_id = c.id and cb.deleted_at is null)
          or exists (select 1 from city_branches ctb where ctb.country_id = c.id and ctb.deleted_at is null))
      order by c.name`);
    return ((rows as any[]) ?? []).map((r) => ({ id: String(r.id), name: String(r.name ?? ""), currency_code: String(r.currency_code ?? "") }));
  } catch {
    return [];
  }
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : "");

/**
 * @param countryId     the country to show
 * @param onlyCityIds   when set, the branch table / share only list main branches + these city branches (Business Super Admin)
 */
export async function loadCountryAdminDashboard(session: ErpSession, countryId: string, onlyCityIds: string[] | null = null): Promise<CountryAdminDashboardData> {
  try {
    const data = await withLocalPg(async (sql) => {
      const q = async <T = any>(p: Promise<unknown>, fallback: T[] = []): Promise<T[]> => {
        try {
          return (await p) as T[];
        } catch {
          return fallback;
        }
      };
      // local value of a bill / open part of it (see header)
      const soLocal = sql`coalesce(nullif(s.total_goods_local, 0), s.order_total, 0)`;
      const poLocal = sql`coalesce(nullif(p.total_goods_local, 0), p.order_total, 0)`;
      const [country] = await q(sql`select id, name, upper(iso2) iso2, upper(coalesce(currency_code, '')) currency from countries where id = ${countryId}::uuid limit 1`);

      const [c] = await q(sql`
        select
          (select count(*) from country_branches where deleted_at is null and country_id = ${countryId}::uuid)::int main_branches,
          (select count(*) from city_branches where deleted_at is null and country_id = ${countryId}::uuid)::int city_branches,
          (select count(distinct user_id) from user_role_assignments where is_active = true and deleted_at is null and country_id = ${countryId}::uuid)::int users,
          (select count(*) from customers where deleted_at is null and country_id = ${countryId}::uuid)::int customers,
          (select count(*) from customers where deleted_at is null and country_id = ${countryId}::uuid and created_at >= date_trunc('month', now()))::int customers_month,
          (select count(*) from companies where deleted_at is null and country_id = ${countryId}::uuid)::int suppliers,
          (select count(distinct coalesce(address_country_id, country_id)) from companies where deleted_at is null and country_id = ${countryId}::uuid)::int supplier_countries,
          (select count(*) from purchase_orders where deleted_at is null and country_id = ${countryId}::uuid)::int purchase_bills,
          (select count(*) from purchase_orders where deleted_at is null and country_id = ${countryId}::uuid and coalesce(remaining_due, 0) > 0)::int purchase_open,
          (select count(*) from sales_orders where deleted_at is null and country_id = ${countryId}::uuid)::int sales_bills,
          (select count(*) from sales_orders where deleted_at is null and country_id = ${countryId}::uuid and coalesce(order_total, 0) - coalesce(paid_amount, 0) > 0)::int sales_open
      `);

      const [online] = await q(sql`
        select count(distinct d.user_id)::int n from dgt_presence d
        where coalesce(d.status, 'online') <> 'offline' and d.last_seen_at > now() - interval '5 minutes'
          and exists (select 1 from user_role_assignments u where u.user_id = d.user_id and u.is_active = true and u.deleted_at is null and u.country_id = ${countryId}::uuid)`, [{ n: 0 }]);

      const [f] = await q(sql`
        with so as (select * from sales_orders s where s.deleted_at is null and s.country_id = ${countryId}::uuid),
             po as (select * from purchase_orders p where p.deleted_at is null and p.country_id = ${countryId}::uuid)
        select
          (select coalesce(sum(${soLocal}), 0) from so s)::float8 sales,
          (select coalesce(sum(${poLocal}), 0) from po p)::float8 purchase,
          (select coalesce(sum(${soLocal}), 0) from so s where s.created_at >= date_trunc('month', now()))::float8 sales_m,
          (select coalesce(sum(${soLocal}), 0) from so s where s.created_at >= date_trunc('month', now()) - interval '1 month' and s.created_at < date_trunc('month', now()))::float8 sales_lm,
          (select coalesce(sum(${poLocal}), 0) from po p where p.created_at >= date_trunc('month', now()))::float8 purchase_m,
          (select coalesce(sum(${poLocal}), 0) from po p where p.created_at >= date_trunc('month', now()) - interval '1 month' and p.created_at < date_trunc('month', now()))::float8 purchase_lm,
          (select coalesce(sum(${soLocal}), 0) from so s where s.created_at >= date_trunc('year', now()))::float8 sales_y,
          (select coalesce(sum(${poLocal}), 0) from po p where p.created_at >= date_trunc('year', now()))::float8 purchase_y
      `);
      // open part of every bill (receivable / payable) — worked out in TS, the unit of remaining_due / remaining_amount varies
      const openBills = await q(sql`
        select 'po' k, p.city_branch_id, case when p.city_branch_id is null then p.country_branch_id end country_branch_id,
          p.total_goods_local, p.order_total, p.total_goods_original, p.remaining_due remaining,
          (coalesce(p.advance_paid, 0) + coalesce(p.remaining_paid, 0) + coalesce(p.credit_amount, 0)) paid
        from purchase_orders p where p.deleted_at is null and p.country_id = ${countryId}::uuid
        union all
        select 'so', s.city_branch_id, case when s.city_branch_id is null then s.country_branch_id end,
          s.total_goods_local, s.order_total, s.total_goods_original, s.remaining_amount, coalesce(s.paid_amount, 0)
        from sales_orders s where s.deleted_at is null and s.country_id = ${countryId}::uuid
      `);

      const rates = await q(sql`
        select distinct on (upper(currency_code)) upper(currency_code) currency, coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0))::float8 rate, rate_date
        from daily_usd_rates
        where deleted_at is null and currency_code is not null and coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0)) is not null
        order by upper(currency_code), (superseded_at is null) desc, rate_date desc, effective_from desc nulls last, created_at desc
      `);

      // cash / bank balances of the country, per branch and currency
      const cbCodes = await q(cashBankCategoryCodesSql(sql));
      const cashBank = await q(sql`
        select ea.category, ea.name, l.name ledger_name, ea.bank_id, ea.kind,
               upper(coalesce(nullif(trim(l.currency), ''), ea.currency, 'USD')) currency,
               l.country_branch_id, l.city_branch_id,
               coalesce(sum(l.current_balance), 0)::float8 balance
        from ledgers l join enterprise_accounts ea on ea.id = l.enterprise_account_id
        where l.deleted_at is null and ea.deleted_at is null and l.country_id = ${countryId}::uuid
          and ${cashBankPrefilterSql(sql, "ea", "l")}
          and ${sqlInvestmentAccountVisible(sql, session, "ea.id")}
        group by 1, 2, 3, 4, 5, 6, 7, 8
      `);

      const monthly = await q(sql`
        with months as (select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m)
        select extract(year from m)::int y, (extract(month from m)::int - 1) mo,
          coalesce((select sum(${soLocal}) from sales_orders s where s.deleted_at is null and s.country_id = ${countryId}::uuid and s.created_at >= m and s.created_at < m + interval '1 month'), 0)::float8 sales,
          coalesce((select sum(${poLocal}) from purchase_orders p where p.deleted_at is null and p.country_id = ${countryId}::uuid and p.created_at >= m and p.created_at < m + interval '1 month'), 0)::float8 purchases
        from months order by m
      `);

      const mains = await q(sql`select id, name, code from country_branches where deleted_at is null and country_id = ${countryId}::uuid order by name`);
      const cities = await q(sql`select id, name, code, city_name, country_branch_id from city_branches where deleted_at is null and country_id = ${countryId}::uuid order by name`);
      // per-branch figures: a bill belongs to its city branch, otherwise to its main branch
      const soBranch = await q(sql`
        select s.city_branch_id, case when s.city_branch_id is null then s.country_branch_id end country_branch_id,
               coalesce(sum(${soLocal}), 0)::float8 sales
        from sales_orders s where s.deleted_at is null and s.country_id = ${countryId}::uuid group by 1, 2`);
      const poBranch = await q(sql`
        select p.city_branch_id, case when p.city_branch_id is null then p.country_branch_id end country_branch_id, coalesce(sum(${poLocal}), 0)::float8 purchase
        from purchase_orders p where p.deleted_at is null and p.country_id = ${countryId}::uuid group by 1, 2`);
      const usersBranch = await q(sql`
        select city_branch_id, case when city_branch_id is null then country_branch_id end country_branch_id, count(distinct user_id)::int n
        from user_role_assignments where is_active = true and deleted_at is null and country_id = ${countryId}::uuid group by 1, 2`);

      const [apprCount] = await q(sql`select count(*)::int n from approval_requests where deleted_at is null and status = 'pending' and country_id = ${countryId}::uuid`, [{ n: 0 }]);
      const approvals = await q(sql`
        select a.id, a.request_no, a.action::text action, a.target_table, a.created_at, coalesce(cib.name, cb.name) branch
        from approval_requests a
        left join city_branches cib on cib.id = a.city_branch_id
        left join country_branches cb on cb.id = a.country_branch_id
        where a.deleted_at is null and a.status = 'pending' and a.country_id = ${countryId}::uuid
        order by a.created_at desc limit 6
      `);

      const [rozCount] = await q(sql`
        select count(*)::int n from roznamcha_entries e
        where e.deleted_at is null and e.entry_date = current_date and e.country_id = ${countryId}::uuid and ${sqlInvestmentEntryVisible(sql, session, "e.id")}`, [{ n: 0 }]);
      const roz = await q(sql`
        select e.id, coalesce(e.country_transaction_serial_number::text, e.country_serial::text, e.super_admin_serial::text, e.super_admin_serial_number::text, e.voucher_no::text, e.journal_no::text) no, e.created_at,
          coalesce(cib.name, cb.name) branch, coalesce(e.entry_category, e.source_module) category, e.narration,
          coalesce(sum(l.debit), 0)::float8 debit, coalesce(sum(l.credit), 0)::float8 credit,
          coalesce(e.original_currency_code, max(l.currency)) currency
        from roznamcha_entries e
        left join roznamcha_lines l on l.roznamcha_entry_id = e.id
        left join city_branches cib on cib.id = e.city_branch_id
        left join country_branches cb on cb.id = e.country_branch_id
        where e.deleted_at is null and e.entry_date = current_date and e.country_id = ${countryId}::uuid
          and ${sqlInvestmentEntryVisible(sql, session, "e.id")}
        group by e.id, cib.name, cb.name
        order by e.created_at desc limit 8
      `);

      const live = await q(sql`
        select p.id user_id, p.full_name, p.user_code, max(d.last_seen_at) last_seen_at
        from dgt_presence d join profiles p on p.id = d.user_id
        where coalesce(d.status, 'online') <> 'offline' and d.last_seen_at > now() - interval '5 minutes' and p.deleted_at is null
          and exists (select 1 from user_role_assignments u where u.user_id = d.user_id and u.is_active = true and u.deleted_at is null and u.country_id = ${countryId}::uuid)
        group by p.id, p.full_name, p.user_code
        order by max(d.last_seen_at) desc limit 8
      `);

      return { country, c, online, f, openBills, rates, cbCodes, cashBank, monthly, mains, cities, soBranch, poBranch, usersBranch, apprCount, approvals, rozCount, roz, live };
    });
    if (!data) return { ...emptyCountryAdminData({ id: countryId }), error: "Database not available" };

    const co: any = data.country ?? {};
    const currency = String(co.currency || "USD");
    const rateOf = rateMap(data.rates as any[]);
    /** amount in `cur` → country currency; null when a rate is missing */
    const toLocal = (amount: number, cur: string): number | null => convert(amount, cur, currency, rateOf);

    let cash = 0, bank = 0;
    const unconverted = new Set<string>();
    const cashByBranch = new Map<string, number>();
    const extraCodes = (data.cbCodes as any[]).map((r) => String(r.code));
    for (const r of data.cashBank as any[]) {
      const kind = classifyCashBank({ category: r.category, name: r.name, ledgerName: r.ledger_name, bankId: r.bank_id, kind: r.kind }, extraCodes);
      const bal = num(r.balance);
      if (!kind || !bal) continue;
      const v = toLocal(bal, String(r.currency));
      if (v === null) {
        unconverted.add(String(r.currency));
        continue;
      }
      if (kind === "bank") bank += v;
      else cash += v;
      const key = r.city_branch_id ? `city:${r.city_branch_id}` : r.country_branch_id ? `main:${r.country_branch_id}` : "";
      if (key) cashByBranch.set(key, (cashByBranch.get(key) ?? 0) + v);
    }

    const keyOf = (r: any) => (r.city_branch_id ? `city:${r.city_branch_id}` : r.country_branch_id ? `main:${r.country_branch_id}` : "");
    const sumBy = (rows: any[], field: string) => {
      const m = new Map<string, number>();
      for (const r of rows) {
        const k = keyOf(r);
        if (k) m.set(k, (m.get(k) ?? 0) + num(r[field]));
      }
      return m;
    };
    const salesBy = sumBy(data.soBranch as any[], "sales");
    // receivable / payable: the open share of each bill's local value (lib/dashboard/money.ts)
    let receivable = 0, payable = 0;
    const recBy = new Map<string, number>();
    for (const r of data.openBills as any[]) {
      const local = billLocalValue(r.total_goods_local, r.order_total);
      const open = local * billOpenShare({ remaining: r.remaining, paid: r.paid, original: r.total_goods_original, local });
      if (r.k === "so") {
        receivable += open;
        const k = keyOf(r);
        if (k) recBy.set(k, (recBy.get(k) ?? 0) + open);
      } else payable += open;
    }
    const purBy = sumBy(data.poBranch as any[], "purchase");
    const usersBy = sumBy(data.usersBranch as any[], "n");
    const allowCity = onlyCityIds ? new Set(onlyCityIds) : null;
    const row = (type: "main" | "city", b: any): CountryBranchRow => {
      const k = `${type}:${b.id}`;
      return {
        id: String(b.id), type, name: String(b.name ?? b.city_name ?? ""), code: b.code ?? null, city: b.city_name ?? null,
        users: usersBy.get(k) ?? 0, sales: salesBy.get(k) ?? 0, purchase: purBy.get(k) ?? 0, receivable: recBy.get(k) ?? 0, cashBank: cashByBranch.get(k) ?? 0
      };
    };
    const branches: CountryBranchRow[] = [
      ...(data.mains as any[]).map((b) => row("main", b)),
      ...(data.cities as any[]).filter((b) => !allowCity || allowCity.has(String(b.id))).map((b) => row("city", b))
    ];

    let stock: CountryAdminDashboardData["stock"] = null;
    try {
      const sj = await loadStockJournal(session, { stage: "all", page: 1, limit: 1, countryId });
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
    const mainCount = num(c.main_branches);
    const cityCount = allowCity ? branches.filter((b) => b.type === "city").length : num(c.city_branches);
    return {
      error: null,
      country: { id: String(co.id ?? countryId), name: String(co.name ?? ""), iso2: co.iso2 ?? null, currency },
      counts: {
        branches: mainCount + cityCount,
        mainBranches: mainCount,
        cityBranches: cityCount,
        users: num(c.users),
        onlineNow: num((data.online as any)?.n),
        customers: num(c.customers),
        customersThisMonth: num(c.customers_month),
        suppliers: num(c.suppliers),
        supplierCountries: num(c.supplier_countries),
        purchaseBills: num(c.purchase_bills),
        purchaseOpen: num(c.purchase_open),
        salesBills: num(c.sales_bills),
        salesOpen: num(c.sales_open)
      },
      fin: {
        sales: num(f.sales),
        purchase: num(f.purchase),
        salesThisMonth: num(f.sales_m),
        salesLastMonth: num(f.sales_lm),
        purchaseThisMonth: num(f.purchase_m),
        purchaseLastMonth: num(f.purchase_lm),
        receivable,
        payable,
        cash,
        bank,
        profitYear: num(f.sales_y) - num(f.purchase_y),
        unconverted: [...unconverted].sort()
      },
      monthly: (data.monthly as any[]).map((r) => ({ year: num(r.y), month: num(r.mo), sales: num(r.sales), purchases: num(r.purchases) })),
      branches,
      stock,
      approvals: {
        total: num((data.apprCount as any)?.n),
        items: (data.approvals as any[]).map((r) => ({ id: String(r.id), requestNo: r.request_no ?? null, action: String(r.action ?? ""), target: r.target_table ?? null, createdAt: iso(r.created_at), branch: r.branch ?? null }))
      },
      roz: {
        total: num((data.rozCount as any)?.n),
        items: (data.roz as any[]).map((r) => ({
          id: String(r.id), no: r.no ?? null, createdAt: iso(r.created_at), branch: r.branch ?? null, category: r.category ?? null,
          narration: r.narration ?? null, debit: num(r.debit), credit: num(r.credit), currency: r.currency ?? null
        }))
      },
      // own currency first, then the others
      rates: (data.rates as any[])
        .map((r) => ({ currency: String(r.currency), rate: num(r.rate), date: r.rate_date ? iso(r.rate_date).slice(0, 10) : null }))
        .filter((r) => r.currency !== "USD")
        .sort((a, b) => (a.currency === currency ? -1 : b.currency === currency ? 1 : a.currency.localeCompare(b.currency))),
      live: (data.live as any[]).map((r) => ({ userId: String(r.user_id), name: r.full_name ?? null, code: r.user_code ?? null, lastSeen: iso(r.last_seen_at) }))
    };
  } catch (error) {
    return { ...emptyCountryAdminData({ id: countryId }), error: error instanceof Error ? error.message : "Unable to load the live database." };
  }
}
