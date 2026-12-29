/* eslint-disable @typescript-eslint/no-explicit-any -- raw postgres rows */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { filterInvestmentRows } from "@/lib/investment/access";
import { billLocalValue, billOpenShare, cashBankCategoryCodesSql, cashBankPrefilterSql, classifyCashBank } from "@/lib/dashboard/money";

/**
 * Branch (city / main branch admin) dashboard figures — READ ONLY, live records of ONE branch.
 *
 * Scope: a city branch reads rows with city_branch_id = branch; a main (country) branch reads rows with country_branch_id = branch
 * (its own rows and those of the city branches under it — same rule as the old branch dashboard).
 * Money is in the branch's own currency (local_currency). A figure kept in another currency is converted with the latest Daily USD
 * Rate of both currencies; a currency with no saved rate is NOT guessed — it is left out and listed in `unconverted`.
 * Bills: the LOCAL value (total_goods_local, else order_total — branch currency) is used, never currency_code + order_total (a bill
 * booked in INR keeps currency_code INR while order_total is AED); receivable / payable = open share (lib/dashboard/money.ts).
 * Cash / bank: ledgers of cash/bank accounts (category B/C, B, … or a bank link — classifyCashBank).
 * A figure with no source stays 0 / empty. Ledgers and Roznamcha entries hidden by the investment rules are left out for non Super Admins.
 */
export type BranchOption = { id: string; type: "city" | "country"; name: string; code: string | null; countryId: string | null; countryName: string | null; currency: string };

export type BranchDashboardData = {
  error: string | null;
  branch: { id: string; type: "city" | "country"; name: string; code: string | null; currency: string; countryName: string | null; parentName: string | null };
  today: { entries: number; cashIn: number; cashOut: number; bankIn: number; bankOut: number };
  fin: { receivable: number; payable: number; cash: number; bank: number; salesBills: number; purchaseBills: number; unconverted: string[] };
  monthly: Array<{ year: number; month: number; sales: number; purchases: number }>;
  roz: { total: number; items: Array<{ id: string; no: string | null; createdAt: string; category: string | null; narration: string | null; status: string | null; debit: number; credit: number; currency: string | null; userName: string | null; userCode: string | null }> };
  warehouses: Array<{ id: string; name: string; code: string | null; goods: string[]; qty: number; available: number }>;
  loadings: { total: number; items: Array<{ id: string; no: string | null; goods: string | null; qty: number; status: string; customs: string | null; eta: string | null; container: string | null }> };
  approvals: { total: number; items: Array<{ id: string; requestNo: string | null; action: string; target: string | null; createdAt: string }> };
  users: { total: number; online: number; items: Array<{ userId: string; name: string | null; code: string | null; lastSeen: string }> };
};

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : "");
const day = (v: unknown) => (v ? iso(v).slice(0, 10) : null);

export function emptyBranchData(branch: BranchOption | null, error: string | null = null): BranchDashboardData {
  return {
    error,
    branch: { id: branch?.id ?? "", type: branch?.type ?? "city", name: branch?.name ?? "", code: branch?.code ?? null, currency: branch?.currency ?? "USD", countryName: branch?.countryName ?? null, parentName: null },
    today: { entries: 0, cashIn: 0, cashOut: 0, bankIn: 0, bankOut: 0 },
    fin: { receivable: 0, payable: 0, cash: 0, bank: 0, salesBills: 0, purchaseBills: 0, unconverted: [] },
    monthly: [],
    roz: { total: 0, items: [] },
    warehouses: [],
    loadings: { total: 0, items: [] },
    approvals: { total: 0, items: [] },
    users: { total: 0, online: 0, items: [] }
  };
}

