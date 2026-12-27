"use client";

import React, { useState, useMemo, useCallback } from "react";
import { PagePrintMenu } from "@/components/layout/page-print-menu";
import Link from "next/link";
import type { Route } from "next";
import {
  Globe, Building2, Users2, Users, Building, Activity,
  ShoppingCart, ShoppingBag, Wallet, CreditCard, TrendingUp, Coins,
  ChevronDown, X, Ship
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoTopBar, demoGhostBtn, demoNewBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { DemoKpiCards } from "@/features/settings/components/demo-list-helpers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import {
  SuperAdminOverviewCharts,
  type CountryFinancialSummary,
  type MonthlyFinancialSummary
} from "@/features/dashboard/components/super-admin-overview-charts";
import { SyncLedgersButton } from "@/features/dashboard/components/sync-ledgers-button";
import { SuperAdminDashboardSettingsPanel, DashboardWidget } from "@/features/dashboard/components/super-admin-dashboard-settings";

export interface DashboardV20Data {
  counts: {
    countries: number;
    branches: number;
    users: number;
    customers: number;
    suppliers: number;
    purchasesCount: number;
  };
  totals: {
    sales: number;
    purchases: number;
    debit: number;
    credit: number;
    balance: number;
    /** the one currency of the ledgers, "MIXED" when they differ, null when there are none */
    ledgerCurrency?: string | null;
  };
  activeUsers: number;
  countries: CountryFinancialSummary[];
  companies?: { id: string; name: string }[];
  monthly: MonthlyFinancialSummary[];
  error: string | null;
}

function money(value: number) {
  const rounded = Math.round(value);
  const formatted = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.abs(rounded));
  return `${rounded < 0 ? "-" : ""}$${formatted}`;
}

function formatDate(d: Date, lang: string): string {
  try {
    const day = String(d.getDate()).padStart(2, "0");
    const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
    const rawMonth = months[d.getMonth()] ?? MONTHS_SHORT.en[d.getMonth()];
    const month = lang === "en" ? rawMonth.toUpperCase() : rawMonth;
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  } catch {
    return "";
  }
}

