"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ShieldCheck, ShieldAlert, X, Check, Ban, RefreshCw, Eye, Download, ChevronLeft, ChevronRight, FileWarning, BadgeCheck, Printer } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPost, apiPatch } from "@/lib/api/client";
import { Th } from "@/components/ui/translated-th";

import { demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { HrCards, HrChip, HrTopBar, downloadCsv, hrTable, rgTd, rgTh, useHrPrintMenu } from "./hr-d-page-kit";
import { daysToExpiry, expiryState } from "@/lib/hr/document-expiry";
import { kycDocLabelKey } from "@/lib/hr/country-rule-defaults";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import type { ErpScope } from "@/lib/hooks/use-erp-scope";
import { cn } from "@/lib/utils";
type Row = Record<string, any>;
type SessionInfo = {
  user?: { fullName?: string | null; email?: string | null };
  scopes?: {
    isSuperAdmin?: boolean;
    summary?: { countryName?: string | null; branchDisplayName?: string | null; scopeLabel?: string | null };
  };
};
type BranchOpt = { id: string; name: string; country_id?: string | null; code?: string | null };
type CountryOpt = { id: string; name: string };
type ReqOpt = { code: string; label: string };
const INP = "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 dark:border-slate-700 dark:bg-slate-800";

const STATUS_TONE: Record<string, string> = {
  verified: "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300",
  pending_verification: "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300",
  submitted: "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300",
  pending: "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300",
  incomplete: "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300",
  rejected: "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300",
  expired: "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300",
};

type Caps = { ownOnly: boolean; upload: boolean; verify: boolean; identifiers: boolean };

export function EmployeeKycView({ lang, initial, scopeOverride }: {
  lang?: string;
  /** static preview only */
  initial?: { rows: Row[]; kpis: Record<string, number>; caps: Caps; openChecklist?: { employee: Row; items: Row[]; countryDocs: string[]; rulesSource: string } };
  scopeOverride?: ErpScope;
}) {
  const s = useErpScreen("hrm", lang);
  const d = useErpScreen("hrd", lang);
  const [rows, setRows] = useState<Row[]>(initial?.rows ?? []);
  const [kpis, setKpis] = useState<Record<string, number>>(initial?.kpis ?? {});
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [countryOptions, setCountryOptions] = useState<CountryOpt[]>([]);
  const [branchOptions, setBranchOptions] = useState<BranchOpt[]>([]);
  const [requirementOptions, setRequirementOptions] = useState<ReqOpt[]>([]);
  // what this login may do (the server decides; the buttons just follow): view only / upload+edit / approve+reject
  // null until the server has answered - nothing is claimed ("View only" ...) before the real capabilities are known
  const [capsLoaded, setCapsLoaded] = useState<Caps | null>(initial?.caps ?? null);
  const caps: Caps = capsLoaded ?? { ownOnly: false, upload: false, verify: false, identifiers: false };

  // Toolbar filter states
  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [docTypeFilter, setDocTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expiryFilter, setExpiryFilter] = useState("all");

  const [openEmp, setOpenEmp] = useState<Row | null>(initial?.openChecklist ? { employee_id: initial.openChecklist.employee.id } : null);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (search) qs.set("search", search);
      if (countryFilter !== "all") qs.set("countryId", countryFilter);
      const [q, k] = await Promise.all([
        apiGet<{ rows: Row[]; caps?: Caps }>(`/api/erp/hr/kyc?${qs.toString()}`),
        apiGet<{ kpis: Record<string, number> }>("/api/erp/hr/kyc/kpis"),
      ]);
      setRows(q.rows ?? []);
      if (q.caps) setCapsLoaded(q.caps);
      setKpis(k.kpis ?? {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, countryFilter]);

  useEffect(() => { if (!initial) void load(); }, [initial, load]);

  useEffect(() => {
    if (initial) return;
    apiGet<SessionInfo>("/api/erp/auth/session").then(setSession).catch(() => null);
    apiGet<{ countries: CountryOpt[] }>("/api/branch-management/countries")
      .then((r) => setCountryOptions((r?.countries || []).map((c: any) => ({ id: c.id, name: c.name }))))
      .catch(() => setCountryOptions([]));
    apiGet<{ rows: ReqOpt[] }>("/api/erp/hr/kyc/requirements")
      .then((r) => setRequirementOptions(r?.rows || []))
      .catch(() => setRequirementOptions([]));
  }, [initial]);

  useEffect(() => {
    setBranchFilter("all");
    if (countryFilter === "all") { setBranchOptions([]); return; }
    apiGet<{ cityBranches: BranchOpt[] }>(`/api/branch-management/city-branches?countryId=${encodeURIComponent(countryFilter)}`)
      .then((r) => setBranchOptions((r?.cityBranches || []).map((b: any) => ({ id: b.id, name: b.name, country_id: b.country_id, code: b.code }))))
      .catch(() => setBranchOptions([]));
  }, [countryFilter]);

  // Real records only — normalized for display, no synthetic fallback.
  const normalizedList = useMemo(() => {
    return rows.map((r, idx) => {
      const req = Number(r.required_count) || 0;
      const ver = Number(r.verified_count) || 0;
      const mis = Number(r.missing_mandatory_count) || 0;
      const exp = Number(r.expired_count) || 0;
      const expSoon = Number(r.expiring_soon_count) || 0;
      const rate = req > 0 ? Math.round((ver / req) * 100) : 0;
      const branchId = r.city_branch_id ?? r.country_branch_id ?? null;
      const branchName = r.city_branch_name || r.country_branch_name || "—";

      return {
        id: r.employee_id || String(idx + 1),
        employee_id: r.employee_id || String(idx + 1),
        employee_code: r.employee_code || "—",
        employee_name: r.employee_name || "—",
        country: r.country_name || "—",
        country_id: r.country_id ?? null,
        branch: branchName,
        branch_id: branchId,
        department: r.department_name || "—",
        required_count: req,
        verified_count: ver,
        missing_count: mis,
        expired_count: exp,
        expiring_soon_count: expSoon,
        compliance_rate: rate,
        kyc_status: r.kyc_status || "incomplete",
      };
    });
  }, [rows]);

  const [scopedList, setScopedList] = useState<typeof normalizedList>(normalizedList);

  const departmentOptions = useMemo(
    () => Array.from(new Set(normalizedList.map((r) => r.department).filter((d) => d && d !== "—"))).sort(),
    [normalizedList]
  );

  const kycList = useMemo(() => {
    return scopedList.filter((item) => {
      if (search) {
        const q = search.toLowerCase();
        const m = item.employee_name.toLowerCase().includes(q) ||
                  item.employee_code.toLowerCase().includes(q) ||
                  item.branch.toLowerCase().includes(q);
        if (!m) return false;
      }
      if (branchFilter !== "all" && item.branch_id !== branchFilter) return false;
      if (departmentFilter !== "all" && item.department !== departmentFilter) return false;
      if (statusFilter !== "all" && item.kyc_status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (docTypeFilter !== "all") {
        const missingItems: any[] = rows.find((r) => (r.employee_id || "") === item.employee_id)?.missing_items || [];
        if (!missingItems.some((mi) => mi.code === docTypeFilter)) return false;
      }
      if (expiryFilter === "expired" && item.expired_count === 0) return false;
      if (expiryFilter === "expiring" && item.expiring_soon_count === 0) return false;
      if (expiryFilter === "valid" && (item.expired_count > 0 || item.expiring_soon_count > 0)) return false;
      return true;
    });
  }, [scopedList, rows, search, branchFilter, departmentFilter, statusFilter, docTypeFilter, expiryFilter]);

  useEffect(() => { setCurrentPage(1); }, [search, branchFilter, departmentFilter, statusFilter, docTypeFilter, expiryFilter]);

  const totalPages = Math.max(1, Math.ceil(kycList.length / pageSize));
  const pageRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return kycList.slice(start, start + pageSize);
  }, [kycList, currentPage, pageSize]);


  const docStats = useMemo(() => {
    const totalDocs = normalizedList.reduce((sum, r) => sum + r.required_count, 0);
    const verifiedDocs = normalizedList.reduce((sum, r) => sum + r.verified_count, 0);
    const missingDocs = normalizedList.reduce((sum, r) => sum + r.missing_count, 0);
    const complianceRate = normalizedList.length
      ? Math.round(normalizedList.reduce((sum, r) => sum + r.compliance_rate, 0) / normalizedList.length)
      : 0;
    return { totalDocs, verifiedDocs, missingDocs, complianceRate };
  }, [normalizedList]);

  const printConfig = () => ({
    moduleType: "register" as const,
    reportType: "register" as const,
    title: s.t("kyc_title", "Employee KYC / QVC Register"),
    subtitle: s.t("kyc_subtitle", "Employee KYC / QVC compliance and document tracking"),
    lang: s.lang,
    orientation: "landscape" as const,
    kpis: [
      { label: d.t("kyc_card_valid", "Valid documents"), value: String(kpis.docs_valid ?? 0), color: "emerald" as const },
      { label: d.t("kyc_card_expiring", "Expiring in 30 days"), value: String(kpis.docs_expiring ?? 0), color: "amber" as const },
      { label: d.t("kyc_card_expired", "Expired documents"), value: String(kpis.docs_expired ?? 0), color: "red" as const },
    ],
    columns: [
      { key: "employee_code", label: s.t("kyc_col_employee_id", "Employee ID") },
      { key: "employee_name", label: s.t("kyc_col_employee_name", "Employee Name") },
      { key: "country", label: s.t("country", "Country") },
      { key: "branch", label: s.tGlobal("common.branch", "Branch") },
      { key: "required_count", label: s.t("kyc_col_required", "Required"), align: "right" as const },
      { key: "verified_count", label: s.t("kyc_k_verified", "Verified"), align: "right" as const },
      { key: "missing_count", label: s.t("kyc_missing", "Missing"), align: "right" as const },
      { key: "expired_count", label: s.t("kyc_col_expired", "Expired"), align: "right" as const },
      { key: "compliance_pct", label: s.t("kyc_col_compliance", "Compliance %"), align: "right" as const },
      { key: "kyc_status", label: s.tGlobal("common.status", "Status") },
    ],
    rows: kycList.map((r) => ({ ...r, compliance_pct: `${r.compliance_rate}%`, kyc_status: s.t(`kyc_status_${r.kyc_status}`, r.kyc_status) })),
  });

  useHrPrintMenu(s.lang, {
    config: printConfig,
    onExport: () => {
      const c = printConfig();
      downloadCsv("employee-kyc-register.csv", c.columns.map((x) => x.label), c.rows.map((r) => c.columns.map((x) => (r as Record<string, unknown>)[x.key])));
    },
  });

  return (
    <div dir={s.dir} className="min-h-screen bg-[#f8fafc] dark:bg-[#0b1120] text-slate-800 dark:text-slate-100 pb-16 font-sans">
      <div className="mx-auto max-w-[1700px] p-4 sm:p-6 lg:p-7 space-y-6">

        {/* ONE thin top bar: title · role + country · search · page buttons (Back / ⋮ / ✕ come from the ERP bar) */}
        <HrTopBar title={s.t("kyc_title", "Employee KYC / QVC Register")} icon={<ShieldCheck />} lang={s.lang} rows={normalizedList}
          getCountry={(r) => r.country} getBranch={(r) => r.branch} scopeOverride={scopeOverride}
          search={search} onSearch={setSearch} searchPlaceholder={s.t("kyc_search_placeholder", "Search by employee name, ID or country...")}
          onScopeRows={setScopedList} testId="kyc-top">
          <button type="button" onClick={() => void load()} className={demoGhostBtn}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {s.t("refresh", "Refresh")}
          </button>
          {caps.upload ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  const r = await apiPost<{ hr: number }>("/api/erp/hr/reminders/sync", { daysAhead: 30 });
                  window.alert(s.t("hr_reminders_done", "{n} HR reminders sent to Smart CRM").replace("{n}", String(r.hr ?? 0)));
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
              className={demoWhiteBtn}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {s.t("hr_reminders_sync", "Generate CRM Reminders")}
            </button>
          ) : null}
        </HrTopBar>
        <p data-testid="kyc-scope-line" className="-mt-1 px-1 text-[11px] font-medium text-slate-500">
          {[
            session?.scopes?.summary?.branchDisplayName || session?.scopes?.summary?.countryName || null,
            session?.user?.fullName || null,
            !capsLoaded ? null : caps.ownOnly ? s.t("kyc_own_only", "You can view your own employee profile only.") : (!caps.upload && !caps.verify ? s.t("kyc_view_only", "View only") : null),
            d.t("kyc_country_docs_hint", "Each country has its own document list (HR Country Rules)"),
          ].filter(Boolean).join("  ·  ")}
        </p>

        {/* 3 cards: the page's own documents — valid / expiring within 30 days / expired */}
        <div data-testid="kyc-kpis">
          <HrCards cards={[
            { title: d.t("kyc_card_valid", "Valid documents"), sub: d.t("kyc_card_valid_sub", "On file, not expiring within 30 days"), icon: <BadgeCheck />, value: kpis.docs_valid ?? 0,
              note: `${kpis.verified ?? 0} / ${kpis.total ?? 0} ${d.t("kyc_card_employees_verified", "employees fully verified")}`, testId: "kyc-kpi-valid",
              onClick: () => setExpiryFilter(expiryFilter === "valid" ? "all" : "valid"), active: expiryFilter === "valid" },
            { title: d.t("kyc_card_expiring", "Expiring in 30 days"), sub: d.t("kyc_card_expiring_sub", "Renew before the expiry date"), icon: <FileWarning />, value: kpis.docs_expiring ?? 0,
              note: `${kpis.pending ?? 0} ${d.t("kyc_card_pending", "employees pending verification")}`, testId: "kyc-kpi-expiring",
              onClick: () => setExpiryFilter(expiryFilter === "expiring" ? "all" : "expiring"), active: expiryFilter === "expiring" },
            { title: d.t("kyc_card_expired", "Expired documents"), sub: d.t("kyc_card_expired_sub", "Past the expiry date"), icon: <ShieldAlert />, value: kpis.docs_expired ?? 0,
              note: `${kpis.incomplete ?? 0} ${d.t("kyc_card_incomplete", "employees with missing documents")} · ${docStats.complianceRate}%`, testId: "kyc-kpi-expired",
              onClick: () => setExpiryFilter(expiryFilter === "expired" ? "all" : "expired"), active: expiryFilter === "expired" },
          ]} />
        </div>

        {/* 4. FILTER TOOLBAR */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Country Dropdown */}
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.tGlobal("common.all_countries", "All Countries")}</option>
              {countryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>

            {/* Branch Dropdown */}
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              disabled={countryFilter === "all"}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.tGlobal("common.all_branches", "All Branches")}</option>
              {branchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>

            {/* Department Dropdown */}
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.t("kyc_all_departments", "All Departments")}</option>
              {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>

            {/* Document Type Dropdown */}
            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.t("kyc_all_doc_types", "All Document Types")}</option>
              {requirementOptions.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
            </select>

            {/* Verification Status Dropdown */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.tGlobal("common.all_statuses", "All Statuses")}</option>
              <option value="verified">{s.t("kyc_status_verified", "Verified")}</option>
              <option value="pending_verification">{s.t("kyc_status_pending_verification", "Pending Verification")}</option>
              <option value="incomplete">{s.t("kyc_status_incomplete", "Incomplete")}</option>
              <option value="expired">{s.t("kyc_status_expired", "Expired")}</option>
            </select>

            {/* Expiry Status Dropdown */}
            <select
              value={expiryFilter}
              onChange={(e) => setExpiryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.t("kyc_all_expiry_statuses", "All Expiry Statuses")}</option>
              <option value="valid">{s.t("kyc_valid_30d", "Valid (>30 days)")}</option>
              <option value="expiring">{s.t("kyc_k_expiring", "Expiring ≤ 30 Days")}</option>
              <option value="expired">{s.t("kyc_status_expired", "Expired")}</option>
            </select>

          </div>
        </div>

        {error ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        ) : null}

        {/* 5. MAIN TABLE REGISTER CARD (Screenshot 5 layout) */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5 bg-slate-50/50 dark:bg-slate-800/40">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {s.t("kyc_register_title", "Employee Document Compliance Register")}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {s.t("kyc_register_subtitle", "Track compliance rates, missing required files, verification progress and expiry timelines per employee.")}
              </p>
            </div>

          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse [&_td]:border [&_td]:border-slate-300 [&_th]:border [&_th]:border-slate-300 dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <Th className="w-12 px-3 py-3 text-center">#</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.t("kyc_col_employee_id", "Employee ID")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.t("kyc_col_employee_name", "Employee Name")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.t("country", "Country")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.tGlobal("common.branch", "Branch")}</Th>
                  <Th className="px-3 py-3 text-center font-black text-slate-700 dark:text-slate-200">{s.t("kyc_col_required_docs", "Required Docs")}</Th>
                  <Th className="px-3 py-3 text-center font-black text-slate-700 dark:text-slate-200">{s.t("kyc_k_verified", "Verified")}</Th>
                  <Th className="px-3 py-3 text-center font-black text-slate-700 dark:text-slate-200">{s.t("kyc_missing", "Missing")}</Th>
                  <Th className="px-3 py-3 text-center font-black text-slate-700 dark:text-slate-200">{s.t("kyc_col_expired", "Expired")}</Th>
                  <Th className="px-3 py-3 text-center font-black text-slate-700 dark:text-slate-200">{s.t("kyc_k_expiring_soon", "Expiring Soon")}</Th>
                  <Th className="px-4 py-3 font-black text-slate-700 dark:text-slate-200 min-w-[140px]">{s.t("kyc_col_compliance", "Compliance %")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.tGlobal("common.status", "Status")}</Th>
                  <Th className="w-28 px-3 py-3 text-end font-black text-slate-700 dark:text-slate-200">{s.t("actions", "Actions")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-slate-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-purple-600" />
                      <span className="mt-2 block text-xs">{s.t("kyc_loading", "Loading KYC compliance records...")}</span>
                    </td>
                  </tr>
                ) : kycList.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-slate-400">
                      {s.t("kyc_no_records", "No employee KYC records match your criteria.")}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row, idx) => {
                    return (
                      <tr
                        key={row.id}
                        data-testid="kyc-row"
                        className="transition-colors hover:bg-purple-50/20 dark:hover:bg-purple-950/10"
                      >
                        <td className="px-3 py-2.5 text-center font-mono text-[11px] text-slate-400">
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                          {row.employee_code}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{row.employee_name}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-medium text-slate-700 dark:text-slate-300">{row.country}</span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                          {row.branch}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-slate-700 dark:text-slate-300">
                          {row.required_count}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400">
                          {row.verified_count}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-rose-600 dark:text-rose-400">
                          {row.missing_count}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-600 dark:text-slate-400">
                          {row.expired_count}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-amber-600 dark:text-amber-400">
                          {row.expiring_soon_count}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  row.compliance_rate === 100
                                    ? "bg-emerald-500"
                                    : row.compliance_rate >= 70
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                }`}
                                style={{ width: `${row.compliance_rate}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 w-10 text-end">
                              {row.compliance_rate}%
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.kyc_status === "verified" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                              {s.t("kyc_status_verified", "Verified")}
                            </span>
                          ) : row.kyc_status === "pending_verification" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                              {s.t("kyc_status_pending_verification", "Pending Verification")}
                            </span>
                          ) : row.kyc_status === "expired" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500"></span>
                              {s.t("kyc_status_expired", "Expired")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500"></span>
                              {s.t("kyc_status_incomplete", "Incomplete")}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setOpenEmp(row)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-purple-50 hover:text-purple-700 hover:border-purple-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition"
                            >
                              {s.t("kyc_open", "Open Checklist")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 px-5 py-3 text-xs text-slate-500 bg-slate-50/30 dark:bg-slate-800/30">
            <div className="flex items-center gap-2">
              <span>{s.t("show", "Show")}</span>
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <span>
                {s.t("kyc_showing", "Showing")} <span className="font-bold text-slate-800 dark:text-slate-200">{kycList.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</span> {s.t("kyc_to", "to")}{" "}
                <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(currentPage * pageSize, kycList.length)}</span> {s.t("kyc_of", "of")}{" "}
                <span className="font-bold text-slate-800 dark:text-slate-200">{kycList.length}</span> {s.t("kyc_records", "records")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 dark:border-slate-700"
              >
                {s.isRtl ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
                {s.t("kyc_previous", "Previous")}
              </button>
              <button
                type="button"
                className="rounded-lg bg-purple-600 px-2.5 py-1 font-bold text-white shadow-sm"
              >
                {currentPage}
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 dark:border-slate-700"
              >
                {s.t("kyc_next", "Next")}
                {s.isRtl ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

      </div>

      {/* KYC Checklist Drawer Modal */}
      {openEmp ? (
        <KycChecklistDrawer
          s={s}
          employeeId={openEmp.employee_id}
          caps={caps}
          initialData={initial?.openChecklist}
          onClose={() => setOpenEmp(null)}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}

function KycChecklistDrawer({
  s, employeeId, caps: listCaps, onClose, onChanged, initialData,
}: {
  initialData?: { employee: Row; items: Row[]; countryDocs: string[]; rulesSource: string };
  s: ReturnType<typeof useErpScreen>;
  employeeId: string;
  caps: Caps;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<{ employee: Row | null; items: Row[]; caps?: Caps; countryDocs?: string[]; rulesSource?: string } | null>(initialData ?? null);
  const [preview, setPreview] = useState<{ docId: string; label: string } | null>(null);
  // the checklist answer carries the same capabilities (the server is the authority); fall back to the list ones until it arrives
  const caps = data?.caps ?? listCaps;
  const [loading, setLoading] = useState(!initialData);
  const [editCode, setEditCode] = useState<string | null>(null);
  const [form, setForm] = useState<Row>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await apiGet<{ employee: Row; items: Row[]; caps?: Caps; countryDocs?: string[]; rulesSource?: string }>(`/api/erp/hr/kyc/${employeeId}`);
      setData(r);
    } catch (e) {
      setData(null);
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => { if (!initialData) void load(); }, [initialData, load]);

  const startEdit = (it: Row) => {
    setEditCode(it.code);
    setForm({
      requirementCode: it.code,
      documentNumber: it.document_number ?? "",
      issuingAuthority: it.issuing_authority ?? "",
      issueDate: it.issue_date ?? "",
      expiryDate: it.expiry_date ?? "",
      fileUrl: it.file_url ?? "",
      notes: it.notes ?? "",
    });
  };

  const saveDoc = async () => {
    setBusy(true);
    setErr(null);
    try {
      const payload: Row = { ...form };
      Object.keys(payload).forEach((k) => { if (payload[k] === "") payload[k] = null; });
      payload.requirementCode = form.requirementCode;
      delete payload.fileName;
      await apiPost(`/api/erp/hr/kyc/${employeeId}`, payload);
      setEditCode(null);
      await load();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (docId: string, decision: "verified" | "rejected") => {
    const reason = decision === "rejected" ? window.prompt(s.t("kyc_reject_reason", "Rejection reason:")) ?? undefined : undefined;
    setBusy(true);
    try {
      await apiPatch(`/api/erp/hr/kyc/documents/${docId}`, { decision, reason });
      await load();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const d = useErpScreen("hrd", s.lang);
  const cc = data?.employee?.country_code ?? null;
  const countryDocs: string[] = data?.countryDocs ?? ["passport"];
  const docLabel = (it: Row) => { const k = kycDocLabelKey(cc, String(it.code)); return d.t(k.key, k.fallback || it.label); };
  // the country list governs the identity / immigration papers; company papers (contract, bank proof, photo …) keep their own requirement flag
  const IDENTITY_DOCS = ["passport", "national_id", "visa_permit", "labour_card"];
  const inCountry = (it: Row) => !IDENTITY_DOCS.includes(String(it.code)) || countryDocs.includes(String(it.code));
  const chip = (it: Row) => {
    if (!it.document_id) return <HrChip tone={inCountry(it) && it.is_mandatory ? "red" : "slate"}>{d.t("exp_missing", "Not on file")}</HrChip>;
    const st = expiryState(it.expiry_date);
    const left = daysToExpiry(it.expiry_date);
    if (st === "expired") return <HrChip tone="red" testId="kyc-chip-expired">{d.t("exp_expired", "Expired")} {left != null ? `(${Math.abs(left)} ${d.t("days", "days")})` : ""}</HrChip>;
    if (st === "expiring") return <HrChip tone="amber" testId="kyc-chip-expiring">{d.t("exp_expiring", "Expiring soon")} ({left} {d.t("days", "days")})</HrChip>;
    if (st === "valid") return <HrChip tone="green">{d.t("exp_valid", "Valid")}</HrChip>;
    return <HrChip tone="slate">{d.t("exp_no_expiry", "No expiry")}</HrChip>;
  };
  const statusText = (it: Row) => !it.document_id ? "—" : it.status === "verified" ? s.t("kyc_docstatus_verified", "Verified") : it.status === "rejected" ? s.t("kyc_docstatus_rejected", "Rejected") : s.t("kyc_docstatus_pending", "Pending");
  const expText = (it: Row) => {
    if (!it.document_id) return d.t("exp_missing", "Not on file");
    const st = expiryState(it.expiry_date);
    return st === "expired" ? d.t("exp_expired", "Expired") : st === "expiring" ? d.t("exp_expiring", "Expiring soon") : st === "valid" ? d.t("exp_valid", "Valid") : d.t("exp_no_expiry", "No expiry");
  };

  // Upload a scan through the shared documents store (office_documents, /api/documents) and link it to this KYC row.
  const [uploading, setUploading] = useState(false);
  const uploadFile = async (file: File) => {
    const emp = data?.employee;
    if (!emp) return;
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", `${emp.employee_code} — ${form.requirementCode}`);
      fd.append("file_name", file.name);
      fd.append("file_type", (file.name.split(".").pop() || "pdf").toLowerCase());
      fd.append("file_size", String(file.size));
      fd.append("module_type", "HR Documents");
      fd.append("document_type", String(form.requirementCode));
      fd.append("category", "Employee KYC");
      fd.append("source_module", "hr_kyc");
      fd.append("source_record_id", String(emp.id));
      fd.append("source_record_no", String(emp.employee_code));
      if (emp.country_id) fd.append("country_id", String(emp.country_id));
      if (emp.country_branch_id) fd.append("country_branch_id", String(emp.country_branch_id));
      if (emp.city_branch_id) fd.append("city_branch_id", String(emp.city_branch_id));
      const res = await fetch("/api/documents", { method: "POST", body: fd, credentials: "include" });
      const json = await res.json().catch(() => ({}));
      const docId = json?.document?.id;
      if (!res.ok || !docId) throw new Error(json?.error || d.t("upload_failed", "Upload failed"));
      setForm((p) => ({ ...p, officeDocumentId: docId, fileName: file.name }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const printChecklist = () => {
    const emp = data?.employee;
    if (!emp) return;
    openUniversalPrintReport({
      moduleType: "hr_payroll",
      reportType: "single_document",
      title: d.t("kyc_checklist_print", "Employee Document Checklist"),
      subtitle: `${emp.name} · ${emp.employee_code}`,
      documentNo: `KYC-${emp.employee_code}`,
      lang: s.lang,
      orientation: "portrait",
      partyDetails: { type: "employee", name: String(emp.name ?? ""), code: String(emp.employee_code ?? ""), departmentOrBranch: String(emp.country_name ?? ""), designationOrContact: emp.designation ?? undefined },
      columns: [
        { key: "doc", label: d.t("col_document", "Document") },
        { key: "req", label: d.t("col_required_here", "Required in country") },
        { key: "number", label: s.t("kyc_number", "Document No") },
        { key: "issue", label: s.t("kyc_issue_date", "Issue Date") },
        { key: "expiry", label: s.t("kyc_expiry_date", "Expiry Date") },
        { key: "exp", label: d.t("col_expiry_state", "Expiry") },
        { key: "status", label: d.t("col_status", "Status") },
      ],
      rows: (data?.items ?? []).map((it) => ({
        doc: docLabel(it), req: inCountry(it) ? (it.is_mandatory ? d.t("req_mandatory", "Mandatory") : d.t("req_optional", "Optional")) : d.t("req_not_here", "Not required in this country"),
        number: it.document_number ?? "—", issue: it.issue_date ? String(it.issue_date).slice(0, 10) : "—", expiry: it.expiry_date ? String(it.expiry_date).slice(0, 10) : "—",
        exp: expText(it), status: statusText(it),
      })),
      notes: d.t("kyc_print_note", "Document list follows the employee's country rules (HR Country Rules)."),
      showSignatures: true,
      signatureBlocks: [{ title: d.t("sig_prepared", "Prepared by") }, { title: d.t("sig_hr", "HR Manager") }, { title: d.t("sig_employee", "Employee") }],
      autoPrint: false,
    });
  };

  const items = data?.items ?? [];
  const sorted = [...items].sort((a, b) => Number(inCountry(b)) - Number(inCountry(a)));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-3 sm:p-6" onClick={onClose}>
      <div dir={s.dir} role="dialog" aria-modal="true" data-testid="kyc-checklist" className="w-full max-w-[1000px] rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900 sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
          <ShieldCheck className="h-4 w-4 text-blue-600" />
          <h3 className="m-0 flex-1 text-sm font-black text-slate-900 dark:text-slate-100">
            {s.t("kyc_checklist", "Employee KYC / QVC Checklist")}
            {data?.employee ? <span className="ms-2 font-mono text-xs font-semibold text-slate-500">{data.employee.employee_code} · {data.employee.name} · {data.employee.country_name ?? "—"}</span> : null}
          </h3>
          <button type="button" onClick={printChecklist} disabled={!data?.employee} data-testid="kyc-print-checklist" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">
            <Printer className="h-3.5 w-3.5" />{d.t("print_checklist", "Print A4 checklist")}
          </button>
          <button type="button" onClick={onClose} aria-label={s.tGlobal("common.close", "Close")} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>

        <p className="mt-2 text-[11px] font-semibold text-slate-500">
          {d.t("kyc_country_docs", "Documents required in this country")}: {countryDocs.map((c) => { const k = kycDocLabelKey(cc, c); return d.t(k.key, k.fallback); }).join(" · ")}
          {data?.rulesSource && data.rulesSource !== "saved" ? <span className="ms-1 text-amber-700">({d.t("src_default", "Default — verify against current local law")})</span> : null}
        </p>
        {err ? <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p> : null}
        {!caps.identifiers ? (
          <p data-testid="kyc-masked-note" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            {s.t("kyc_masked_note", "Document numbers are masked and scans are hidden for your role.")}
          </p>
        ) : null}

        {loading ? (
          <div className="py-16 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" /></div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className={hrTable}>
              <thead><tr>
                <th className={rgTh}>{d.t("col_document", "Document")}</th>
                <th className={rgTh}>{d.t("col_required_here", "Required in country")}</th>
                <th className={rgTh}>{s.t("kyc_number", "Document No")}</th>
                <th className={rgTh}>{s.t("kyc_expiry_date", "Expiry Date")}</th>
                <th className={rgTh}>{d.t("col_expiry_state", "Expiry")}</th>
                <th className={rgTh}>{d.t("col_status", "Status")}</th>
                <th className={cn(rgTh, "text-center")}>{d.t("col_actions", "Actions")}</th>
              </tr></thead>
              <tbody>
                {sorted.map((it) => (
                  <React.Fragment key={it.code}>
                    <tr className={inCountry(it) ? "" : "bg-slate-50/70 text-slate-500 dark:bg-slate-800/30"}>
                      <td className={rgTd}><b>{docLabel(it)}</b>{it.rejection_reason ? <small className="block text-[10.5px] font-semibold text-rose-600">{s.t("reason", "Reason")}: {it.rejection_reason}</small> : null}</td>
                      <td className={rgTd}>{inCountry(it) ? (it.is_mandatory ? <span className="font-bold text-rose-600">{d.t("req_mandatory", "Mandatory")}</span> : d.t("req_optional", "Optional")) : <span className="text-slate-400">{d.t("req_not_here", "Not required in this country")}</span>}</td>
                      <td className={cn(rgTd, "font-mono")} dir="ltr">{it.document_number ?? "—"}</td>
                      <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{it.expiry_date ? String(it.expiry_date).slice(0, 10) : "—"}</td>
                      <td className={rgTd}>{chip(it)}</td>
                      <td className={rgTd}>{it.document_id ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[it.status || "pending"] || STATUS_TONE.pending}`}>{statusText(it)}</span> : "—"}</td>
                      <td className={cn(rgTd, "text-center")}>
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          {it.document_id && it.office_document_id && caps.identifiers ? (
                            <button type="button" data-testid="kyc-preview" onClick={() => setPreview({ docId: it.document_id, label: docLabel(it) })}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              <Eye className="h-3 w-3" /> {s.t("kyc_preview", "Preview")}
                            </button>
                          ) : it.file_hidden ? <span className="text-[11px] italic text-slate-400">{s.t("kyc_file_hidden", "Scan hidden for your role")}</span> : null}
                          {caps.upload ? (
                            <button type="button" onClick={() => startEdit(it)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {it.document_id ? s.t("kyc_update_edit", "Update / Edit") : s.t("kyc_add_doc", "Add Document")}
                            </button>
                          ) : null}
                          {caps.verify && it.document_id && it.status !== "verified" ? (
                            <button type="button" disabled={busy} onClick={() => void verify(it.document_id, "verified")} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                              <Check className="h-3 w-3" /> {s.t("kyc_verify", "Verify")}
                            </button>
                          ) : null}
                          {caps.verify && it.document_id && it.status !== "rejected" ? (
                            <button type="button" disabled={busy} onClick={() => void verify(it.document_id, "rejected")} className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900">
                              <Ban className="h-3 w-3" /> {s.t("kyc_reject", "Reject")}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {caps.upload && editCode === it.code ? (
                      <tr>
                        <td colSpan={7} className={cn(rgTd, "bg-blue-50/40 dark:bg-slate-800/40")}>
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            <L label={s.t("kyc_number", "Document No")}><input value={form.documentNumber ?? ""} onChange={(e) => setForm((p) => ({ ...p, documentNumber: e.target.value }))} className={INP} /></L>
                            <L label={s.t("kyc_authority", "Issuing Authority")}><input value={form.issuingAuthority ?? ""} onChange={(e) => setForm((p) => ({ ...p, issuingAuthority: e.target.value }))} className={INP} /></L>
                            <L label={s.t("kyc_issue_date", "Issue Date")}><input type="date" value={form.issueDate ?? ""} onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))} className={INP} /></L>
                            <L label={s.t("kyc_expiry_date", "Expiry Date")}><input type="date" value={form.expiryDate ?? ""} onChange={(e) => setForm((p) => ({ ...p, expiryDate: e.target.value }))} className={INP} /></L>
                            <L label={d.t("upload_scan", "Upload scan (PDF / image)")}>
                              <input type="file" accept="application/pdf,image/*" disabled={uploading} data-testid="kyc-upload"
                                onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f); }} className="block w-full text-[11px]" />
                              {uploading ? <small className="text-blue-600">{d.t("uploading", "Uploading…")}</small> : form.fileName ? <small className="text-emerald-700">{d.t("uploaded", "Uploaded")}: {form.fileName}</small> : null}
                            </L>
                            <L label={s.t("kyc_notes", "Notes")}><input value={form.notes ?? ""} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className={INP} /></L>
                          </div>
                          <div className="mt-2 flex gap-2">
                            <button type="button" disabled={busy || uploading} onClick={() => void saveDoc()} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">{s.t("save", "Save")}</button>
                            <button type="button" onClick={() => setEditCode(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.t("cancel", "Cancel")}</button>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {preview ? (
        <div data-testid="kyc-preview-modal" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm" onClick={(e) => { e.stopPropagation(); setPreview(null); }}>
          <div dir={s.dir} className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 dark:border-slate-800">
              <div className="min-w-0">
                <div className="break-words text-sm font-black text-slate-900 dark:text-slate-100">{preview.label}</div>
                <div className="break-words text-[11px] text-slate-500">
                  {s.t("kyc_preview_title", "Employee document")}
                  {data?.employee ? ` · ${data.employee.employee_code} (${data.employee.name})` : ""}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={`/api/erp/hr/kyc/documents/${preview.docId}/file?disposition=attachment`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" /> {s.t("kyc_download", "Download")}
                </a>
                <button type="button" onClick={() => setPreview(null)} aria-label={s.tGlobal("common.close", "Close")} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe title={preview.label} src={`/api/erp/hr/kyc/documents/${preview.docId}/file`} className="h-full w-full flex-1 bg-slate-100 dark:bg-slate-950" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</label>
      {children}
    </div>
  );
}