/** Every branch (main + city), for the branch picker. */
export async function loadBranchOptions(): Promise<BranchOption[]> {
  try {
    const rows = await withLocalPg(async (sql) => sql`
      select b.id, 'country' t, b.name, b.code, b.country_id, co.name country_name, upper(coalesce(nullif(b.local_currency, ''), co.currency_code, 'USD')) currency
      from country_branches b left join countries co on co.id = b.country_id where b.deleted_at is null
      union all
      select b.id, 'city' t, coalesce(b.name, b.city_name), b.code, b.country_id, co.name, upper(coalesce(nullif(b.local_currency, ''), co.currency_code, 'USD'))
      from city_branches b left join countries co on co.id = b.country_id where b.deleted_at is null
      order by 6 nulls last, 2, 3
    `);
    return ((rows as any[] | null) ?? []).map((r) => ({
      id: String(r.id), type: r.t === "country" ? "country" : "city", name: String(r.name ?? r.code ?? "—"), code: r.code ?? null,
      countryId: r.country_id ? String(r.country_id) : null, countryName: r.country_name ?? null, currency: String(r.currency || "USD")
    }));
  } catch {
    return [];
  }
}

/** Which branches this login may open on the branch dashboard. */
export function allowedBranches(session: ErpSession, all: BranchOption[]): BranchOption[] {
  if (session.isSuperAdmin || session.isGlobalScope) return all;
  const own = new Set([...session.cityBranchIds, ...session.countryBranchIds]);
  const countryAdmin = session.roles.some((r) => ["country_admin", "business_super_admin", "country_operations_admin"].includes(r));
  return all.filter((b) => own.has(b.id) || (countryAdmin && b.countryId && session.countryIds.includes(b.countryId)));
}

