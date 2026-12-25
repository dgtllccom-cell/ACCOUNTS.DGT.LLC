"use client";

import { printDomFragmentViaModal, printScreen } from "@/lib/reports/print-dom-fragment";
import { useState, useEffect, useMemo, useCallback } from "react";
import { Globe, Search, ChevronDown, Users, Building2, FileText, DollarSign, Download, Printer, Columns3, Calendar, ArrowUpRight, Filter, BarChart3, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { listCountries, type LocationCountry } from "@/features/locations/location-api";
import { apiGet } from "@/lib/api/client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { getLanguageDirection } from "@/lib/i18n/languages";
import { Th } from "@/components/ui/translated-th";

import { DemoTopBar, DemoCard, DemoBigFigure, DemoRows, DemoTileRow, DemoTile, DemoListBar, DemoChip, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsBox } from "@/features/reports/components/demo-page-parts";
interface CountryPerformanceRow {
  id: string;
  name: string;
  iso2: string;
  currencyCode: string;
  totalBranches: number;
  activeBranches: number;
  totalUsers: number;
  status: "ACTIVE" | "INACTIVE";
}

interface LedgerSummary {
  totalRecords: number;
  totalCredit: number;
  totalDebit: number;
  posted: number;
  pending: number;
}

interface SuperAdminReportViewProps {
  viewerName?: string;
  viewerId?: string;
  viewerRole?: string;
}

export function SuperAdminReportView({
  viewerName = "SUPER ADMIN",
  viewerId = "00000000-0000-0000-0000-000000000001",
  viewerRole = "GLOBAL"
}: SuperAdminReportViewProps) {
  const activeLang = useActiveLanguage();
  const lang = activeLang || "en";
  const isRtl = getLanguageDirection(lang) === "rtl";
  const tt = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);

  // Filter states
  const [selectedReport, setSelectedReport] = useState("super-admin-reports");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState("all");
  const [selectedRole, setSelectedRole] = useState("all");
  const [selectedCountryId, setSelectedCountryId] = useState("all");
  const [selectedBranchId, setSelectedBranchId] = useState("all");
  const [selectedCurrency, setSelectedCurrency] = useState("USD");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [columnsModalOpen, setColumnsModalOpen] = useState(false);

  // Data states
  const [countries, setCountries] = useState<LocationCountry[]>([]);
  const [countryRows, setCountryRows] = useState<CountryPerformanceRow[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<LedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentDateTime, setCurrentDateTime] = useState("");

  // Visible columns
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    index: true,
    country: true,
    totalBranches: true,
    activeBranches: true,
    totalUsers: true,
    status: true,
    actions: true
  });

  // Clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const options: Intl.DateTimeFormatOptions = {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      };
      setCurrentDateTime(now.toLocaleDateString("en-GB", options));
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch real data - no fabricated/hardcoded numbers.
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const countryList = await listCountries();
      setCountries(countryList);

      const overviewQp = new URLSearchParams({
        reportType: "country-overview",
        countryId: selectedCountryId === "all" ? "" : selectedCountryId,
        lang
      });
      const ledgerQp = new URLSearchParams({
        reportType: "ledger",
        countryId: selectedCountryId === "all" ? "" : selectedCountryId,
        currency: selectedCurrency,
        limit: "2000",
        lang
      });

      const [overviewRes, ledgerRes] = await Promise.all([
        apiGet<any>(`/api/erp/reports/super-admin?${overviewQp.toString()}`).catch(() => null),
        apiGet<any>(`/api/erp/reports/super-admin?${ledgerQp.toString()}`).catch(() => null)
      ]);

      const rows: CountryPerformanceRow[] = Array.isArray(overviewRes?.data)
        ? overviewRes.data.map((r: any) => ({
            id: r.id,
            name: r.name,
            iso2: r.iso2 || "GL",
            currencyCode: r.currencyCode || "USD",
            totalBranches: Number(r.totalBranches ?? 0),
            activeBranches: Number(r.activeBranches ?? 0),
            totalUsers: Number(r.totalUsers ?? 0),
            status: r.status === "ACTIVE" ? "ACTIVE" : "INACTIVE"
          }))
        : [];
      setCountryRows(rows);

      if (ledgerRes?.summary) {
        setLedgerSummary({
          totalRecords: Number(ledgerRes.summary.records ?? 0),
          totalCredit: Number(ledgerRes.summary.totalCredit ?? 0),
          totalDebit: Number(ledgerRes.summary.totalDebit ?? 0),
          posted: Number(ledgerRes.summary.posted ?? 0),
          pending: Number(ledgerRes.summary.pending ?? 0)
        });
      } else {
        setLedgerSummary(null);
      }
    } catch (err) {
      console.error("Failed to load Super Admin report data:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCountryId, selectedCurrency, lang]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Filtered country performance
  const filteredCountryRows = useMemo(() => {
    if (!searchQuery.trim()) return countryRows;
    const q = searchQuery.toLowerCase().trim();
    return countryRows.filter(
      r =>
        r.name.toLowerCase().includes(q) ||
        r.currencyCode.toLowerCase().includes(q) ||
        r.iso2.toLowerCase().includes(q)
    );
  }, [countryRows, searchQuery]);

  // Real totals (from the country-overview endpoint; no fabricated fallbacks)
  const totals = useMemo(() => {
    const totalBranches = filteredCountryRows.reduce((sum, r) => sum + r.totalBranches, 0);
    const activeCountries = filteredCountryRows.filter(r => r.status === "ACTIVE").length;
    return { totalBranches, activeCountries, totalRecords: filteredCountryRows.length };
  }, [filteredCountryRows]);

  const netBalance = (ledgerSummary?.totalCredit ?? 0) - (ledgerSummary?.totalDebit ?? 0);

  // Export handlers
  const handleExportCsv = () => {
    const headers = [
      "#",
      tt("sarh.col_country", "Country"),
      tt("sarh.col_total_branches", "Total Branches"),
      tt("sarh.col_active_branches", "Active Branches"),
      tt("sarh.col_total_users", "Total Users"),
      t(lang, "common.status", "Status")
    ];
    const csvRows = filteredCountryRows.map((r, i) => [
      i + 1,
      `"${r.name}"`,
      r.totalBranches,
      r.activeBranches,
      r.totalUsers,
      r.status
    ]);
    const csvContent = [headers.join(","), ...csvRows.map(e => e.join(","))].join("\n");
    const blob = new Blob(["﻿" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Super_Admin_Reports_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setActionsOpen(false);
  };

  const [downloadingAuditExcel, setDownloadingAuditExcel] = useState(false);
  const handleDownloadUrduAuditExcel = async () => {
    try {
      setDownloadingAuditExcel(true);
      const res = await fetch("/api/erp/reports/audit-excel");
      if (!res.ok) {
        window.open("/reports/DGT_ERP_Complete_Business_System_Urdu_Audit_Report.xlsx", "_blank");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DGT_ERP_Complete_Business_System_Urdu_Audit_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      window.open("/reports/DGT_ERP_Complete_Business_System_Urdu_Audit_Report.xlsx", "_blank");
    } finally {
      setDownloadingAuditExcel(false);
      setActionsOpen(false);
    }
  };

  const handlePrint = () => {
    if (!printDomFragmentViaModal("super-admin-report-shell", t(lang, "rc.report.global", "Super Admin Full Report"), { lang, orientation: "landscape" })) printScreen();
    setActionsOpen(false);
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="min-h-screen w-full bg-[#f4f7fb] dark:bg-slate-950 font-sans text-slate-850 dark:text-slate-100 flex flex-col">
      {/* Top Main Content Container */}
      <div id="super-admin-report-shell" className="flex-1 w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-4">

        <DemoTopBar
          icon={<ShieldCheck />}
          title={tt("sarh.title", "Super Admin Reports")}
          chips={[tt("sarh.badge", "Reports & Analytics")]}
          below={
            <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-indigo-100">
              <b className="font-bold text-cyan-200">{tt("sarh.tagline", "Global visibility. Complete control.")}</b>
              <span>{tt("sarh.subtitle", "Monitor branches, users, financials and billing activities across all countries from a single, powerful view.")}</span>
              <span className="font-bold text-white">{tt("sarh.quote_one_world", "One World")} · {tt("sarh.quote_one_erp", "One ERP")} · <span className="text-cyan-200">{tt("sarh.quote_infinite", "Infinite Possibilities")}</span></span>
            </p>
          }
        />

        {/* 2. Primary Filter Bar Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
            <div className="flex flex-col">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">{tt("sarh.select_report_label", "Select Report")}</span>
              <div className="relative">
                <select
                  value={selectedReport}
                  onChange={(e) => setSelectedReport(e.target.value)}
                  className="h-8.5 ps-8 pe-7 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 outline-none cursor-pointer hover:bg-slate-100 transition appearance-none"
                >
                  <option value="super-admin-reports">{tt("sarh.opt_super_admin_reports", "Super Admin Reports")}</option>
                  <option value="ledger">{tt("sarh.opt_general_ledger", "General Ledger Report")}</option>
                  <option value="bills">{tt("sarh.opt_bill_entries", "Bill Entries Report")}</option>
                  <option value="payments">{tt("sarh.opt_cash_payments", "Cash & Payments")}</option>
                  <option value="sales">{tt("sarh.opt_sales_journal", "Sales Journal")}</option>
                  <option value="purchase">{tt("sarh.opt_purchase_orders", "Purchase Orders")}</option>
                </select>
                <FileText className="h-3.5 w-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-blue-600 dark:text-blue-400 pointer-events-none" />
                <ChevronDown className="h-3 w-3 absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>

            <div className="flex-1 min-w-[220px] self-end">
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tt("sarh.search_placeholder", "Search & filter reports, countries, branches, users...")}
                  className="h-8.5 ps-9 pe-3 rounded-lg text-xs font-medium border-slate-200 bg-slate-50/70 focus:bg-white dark:border-slate-700 dark:bg-slate-800/80"
                />
              </div>
            </div>

            <div className="self-end">
              <div className="relative">
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  className="h-8.5 ps-8 pe-7 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 outline-none cursor-pointer hover:bg-slate-100 transition appearance-none"
                >
                  <option value="all">{tt("sarh.date_all", "All Dates")}</option>
                  <option value="today">{tt("sarh.date_today", "Today")}</option>
                  <option value="yesterday">{tt("sarh.date_yesterday", "Yesterday")}</option>
                  <option value="month">{tt("sarh.date_this_month", "This Month")}</option>
                </select>
                <Calendar className="h-3.5 w-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <ChevronDown className="h-3 w-3 absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end">
            <Button
              type="button"
              variant={filtersOpen ? "default" : "outline"}
              size="sm"
              onClick={() => setFiltersOpen(!filtersOpen)}
              className="h-8.5 px-3 rounded-lg text-xs font-bold gap-1.5"
            >
              <Filter className="h-3.5 w-3.5 text-blue-500" />
              <span>{t(lang, "common.filters", "Filters")}</span>
              <span className="ms-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 text-[11px] font-black px-1.5 py-0.2">
                2
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchData}
              disabled={loading}
              className="h-8.5 px-3 rounded-lg text-xs font-bold gap-1.5 text-slate-700 hover:text-slate-900 dark:text-slate-300"
            >
              <BarChart3 className={cn("h-3.5 w-3.5", loading && "animate-pulse text-blue-600")} />
              <span>{t(lang, "common.refresh", "Refresh")}</span>
            </Button>

            {viewerRole === "GLOBAL" && (
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadUrduAuditExcel}
                disabled={downloadingAuditExcel}
                className="h-8.5 px-3 rounded-lg text-xs font-extrabold bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white gap-1.5 shadow-xs border border-emerald-500/30"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tt("sarh.urdu_audit_excel", "Urdu Audit Excel")}</span>
              </Button>
            )}

            <div className="relative">
              <Button
                type="button"
                size="sm"
                onClick={() => setActionsOpen(!actionsOpen)}
                className="h-8.5 px-3.5 rounded-lg text-xs font-black bg-blue-600 hover:bg-blue-700 text-white gap-1.5 shadow-xs"
              >
                <span>{t(lang, "common.actions", "Actions")}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>

              {actionsOpen && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50 animate-in fade-in zoom-in-95"
                  onMouseLeave={() => setActionsOpen(false)}
                >
                  <button
                    type="button"
                    onClick={handleDownloadUrduAuditExcel}
                    disabled={downloadingAuditExcel}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{downloadingAuditExcel ? "..." : (lang === "ur" ? "مکمل اردو آڈٹ رپورٹ (.xlsx)" : "Urdu Audit Report (.xlsx)")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t(lang, "common.export", "Export")} CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5 text-slate-600" />
                    <span>{t(lang, "common.print", "Print")}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Secondary Scope Bar */}
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700">
              <Users className="h-3.5 w-3.5 text-blue-600" />
              <span className="text-[11px] font-bold text-slate-400 uppercase">{tt("sarh.role_label", "Role")}:</span>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">{tt("sarh.all_roles", "All Roles")}</option>
                <option value="super_admin">{tt("sarh.opt_super_admin", "Super Admin")}</option>
                <option value="country_admin">{tt("sarh.opt_country_admin", "Country Admin")}</option>
                <option value="branch_admin">{tt("sarh.opt_branch_admin", "Branch Admin")}</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700">
              <Globe className="h-3.5 w-3.5 text-cyan-600" />
              <span className="text-[11px] font-bold text-slate-400 uppercase">{tt("sarh.country_label", "Country")}:</span>
              <select
                value={selectedCountryId}
                onChange={(e) => setSelectedCountryId(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 dark:text-slate-200 outline-none cursor-pointer max-w-[150px] truncate"
              >
                <option value="all">{tt("sarh.all_countries_global", "All Countries (Global)")}</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700">
              <Building2 className="h-3.5 w-3.5 text-indigo-600" />
              <span className="text-[11px] font-bold text-slate-400 uppercase">{tt("sarh.branch_label", "Branch")}:</span>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">{tt("sarh.all_branches", "All Branches")}</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700">
              <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-[11px] font-bold text-slate-400 uppercase">{tt("sarh.currency_label", "Currency")}:</span>
              <select
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value)}
                className="bg-transparent font-bold text-xs text-slate-800 dark:text-slate-200 outline-none cursor-pointer font-mono"
              >
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="PKR">PKR</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{tt("sarh.report_scope_global", "Report Scope: Global")}</span>
            </div>
            <span className="hidden sm:inline-block text-[11px] font-medium text-slate-400">
              {tt("sarh.data_synced", "Data synced in real-time")}
            </span>
          </div>
        </div>

        <DemoCardsBox four>
          <DemoCard title={tt("sarh.card1_title", "1. Branch & User Details")} sub={tt("sarh.card1_sub", "Global user and branch information")} icon={<Users />} color={DEMO_CARD_COLORS[0]}>
            <DemoRows rows={[
              [tt("sarh.country_colon", "Country:"), tt("sarh.all_countries_global", "All Countries (Global)")],
              [tt("sarh.branch_name_colon", "Branch Name:"), tt("sarh.all_branches", "All Branches")],
              [tt("sarh.user_id_colon", "User ID:"), <span key="id" className="break-all font-mono text-[11px]">{viewerId}</span>],
              [tt("sarh.user_name_colon", "User Name:"), <span key="n" className="uppercase">{viewerName}</span>],
              [tt("sarh.role_colon", "Role:"), <span key="r" className="uppercase text-blue-600">{viewerRole}</span>],
              [tt("sarh.date_time_colon", "Date & Time:"), currentDateTime],
              [tt("sarh.status_colon", "Status:"), <span key="s" className="text-emerald-700 dark:text-emerald-300">{t(lang, "common.active", "Active").toUpperCase()}</span>],
            ]} />
          </DemoCard>
          <DemoCard title={tt("sarh.card2_title", "2. Global Financial Summary")} sub={tt("sarh.card2_sub", "Financial overview across all countries")} icon={<BarChart3 />} color={DEMO_CARD_COLORS[1]}>
            <DemoBigFigure value={netBalance.toFixed(2)} badge={tt("sarh.net_balance_colon", "Net Balance (USD):")} />
            <DemoRows rows={[
              [tt("sarh.total_records_colon", "Total Records:"), ledgerSummary?.totalRecords ?? 0],
              [tt("sarh.total_credit_colon", "Total Credit (USD):"), <span key="c" className="font-mono text-emerald-600">{(ledgerSummary?.totalCredit ?? 0).toFixed(2)}</span>],
              [tt("sarh.total_debit_colon", "Total Debit (USD):"), <span key="d" className="font-mono text-rose-600">{(ledgerSummary?.totalDebit ?? 0).toFixed(2)}</span>],
            ]} />
          </DemoCard>
          <DemoCard title={tt("sarh.card3_title", "3. Bill Entries Summary")} sub={tt("sarh.card3_sub", "Status of bill entries worldwide")} icon={<FileText />} color={DEMO_CARD_COLORS[2]}>
            <DemoTileRow cols={3}>
              <DemoTile color="#334155" label={tt("sarh.total_bill_entries_colon", "Total Bill Entries:")} value={ledgerSummary?.totalRecords ?? 0} />
              <DemoTile color="#059669" label={tt("sarh.cleared_entries_colon", "Cleared Entries:")} value={ledgerSummary?.posted ?? 0} />
              <DemoTile color="#e11d48" label={tt("sarh.remaining_entries_colon", "Remaining Entries:")} value={ledgerSummary?.pending ?? 0} />
            </DemoTileRow>
            <DemoRows rows={[[tt("sarh.system_status_colon", "System Status:"), <span key="o" className="text-emerald-700 dark:text-emerald-300">{tt("sarh.online_synced", "Online & Synced")}</span>]]} />
          </DemoCard>
          <DemoCard title={tt("sarh.card4_title", "4. All Countries Report")} sub={tt("sarh.card4_sub", "Coverage across global operations")} icon={<Globe />} color={DEMO_CARD_COLORS[3]}>
            <DemoBigFigure value={totals.activeCountries} badge={tt("sarh.active_countries_colon", "Active Countries:")} />
            <DemoRows rows={[[tt("sarh.total_branches_colon", "Total Branches:"), totals.totalBranches]]} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => setColumnsModalOpen(true)} className="flex items-center gap-1 text-[11px] font-extrabold text-blue-700 hover:underline">
                <span>{tt("sarh.show_details", "Show Details").toUpperCase()}</span>
                <span>{isRtl ? "←" : "→"}</span>
              </button>
              <button type="button" onClick={handlePrint} className="flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-300 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">
                <span>{tt("sarh.explore", "Explore").toUpperCase()}</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
          </DemoCard>
        </DemoCardsBox>

        {/* 5. Country Performance Table Card */}
        <div className="overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
          <DemoListBar title={tt("sarh.country_performance_title", "Country Performance")} suffix={tt("sarh.country_performance_sub", "Country-wise branch and user coverage")}>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.12] px-2.5 py-1 text-[11px] font-extrabold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>{tt("sarh.records_loaded", "Records Loaded")}</span>
            </span>
            <DemoChip on={columnsModalOpen} onClick={() => setColumnsModalOpen(!columnsModalOpen)}>
              <Columns3 className="h-3.5 w-3.5" />
              <span>{translateHeader(lang, "Columns")}</span>
            </DemoChip>
            <DemoChip on={false} onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, "common.export", "Export")}</span>
              <ChevronDown className="h-3 w-3" />
            </DemoChip>
          </DemoListBar>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/90 text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {visibleColumns.index && <Th className="py-2.5 px-3 w-10 text-center">#</Th>}
                  {visibleColumns.country && <Th className="py-2.5 px-4 text-start">{tt("sarh.col_country", "Country")}</Th>}
                  {visibleColumns.totalBranches && <Th className="py-2.5 px-3 text-center">{tt("sarh.col_total_branches", "Total Branches")}</Th>}
                  {visibleColumns.activeBranches && <Th className="py-2.5 px-3 text-center">{tt("sarh.col_active_branches", "Active Branches")}</Th>}
                  {visibleColumns.totalUsers && <Th className="py-2.5 px-3 text-center">{tt("sarh.col_total_users", "Total Users")}</Th>}
                  {visibleColumns.status && <Th className="py-2.5 px-3 text-center">{t(lang, "common.status", "Status")}</Th>}
                  {visibleColumns.actions && <Th className="py-2.5 px-3 text-center">{t(lang, "common.actions", "Actions")}</Th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center text-xs text-slate-400">
                      {t(lang, "common.loading", "Loading...")}
                    </td>
                  </tr>
                ) : filteredCountryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="h-12 w-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-1">
                          <svg className="w-6 h-6 stroke-slate-400 fill-none" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                          </svg>
                        </div>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {tt("sarh.no_data_found", "No data found")}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {tt("sarh.try_adjusting", "Try adjusting your filters or select a different time period.")}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredCountryRows.map((row, index) => (
                    <tr
                      key={row.id}
                      className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                    >
                      {visibleColumns.index && (
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                          {index + 1}
                        </td>
                      )}
                      {visibleColumns.country && (
                        <td className="py-2.5 px-4 font-bold text-slate-850 dark:text-slate-100 flex items-center gap-2">
                          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {row.iso2}
                          </span>
                          <span>{row.name}</span>
                        </td>
                      )}
                      {visibleColumns.totalBranches && (
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {row.totalBranches}
                        </td>
                      )}
                      {visibleColumns.activeBranches && (
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-600">
                          {row.activeBranches}
                        </td>
                      )}
                      {visibleColumns.totalUsers && (
                        <td className="py-2.5 px-3 text-center font-mono text-slate-600 dark:text-slate-300">
                          {row.totalUsers}
                        </td>
                      )}
                      {visibleColumns.status && (
                        <td className="py-2.5 px-3 text-center">
                          <span className={cn(
                            "px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border",
                            row.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-slate-50 text-slate-500 border-slate-200"
                          )}>
                            {row.status === "ACTIVE" ? t(lang, "common.active", "Active").toUpperCase() : t(lang, "common.inactive", "Inactive").toUpperCase()}
                          </span>
                        </td>
                      )}
                      {visibleColumns.actions && (
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCountryId(row.id);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-2 py-1 rounded text-[11px] font-bold bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 transition"
                          >
                            {t(lang, "common.view", "View")}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 6. Columns Manager Modal */}
      {columnsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between border-b pb-2 mb-3 gap-x-2">
              <span className="text-xs font-black uppercase text-slate-800 dark:text-slate-100">
                {tt("sarh.visible_columns", "Visible Columns")}
              </span>
              <button
                type="button"
                onClick={() => setColumnsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
              {Object.keys(visibleColumns).map((col) => (
                <label key={col} className="flex flex-wrap items-center justify-between px-2 py-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-xs gap-x-2">
                  <span className="capitalize font-semibold text-slate-700 dark:text-slate-200">
                    {col.replace(/([A-Z])/g, " $1")}
                  </span>
                  <input
                    type="checkbox"
                    checked={visibleColumns[col]}
                    onChange={(e) =>
                      setVisibleColumns((prev) => ({ ...prev, [col]: e.target.checked }))
                    }
                    className="rounded text-blue-600"
                  />
                </label>
              ))}
            </div>
            <div className="mt-4 pt-2 border-t flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => setColumnsModalOpen(false)}
                className="text-xs font-bold"
              >
                {t(lang, "datepick.done", "Done")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Footer */}
      <footer className="w-full border-t border-slate-200 bg-white/90 py-3 px-6 dark:border-slate-800 dark:bg-slate-900/90 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-3 mt-8">
        <div>
          <span>© {new Date().getFullYear()} ERP Global. {tt("sarh.footer_rights", "All rights reserved.")}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {tt("sarh.global_operations", "Global Operations")}
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>{tt("sarh.secure", "Secure")}</span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>{tt("sarh.realtime", "Real-time")}</span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>{tt("sarh.smarter_tomorrow", "Smarter Tomorrow")}</span>
        </div>
      </footer>
    </div>
  );
}
