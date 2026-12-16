import { filterInvestmentRows } from "@/lib/investment/access";
import Link from "next/link";
import type { Route } from "next";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getCurrentErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { BranchAdminDashboardOverview } from "@/features/dashboard/components/branch-admin-dashboard-overview";
import { Building, GitBranch, MapPin } from "lucide-react";

export const metadata = { title: "City Branch Dashboard" };


type CustomerRow = {
  id: string;
  customer_name: string;
  company_name: string | null;
  mobile: string | null;
  email: string | null;
};

type LedgerRow = {
  id: string;
  name: string;
  code: string;
  current_balance: number;
  currency: string;
};

type RecentEntry = {
  id: string;
  voucher_no: string | null;
  entry_date: string | null;
  type: string | null;
  status: string | null;
  created_at: string | null;
  narration: string | null;
};

type BranchDashboardData = {
  branchName: string;
  branchCode: string;
  currency: string;
  todayCount: number;
  usersCount: number;
  customersCount: number;
  totalLedgersCount: number;
  purchaseTotal: number;
  salesTotal: number;
  purchaseCount: number;
  salesCount: number;
  cashBalance: number;
  bankBalance: number;
  pendingPayments: number;
  productsCount: number;
  ledgers: LedgerRow[];
  customers: CustomerRow[];
  recentRoznamcha: RecentEntry[];
  databaseReady: boolean;
  error: string | null;
};

type BranchOption = {
  id: string;
  name: string;
  code: string;
  type: "country" | "city";
  cityName?: string;
  countryName?: string;
  currency: string;
};

async function loadAllBranchesList(): Promise<BranchOption[]> {
  try {
    const supabase = createSupabaseAdminClient() as any;
    const [countryBranchesRes, cityBranchesRes, countriesRes] = await Promise.all([
      supabase.from("country_branches").select("id, name, code, country_id, local_currency").is("deleted_at", null),
      supabase.from("city_branches").select("id, name, code, city_name, country_id, local_currency").is("deleted_at", null),
      supabase.from("countries").select("id, name").is("deleted_at", null)
    ]);

    const countryMap = new Map<string, string>();
    for (const c of (countriesRes.data ?? [])) {
      countryMap.set(c.id, c.name);
    }

    const options: BranchOption[] = [];

    for (const cb of (countryBranchesRes.data ?? [])) {
      options.push({
        id: cb.id,
        name: cb.name || "Main Branch",
        code: cb.code || "MBR",
        type: "country",
        countryName: countryMap.get(cb.country_id) || "Global",
        currency: cb.local_currency || "USD"
      });
    }

    for (const ctb of (cityBranchesRes.data ?? [])) {
      options.push({
        id: ctb.id,
        name: ctb.name || ctb.city_name || "City Branch",
        code: ctb.code || "CBR",
        type: "city",
        cityName: ctb.city_name,
        countryName: countryMap.get(ctb.country_id) || "Global",
        currency: ctb.local_currency || "USD"
      });
    }

    return options;
  } catch {
    return [];
  }
}

