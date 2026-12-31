"use client";
import { DemoTopBar, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { FullLineTable, SmallCards, badge, strong, text } from "@/components/design/full-line-table";
import { translateHeader } from "@/lib/i18n/table-headers";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Trash2,
  Clock,
  ShieldAlert,
  RotateCcw,
  Globe,
  Building2,
  Download,
  FileText,
  RefreshCw,
  Search,
  Filter,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  History,
  FileSpreadsheet,
  Printer,
  X
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { Badge } from "@/components/ui/badge";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { downloadCsv } from "@/features/branches/components/branch-report-export";
import { openScopedGenericReport } from "@/lib/reports/open-scoped-report";

interface DeletedRecordRow {
  id: string;
  entity_type: string;
  entity_id: string;
  reference_no?: string;
  module: string;
  version_number: number;
  party_name?: string;
  amount?: number;
  currency?: string;
  user_id: string;
  user_name: string;
  user_role: string;
  country_id?: string;
  country_name?: string;
  city_branch_id?: string;
  branch_name?: string;
  reason?: string;
  risk_level: "High" | "Medium" | "Low";
  review_status: "Pending" | "Reviewed" | "Investigating";
  deleted_at: string;
  original_date?: string;
  previous_edit_count?: number;
  is_restored?: boolean;
}

export function AllDeletedRecordsView({ tabs }: { tabs?: React.ReactNode } = {}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const router = useRouter();

  // Filters
  const [selectedCountry, setSelectedCountry] = useState("all");
  const [selectedBranch, setSelectedBranch] = useState("all");
  const [selectedModule, setSelectedModule] = useState("all");
  const [selectedDeletedBy, setSelectedDeletedBy] = useState("all");
  const [selectedRisk, setSelectedRisk] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Data & Pagination
  const [records, setRecords] = useState<DeletedRecordRow[]>([]);
  const [kpis, setKpis] = useState({
    deletedToday: 0,
    pendingReview: 0,
    highRiskDeletions: 0,
    restoredRecords: 0,
    totalCountries: 0,
    totalBranches: 0
  });
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(false);

  // Dynamic dropdown options
  const [countriesList, setCountriesList] = useState<any[]>([]);
  const [branchesList, setBranchesList] = useState<any[]>([]);

  useEffect(() => {
    fetchFilterOptions();
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [currentPage, pageSize, selectedCountry, selectedBranch, selectedModule, selectedRisk, selectedStatus]);

  async function fetchFilterOptions() {
    try {
      const [cRes, bRes] = await Promise.allSettled([
        fetch("/api/erp/locations/countries").then(r => r.json()),
        fetch("/api/erp/locations/branches/city?scope=all").then(r => r.json())
      ]);
      if (cRes.status === "fulfilled" && cRes.value?.countries) {
        setCountriesList(cRes.value.countries);
      }
      if (bRes.status === "fulfilled" && bRes.value?.data?.branches) {
        setBranchesList(bRes.value.data.branches);
      }
    } catch (_) {}
  }

  async function fetchRecords() {
    setLoading(true);
    try {
      const offset = (currentPage - 1) * pageSize;
      const qp = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset)
      });
      if (selectedCountry !== "all") qp.set("countryId", selectedCountry);
      if (selectedBranch !== "all") qp.set("cityBranchId", selectedBranch);
      if (selectedModule !== "all") qp.set("module", selectedModule);
      if (selectedDeletedBy !== "all") qp.set("deletedBy", selectedDeletedBy);
      if (selectedRisk !== "all") qp.set("riskLevel", selectedRisk);
      if (selectedStatus !== "all") qp.set("reviewStatus", selectedStatus);
      if (fromDate) qp.set("fromDate", fromDate);
      if (toDate) qp.set("toDate", toDate);
      if (searchQuery.trim()) qp.set("search", searchQuery.trim());

      const res = await fetch(`/api/erp/audit/deleted-records?${qp.toString()}`);
      const data = await res.json();
      if (data.success) {
        setRecords(data.records || []);
        setTotalCount(data.total || 0);
        if (data.kpis) setKpis(data.kpis);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  function handleResetFilters() {
    setSelectedCountry("all");
    setSelectedBranch("all");
    setSelectedModule("all");
    setSelectedDeletedBy("all");
    setSelectedRisk("all");
    setSelectedStatus("all");
    setFromDate("");
    setToDate("");
    setSearchQuery("");
    setCurrentPage(1);
  }

  function handleExportCsv() {
    if (!records.length) return;
    const headers = ["#", "Deleted At", "Original Date", "Module", "Country", "Branch", "Bill / Ref No", "Record / Party", "Deleted By", "Reason", "Risk Level", "Review Status"];
    const exportRows = records.map((r, i) => [
      String(i + 1),
      new Date(r.deleted_at).toLocaleString(),
      r.original_date ? new Date(r.original_date).toLocaleString() : "-",
      String(r.module || ""),
      String(r.country_name || "Global"),
      String(r.branch_name || "Main Branch"),
      String(r.reference_no || r.entity_id || ""),
      String(r.party_name || "-"),
      `${r.user_name} (${r.user_role})`,
      String(r.reason || "-"),
      String(r.risk_level || ""),
      String(r.review_status || "")
    ]);
    downloadCsv(`all_deleted_records_${new Date().toISOString().split("T")[0]}.csv`, [headers, ...exportRows]);
  }

  function handlePrint() {
    void openScopedGenericReport({
      title: t(lang, "audit.deleted_control_title", "Deleted Records Control — All Countries & Branches"),
      lang,
      countryId: selectedCountry !== "all" ? selectedCountry : null,
      countryName: selectedCountry !== "all" ? records[0]?.country_name ?? null : null,
      filters: [
        { label: t(lang, "audit.filter_country", "Country"), value: selectedCountry === "all" ? t(lang, "common.all", "All") : (records[0]?.country_name || selectedCountry) },
        { label: t(lang, "audit.filter_branch", "Branch"), value: selectedBranch === "all" ? t(lang, "common.all", "All") : selectedBranch },
        { label: t(lang, "audit.filter_module", "Module"), value: selectedModule === "all" ? t(lang, "common.all", "All") : selectedModule },
        { label: t(lang, "audit.date_range", "Date Range"), value: [fromDate, toDate].filter(Boolean).join(" — ") || t(lang, "common.all", "All") },
      ],
      orientation: "landscape",
      columns: [
        { key: "deleted_at", label: t(lang, "audit.th_deleted_at", "Deleted At"), format: "date" },
        { key: "original_date", label: t(lang, "audit.original_date", "Original Date"), format: "date" },
        { key: "module", label: t(lang, "audit.filter_module", "Module") },
        { key: (r) => r.country_name || "—", label: t(lang, "audit.filter_country", "Country") },
        { key: (r) => r.branch_name || "-", label: t(lang, "audit.filter_branch", "Branch") },
        { key: (r) => r.reference_no || r.entity_id || "", label: t(lang, "audit.bill_ref_no", "Bill / Ref No") },
        { key: (r) => r.party_name || "-", label: t(lang, "audit.record_party", "Record / Party") },
        { key: (r) => `${r.user_name} (${r.user_role})`, label: t(lang, "audit.th_deleted_by", "Deleted By") },
        { key: (r) => r.reason || "-", label: t(lang, "audit.reason", "Reason") },
        { key: "risk_level", label: t(lang, "audit.risk_level", "Risk Level"), format: "status" },
        { key: "review_status", label: t(lang, "audit.review_status", "Review Status"), format: "status" },
      ],
      rows: records as unknown as Record<string, unknown>[],
    });
  }

  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const openRecord = (id?: string) => { if (id) router.push(`/dashboard/super-admin/deleted-records/${encodeURIComponent(id)}`); };

  return (
    <div className="mx-auto w-full max-w-[1720px] p-4 lg:p-6 space-y-4 font-sans antialiased text-slate-900 dark:text-slate-100" dir={isRtl ? "rtl" : "ltr"}>
      
      {/* ── Thin demo top bar (owner-approved design) ── */}
      <DemoTopBar
        testId="deleted-records-top"
        icon={<Trash2 />}
        title={t(lang, "audit.deleted_records_title", "Deleted Records Control — All Countries & Branches")}
        below={<>{tabs}<p className="m-0 text-xs font-medium text-indigo-100">{t(lang, "audit.deleted_records_subtitle", "Complete deletion monitoring, approval evidence and recoverable record history")}</p></>}
      >
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)} className={demoWhiteBtn}>
          <Filter className="h-3.5 w-3.5" />
          <span>{t(lang, "common.filter", "Filters")}</span>
        </button>
        <button type="button" onClick={handleExportCsv} className={demoGhostBtn}>
          <Download className="h-3.5 w-3.5" />
          <span>{t(lang, "audit.export_csv", "Export CSV")}</span>
        </button>
        <button type="button" onClick={handlePrint} className={demoGhostBtn}>
          <FileText className="h-3.5 w-3.5" />
          <span>{t(lang, "audit.audit_pdf", "Audit PDF")}</span>
        </button>
        <button type="button" onClick={fetchRecords} className={demoWhiteBtn} title={t(lang, "audit.refresh", "Refresh")}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">{t(lang, "audit.refresh", "Refresh")}</span>
        </button>
      </DemoTopBar>

      {/* ── KPI SUMMARY CARDS (demo design) ── */}
      <SmallCards cards={[
        { title: t(lang, "audit.kpi_deleted_today", "Deleted Today"), value: kpis.deletedToday.toLocaleString("en-US"), rows: [[t(lang, "audit.kpi_high_risk_deletions", "High-Risk Deletions"), kpis.highRiskDeletions.toLocaleString("en-US")]] },
        { title: t(lang, "audit.kpi_pending_review", "Pending Review"), value: kpis.pendingReview.toLocaleString("en-US"), rows: [[t(lang, "audit.kpi_restored_records", "Restored Records"), kpis.restoredRecords.toLocaleString("en-US")]] },
        { title: t(lang, "audit.kpi_countries", "Countries"), value: kpis.totalCountries, rows: [[t(lang, "audit.kpi_branches", "Branches"), kpis.totalBranches]] },
      ]} />

      {/* ── COMPREHENSIVE FILTER BAR ── */}
      {filtersOpen ? <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-3">
        
        {/* Row 1: Dropdown selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          
          {/* Country */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_country", "Country")}
            </label>
            <select
              value={selectedCountry}
              onChange={(e) => {
                setSelectedCountry(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_countries", "All Countries")}</option>
              {countriesList.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Branch */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_branch", "Branch")}
            </label>
            <select
              value={selectedBranch}
              onChange={(e) => {
                setSelectedBranch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_branches", "All Branches")}</option>
              {branchesList.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          {/* Module */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_module", "Module")}
            </label>
            <select
              value={selectedModule}
              onChange={(e) => {
                setSelectedModule(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_modules", "All Modules")}</option>
              <option value="Purchase">{t(lang, "audit.mod_purchase", "Purchase")}</option>
              <option value="Local Purchase">{t(lang, "audit.mod_local_purchase", "Local Purchase")}</option>
              <option value="Sales">{t(lang, "audit.mod_sales", "Sales")}</option>
              <option value="Local Sales">{t(lang, "audit.mod_local_sales", "Local Sales")}</option>
              <option value="Cash Entry">{t(lang, "audit.mod_cash_roznamcha", "Cash Entry / Roznamcha")}</option>
              <option value="Ledger">{t(lang, "audit.mod_ledger", "Ledger")}</option>
              <option value="Payment">{t(lang, "audit.mod_payment_transfers", "Payment & Transfers")}</option>
              <option value="Shipping">{t(lang, "audit.mod_shipping_clearing", "Shipping & Clearing")}</option>
              <option value="Invoices">{t(lang, "audit.mod_invoices_endorsements", "Invoices & Endorsements")}</option>
              <option value="Customers">{t(lang, "audit.mod_customers_parties", "Customers & Parties")}</option>
              <option value="Employees">{t(lang, "audit.mod_employees", "Employees")}</option>
            </select>
          </div>

          {/* Deleted By */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_deleted_by", "Deleted By")}
            </label>
            <select
              value={selectedDeletedBy}
              onChange={(e) => {
                setSelectedDeletedBy(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_users", "All Users")}</option>
              {Array.from(new Set(records.map((r) => r.user_name).filter(Boolean))).sort().map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>

          {/* Risk Level */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_risk_level", "Risk Level")}
            </label>
            <select
              value={selectedRisk}
              onChange={(e) => {
                setSelectedRisk(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_risk_levels", "All Risk Levels")}</option>
              <option value="High">{t(lang, "audit.risk_high", "High")}</option>
              <option value="Medium">{t(lang, "audit.risk_medium", "Medium")}</option>
              <option value="Low">{t(lang, "audit.risk_low", "Low")}</option>
            </select>
          </div>

          {/* Review Status */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t(lang, "audit.filter_review_status", "Review Status")}
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-2.5 text-xs font-semibold outline-none focus:border-blue-600"
            >
              <option value="all">{t(lang, "audit.filter_all_statuses", "All Statuses")}</option>
              <option value="Pending">{t(lang, "audit.status_pending", "Pending")}</option>
              <option value="Reviewed">{t(lang, "audit.status_reviewed", "Reviewed")}</option>
              <option value="Investigating">{t(lang, "audit.status_investigating", "Investigating")}</option>
            </select>
          </div>
        </div>

        {/* Row 2: Dates, Search and Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">

            {/* Universal date-range picker */}
            <div className="w-full sm:w-64">
              <ErpDatePicker
                mode="range"
                lang={lang}
                size="sm"
                value={{ from: fromDate || null, to: toDate || null }}
                onApply={(v) => {
                  setFromDate(v.from ?? "");
                  setToDate(v.to ?? "");
                }}
              />
            </div>

            {/* Search Input */}
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="text"
                placeholder={t(lang, "audit.search_placeholder", "Search bill, reference or keywords...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchRecords()}
                className="h-8.5 pl-8 pr-3 text-xs bg-slate-50/50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              className="h-8.5 px-3 text-xs font-bold border-slate-200 dark:border-slate-700"
            >
              {t(lang, "audit.reset", "Reset")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={fetchRecords}
              className="h-8.5 px-4 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
            >
              <Filter className="h-3.5 w-3.5 mr-1" />
              {t(lang, "audit.filter_btn", "Filter")}
            </Button>
          </div>
        </div>
      </section> : null}

      {/* ── MAIN DELETED RECORDS TABLE ── */}
      <FullLineTable storageKey="report:deleted" title={t(lang, "audit.deleted_records_title", "Deleted Records Control — All Countries & Branches")} count={totalCount} testId="deleted-table" head="#8f1d14"
        empty={loading ? t(lang, "audit.loading_deleted_records", "Loading enterprise deleted records...") : t(lang, "audit.no_deleted_records", "No deleted records found matching current criteria.")}
        columns={[
          { key: "no", label: "#", w: 4 }, { key: "deleted", label: t(lang, "audit.th_deleted_at", "Deleted At"), w: 10 }, { key: "original", label: t(lang, "audit.th_original_date", "Original Date"), w: 10 }, { key: "module", label: t(lang, "audit.th_module", "Module"), w: 9 },
          { key: "place", label: `${t(lang, "audit.th_country", "Country")} / ${t(lang, "audit.th_branch", "Branch")}`, w: 12 }, { key: "ref", label: t(lang, "audit.th_bill_ref", "Bill / Ref No."), w: 12 }, { key: "party", label: t(lang, "audit.th_record_party", "Record / Party"), w: 12 },
          { key: "by", label: t(lang, "audit.th_deleted_by", "Deleted By"), w: 11 }, { key: "reason", label: t(lang, "audit.th_reason", "Reason"), w: 11 }, { key: "risk", label: t(lang, "audit.th_risk", "Risk"), w: 7 }, { key: "status", label: t(lang, "audit.th_status", "Status"), w: 8 },
        ]}
        rows={loading ? [] : records.map((row, idx) => ({ id: row.id, cells: [
          text((currentPage - 1) * pageSize + idx + 1), text(new Date(row.deleted_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })), text(row.original_date ? new Date(row.original_date).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : ""), strong(row.module),
          strong(row.country_name || translateHeader(lang, "Global"), row.branch_name || translateHeader(lang, "Main Branch")), [{ t: row.reference_no || row.entity_id, bold: true, open: true }, ...((row.previous_edit_count || 0) > 0 ? [{ t: `+${row.previous_edit_count} ${t(lang, "audit.th_edits", "Edits")}`, muted: true }] : [])],
          strong(row.party_name || translateHeader(lang, "General Entry")), strong(row.user_name || "—", t(lang, `role.${row.user_role || "super_admin"}`, translateHeader(lang, String(row.user_role || "Admin").replace(/_/g, " ")))), text(row.reason || translateHeader(lang, "Soft Deleted")),
          badge(t(lang, `audit.risk_${String(row.risk_level).toLowerCase()}`, row.risk_level), row.risk_level === "High" ? "red" : row.risk_level === "Medium" ? "yellow" : "green"), badge(t(lang, `audit.status_${String(row.review_status).toLowerCase()}`, row.review_status), row.review_status === "Pending" ? "yellow" : "green"),
        ] }))}
        onOpen={(r) => openRecord(r.id)}
        actions={(r) => <Button type="button" size="sm" variant="outline" aria-label={t(lang, "audit.view_deleted_record", "View Deleted Record")} title={t(lang, "audit.view_deleted_record", "View Deleted Record")} onClick={() => openRecord(r.id)} className="h-7 rounded-md border-[#8fa0b8] px-2 text-[#1b2660]"><Eye className="h-4 w-4" aria-hidden /></Button>}
        footer={
        <div className="p-3.5 bg-slate-50/50 dark:bg-slate-800/40 rounded-md border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="text-slate-500 font-medium">
            {t(lang, "audit.showing_range", "Showing")} <span className="font-bold text-slate-800 dark:text-slate-200">{records.length > 0 ? (currentPage - 1) * pageSize + 1 : 0}</span> {t(lang, "audit.showing_to", "to")} <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(currentPage * pageSize, totalCount)}</span> {t(lang, "audit.showing_of", "of")} <span className="font-bold text-slate-800 dark:text-slate-200">{totalCount.toLocaleString()}</span> {t(lang, "audit.showing_records", "records")}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-semibold"
            >
              <option value="25">{t(lang, "audit.per_page_25", "25 per page")}</option>
              <option value="50">{t(lang, "audit.per_page_50", "50 per page")}</option>
              <option value="100">{t(lang, "audit.per_page_100", "100 per page")}</option>
            </select>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(1)}
                className="h-8 w-8"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => p - 1)}
                className="h-8 w-8"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>

              <span className="px-2.5 py-1 rounded-md bg-blue-600 text-white font-black text-xs">
                {currentPage}
              </span>

              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                className="h-8 w-8"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="h-8 w-8"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
        } />

    </div>
  );
}
