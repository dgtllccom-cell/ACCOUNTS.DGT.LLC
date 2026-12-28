"use client";

/**
 * Employees Directory & Registration (owner 28-Dec-2026).
 * One thin top bar (Back → title → role + country dropdown → search → Filters → Register → ⋮ Print / PDF / Template / Export → ✕),
 * three cards with this page's own data (employees per country / branch, monthly salary per currency, active vs inactive),
 * a full-grid register (branch column role-wise), pager at the bottom, and a centred A4 profile panel on row click.
 * Role scope is enforced by the API (GET /api/erp/hr-payroll/employees); the dropdown / filters only narrow loaded rows.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Eye, FileText, Globe2, LayoutTemplate, Loader2, Pencil, Printer, UserPlus, Users, Wallet } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { TopBarTools, TopBarSearch, ScopeFilter, useScopeFilter, roleLabel, RowMoreMenu } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { SearchFiltersButton, SearchFiltersModal, SearchFilterField, optionsOf, inDateRange, sfControl, type QuickStatus } from "@/components/filters/search-filters-modal";
import { DemoCards, DemoCard, DemoBigFigure, DemoRows, DemoBar, DEMO_CARD_COLORS, demoNewBtn } from "@/components/design/demo-kit";
import { rgTh, rgTd, rgNum, RgSerial, RgBranchOrUser, RgMoney, RgSub } from "@/components/design/register-cells";
import { mapEmployeeRow, summarizeEmployees, formFromRow, type DirectoryRow, type EmployeeFormValues } from "@/lib/hr/employee-form-model";
import { HrEmployeeForm } from "./hr-employee-form";
import { EmployeeProfilePanel } from "./employee-profile-panel";
import { buildDirectoryPrintInput, buildProfilePrintInput, buildTemplatePrintInput, daysText, directoryCsv, openEmployeePrint, statusText } from "../lib/employee-prints";

const money = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

export function EmployeesDirectoryView() {
  const s = useErpScreen("hra");
  const router = useRouter();
  const params = useSearchParams();

  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fCountry, setFCountry] = useState("");
  const [fBranch, setFBranch] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fDept, setFDept] = useState("");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useState<DirectoryRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editRow, setEditRow] = useState<DirectoryRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiGet<{ employees: Record<string, unknown>[] }>(`/api/erp/hr-payroll/employees?lang=${encodeURIComponent(s.lang)}`);
      setRows((r.employees ?? []).map(mapEmployeeRow));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [s.lang]);
  useEffect(() => { void load(); }, [load]);

  // New Entry → Register Employee opens the form directly (?new=1)
  useEffect(() => {
    if (params.get("new") === "1") { setEditRow(null); setFormOpen(true); }
  }, [params]);

  const sf = useScopeFilter(rows, (r) => r.countryName, (r) => r.branchName);
  const level = sf.level === "super_admin" ? "super" : sf.level;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sf.filtered.filter((r) => {
      if (fCountry && r.countryName !== fCountry) return false;
      if (fBranch && r.branchName !== fBranch) return false;
      if (fStatus && r.status !== fStatus) return false;
      if (fDept && r.department !== fDept) return false;
      if (!inDateRange(r.joiningDate, fFrom, fTo)) return false;
      if (q) {
        const hay = [r.code, r.name, r.designation, r.department, r.countryName, r.branchName, r.mobile, r.currency, ...r.serials].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sf.filtered, search, fCountry, fBranch, fStatus, fDept, fFrom, fTo]);

  useEffect(() => setPage(1), [search, fCountry, fBranch, fStatus, fDept, fFrom, fTo, sf.value, pageSize]);

  const summary = useMemo(() => summarizeEmployees(filtered, level), [filtered, level]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const activeFilters = [fCountry, fBranch, fStatus, fDept, fFrom || fTo].filter(Boolean).length;
  const scopeText = `${roleLabel(s.lang, sf.scope)} · ${sf.value || (level === "super" ? s.tGlobal("tb.scope_all_countries", "All Countries (Global)") : sf.scope.branchDisplayName || sf.scope.countryName || "")}`;

  const statuses: QuickStatus[] = [
    { value: "", label: s.t("all", "All"), tone: "slate", count: sf.filtered.length },
    { value: "Active", label: statusText(s.t, "Active"), tone: "emerald", count: sf.filtered.filter((r) => r.status === "Active").length },
    { value: "On Leave", label: statusText(s.t, "On Leave"), tone: "amber", count: sf.filtered.filter((r) => r.status === "On Leave").length },
    { value: "Inactive", label: statusText(s.t, "Inactive"), tone: "rose", count: sf.filtered.filter((r) => r.status === "Inactive").length },
  ];

  const printList = () => openEmployeePrint(buildDirectoryPrintInput(s.t, s.lang, filtered, summary, scopeText));
  const printTemplate = () => openEmployeePrint(buildTemplatePrintInput(s.t, s.lang));
  const exportCsv = () => {
    const blob = new Blob([directoryCsv(s.t, filtered)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "employees-directory.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  useErpPageMenu([
    { key: "hra-print", label: s.t("menu_print", "Print"), icon: <Printer className="h-4 w-4" />, onSelect: printList },
    { key: "hra-pdf", label: s.t("menu_pdf", "PDF"), icon: <FileText className="h-4 w-4" />, onSelect: printList },
    { key: "hra-template", label: s.t("menu_template", "Template (blank form)"), icon: <LayoutTemplate className="h-4 w-4" />, onSelect: printTemplate },
    { key: "hra-export", label: s.t("menu_export", "Export (Excel / CSV)"), icon: <Download className="h-4 w-4" />, onSelect: exportCsv },
  ], { hideDefaults: ["print", "pdf", "edit"] });

  const openNew = () => { setEditRow(null); setFormOpen(true); };
  const openEdit = (r: DirectoryRow) => { setView(null); setEditRow(r); setFormOpen(true); };
  const closeForm = () => {
    setFormOpen(false);
    setEditRow(null);
    if (params.get("new") === "1") router.replace("/dashboard/general-office/employees");
  };
  const editInitial: EmployeeFormValues | null = useMemo(() => (editRow ? formFromRow(editRow) : null), [editRow]);

  const groupTitle = level === "super" ? s.t("card_by_country", "Employees by country") : s.t("card_by_branch", "Employees by branch");
  const activePct = summary.total ? (summary.active / summary.total) * 100 : 0;

  return (
    <div dir={s.dir} className="space-y-3" data-testid="hra-directory">
      <TopBarTools title={s.t("dir_title", "Employees Directory")}>
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <TopBarSearch value={search} onChange={setSearch} placeholder={s.t("search_ph", "Search name, code, mobile…")} testId="hra-search" />
        <SearchFiltersButton activeCount={activeFilters} onOpen={() => setFiltersOpen(true)} testId="hra-filters" />
        <button type="button" onClick={openNew} className={demoNewBtn} data-testid="hra-new"><UserPlus className="h-3.5 w-3.5" />{s.t("register", "Register Employee")}</button>
      </TopBarTools>

      <DemoCards cols={3}>
        <DemoCard title={groupTitle} sub={scopeText} icon={<Globe2 />} color={DEMO_CARD_COLORS[0]} testId="hra-card-groups">
          <DemoBigFigure value={summary.total} badge={s.t("card_total", "Employees")} />
          <DemoRows rows={summary.groups.length ? summary.groups.slice(0, 5).map(([k, n]) => [k, n] as [string, number]) : [["—", 0]]} />
        </DemoCard>
        <DemoCard title={s.t("card_salary", "Monthly salary by currency")} sub={s.t("card_salary_sub", "Active employees, basic salary")} icon={<Wallet />} color={DEMO_CARD_COLORS[1]} testId="hra-card-salary">
          <DemoRows rows={[
            ...(summary.salaryByCurrency.length ? summary.salaryByCurrency.map(([cur, amt]) => [cur, <span key={cur} dir="ltr" className="font-mono">{money(amt)}</span>] as [string, React.ReactNode]) : [["—", "0.00"] as [string, React.ReactNode]]),
            [s.t("card_missing_accounts", "Accounts not set"), <span key="m" className={summary.missingAccounts ? "text-rose-600" : ""}>{summary.missingAccounts}</span>],
          ]} />
        </DemoCard>
        <DemoCard title={s.t("card_status", "Active vs inactive")} icon={<Users />} color={DEMO_CARD_COLORS[3]} testId="hra-card-status">
          <DemoBigFigure value={`${Math.round(activePct)}%`} badge={statusText(s.t, "Active")} />
          <DemoBar pct={activePct} a="#059669" b="#e11d48" />
          <DemoRows rows={[
            [statusText(s.t, "Active"), summary.active],
            [statusText(s.t, "On Leave"), summary.onLeave],
            [statusText(s.t, "Inactive"), summary.inactive - summary.onLeave],
          ]} />
        </DemoCard>
      </DemoCards>

      {error ? <p className="m-0 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p> : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse" data-testid="hra-table">
            <thead>
              <tr>
                <th className={cn(rgTh, "w-8 text-center")}>#</th>
                <th className={rgTh}>{s.t("col_code", "Code")}<RgSub>{s.t("start_date", "Working start date")}</RgSub></th>
                <th className={rgTh}>{s.t("col_name", "Employee")}<RgSub>{s.t("designation", "Designation")}</RgSub></th>
                {level === "super" ? <th className={rgTh}>{s.t("country", "Country")}</th> : null}
                <th className={rgTh}>{level === "branch" ? s.t("col_user", "User") : s.t("col_branch", "Branch")}</th>
                <th className={rgTh}>{s.t("department", "Department")}</th>
                <th className={cn(rgTh, "text-end")}>{s.t("monthly_salary", "Monthly salary")}</th>
                <th className={cn(rgTh, "text-center")}>{s.t("col_leave", "Leave (A / S)")}</th>
                <th className={rgTh}>{s.t("col_duty", "Duty")}<RgSub>{s.t("working_days", "Working days")}</RgSub></th>
                <th className={cn(rgTh, "text-center")}>{s.t("status", "Status")}</th>
                <th className={cn(rgTh, "w-20 text-center")}>{s.t("col_actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={11} className={cn(rgTd, "py-10 text-center text-slate-400")}><Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" /><span className="mt-1 block text-xs">{s.t("loading", "Loading employees…")}</span></td></tr>
              ) : pageRows.length === 0 ? (
                <tr><td colSpan={11} className={cn(rgTd, "py-10 text-center text-slate-400")}>{s.t("empty", "No employees found.")}</td></tr>
              ) : pageRows.map((r, i) => (
                <tr key={r.id} onClick={() => setView(r)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-800/50" data-testid="hra-row">
                  <td className={cn(rgTd, "text-center tabular-nums text-slate-500")}>{(page - 1) * pageSize + i + 1}</td>
                  <td className={rgTd}><RgSerial no={r.code} date={r.joiningDate || "—"} serials={r.serials.length ? r.serials : [r.code]} /></td>
                  <td className={rgTd}><b className="break-words">{r.name || "—"}</b><RgSub>{r.designation || "—"}</RgSub></td>
                  {level === "super" ? <td className={rgTd}><b>{r.countryName || "—"}</b></td> : null}
                  <td className={rgTd}><RgBranchOrUser level={level} code={r.branchCode} name={r.branchName} path={r.branchPath} userCode={r.createdByCode} userName={r.createdByName} /></td>
                  <td className={rgTd}>{r.department || "—"}</td>
                  <td className={cn(rgTd, rgNum)}><RgMoney value={money(r.salary)} cur={r.currency || undefined} tone="blue" /></td>
                  <td className={cn(rgTd, "text-center tabular-nums")} dir="ltr">{r.annualLeaveDays ?? "—"} / {r.sickLeaveDays ?? "—"}</td>
                  <td className={rgTd}><span dir="ltr" className="whitespace-nowrap font-semibold">{r.dutyFrom && r.dutyTo ? `${r.dutyFrom}–${r.dutyTo}` : "—"}</span><RgSub>{daysText(s.t, r.workingDays)}</RgSub></td>
                  <td className={cn(rgTd, "text-center")}>
                    <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-extrabold",
                      r.status === "Active" ? "bg-emerald-50 text-emerald-700" : r.status === "On Leave" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700")}>{statusText(s.t, r.status)}</span>
                  </td>
                  <td className={cn(rgTd, "text-center")} onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setView(r)} title={s.t("view", "View")} aria-label={s.t("view", "View")} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"><Eye className="h-3.5 w-3.5" /></button>
                      <RowMoreMenu>
                        <button type="button" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" />{s.t("edit", "Edit")}</button>
                        <button type="button" onClick={() => openEmployeePrint(buildProfilePrintInput(s.t, s.lang, r, {
                          expense: r.expenseLedgerId ? s.t("acc_linked_short", "Linked") : s.t("acc_missing", "Not set"),
                          employee: r.employeeLedgerId ? s.t("acc_linked_short", "Linked") : s.t("acc_missing", "Not set"),
                        }))}><Printer className="h-3.5 w-3.5" />{s.t("print", "Print")}</button>
                      </RowMoreMenu>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300" data-testid="hra-pager">
          <span>
            {s.t("showing", "Showing")} <b dir="ltr">{filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)}</b> {s.t("of", "of")} <b>{filtered.length}</b>
          </span>
          <div className="flex items-center gap-1.5">
            <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label={s.t("per_page", "Rows per page")} className="h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
              {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={s.t("prev", "Previous")} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 disabled:opacity-40 dark:border-slate-700"><ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" /></button>
            <span className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white" dir="ltr">{page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={s.t("next", "Next")} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 disabled:opacity-40 dark:border-slate-700"><ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" /></button>
          </div>
        </div>
      </div>

      <SearchFiltersModal
        isOpen={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        level={level}
        country={fCountry} onCountryChange={setFCountry} countryOptions={optionsOf(rows, (r) => r.countryName)}
        branch={fBranch} onBranchChange={setFBranch} branchOptions={optionsOf(rows.filter((r) => !fCountry || r.countryName === fCountry), (r) => r.branchName)}
        status={fStatus} onStatusChange={setFStatus} statuses={statuses}
        dateRange={{ from: fFrom, to: fTo }} onDateRangeChange={(a, b) => { setFFrom(a); setFTo(b); }}
        searchQuery={search} onSearchQueryChange={setSearch} searchPlaceholder={s.t("search_ph", "Search name, code, mobile…")}
        onReset={() => { setFCountry(""); setFBranch(""); setFStatus(""); setFDept(""); setFFrom(""); setFTo(""); setSearch(""); }}
        onApply={() => setFiltersOpen(false)}
        saveKey="hra-directory-filter"
        preset={{ fCountry, fBranch, fStatus, fDept, fFrom, fTo }}
      >
        <SearchFilterField label={s.t("department", "Department")}>
          <select value={fDept} onChange={(e) => setFDept(e.target.value)} className={sfControl}>
            <option value="">{s.t("all", "All")}</option>
            {optionsOf(rows, (r) => r.department).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </SearchFilterField>
      </SearchFiltersModal>

      <EmployeeProfilePanel row={view} onClose={() => setView(null)} onEdit={openEdit} />
      <HrEmployeeForm open={formOpen} editId={editRow?.id ?? null} initial={editInitial} onClose={closeForm} onSaved={() => { closeForm(); void load(); }} />
    </div>
  );
}