async function loadBranchDashboardData(
  sessionCountryBranchId: string | null,
  sessionCityBranchId: string | null
): Promise<BranchDashboardData> {
  try {
    const supabase = createSupabaseAdminClient() as any;

    let branchName = "Branch Scoped";
    let branchCode = "BR";
    let countryId = "";
    let currency = "USD";
    let queryField = "";
    let queryValue = "";

    if (sessionCityBranchId) {
      const res = await supabase
        .from("city_branches")
        .select("name, code, country_id, local_currency")
        .eq("id", sessionCityBranchId)
        .maybeSingle();
      branchName = res.data?.name || "City Branch";
      branchCode = res.data?.code || "CBR";
      countryId = res.data?.country_id || "";
      currency = res.data?.local_currency || "USD";
      queryField = "city_branch_id";
      queryValue = sessionCityBranchId;
    } else if (sessionCountryBranchId) {
      const res = await supabase
        .from("country_branches")
        .select("name, code, country_id, local_currency")
        .eq("id", sessionCountryBranchId)
        .maybeSingle();
      branchName = res.data?.name || "Main Branch";
      branchCode = res.data?.code || "MBR";
      countryId = res.data?.country_id || "";
      currency = res.data?.local_currency || "USD";
      queryField = "country_branch_id";
      queryValue = sessionCountryBranchId;
    } else {
      throw new Error("No branch scope configuration found in active user session");
    }

    const todayStr = new Date().toISOString().split("T")[0];

    // Each aggregate is resolved independently — one failing query (a lagging
    // migration, a permission quirk on one table) must not blank the whole
    // dashboard. A rejected/errored query contributes 0 for its own metric only.
    const q = <T,>(p: PromiseLike<T>): Promise<{ data: any; count: number | null; error: any }> =>
      Promise.resolve(p).then(
        (r: any) => ({ data: r?.data ?? null, count: r?.count ?? null, error: r?.error ?? null }),
        (e: any) => ({ data: null, count: null, error: e })
      );

    const [
      todayPostings,
      usersRes,
      customersCountRes,
      ledgersRes,
      customersRes,
      recentRows,
      purchaseRows,
      salesRows,
      productsCountRes
    ] = await Promise.all([
      q(supabase.from("roznamcha_entries").select("id", { count: "exact", head: true }).eq(queryField, queryValue).eq("entry_date", todayStr).is("deleted_at", null)),
      q(supabase.from("user_role_assignments").select("user_id", { count: "exact", head: true }).eq(queryField, queryValue).eq("is_active", true).is("deleted_at", null)),
      q(supabase.from("clearing_customer_orders").select("customer_id").eq(queryField, queryValue).is("deleted_at", null).limit(5000)),
      q(supabase.from("ledgers").select("id, name, code, current_balance, currency").eq(queryField, queryValue).is("deleted_at", null).order("code")),
      q(supabase.from("clearing_customer_orders").select("customer_id, customer_name").eq(queryField, queryValue).is("deleted_at", null).order("created_at", { ascending: false }).limit(200)),
      q(supabase
        .from("roznamcha_entries")
        .select("id, voucher_no, entry_date, type, status, created_at, narration")
        .eq(queryField, queryValue)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(8)),
      q(supabase.from("purchase_orders").select("order_total, payment_status, status").eq(queryField, queryValue).is("deleted_at", null)),
      q(supabase.from("sales_orders").select("order_total, payment_status, sales_status").eq(queryField, queryValue).is("deleted_at", null)),
      q(supabase.from("products").select("id", { count: "exact", head: true }).eq(queryField, queryValue).is("deleted_at", null))
    ]);

    for (const [label, r] of Object.entries({ todayPostings, usersRes, customersCountRes, ledgersRes, customersRes, recentRows, purchaseRows, salesRows, productsCountRes })) {
      if ((r as any).error) console.warn(`[city dashboard] ${label} query failed:`, (r as any).error?.message ?? (r as any).error);
    }

    const viewer = await getCurrentErpSession();
    const rawLedgers = viewer ? await filterInvestmentRows(viewer, "ledger", ledgersRes.data as any[], (l: any) => l.id) : [];
    recentRows.data = viewer ? await filterInvestmentRows(viewer, "entry", recentRows.data as any[], (r: any) => r.id) : [];
    const purchaseTotal = (purchaseRows.data ?? []).reduce((sum: number, row: any) => sum + Number(row.order_total || 0), 0);
    const salesTotal = (salesRows.data ?? []).reduce((sum: number, row: any) => sum + Number(row.order_total || 0), 0);
    const cashBalance = rawLedgers
      .filter((l: any) => `${l.name || ""} ${l.code || ""}`.toLowerCase().includes("cash"))
      .reduce((sum: number, l: any) => sum + Number(l.current_balance || 0), 0);
    const bankBalance = rawLedgers
      .filter((l: any) => `${l.name || ""} ${l.code || ""}`.toLowerCase().includes("bank"))
      .reduce((sum: number, l: any) => sum + Number(l.current_balance || 0), 0);

    const ledgers: LedgerRow[] = rawLedgers.map((l: any) => ({
      id: l.id,
      name: l.name,
      code: l.code,
      current_balance: Number(l.current_balance || 0),
      currency: l.currency || currency
    }));

    // distinct customers that have an order in this branch
    const seenCustomers = new Map<string, CustomerRow>();
    for (const c of customersRes.data ?? []) {
      const id = String(c.customer_id ?? c.customer_name ?? "");
      if (id && !seenCustomers.has(id)) seenCustomers.set(id, { id, customer_name: c.customer_name ?? null, company_name: null, mobile: null, email: null } as CustomerRow);
    }
    const customers: CustomerRow[] = [...seenCustomers.values()].slice(0, 8);
    const branchCustomerCount = new Set((customersCountRes.data ?? []).map((c: any) => String(c.customer_id ?? ""))).size;

    const recentRoznamcha: RecentEntry[] = (recentRows.data ?? []).map((row: any) => ({
      id: row.id,
      voucher_no: row.voucher_no,
      entry_date: row.entry_date,
      type: row.type,
      status: row.status,
      created_at: row.created_at,
      narration: row.narration
    }));

    return {
      branchName,
      branchCode,
      currency,
      todayCount: todayPostings.count || 0,
      usersCount: usersRes.count || 0,
      customersCount: branchCustomerCount,
      totalLedgersCount: ledgers.length,
      purchaseTotal,
      salesTotal,
      purchaseCount: purchaseRows.data?.length || 0,
      salesCount: salesRows.data?.length || 0,
      cashBalance,
      bankBalance,
      pendingPayments: Math.max(purchaseTotal - salesTotal, 0),
      productsCount: productsCountRes.count || 0,
      ledgers,
      customers,
      recentRoznamcha,
      databaseReady: true,
      error: null
    };
  } catch (error) {
    return {
      branchName: "Branch Dashboard",
      branchCode: "BR",
      currency: "USD",
      todayCount: 0,
      usersCount: 0,
      customersCount: 0,
      totalLedgersCount: 0,
      purchaseTotal: 0,
      salesTotal: 0,
      purchaseCount: 0,
      salesCount: 0,
      cashBalance: 0,
      bankBalance: 0,
      pendingPayments: 0,
      productsCount: 0,
      ledgers: [],
      customers: [],
      recentRoznamcha: [],
      databaseReady: false,
      error: error instanceof Error ? error.message : "Failed to load branch data"
    };
  }
}

