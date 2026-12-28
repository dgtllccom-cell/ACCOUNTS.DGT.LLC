"use client";

/**
 * Departments & Designations — one compact master page (owner 28-Dec-2026).
 * Thin top bar (title → role + country dropdown → search → Departments | Designations → New → ⋮ Print / PDF / Export),
 * three cards with this page's own data, a full-grid register with the pager at the bottom and a centred New / Edit modal.
 * Uses the existing APIs (/api/erp/hr/departments, /api/erp/hr/designations) which already enforce the role scope
 * (Super Admin all countries, Country Admin own country, branch own branch). Nothing else changes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, ChevronLeft, ChevronRight, Download, FileText, Layers, Loader2, Pencil, Plus, Printer, Trash2, Users, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { TopBarTools, TopBarSearch, ScopeFilter, useScopeFilter, roleLabel, RowMoreMenu } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { DemoCards, DemoCard, DemoBigFigure, DemoRows, DEMO_CARD_COLORS, demoNewBtn, demoTabClass } from "@/components/design/demo-kit";
import { rgTh, rgTd, rgNum, RgSub } from "@/components/design/register-cells";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { placementLock } from "@/lib/hr/employee-form-model";

type Kind = "department" | "designation";
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Opt = { id: string; name: string; currency_code?: string | null };

const NUM = (v: unknown) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(v) || 0);
const INP = "h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const LBL = "mb-0.5 block text-[11px] font-bold text-slate-600 dark:text-slate-300";

type Norm = { id: string; code: string; name: string; countryName: string; branchName: string; parent: string; amount: string; employees: number; active: boolean; raw: Row };

export function DepartmentsDesignationsView({ initialKind = "department" }: { initialKind?: Kind }) {
  const s = useErpScreen("hrd");
  const [kind, setKind] = useState<Kind>(initialKind);
  const isDept = kind === "department";
  const endpoint = isDept ? "/api/erp/hr/departments" : "/api/erp/hr/designations";

  const [rows, setRows] = useState<Row[]>([]);
  const [departments, setDepartments] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [editing, setEditing] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [main, depts] = await Promise.all([
        apiGet<{ rows: Row[] }>(endpoint),
        isDept ? Promise.resolve(null) : apiGet<{ rows: Row[] }>("/api/erp/hr/departments"),
      ]);
      setRows(main.rows ?? []);
      if (depts) setDepartments(depts.rows ?? []);
      else setDepartments(main.rows ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [endpoint, isDept]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [kind, search, pageSize]);

  const norm: Norm[] = useMemo(() => rows.map((r) => ({
    id: String(r.id),
    code: String(r.code ?? "—"),
    name: String((isDept ? r.name : r.title) ?? "—"),
    countryName: String(r.country_name ?? ""),
    branchName: String(r.city_branch_name ?? r.country_branch_name ?? ""),
    parent: String((isDept ? r.head_employee_code : r.department_name) ?? ""),
    amount: isDept
      ? (Number(r.monthly_budget) ? `${r.budget_currency ?? ""} ${NUM(r.monthly_budget)}`.trim() : "—")
      : (Number(r.max_basic_salary) ? `${NUM(r.min_basic_salary)} – ${NUM(r.max_basic_salary)} ${r.salary_currency ?? ""}`.trim() : "—"),
    employees: Number(r.employee_count) || 0,
    active: r.is_active !== false,
    raw: r,
  })), [rows, isDept]);

  const sf = useScopeFilter(norm, (r) => r.countryName, (r) => r.branchName);
  const level = sf.level === "super_admin" ? "super" : sf.level;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sf.filtered.filter((r) => !q || [r.code, r.name, r.parent, r.countryName, r.branchName].join(" ").toLowerCase().includes(q));
  }, [sf.filtered, search]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  const stats = useMemo(() => {
    const groups = new Map<string, number>();
    for (const r of filtered) {
      const k = (level === "super" ? r.countryName : isDept ? r.branchName : r.parent) || "—";
      groups.set(k, (groups.get(k) || 0) + 1);
    }
    const active = filtered.filter((r) => r.active).length;
    const employees = filtered.reduce((a, r) => a + r.employees, 0);
    const empty = filtered.filter((r) => r.employees === 0).length;
    const top = [...filtered].sort((a, b) => b.employees - a.employees).slice(0, 3);
    return { active, inactive: filtered.length - active, employees, empty, top, groups: Array.from(groups.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4) };
  }, [filtered, level, isDept]);

  const title = isDept ? s.t("departments", "Departments") : s.t("designations", "Designations");
  const scopeText = `${roleLabel(s.lang, sf.scope)} · ${sf.value || (level === "super" ? s.tGlobal("tb.scope_all_countries", "All Countries (Global)") : sf.scope.branchDisplayName || sf.scope.countryName || "")}`;
  const statusText = (a: boolean) => (a ? s.t("active", "Active") : s.t("inactive", "Inactive"));

  const printList = () => openUniversalPrintReport({
    moduleType: "register",
    reportType: "register",
    orientation: "landscape",
    lang: s.lang,
    title,
    subtitle: scopeText,
    kpis: [
      { label: s.t("total", "Total"), value: filtered.length, color: "blue" },
      { label: s.t("active", "Active"), value: stats.active, color: "emerald" },
      { label: s.t("employees", "Employees"), value: stats.employees, color: "purple" },
    ],
    columns: [
      { key: "no", label: "#", align: "center" },
      { key: "code", label: s.t("code", "Code") },
      { key: "name", label: isDept ? s.t("name", "Name") : s.t("title_col", "Title") },
      { key: "country", label: s.t("country", "Country") },
      { key: "branch", label: isDept ? s.t("branch", "Branch") : s.t("department", "Department") },
      { key: "parent", label: isDept ? s.t("head", "Head") : s.t("pay_grade", "Pay grade") },
      { key: "amount", label: isDept ? s.t("budget", "Monthly budget") : s.t("salary_range", "Basic salary range"), align: "right" },
      { key: "employees", label: s.t("employees", "Employees"), align: "right" },
      { key: "status", label: s.t("status", "Status"), align: "center" },
    ],
    rows: filtered.map((r, i) => ({
      no: i + 1, code: r.code, name: r.name, country: r.countryName || "—",
      branch: isDept ? r.branchName || "—" : r.parent || "—",
      parent: isDept ? r.parent || "—" : String(r.raw.pay_grade ?? "—"),
      amount: r.amount, employees: r.employees, status: statusText(r.active),
    })),
    showSignatures: false,
  });
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [s.t("code", "Code"), isDept ? s.t("name", "Name") : s.t("title_col", "Title"), s.t("country", "Country"), isDept ? s.t("branch", "Branch") : s.t("department", "Department"), s.t("employees", "Employees"), s.t("status", "Status")];
    const body = filtered.map((r) => [r.code, r.name, r.countryName, isDept ? r.branchName : r.parent, r.employees, statusText(r.active)].map(esc).join(","));
    const blob = new Blob(["\uFEFF" + [head.map(esc).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${kind}s.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  useErpPageMenu([
    { key: "hrd-print", label: s.t("menu_print", "Print"), icon: <Printer className="h-4 w-4" />, onSelect: printList },
    { key: "hrd-pdf", label: s.t("menu_pdf", "PDF"), icon: <FileText className="h-4 w-4" />, onSelect: printList },
    { key: "hrd-export", label: s.t("menu_export", "Export (Excel / CSV)"), icon: <Download className="h-4 w-4" />, onSelect: exportCsv },
  ], { hideDefaults: ["print", "pdf", "edit"] });

  const remove = async (r: Norm) => {
    if (!window.confirm(s.t("confirm_delete", "Delete this record?"))) return;
    try { await apiDelete(`${endpoint}/${r.id}`); await load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div dir={s.dir} className="space-y-3 px-2 py-3 sm:px-4 lg:px-6" data-testid="hrd-page">
      <TopBarTools title={s.t("page_title", "Departments & Designations")}>
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <TopBarSearch value={search} onChange={setSearch} placeholder={s.t("search_ph", "Search code, name…")} testId="hrd-search" />
        <div className="inline-flex gap-1">
          <button type="button" className={demoTabClass(isDept)} onClick={() => setKind("department")} data-testid="hrd-tab-dept"><Building2 className="h-3.5 w-3.5" />{s.t("departments", "Departments")}</button>
          <button type="button" className={demoTabClass(!isDept)} onClick={() => setKind("designation")} data-testid="hrd-tab-desig"><Layers className="h-3.5 w-3.5" />{s.t("designations", "Designations")}</button>
        </div>
        <button type="button" className={demoNewBtn} onClick={() => { setEditing(null); setFormOpen(true); }} data-testid="hrd-new"><Plus className="h-3.5 w-3.5" />{isDept ? s.t("new_department", "New Department") : s.t("new_designation", "New Designation")}</button>
      </TopBarTools>

      <DemoCards cols={3}>
        <DemoCard title={title} sub={scopeText} icon={isDept ? <Building2 /> : <Layers />} color={DEMO_CARD_COLORS[0]}>
          <DemoBigFigure value={filtered.length} badge={s.t("total", "Total")} />
          <DemoRows rows={[[s.t("active", "Active"), stats.active], [s.t("inactive", "Inactive"), stats.inactive]]} />
        </DemoCard>
        <DemoCard title={s.t("card_employees", "Employees assigned")} icon={<Users />} color={DEMO_CARD_COLORS[1]}>
          <DemoBigFigure value={stats.employees} badge={s.t("employees", "Employees")} />
          <DemoRows rows={[
            ...stats.top.map((r) => [[r.name, isDept ? r.branchName || r.countryName : r.parent].filter(Boolean).join(" · "), r.employees] as [string, number]),
            [s.t("card_empty", "With no employees"), stats.empty],
          ]} />
        </DemoCard>
        <DemoCard title={level === "super" ? s.t("card_by_country", "By country") : isDept ? s.t("card_by_branch", "By branch") : s.t("card_by_department", "By department")} icon={<Layers />} color={DEMO_CARD_COLORS[2]}>
          <DemoRows rows={stats.groups.length ? stats.groups : [["—", 0]]} />
        </DemoCard>
      </DemoCards>

      {error ? <p className="m-0 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p> : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse" data-testid="hrd-table">
            <thead>
              <tr>
                <th className={cn(rgTh, "w-8 text-center")}>#</th>
                <th className={rgTh}>{s.t("code", "Code")}</th>
                <th className={rgTh}>{isDept ? s.t("name", "Name") : s.t("title_col", "Title")}</th>
                {level === "super" ? <th className={rgTh}>{s.t("country", "Country")}</th> : null}
                <th className={rgTh}>{isDept ? s.t("branch", "Branch") : s.t("department", "Department")}</th>
                <th className={rgTh}>{isDept ? s.t("head", "Head") : s.t("pay_grade", "Pay grade")}</th>
                <th className={cn(rgTh, "text-end")}>{isDept ? s.t("budget", "Monthly budget") : s.t("salary_range", "Basic salary range")}</th>
                <th className={cn(rgTh, "text-end")}>{s.t("employees", "Employees")}</th>
                <th className={cn(rgTh, "text-center")}>{s.t("status", "Status")}</th>
                <th className={cn(rgTh, "w-12 text-center")}>{s.t("actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={10} className={cn(rgTd, "py-10 text-center")}><Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" /></td></tr>
              ) : pageRows.length === 0 ? (
                <tr><td colSpan={10} className={cn(rgTd, "py-10 text-center text-slate-400")}>{s.t("empty", "No records found.")}</td></tr>
              ) : pageRows.map((r, i) => (
                <tr key={r.id} className="hover:bg-blue-50/50 dark:hover:bg-slate-800/50">
                  <td className={cn(rgTd, "text-center tabular-nums text-slate-500")}>{(page - 1) * pageSize + i + 1}</td>
                  <td className={cn(rgTd, "font-mono font-bold")} dir="ltr">{r.code}</td>
                  <td className={rgTd}><b>{r.name}</b>{r.raw.description ? <RgSub>{String(r.raw.description)}</RgSub> : null}</td>
                  {level === "super" ? <td className={rgTd}>{r.countryName || "—"}</td> : null}
                  <td className={rgTd}>{(isDept ? r.branchName : r.parent) || "—"}</td>
                  <td className={rgTd}>{(isDept ? r.parent : String(r.raw.pay_grade ?? "")) || "—"}</td>
                  <td className={cn(rgTd, rgNum)} dir="ltr">{r.amount}</td>
                  <td className={cn(rgTd, rgNum)}>{r.employees}</td>
                  <td className={cn(rgTd, "text-center")}><span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-extrabold", r.active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{statusText(r.active)}</span></td>
                  <td className={cn(rgTd, "text-center")}>
                    <RowMoreMenu>
                      <button type="button" onClick={() => { setEditing(r.raw); setFormOpen(true); }}><Pencil className="h-3.5 w-3.5" />{s.t("edit", "Edit")}</button>
                      <button type="button" onClick={() => void remove(r)}><Trash2 className="h-3.5 w-3.5 text-rose-600" />{s.t("delete", "Delete")}</button>
                    </RowMoreMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <span>{s.t("showing", "Showing")} <b dir="ltr">{filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)}</b> {s.t("of", "of")} <b>{filtered.length}</b></span>
          <div className="flex items-center gap-1.5">
            <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label={s.t("per_page", "Rows per page")} className="h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
              {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={s.t("prev", "Previous")} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" /></button>
            <span className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white" dir="ltr">{page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={s.t("next", "Next")} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" /></button>
          </div>
        </div>
      </div>

      {formOpen ? (
        <MasterModal kind={kind} initial={editing} departments={departments}
          onClose={() => { setFormOpen(false); setEditing(null); }}
          onSave={async (payload) => {
            if (editing?.id) await apiPatch(`${endpoint}/${editing.id}`, payload);
            else await apiPost(endpoint, payload);
            setFormOpen(false);
            setEditing(null);
            await load();
          }} />
      ) : null}
    </div>
  );
}

function MasterModal({ kind, initial, departments, onClose, onSave }: {
  kind: Kind; initial: Row | null; departments: Row[]; onClose: () => void; onSave: (payload: Row) => Promise<void>;
}) {
  const s = useErpScreen("hrd");
  const scope = useErpScope();
  const lock = placementLock(scope);
  const isDept = kind === "department";
  const [countries, setCountries] = useState<Opt[]>([]);
  const [branches, setBranches] = useState<Opt[]>([]);
  const [f, setF] = useState<Row>(() => ({
    code: initial?.code ?? "",
    name: initial?.name ?? initial?.title ?? "",
    countryId: initial?.country_id ?? lock.countryId ?? "",
    cityBranchId: initial?.city_branch_id ?? lock.cityBranchId ?? "",
    departmentId: initial?.department_id ?? "",
    payGrade: initial?.pay_grade ?? "",
    amountA: initial ? Number(isDept ? initial.monthly_budget : initial.min_basic_salary) || 0 : 0,
    amountB: initial ? Number(initial.max_basic_salary) || 0 : 0,
    currency: initial?.budget_currency ?? initial?.salary_currency ?? "",
    description: initial?.description ?? "",
    isActive: initial ? initial.is_active !== false : true,
  }));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    apiGet<{ countries: Opt[] }>("/api/erp/locations/countries").then((r) => setCountries(r.countries ?? [])).catch(() => setCountries([]));
  }, []);
  useEffect(() => {
    if (!f.countryId) { setBranches([]); return; }
    apiGet<any>(`/api/branch-management/city-branches?countryId=${encodeURIComponent(f.countryId)}`) // eslint-disable-line @typescript-eslint/no-explicit-any
      .then((r) => setBranches(r?.cityBranches ?? []))
      .catch(() => setBranches([]));
    const c = countries.find((x) => x.id === f.countryId);
    if (c?.currency_code && !f.currency) set("currency", c.currency_code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.countryId, countries.length]);

  const submit = async () => {
    if (!String(f.name).trim()) { setErr(s.t("err_name", "Enter the name.")); return; }
    if (!isDept && Number(f.amountB) && Number(f.amountA) > Number(f.amountB)) { setErr(s.t("err_range", "Minimum salary cannot be above the maximum.")); return; }
    setSaving(true);
    setErr(null);
    try {
      const common = { code: String(f.code).trim() || undefined, countryId: f.countryId || null, description: String(f.description).trim() || null, isActive: !!f.isActive };
      await onSave(isDept
        ? { ...common, name: String(f.name).trim(), cityBranchId: f.cityBranchId || null, monthlyBudget: Number(f.amountA) || 0, budgetCurrency: String(f.currency).trim() || null }
        : { ...common, title: String(f.name).trim(), departmentId: f.departmentId || null, payGrade: String(f.payGrade).trim() || null, minBasicSalary: Number(f.amountA) || 0, maxBasicSalary: Number(f.amountB) || 0, salaryCurrency: String(f.currency).trim() || null });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-2 sm:p-6" onClick={onClose}>
      <div dir={s.dir} onClick={(e) => e.stopPropagation()} data-testid="hrd-modal" className="my-2 w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <header className="flex items-center gap-2 bg-gradient-to-r from-[#1e1b4b] to-[#2563eb] px-3 py-2 text-white">
          {isDept ? <Building2 className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
          <h2 className="m-0 flex-1 text-sm font-extrabold">{initial ? s.t("edit", "Edit") : s.t("new", "New")} — {isDept ? s.t("department", "Department") : s.t("designation", "Designation")}</h2>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className="grid h-7 w-7 place-items-center rounded-lg bg-white/15"><X className="h-4 w-4" /></button>
        </header>
        <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 sm:p-4">
          {err ? <p className="m-0 rounded-lg bg-rose-50 px-3 py-1.5 text-[11.5px] font-semibold text-rose-700 sm:col-span-2">{err}</p> : null}
          <div><label className={LBL}>{s.t("code", "Code")}</label><input value={f.code} onChange={(e) => set("code", e.target.value)} placeholder={s.t("code_auto", "auto")} className={INP} dir="ltr" /></div>
          <div><label className={LBL}>{isDept ? s.t("name", "Name") : s.t("title_col", "Title")} *</label><input value={f.name} onChange={(e) => set("name", e.target.value)} className={INP} /></div>
          <div>
            <label className={LBL}>{s.t("country", "Country")}</label>
            <select value={f.countryId} disabled={lock.countryLocked} onChange={(e) => setF((p) => ({ ...p, countryId: e.target.value, cityBranchId: "" }))} className={INP}>
              <option value="">{s.t("all_countries", "All countries")}</option>
              {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {isDept ? (
            <div>
              <label className={LBL}>{s.t("branch", "Branch")}</label>
              <select value={f.cityBranchId} disabled={lock.branchLocked || !f.countryId} onChange={(e) => set("cityBranchId", e.target.value)} className={INP}>
                <option value="">{s.t("all_branches", "All branches")}</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          ) : (
            <div>
              <label className={LBL}>{s.t("department", "Department")}</label>
              <select value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)} className={INP}>
                <option value="">{s.t("none", "None")}</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          )}
          {!isDept ? <div><label className={LBL}>{s.t("pay_grade", "Pay grade")}</label><input value={f.payGrade} onChange={(e) => set("payGrade", e.target.value)} className={INP} /></div> : null}
          <div className={cn("grid gap-1.5", isDept ? "grid-cols-2" : "grid-cols-3", isDept && "sm:col-span-2")}>
            <div><label className={LBL}>{isDept ? s.t("budget", "Monthly budget") : s.t("min_salary", "Min basic")}</label><input type="number" min={0} value={f.amountA} onChange={(e) => set("amountA", e.target.value)} className={cn(INP, "text-end")} dir="ltr" /></div>
            {!isDept ? <div><label className={LBL}>{s.t("max_salary", "Max basic")}</label><input type="number" min={0} value={f.amountB} onChange={(e) => set("amountB", e.target.value)} className={cn(INP, "text-end")} dir="ltr" /></div> : null}
            <div><label className={LBL}>{s.t("currency", "Currency")}</label><input value={f.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} className={cn(INP, "font-mono")} dir="ltr" /></div>
          </div>
          <div className="sm:col-span-2"><label className={LBL}>{s.t("description", "Description / notes")}</label><textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={2} className={cn(INP, "h-auto py-1")} /></div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={!!f.isActive} onChange={(e) => set("isActive", e.target.checked)} />{s.t("active", "Active")}</label>
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
          <button type="button" onClick={onClose} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{s.t("cancel", "Cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={saving} data-testid="hrd-save" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-extrabold text-white disabled:opacity-60">{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{s.t("save", "Save")}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