export async function loadBranchDashboard(session: ErpSession, branch: BranchOption): Promise<BranchDashboardData> {
  const col = branch.type === "city" ? "city_branch_id" : "country_branch_id";
  const cur = branch.currency.toUpperCase();
  try {
    const data = await withLocalPg(async (sql) => {
      const q = async <T = any>(p: Promise<unknown>, fallback: T[] = []): Promise<T[]> => {
        try {
          return (await p) as T[];
        } catch {
          return fallback;
        }
      };
      const scope = sql(col);

      const [info] = await q(
        branch.type === "city"
          ? sql`select co.name country_name, cb.name parent_name from city_branches b left join countries co on co.id = b.country_id left join country_branches cb on cb.id = b.country_branch_id where b.id = ${branch.id}`
          : sql`select co.name country_name, null parent_name from country_branches b left join countries co on co.id = b.country_id where b.id = ${branch.id}`
      );

      const rates = await q(sql`
        select distinct on (upper(currency_code)) upper(currency_code) currency, coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0))::float8 rate
        from daily_usd_rates
        where deleted_at is null and currency_code is not null and coalesce(nullif(selling_rate, 0), nullif(buying_rate, 0)) is not null
        order by upper(currency_code), (superseded_at is null) desc, rate_date desc, effective_from desc nulls last, created_at desc
      `);

      // cash / bank ledgers of this branch (balance per ledger, for the investment filter)
      const cbCodes = await q(cashBankCategoryCodesSql(sql));
      const ledgers = await q(sql`
        select l.id, upper(coalesce(nullif(trim(l.currency), ''), ea.currency, ${cur})) currency, coalesce(l.current_balance, 0)::float8 balance,
          ea.category, ea.name, l.name ledger_name, ea.bank_id, ea.kind
        from ledgers l join enterprise_accounts ea on ea.id = l.enterprise_account_id and ea.deleted_at is null
        where l.deleted_at is null and l.${scope} = ${branch.id}
          and ${cashBankPrefilterSql(sql, "ea", "l")}
      `);

      // today's cash / bank movements (debit on a cash/bank ledger = money in, credit = money out)
      const todayLines = await q(sql`
        select e.id entry_id, upper(coalesce(nullif(trim(l.currency), ''), e.original_currency_code, ${cur})) currency,
          ea.category, ea.name, lg.name ledger_name, ea.bank_id, ea.kind,
          coalesce(l.debit, 0)::float8 debit, coalesce(l.credit, 0)::float8 credit
        from roznamcha_entries e
        join roznamcha_lines l on l.roznamcha_entry_id = e.id
        left join ledgers lg on lg.id = l.ledger_id
        join enterprise_accounts ea on ea.id = coalesce(l.enterprise_account_id, lg.enterprise_account_id)
        where e.deleted_at is null and e.entry_date = current_date and e.${scope} = ${branch.id}
          and ${cashBankPrefilterSql(sql, "ea", "lg")}
      `);

      const roz = await q(sql`
        select e.id, coalesce(e.branch_serial, e.entry_serial, e.voucher_no, e.journal_no, e.super_admin_serial) no, e.created_at,
          coalesce(e.entry_category, e.source_module) category, e.narration, e.status,
          coalesce(sum(l.debit), 0)::float8 debit, coalesce(sum(l.credit), 0)::float8 credit,
          coalesce(e.original_currency_code, max(l.currency)) currency, pr.full_name user_name, pr.user_code
        from roznamcha_entries e left join roznamcha_lines l on l.roznamcha_entry_id = e.id
        left join profiles pr on pr.id = e.created_by
        where e.deleted_at is null and e.entry_date = current_date and e.${scope} = ${branch.id}
        group by e.id, pr.full_name, pr.user_code order by e.created_at desc limit 500
      `);

      // every bill of the branch: local value (branch currency) + what is needed for its open share — see lib/dashboard/money.ts
      const orders = await q(sql`
        select 'sale' k, created_at, total_goods_local, order_total, total_goods_original, remaining_amount remaining, coalesce(paid_amount, 0) paid
        from sales_orders where deleted_at is null and ${scope} = ${branch.id}
        union all
        select 'purchase', created_at, total_goods_local, order_total, total_goods_original, remaining_due,
          (coalesce(advance_paid, 0) + coalesce(remaining_paid, 0) + coalesce(credit_amount, 0))
        from purchase_orders where deleted_at is null and ${scope} = ${branch.id}
      `);

      const monthly = await q(sql`
        select extract(year from m)::int y, (extract(month from m)::int - 1) mo
        from generate_series(date_trunc('month', now() at time zone 'utc') - interval '11 months', date_trunc('month', now() at time zone 'utc'), interval '1 month') m order by m
      `);

      const warehouses = await q(sql`
        select b.warehouse_id id, coalesce(w.warehouse_name, w.name_en, w.warehouse_code) name, w.warehouse_code code,
          coalesce(sum(b.quantity_on_hand), 0)::float8 qty, coalesce(sum(b.quantity_available), 0)::float8 available,
          (array_agg(p.product_name order by b.quantity_on_hand desc nulls last) filter (where p.product_name is not null and coalesce(b.quantity_on_hand, 0) > 0))[1:3] goods
        from product_inventory_balances b
        left join warehouses w on w.id = b.warehouse_id
        left join products p on p.id = b.product_id
        where b.${scope} = ${branch.id} and b.warehouse_id is not null
        group by b.warehouse_id, w.warehouse_name, w.name_en, w.warehouse_code
        having coalesce(sum(b.quantity_on_hand), 0) <> 0
        order by 4 desc limit 12
      `);

      const [loadCount] = await q(sql`select count(*)::int n from purchase_loading_records where deleted_at is null and ${scope} = ${branch.id} and loading_status in ('pending', 'loaded')`, [{ n: 0 }]);
      const loadings = await q(sql`
        select id, coalesce(loading_batch_no, loading_record_no) no, coalesce(nullif(lot_name, ''), purchase_order_no) goods,
          coalesce(loaded_quantity, total_quantity, 0)::float8 qty, loading_status status, customs_status customs,
          coalesce(actual_arrival_date, expected_arrival_date) eta, container_number container
        from purchase_loading_records
        where deleted_at is null and ${scope} = ${branch.id} and loading_status in ('pending', 'loaded')
        order by coalesce(expected_arrival_date, created_at::date) asc nulls last, created_at desc limit 8
      `);

      const [apprCount] = await q(sql`select count(*)::int n from approval_requests where deleted_at is null and status = 'pending' and ${scope} = ${branch.id}`, [{ n: 0 }]);
      const approvals = await q(sql`
        select id, request_no, action::text action, target_table, created_at from approval_requests
        where deleted_at is null and status = 'pending' and ${scope} = ${branch.id} order by created_at desc limit 6
      `);

      const [userCount] = await q(sql`
        select count(distinct a.user_id)::int n,
          count(distinct a.user_id) filter (where d.last_seen_at > now() - interval '5 minutes' and coalesce(d.status, 'online') <> 'offline')::int online
        from user_role_assignments a left join dgt_presence d on d.user_id = a.user_id
        where a.is_active = true and a.deleted_at is null and a.${scope} = ${branch.id}
      `, [{ n: 0, online: 0 }]);
      const live = await q(sql`
        select distinct on (p.id) p.id user_id, p.full_name, p.user_code, d.last_seen_at
        from user_role_assignments a join dgt_presence d on d.user_id = a.user_id join profiles p on p.id = a.user_id
        where a.is_active = true and a.deleted_at is null and a.${scope} = ${branch.id} and p.deleted_at is null
          and coalesce(d.status, 'online') <> 'offline' and d.last_seen_at > now() - interval '5 minutes'
        order by p.id, d.last_seen_at desc limit 8
      `);

      return { info, rates, cbCodes, ledgers, todayLines, roz, orders, monthly, warehouses, loadCount, loadings, apprCount, approvals, userCount, live };
    });
    if (!data) return emptyBranchData(branch, "Database not available");

    // currency conversion into the branch currency via the USD rates (1 USD = rate units)
    const rateOf = new Map<string, number>((data.rates as any[]).map((r) => [String(r.currency), num(r.rate)]));
    rateOf.set("USD", 1);
    const unconverted = new Set<string>();
    const toBranch = (value: number, currency: string | null | undefined): number => {
      const c = String(currency || cur).toUpperCase();
      if (!value || c === cur) return value;
      const from = rateOf.get(c), to = rateOf.get(cur);
      if (!from || !to) {
        unconverted.add(c);
        return 0;
      }
      return (value / from) * to;
    };

    // investment-hidden ledgers / entries are not counted for a non Super Admin
    const ledgerRows = await filterInvestmentRows(session, "ledger", data.ledgers as any[], (r: any) => String(r.id));
    const rozRows = await filterInvestmentRows(session, "entry", data.roz as any[], (r: any) => String(r.id));
    const lineRows = await filterInvestmentRows(session, "entry", data.todayLines as any[], (r: any) => String(r.entry_id));

    const extraCodes = (data.cbCodes as any[]).map((r) => String(r.code));
    const kindOf = (r: any) => classifyCashBank({ category: r.category, name: r.name, ledgerName: r.ledger_name, bankId: r.bank_id, kind: r.kind }, extraCodes);
    let cash = 0, bank = 0;
    for (const r of ledgerRows as any[]) {
      const kind = kindOf(r);
      if (!kind) continue;
      const v = toBranch(num(r.balance), r.currency);
      if (kind === "bank") bank += v;
      else cash += v;
    }
    const today = { entries: rozRows.length, cashIn: 0, cashOut: 0, bankIn: 0, bankOut: 0 };
    for (const r of lineRows as any[]) {
      const kind = kindOf(r);
      if (!kind) continue;
      const d = toBranch(num(r.debit), r.currency), c = toBranch(num(r.credit), r.currency);
      if (kind === "bank") { today.bankIn += d; today.bankOut += c; }
      else { today.cashIn += d; today.cashOut += c; }
    }
    // bills: local value is already in the branch currency; open part = open share (unit of remaining detected)
    let receivable = 0, payable = 0, salesBills = 0, purchaseBills = 0;
    const byMonth = new Map<string, { sales: number; purchases: number }>();
    for (const r of data.orders as any[]) {
      const local = billLocalValue(r.total_goods_local, r.order_total);
      const open = local * billOpenShare({ remaining: r.remaining, paid: r.paid, original: r.total_goods_original, local });
      const t = new Date(r.created_at instanceof Date ? r.created_at : String(r.created_at ?? "")).getTime();
      const ym = Number.isFinite(t) ? `${new Date(t).getUTCFullYear()}-${new Date(t).getUTCMonth()}` : "";
      const m = byMonth.get(ym) ?? { sales: 0, purchases: 0 };
      if (r.k === "sale") { receivable += open; salesBills += 1; m.sales += local; }
      else { payable += open; purchaseBills += 1; m.purchases += local; }
      if (ym) byMonth.set(ym, m);
    }
    const monthly = (data.monthly as any[]).map((r) => {
      const m = byMonth.get(`${num(r.y)}-${num(r.mo)}`);
      return { year: num(r.y), month: num(r.mo), sales: m?.sales ?? 0, purchases: m?.purchases ?? 0 };
    });

    const info: any = data.info ?? {};
    return {
      error: null,
      branch: { id: branch.id, type: branch.type, name: branch.name, code: branch.code, currency: cur, countryName: info.country_name ?? branch.countryName, parentName: info.parent_name ?? null },
      today,
      fin: { receivable, payable, cash, bank, salesBills, purchaseBills, unconverted: [...unconverted].sort() },
      monthly,
      roz: {
        total: rozRows.length,
        items: (rozRows as any[]).slice(0, 12).map((r) => ({
          id: String(r.id), no: r.no ?? null, createdAt: iso(r.created_at), category: r.category ?? null, narration: r.narration ?? null,
          status: r.status ?? null, debit: num(r.debit), credit: num(r.credit), currency: r.currency ?? null,
          userName: r.user_name ?? null, userCode: r.user_code ?? null
        }))
      },
      warehouses: (data.warehouses as any[]).map((r) => ({
        id: String(r.id), name: String(r.name ?? r.code ?? "—"), code: r.code ?? null, goods: Array.isArray(r.goods) ? r.goods.map(String) : [], qty: num(r.qty), available: num(r.available)
      })),
      loadings: {
        total: num((data.loadCount as any)?.n),
        items: (data.loadings as any[]).map((r) => ({
          id: String(r.id), no: r.no ?? null, goods: r.goods ?? null, qty: num(r.qty), status: String(r.status ?? ""), customs: r.customs ?? null, eta: day(r.eta), container: r.container ?? null
        }))
      },
      approvals: {
        total: num((data.apprCount as any)?.n),
        items: (data.approvals as any[]).map((r) => ({ id: String(r.id), requestNo: r.request_no ?? null, action: String(r.action ?? ""), target: r.target_table ?? null, createdAt: iso(r.created_at) }))
      },
      users: {
        total: num((data.userCount as any)?.n),
        online: num((data.userCount as any)?.online),
        items: (data.live as any[]).map((r) => ({ userId: String(r.user_id), name: r.full_name ?? null, code: r.user_code ?? null, lastSeen: iso(r.last_seen_at) }))
      }
    };
  } catch (error) {
    return emptyBranchData(branch, error instanceof Error ? error.message : "Unable to load the live database.");
  }
}

/** A login that may not see amounts never receives them (field-level financial permission). */
export function hideBranchFinancials(d: BranchDashboardData): BranchDashboardData {
  return {
    ...d,
    today: { ...d.today, cashIn: 0, cashOut: 0, bankIn: 0, bankOut: 0 },
    fin: { receivable: 0, payable: 0, cash: 0, bank: 0, salesBills: d.fin.salesBills, purchaseBills: d.fin.purchaseBills, unconverted: [] },
    monthly: d.monthly.map((m) => ({ ...m, sales: 0, purchases: 0 })),
    roz: { total: d.roz.total, items: d.roz.items.map((r) => ({ ...r, debit: 0, credit: 0 })) }
  };
}