export default async function CityDashboardPage(props: { searchParams?: Promise<{ branchId?: string; type?: string }> }) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const lang = await getRequestLanguage();
  const session = await getCurrentErpSession();
  const isSuperAdmin = Boolean(session?.isSuperAdmin || session?.roles.includes("super_admin"));

  const allBranches = await loadAllBranchesList();

  let cityBranchId = session?.cityBranchIds?.[0] || null;
  let countryBranchId = session?.countryBranchIds?.[0] || null;

  if (isSuperAdmin) {
    if (searchParams.branchId) {
      const selected = allBranches.find((b) => b.id === searchParams.branchId);
      if (selected?.type === "city") {
        cityBranchId = selected.id;
        countryBranchId = null;
      } else if (selected?.type === "country") {
        countryBranchId = selected.id;
        cityBranchId = null;
      } else {
        // Fallback default
        cityBranchId = searchParams.branchId;
        countryBranchId = null;
      }
    } else if (allBranches.length > 0) {
      const first = allBranches[0];
      if (first.type === "city") {
        cityBranchId = first.id;
        countryBranchId = null;
      } else {
        countryBranchId = first.id;
        cityBranchId = null;
      }
    }
  }

  if (!cityBranchId && !countryBranchId) {
    return (
      <div className="p-6">
        <Card className="border-amber-200 bg-amber-50 text-amber-900">
          <CardContent className="p-4">
            <h2 className="text-lg font-bold">{t(lang, "cpage.branch_access_required", "Branch Access Required")}</h2>
            <p className="mt-1 text-sm">{t(lang, "cpage.branch_access_desc", "Your user role does not have an assigned City Branch or Country Branch. Please contact administration to assign your branch location.")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const loaded = await loadBranchDashboardData(countryBranchId, cityBranchId);
  // Field-level financial permission: a login that may not see amounts never RECEIVES them (the RSC payload carries zeros and
  // empty ledger / transaction lists) and the overview hides the financial cards instead of showing misleading zeros.
  const financialsHidden = !isSuperAdmin && session?.canViewFinancials === false;
  const data = financialsHidden
    ? { ...loaded, purchaseTotal: 0, salesTotal: 0, cashBalance: 0, bankBalance: 0, pendingPayments: 0, purchaseCount: 0, salesCount: 0, ledgers: [], recentRoznamcha: [], totalLedgersCount: 0, todayCount: 0 }
    : loaded;
  const activeBranchId = cityBranchId || countryBranchId;

  return (
    <div className="space-y-6">
      {/* Super Admin Branch Switcher Bar */}
      {isSuperAdmin && allBranches.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              {t(lang, "cpage.city_branch_scope", "City / Branch Scope:")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {allBranches.map((b) => (
              <Button
                key={b.id}
                asChild
                size="sm"
                variant={activeBranchId === b.id ? "default" : "outline"}
                className="h-8 rounded-lg text-xs font-bold"
              >
                <Link href={`/dashboard/city?branchId=${b.id}&type=${b.type}` as Route}>
                  {b.name} ({b.countryName || b.currency})
                </Link>
              </Button>
            ))}
          </div>
        </div>
      )}

      {!data.databaseReady ? (
        <Card className="border-red-200 bg-red-50 text-red-900 dark:border-red-950/40 dark:bg-red-950/20 dark:text-red-300">
          <CardContent className="p-4 text-sm font-semibold">
            {t(lang, "cpage.branch_load_error", "Branch data could not load:")} {data.error}
          </CardContent>
        </Card>
      ) : null}
      <BranchAdminDashboardOverview data={{ ...data, branchId: activeBranchId || undefined, canSwitchToShipping: true }} financialsHidden={financialsHidden} />
    </div>
  );
}