export function SuperAdminV20DashboardView({ data }: { data: DashboardV20Data }) {
  const lang = useActiveLanguage();
  const rtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tt = useCallback((key: string, fallback: string) => t(lang, key, fallback), [lang]);

  // V20 Scope / Filter State
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedBusiness, setSelectedBusiness] = useState("all");
  const [selectedRole, setSelectedRole] = useState("Super Admin");
  const [selectedCountry, setSelectedCountry] = useState("all");
  const [appliedCountry, setAppliedCountry] = useState("all");

  const todayStr = useMemo(() => formatDate(new Date(), lang), [lang]);

  const handleApply = () => {
    setAppliedCountry(selectedCountry);
    setFlyoutOpen(false);
  };

  const handleReset = () => {
    setSelectedBusiness("all");
    setSelectedRole("Super Admin");
    setSelectedCountry("all");
    setAppliedCountry("all");
    setFlyoutOpen(false);
  };

  // Filter calculations based on applied country
  const filteredData = useMemo(() => {
    if (appliedCountry === "all") return data;
    const matched = data.countries.find((c) => c.id === appliedCountry);
    if (!matched) return data;

    return {
      ...data,
      counts: {
        ...data.counts,
        countries: 1,
        branches: matched.totalBranches,
        users: matched.totalUsers
      },
      totals: {
        sales: matched.totalSales,
        purchases: matched.totalPurchases,
        debit: matched.totalDebit,
        credit: matched.totalCredit,
        balance: matched.totalLedgerBalance,
        ledgerCurrency: matched.ledgerCurrency ?? null
      }
    };
  }, [data, appliedCountry]);

  // V20 Key Business Indicators (6 vibrant cards)
  const kpis = [
    {
      icon: <Globe />,
      id: "countries",
      label: tt("dash.total_countries", "Active Countries"),
      value: filteredData.counts.countries || 0,
      bg: "bg-[#087ef1]",
      subtitle: tt("dash.live_records", "Live data")
    },
    {
      id: "branches",
      label: tt("dash.total_branches", "Active Branches"),
      value: filteredData.counts.branches || 0,
      bg: "bg-[#03ba8b]",
      subtitle: tt("dash.live_records", "Live data")
    },
    {
      icon: <Users2 />,
      id: "customers",
      label: tt("dash.total_customers", "Customers"),
      value: filteredData.counts.customers || 0,
      bg: "bg-[#8253dd]",
      subtitle: tt("dash.live_records", "Live data")
    },
    {
      id: "suppliers",
      label: tt("dash.companies_suppliers", "Companies / Suppliers"),
      value: filteredData.counts.suppliers || 0,
      bg: "bg-[#ff9113]",
      subtitle: tt("dash.live_records", "Live data")
    },
    {
      icon: <ShoppingCart />,
      id: "purchases",
      label: tt("nav.purchases", "Purchase Bookings"),
      value: filteredData.counts.purchasesCount || 0,
      bg: "bg-[#f43d59]",
      subtitle: tt("dash.live_records", "Live data")
    },
    {
      id: "users",
      label: tt("dash.active_users", "Active Users"),
      value: filteredData.activeUsers || filteredData.counts.users || 0,
      bg: "bg-[#10a5c2]",
      subtitle: tt("dash.live_records", "Live data")
    }
  ];

  // Sales / purchases are USD sums (page.tsx). Ledger figures are in their own currency: one total only within ONE currency.
  const ledgerCurrency = filteredData.totals.ledgerCurrency ?? null;
  const ledgerMoney = (value: number) => {
    if (ledgerCurrency === "MIXED") return tt("dash.mixed_currencies", "Several currencies");
    if (!ledgerCurrency || ledgerCurrency === "USD") return money(value);
    const rounded = Math.round(value);
    return `${rounded < 0 ? "-" : ""}${ledgerCurrency} ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.abs(rounded))}`;
  };

  // V20 Financial Overview (6 white cards)
  const finances = [
    {
      icon: <TrendingUp />,
      id: "sales",
      title: tt("dash.total_sales", "Total Sales"),
      value: money(filteredData.totals.sales),
      subtext: tt("dash.live_records", "Live data")
    },
    {
      id: "purchases",
      title: tt("dash.total_purchase", "Total Purchases"),
      value: money(filteredData.totals.purchases),
      subtext: tt("dash.live_records", "Live data")
    },
    {
      icon: <Wallet />,
      id: "receivables",
      title: tt("dash.total_receivables", "Receivables"),
      value: ledgerMoney(filteredData.totals.debit),
      subtext: tt("dash.live_records", "Live data")
    },
    {
      id: "payables",
      title: tt("dash.total_payables", "Payables"),
      value: ledgerMoney(filteredData.totals.credit),
      subtext: tt("dash.live_records", "Live data")
    },
    {
      icon: <Coins />,
      id: "net_ledger",
      title: tt("dash.cash_balance", "Net Ledger"),
      value: ledgerMoney(filteredData.totals.debit - filteredData.totals.credit),
      subtext: tt("dash.live_records", "Live data")
    },
    {
      id: "ledger_balance",
      title: tt("dash.ledger_balance", "Ledger Balance"),
      value: ledgerMoney(filteredData.totals.balance),
      subtext: tt("dash.live_records", "Live data")
    }
  ];

  return (
    <div className="w-full space-y-4 pb-12 text-[#123a61] dark:text-slate-100" dir={rtl ? "rtl" : "ltr"}>
      {/* Thin demo top bar (owner-approved design): title · tagline · date · live sync · actions */}
      <DemoTopBar
        testId="super-admin-top"
        icon={<Globe />}
        title={tt("nav.super_admin_menu", "Super Admin Dashboard")}
        chips={[
          tt("dash.hero_tagline", "Import • Export • Shipping • Finance"),
          <span key="d" className="whitespace-nowrap">📅 {todayStr}</span>,
          <span key="l" className="flex items-center gap-1 text-emerald-200">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {tt("dash.live_sync", "Live Sync")}
          </span>,
        ]}
      >
              {/* Department Switcher: Shipping Line Dashboard */}
              <Link href={"/dashboard/super-admin/shipping-line" as Route} className={demoGhostBtn}>
                <Ship className="h-3.5 w-3.5 text-cyan-200" />
                <span>{translateHeader(lang, "Shipping Line Dashboard")}</span>
              </Link>

              {/* 1. Business / Admin Scope Flyout */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setFlyoutOpen((prev) => !prev);
                    setSettingsOpen(false);
                  }}
                  aria-expanded={flyoutOpen}
                  className={demoWhiteBtn}
                >
                  <span className="grid h-4 w-4 place-items-center rounded bg-indigo-50 text-[11px]">☷</span>
                  <span>
                    {appliedCountry !== "all"
                      ? data.countries.find((c) => c.id === appliedCountry)?.name || "Country Scoped"
                      : tt("dash.scope_business_admin", "Business / Admin")}
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${flyoutOpen ? "rotate-180" : ""}`} />
                </button>

              {/* Flyout Dialog (Centered Floating Modal, Never Clipped) */}
              {flyoutOpen && (
                <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-28 p-4 text-[#123a61] dark:text-slate-100 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
                  {/* Subtle click-outside backdrop */}
                  <div
                    className="fixed inset-0 -z-10"
                    onClick={() => setFlyoutOpen(false)}
                  />
                  <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-100 text-amber-800 text-sm font-black dark:bg-amber-950/60 dark:text-amber-400">
                          ☷
                        </span>
                        <div>
                          <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">
                            {tt("dash.dashboard_view", "Dashboard View")}
                          </span>
                          <strong className="text-sm font-black text-slate-800 dark:text-slate-100">
                            {tt("dash.scope_business_admin_country", "Business / Admin / Country")}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFlyoutOpen(false)}
                        className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={tt("common.close", "Close")}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="mt-4 space-y-3.5 text-xs">
                      <label className="block">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Business</span>
                        <select
                          value={selectedBusiness}
                          onChange={(e) => setSelectedBusiness(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="all">{data.companies?.[0]?.name || tt("purchase.damaan_business_group", "Damaan General Trading LLC")}</option>
                          {data.companies?.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Admin Role</span>
                        <select
                          value={selectedRole}
                          onChange={(e) => setSelectedRole(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="Super Admin">{tt("sarh.opt_super_admin", "Super Admin")}</option>
                          <option value="Country Admin">{tt("sarh.opt_country_admin", "Country Admin")}</option>
                          <option value="Branch Admin">{tt("sarh.opt_branch_admin", "Branch Admin")}</option>
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{tt("dash.total_countries", "Country")}</span>
                        <select
                          value={selectedCountry}
                          onChange={(e) => setSelectedCountry(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="all">{tt("audit.filter_all_countries", "All Countries")}</option>
                          {data.countries.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="mt-5 flex gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleReset}
                        className="text-slate-900 h-9 flex-1 text-xs font-bold"
                      >
                        {tt("common.reset", "Reset")}
                      </Button>
                      <Button
                        type="button"
                        onClick={handleApply}
                        className="h-9 flex-1 bg-blue-600 text-xs font-bold hover:bg-blue-700"
                      >
                        {tt("report.apply_filters", "Apply view")} ✓
                      </Button>
                    </div>

                    <small className="mt-3 block text-center text-[11px] text-slate-400">
                      Live ERP database connected
                    </small>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Dashboard Settings Button */}
            <SuperAdminDashboardSettingsPanel
              isOpen={settingsOpen}
              onOpenChange={(next) => {
                setSettingsOpen(next);
                if (next) setFlyoutOpen(false);
              }}
              className={demoGhostBtn}
            />

            {/* 3. Reloading / Sync Ledgers Button */}
            <SyncLedgersButton className={demoNewBtn} />
        <PagePrintMenu />
      </DemoTopBar>

      {/* 3. KEY BUSINESS INDICATORS (6 VIBRANT CARDS) */}
      <DashboardWidget id="kpis">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              {tt("dash.key_business_indicators", "Key Business Indicators")}
            </h2>
            <span className="text-[11px] font-bold text-slate-400 uppercase">
              {tt("dash.live_records", "Live records")}
            </span>
          </div>

          <DemoKpiCards items={kpis.map((kpi) => ({ label: kpi.label, sub: kpi.subtitle, value: kpi.value.toLocaleString(), icon: kpi.icon }))} />
        </section>
      </DashboardWidget>

      {/* 4. FINANCIAL OVERVIEW (6 CLEAN WHITE CARDS) */}
      <DashboardWidget id="finance">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              {tt("dash.financial_overview_live", "Financial Overview (Live Records)")}
            </h2>
          </div>

          {/* These totals are real ledger/order records — no "sample" wording and no growth arrow (there is no period comparison here). */}
          <DemoKpiCards items={finances.map((fin) => ({ label: fin.title, sub: fin.subtext, value: fin.value, icon: fin.icon }))} />
        </section>
      </DashboardWidget>

      {/* 5. BUSINESS ANALYTICS & REPORTS (CHARTS) */}
      <section className="space-y-2.5">
        <SuperAdminOverviewCharts
          countrySummaries={data.countries}
          monthlyFinancials={data.monthly}
        />
      </section>
    </div>
  );
}
