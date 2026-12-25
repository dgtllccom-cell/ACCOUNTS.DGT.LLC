"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Pencil, Trash2, X, RefreshCw, Building2, Users, Layers, Search, ChevronLeft, ChevronRight, Globe2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPost, apiPatch, apiDelete } from "@/lib/api/client";
import { UniversalPrintActionButton } from "@/components/reports/universal-print-action-button";
import { Th } from "@/components/ui/translated-th";
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";

import { DemoTopBar, demoGhostBtn, DemoCard, DemoBigFigure, DemoRows, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsBox } from "@/features/reports/components/demo-page-parts";
type Kind = "department" | "designation";
type Row = Record<string, any>;

const NUM = (v: any) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(v) || 0);
const INP = "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 dark:border-slate-700 dark:bg-slate-800";

type SessionInfo = {
  user?: { fullName?: string | null; email?: string | null };
  scopes?: {
    isSuperAdmin?: boolean;
    summary?: { countryName?: string | null; branchDisplayName?: string | null; scopeLabel?: string | null };
  };
};
type CountryOpt = { id: string; name: string };
type BranchOpt = { id: string; name: string; city_name?: string | null };

function fmtDate(v: any): string {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function HrMastersManager({ kind, lang }: { kind: Kind; lang?: string }) {
  const s = useErpScreen("hrm", lang);
  const isDept = kind === "department";
  const endpoint = isDept ? "/api/erp/hr/departments" : "/api/erp/hr/designations";

  const [rows, setRows] = useState<Row[]>([]);
  const [departments, setDepartments] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [countryOptions, setCountryOptions] = useState<CountryOpt[]>([]);
  const [branchOptions, setBranchOptions] = useState<BranchOpt[]>([]);

  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [headFilter, setHeadFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [editing, setEditing] = useState<Row | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search ? `?search=${encodeURIComponent(search)}` : "";
      const res = await apiGet<{ rows: Row[] }>(`${endpoint}${qs}`);
      setRows(res.rows ?? []);
      if (!isDept) {
        const d = await apiGet<{ rows: Row[] }>("/api/erp/hr/departments");
        setDepartments(d.rows ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [endpoint, search, isDept]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    apiGet<SessionInfo>("/api/erp/auth/session").then(setSession).catch(() => null);
    apiGet<{ countries: CountryOpt[] }>("/api/branch-management/countries")
      .then((r) => setCountryOptions((r?.countries || []).map((c: any) => ({ id: c.id, name: c.name }))))
      .catch(() => setCountryOptions([]));
  }, []);

  useEffect(() => {
    setBranchFilter("all");
    if (countryFilter === "all") { setBranchOptions([]); return; }
    apiGet<{ cityBranches: BranchOpt[] }>(`/api/branch-management/city-branches?countryId=${encodeURIComponent(countryFilter)}`)
      .then((r) => setBranchOptions((r?.cityBranches || []).map((b: any) => ({ id: b.id, name: b.name, city_name: b.city_name }))))
      .catch(() => setBranchOptions([]));
  }, [countryFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, countryFilter, branchFilter, statusFilter, headFilter, dateFrom, dateTo]);

  const openNew = () => { setEditing(null); setShowForm(true); };
  const openEdit = (r: Row) => { setEditing(r); setShowForm(true); };

  const save = async (payload: Row) => {
    if (editing?.id) await apiPatch(`${endpoint}/${editing.id}`, payload);
    else await apiPost(endpoint, payload);
    setShowForm(false);
    setEditing(null);
    await load();
  };

  const remove = async (r: Row) => {
    if (!window.confirm(s.t("confirm_delete", "Delete this record?"))) return;
    try {
      await apiDelete(`${endpoint}/${r.id}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Normalize real API rows into the display shape — no synthetic/sample data.
  const normalizedRows = useMemo(() => {
    return rows.map((r) => ({
      id: r.id,
      code: r.code || "—",
      name: isDept ? (r.name || "—") : (r.title || "—"),
      country_id: r.country_id ?? null,
      country_name: r.country_name || "—",
      branch_id: r.city_branch_id ?? r.country_branch_id ?? null,
      branch_name: isDept ? (r.city_branch_name || r.country_branch_name || "—") : (r.department_name || "—"),
      head: isDept ? (r.head_employee_code || "—") : (r.pay_grade || "—"),
      monthly_budget: Number(r.monthly_budget) || 0,
      budget_currency: r.budget_currency || "",
      min_basic_salary: Number(r.min_basic_salary) || 0,
      max_basic_salary: Number(r.max_basic_salary) || 0,
      salary_currency: r.salary_currency || "",
      employees: Number(r.employee_count) || 0,
      is_active: !!r.is_active,
      created_at: r.created_at || null,
      raw: r,
    }));
  }, [rows, isDept]);

  const headOptions = useMemo(() => {
    const set = new Set<string>();
    normalizedRows.forEach((r) => { if (isDept && r.head && r.head !== "—") set.add(r.head); });
    return Array.from(set).sort();
  }, [normalizedRows, isDept]);

  const filteredRows = useMemo(() => {
    return normalizedRows.filter((item) => {
      if (search) {
        const q = search.toLowerCase();
        if (!item.name.toLowerCase().includes(q) && !item.code.toLowerCase().includes(q)) return false;
      }
      if (countryFilter !== "all" && item.country_id !== countryFilter) return false;
      if (branchFilter !== "all" && item.branch_id !== branchFilter) return false;
      if (statusFilter !== "all") {
        if (statusFilter === "active" && !item.is_active) return false;
        if (statusFilter === "inactive" && item.is_active) return false;
      }
      if (headFilter !== "all" && item.head !== headFilter) return false;
      if (dateFrom && item.created_at && new Date(item.created_at) < new Date(dateFrom)) return false;
      if (dateTo && item.created_at && new Date(item.created_at) > new Date(`${dateTo}T23:59:59`)) return false;
      return true;
    });
  }, [normalizedRows, search, countryFilter, branchFilter, statusFilter, headFilter, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  const stats = useMemo(() => {
    const now = new Date();
    const activeCount = normalizedRows.filter((r) => r.is_active).length;
    const inactiveCount = normalizedRows.length - activeCount;
    const newThisMonth = normalizedRows.filter((r) => {
      if (!r.created_at) return false;
      const d = new Date(r.created_at);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }).length;
    const totalEmployees = normalizedRows.reduce((sum, r) => sum + r.employees, 0);
    const distinctHeads = new Set(normalizedRows.filter((r) => r.head !== "—").map((r) => r.head)).size;
    const budgetByCurrency = new Map<string, number>();
    normalizedRows.forEach((r) => {
      if (!isDept || !r.monthly_budget) return;
      const cur = r.budget_currency || "";
      budgetByCurrency.set(cur, (budgetByCurrency.get(cur) || 0) + r.monthly_budget);
    });
    const budgetLabel = budgetByCurrency.size
      ? Array.from(budgetByCurrency.entries()).map(([cur, amt]) => `${cur} ${NUM(amt)}`.trim()).join(", ")
      : "—";
    const countries = new Set(normalizedRows.filter((r) => r.country_id).map((r) => r.country_id)).size;
    const branches = new Set(normalizedRows.filter((r) => r.branch_id).map((r) => r.branch_id)).size;
    return { activeCount, inactiveCount, newThisMonth, totalEmployees, distinctHeads, budgetLabel, countries, branches };
  }, [normalizedRows, isDept]);

  const isSuperAdmin = !!session?.scopes?.isSuperAdmin;
  const title = isDept ? s.t("departments", "Departments") : s.t("designations", "Designations");
  const registerTitle = isDept ? s.t("register_title_dept", "Department Register") : s.t("register_title_desig", "Designation Register");

  const printConfig = () => ({
    moduleType: "register" as const,
    reportType: "register" as const,
    title: registerTitle,
    subtitle: s.t("masters_subtitle", "HRM Master Data"),
    lang: s.lang,
    orientation: "landscape" as const,
    columns: isDept
      ? [
          { key: "code", label: s.t("code", "Code") },
          { key: "name", label: s.t("name", "Name") },
          { key: "country_name", label: s.t("country", "Country") },
          { key: "branch_name", label: s.tGlobal("common.branch", "Branch") },
          { key: "head", label: s.t("head", "Head") },
          { key: "monthly_budget", label: s.t("budget", "Monthly Budget"), align: "right" as const, render: (r: any) => `${r.budget_currency} ${NUM(r.monthly_budget)}`.trim() },
          { key: "employees", label: s.t("employees", "Employees"), align: "right" as const },
          { key: "is_active", label: s.tGlobal("common.status", "Status"), render: (r: any) => r.is_active ? s.tGlobal("common.active", "Active") : s.tGlobal("common.inactive", "Inactive") },
        ]
      : [
          { key: "code", label: s.t("code", "Code") },
          { key: "name", label: s.t("title_col", "Title") },
          { key: "branch_name", label: s.t("department", "Department") },
          { key: "head", label: s.t("pay_grade", "Pay Grade") },
          { key: "min_basic_salary", label: s.t("min_salary", "Min Basic"), align: "right" as const },
          { key: "max_basic_salary", label: s.t("max_salary", "Max Basic"), align: "right" as const },
          { key: "employees", label: s.t("employees", "Employees"), align: "right" as const },
          { key: "is_active", label: s.tGlobal("common.status", "Status"), render: (r: any) => r.is_active ? s.tGlobal("common.active", "Active") : s.tGlobal("common.inactive", "Inactive") },
        ],
    rows: filteredRows,
  });

  return (
    <div dir={s.dir} className="min-h-screen bg-[#f8fafc] dark:bg-[#0b1120] text-slate-800 dark:text-slate-100 pb-16 font-sans">
      <div className="mx-auto max-w-[1700px] p-4 sm:p-6 lg:p-7 space-y-6">

        <DemoTopBar
          icon={isDept ? <Building2 /> : <Layers />}
          title={<>{title}<span className="sr-only"> — {s.tGlobal("common.dashboard", "Dashboard")}</span></>}
          below={
            <p className="m-0 text-xs font-medium text-indigo-100">
              {isDept
                ? s.t("dept_blurb", "Corporate departments, assigned heads, budgets and employee distribution. The employee free-text field keeps working; this master is additive.")
                : s.t("desig_blurb", "Designation grades, titles and base salary scales. Additive to the employee free-text designation.")}
            </p>
          }
        >
          <UniversalPrintActionButton reportConfig={printConfig} />
          <button type="button" onClick={() => void load()} className={demoGhostBtn}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {s.t("refresh", "Refresh")}
          </button>
        </DemoTopBar>


        <DemoCardsBox four={isSuperAdmin}>
          <DemoCard title={s.t("branch_user_details", "Branch & User Details")} icon={<Building2 />} color={DEMO_CARD_COLORS[0]}>
            <DemoRows rows={[
              [`${s.tGlobal("common.branch", "Branch")}:`, session?.scopes?.summary?.branchDisplayName || "—"],
              [`${s.t("country", "Country")}:`, session?.scopes?.summary?.countryName || "—"],
              [`${s.tGlobal("common.user_name", "User Name")}:`, session?.user?.fullName || "—"],
              [`${s.t("user_email", "User Email")}:`, <span key="e" className="break-all font-mono font-semibold">{session?.user?.email || "—"}</span>],
              [`${s.t("role", "Role")}:`, isSuperAdmin ? s.t("super_admin", "Super Admin") : (session?.scopes?.summary?.scopeLabel || "—")],
            ]} />
          </DemoCard>
          <DemoCard title={<>{title} {s.t("summary", "Summary")}</>} icon={<Layers />} color={DEMO_CARD_COLORS[1]}>
            <DemoBigFigure value={normalizedRows.length} badge={<>{s.tGlobal("common.total", "Total")} {title}</>} />
            <DemoRows rows={[
              [s.tGlobal("common.active", "Active"), stats.activeCount],
              [s.tGlobal("common.inactive", "Inactive"), stats.inactiveCount],
              [s.t("new_this_month", "New This Month"), stats.newThisMonth],
            ]} />
          </DemoCard>
          <DemoCard title={<>{s.t("employees", "Employees")} {isDept ? `& ${s.t("budget", "Monthly Budget")}` : ""}</>} icon={<Users />} color={DEMO_CARD_COLORS[2]}>
            <DemoBigFigure value={stats.totalEmployees} badge={s.t("total_employees", "Total Employees")} />
            {isDept ? (
              <DemoRows rows={[
                [s.t("department_heads", "Department Heads"), stats.distinctHeads],
                [s.t("total_monthly_budget", "Total Monthly Budget"), stats.budgetLabel],
              ]} />
            ) : null}
          </DemoCard>
          {isSuperAdmin ? (
            <DemoCard title={s.t("all_countries_report", "All Countries Report")} sub={s.t("super_admin_only", "Super Admin Only")} icon={<Globe2 />} color={DEMO_CARD_COLORS[3]}>
              <DemoRows rows={[
                [s.t("countries", "Countries"), stats.countries],
                ...(isDept ? [[s.tGlobal("common.branch", "Branches"), stats.branches] as [React.ReactNode, React.ReactNode]] : []),
                [title, normalizedRows.length],
                [s.t("employees", "Employees"), stats.totalEmployees],
              ]} />
            </DemoCard>
          ) : null}
        </DemoCardsBox>

        {/* 4. FILTER ROW TOOLBAR */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 ${s.isRtl ? "right-3" : "left-3"}`} />
              <input
                type="text"
                placeholder={s.t("search", "Search…")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`w-full rounded-xl border border-slate-200 bg-slate-50/50 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-purple-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${s.isRtl ? "pe-9 ps-3" : "ps-9 pe-3"}`}
              />
            </div>

            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.tGlobal("common.all_countries", "All Countries")}</option>
              {countryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>

            {isDept ? (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                disabled={countryFilter === "all"}
                className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="all">{s.tGlobal("common.all_branches", "All Branches")}</option>
                {branchOptions.map((b) => <option key={b.id} value={b.id}>{b.city_name ? `${b.name} — ${b.city_name}` : b.name}</option>)}
              </select>
            ) : null}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{s.tGlobal("common.all_statuses", "All Statuses")}</option>
              <option value="active">{s.tGlobal("common.active", "Active")}</option>
              <option value="inactive">{s.tGlobal("common.inactive", "Inactive")}</option>
            </select>

            {isDept && headOptions.length > 0 ? (
              <select
                value={headFilter}
                onChange={(e) => setHeadFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-purple-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="all">{s.t("all_heads", "All Department Heads")}</option>
                {headOptions.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            ) : null}

            <div className="flex items-center gap-1 text-xs text-slate-500">
              <ErpDateRangeField from={dateFrom} to={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
            </div>

            <div className="ms-auto flex items-center gap-2">
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
              >
                <Plus className="h-4 w-4" />
                {isDept ? s.t("add_department", "Add Department") : s.t("add_designation", "Add Designation")}
              </button>
            </div>
          </div>
        </div>

        {error ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        ) : null}

        {/* 5. MAIN TABLE REGISTER CARD */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5 bg-slate-50/50 dark:bg-slate-800/40">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {registerTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {s.t("showing", "Showing")} {pageRows.length} {s.t("of", "of")} {filteredRows.length}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400 ${s.textStart}`}>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.t("code", "Code")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{isDept ? s.t("name", "Name") : s.t("title_col", "Title")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{isDept ? s.t("country", "Country") : s.t("department", "Department")}</Th>
                  {isDept ? <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.tGlobal("common.branch", "Branch")}</Th> : null}
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{isDept ? s.t("head", "Head") : s.t("pay_grade", "Pay Grade")}</Th>
                  <Th className={`px-3 py-3 font-black text-slate-700 dark:text-slate-200 ${s.textEnd}`}>{isDept ? s.t("budget", "Monthly Budget") : s.t("salary_range", "Basic Salary Range")}</Th>
                  <Th className={`px-3 py-3 font-black text-slate-700 dark:text-slate-200 ${s.textEnd}`}>{s.t("employees", "Employees")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.tGlobal("common.status", "Status")}</Th>
                  <Th className="px-3 py-3 font-black text-slate-700 dark:text-slate-200">{s.t("created_date", "Created Date")}</Th>
                  <Th className={`w-16 px-3 py-3 font-black text-slate-700 dark:text-slate-200 ${s.textEnd}`}>{s.t("actions", "Actions")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={isDept ? 10 : 9} className="py-12 text-center text-slate-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-purple-600" />
                      <span className="mt-2 block text-xs">{s.t("loading", "Loading records…")}</span>
                    </td>
                  </tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={isDept ? 10 : 9} className="py-12 text-center text-slate-400">
                      {s.t("empty", "No records found.")}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-purple-50/20 dark:hover:bg-purple-950/10">
                      <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-600 dark:text-slate-400">{r.code}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{r.name}</td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{isDept ? r.country_name : r.branch_name}</td>
                      {isDept ? <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{r.branch_name}</td> : null}
                      <td className="px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300">{r.head}</td>
                      <td className={`px-3 py-2.5 font-mono font-bold text-slate-800 dark:text-slate-200 ${s.textEnd}`}>
                        {isDept
                          ? `${r.budget_currency} ${NUM(r.monthly_budget)}`.trim()
                          : `${NUM(r.min_basic_salary)} – ${NUM(r.max_basic_salary)} ${r.salary_currency}`.trim()}
                      </td>
                      <td className={`px-3 py-2.5 font-mono font-bold text-slate-700 dark:text-slate-300 ${s.textEnd}`}>{r.employees}</td>
                      <td className="px-3 py-2.5">
                        {r.is_active ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            {s.tGlobal("common.active", "Active")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300 whitespace-nowrap">
                            {s.tGlobal("common.inactive", "Inactive")}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{fmtDate(r.created_at)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => openEdit(r.raw)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 transition" title={s.t("edit", "Edit")}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => void remove(r.raw)} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-slate-800 transition" title={s.t("delete", "Delete")}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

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
              <span>{s.t("entries", "entries")}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-500 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:border-slate-700"
              >
                {s.isRtl ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
              </button>
              <span className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white shadow-sm">{currentPage}</span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-500 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:border-slate-700"
              >
                {s.isRtl ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
              <span className="ms-2">
                {s.t("showing", "Showing")} {filteredRows.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
                {" "}{s.t("to", "to")}{" "}
                {Math.min(currentPage * pageSize, filteredRows.length)} {s.t("of", "of")} {filteredRows.length} {s.t("entries", "entries")}
              </span>
            </div>
          </div>
        </div>

      </div>

      {showForm ? (
        <MasterForm
          s={s}
          isDept={isDept}
          initial={editing}
          departments={departments}
          onClose={() => { setShowForm(false); setEditing(null); }}
          onSave={save}
        />
      ) : null}
    </div>
  );
}

function MasterForm({
  s, isDept, initial, departments, onClose, onSave,
}: {
  s: ReturnType<typeof useErpScreen>;
  isDept: boolean;
  initial: Row | null;
  departments: Row[];
  onClose: () => void;
  onSave: (payload: Row) => Promise<void>;
}) {
  const [form, setForm] = useState<Row>(() =>
    initial
      ? { ...initial }
      : isDept
        ? { name: "", code: "", monthlyBudget: 0, budgetCurrency: "AED", isActive: true }
        : { title: "", code: "", minBasicSalary: 0, maxBasicSalary: 0, salaryCurrency: "AED", rankOrder: 0, isActive: true },
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: any) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    setSaving(true);
    setErr(null);
    try {
      const payload: Row = isDept
        ? {
            code: form.code?.trim() || undefined,
            name: (form.name ?? "").trim(),
            countryId: form.country_id ?? form.countryId ?? null,
            monthlyBudget: Number(form.monthly_budget ?? form.monthlyBudget) || 0,
            budgetCurrency: (form.budget_currency ?? form.budgetCurrency ?? "AED").trim(),
            description: form.description?.trim() || null,
            isActive: form.is_active ?? form.isActive ?? true,
          }
        : {
            code: form.code?.trim() || undefined,
            title: (form.title ?? "").trim(),
            departmentId: form.department_id ?? form.departmentId ?? null,
            payGrade: form.pay_grade?.trim() || form.payGrade?.trim() || null,
            minBasicSalary: Number(form.min_basic_salary ?? form.minBasicSalary) || 0,
            maxBasicSalary: Number(form.max_basic_salary ?? form.maxBasicSalary) || 0,
            salaryCurrency: (form.salary_currency ?? form.salaryCurrency ?? "AED").trim(),
            rankOrder: Number(form.rank_order ?? form.rankOrder) || 0,
            description: form.description?.trim() || null,
            isActive: form.is_active ?? form.isActive ?? true,
          };
      await onSave(payload);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm" onClick={onClose}>
      <div dir={s.dir} className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center justify-between border-b pb-3 dark:border-slate-800 gap-x-2">
          <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
            {initial ? s.t("edit", "Edit") : s.t("add", "Add")} — {isDept ? s.t("department", "Department") : s.t("designation", "Designation")}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>

        {err ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p> : null}

        <div className="mt-4 space-y-3">
          <Field label={s.t("code", "Code")}>
            <input value={form.code ?? ""} onChange={(e) => set("code", e.target.value)} placeholder={s.t("code_auto", "auto")} className={INP} />
          </Field>
          {isDept ? (
            <Field label={s.t("name", "Name")} required>
              <input value={form.name ?? ""} onChange={(e) => set("name", e.target.value)} className={INP} />
            </Field>
          ) : (
            <>
              <Field label={s.t("title_col", "Title")} required>
                <input value={form.title ?? ""} onChange={(e) => set("title", e.target.value)} className={INP} />
              </Field>
              <Field label={s.t("department", "Department")}>
                <select value={form.department_id ?? form.departmentId ?? ""} onChange={(e) => set("departmentId", e.target.value || null)} className={INP}>
                  <option value="">{s.t("none", "None")}</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label={s.t("pay_grade", "Pay Grade")}>
                <input value={form.pay_grade ?? form.payGrade ?? ""} onChange={(e) => set("payGrade", e.target.value)} className={INP} />
              </Field>
            </>
          )}

          {isDept ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Field label={s.t("budget", "Monthly Budget")}>
                <input type="number" value={form.monthly_budget ?? form.monthlyBudget ?? 0} onChange={(e) => set("monthlyBudget", e.target.value)} className={INP} />
              </Field>
              <Field label={s.t("currency", "Currency")}>
                <input value={form.budget_currency ?? form.budgetCurrency ?? "AED"} onChange={(e) => set("budgetCurrency", e.target.value)} className={INP} />
              </Field>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Field label={s.t("min_salary", "Min Basic")}>
                <input type="number" value={form.min_basic_salary ?? form.minBasicSalary ?? 0} onChange={(e) => set("minBasicSalary", e.target.value)} className={INP} />
              </Field>
              <Field label={s.t("max_salary", "Max Basic")}>
                <input type="number" value={form.max_basic_salary ?? form.maxBasicSalary ?? 0} onChange={(e) => set("maxBasicSalary", e.target.value)} className={INP} />
              </Field>
              <Field label={s.t("currency", "Currency")}>
                <input value={form.salary_currency ?? form.salaryCurrency ?? "AED"} onChange={(e) => set("salaryCurrency", e.target.value)} className={INP} />
              </Field>
            </div>
          )}

          <Field label={s.t("description", "Description / Notes")}>
            <textarea value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={2} className={INP} />
          </Field>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={form.is_active ?? form.isActive ?? true} onChange={(e) => set("isActive", e.target.checked)} />
            {s.t("active", "Active")}
          </label>
        </div>

        <div className="mt-5 flex gap-2">
          <button type="button" onClick={() => void submit()} disabled={saving} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : s.t("save", "Save")}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.t("cancel", "Cancel")}</button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
        {label}{required ? " *" : ""}
      </label>
      {children}
    </div>
  );
}
