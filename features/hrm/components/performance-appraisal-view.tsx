/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Employee Performance & Appraisal. Goals / KPIs with target + actual per review period; system
 * KPIs (task completion, on-time tasks, attendance rate) come from the real User Tasks and
 * attendance records. Manager review → employee acknowledgement → HR close; follow-ups are tasks.
 */
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Award, BarChart3, CheckCircle2, ClipboardList, Globe, Loader2, Plus, Printer, RefreshCw, Target, Trash2, User, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { Th } from "@/components/ui/translated-th";
import { UniversalPrintActionButton } from "@/components/reports/universal-print-action-button";
import { t as tGlobal } from "@/lib/i18n/ui";
import { printStore } from "@/lib/store/print-store";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { ScopeFilter, useScopeFilter, roleBreakdown, roleLabel } from "@/components/layout/top-bar-tools";
import { rgTd, rgTh, rgNum } from "@/components/design/register-cells";
import { buildAppraisalPrint, buildAppraisalRegisterPrint } from "@/lib/hr-attendance/print";
import {
  DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoChip, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar,
  demoInput, demoListBtn, demoNewBtn,
} from "@/components/design/demo-kit";
type Row = Record<string, any>;
type Tab = "list" | "mine" | "report";
const INP = "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 dark:border-slate-700 dark:bg-slate-800";
const KPI_TYPES = ["manual", "task_completion", "task_on_time", "attendance_rate"] as const;
const STATUS_TONE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  submitted: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  acknowledged: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  closed: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  cancelled: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
};
const BAND_TONE: Record<string, string> = {
  outstanding: "text-emerald-700 dark:text-emerald-300",
  exceeds: "text-teal-700 dark:text-teal-300",
  meets: "text-blue-700 dark:text-blue-300",
  needs_improvement: "text-amber-700 dark:text-amber-300",
  unsatisfactory: "text-rose-700 dark:text-rose-300",
};
function currentQuarter() {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

export function PerformanceAppraisalView({ lang }: { lang?: string }) {
  const s = useErpScreen("perf", lang);
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>("list");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [period, setPeriod] = useState("");
  const [status, setStatus] = useState("");
  const [openId, setOpenId] = useState<string | null>(params?.get("appraisal") ?? null);
  const [showNew, setShowNew] = useState(false);

  const statusLabel = useCallback((st: string) => s.t(`st_${st}`, st), [s]);
  const bandLabel = useCallback((b: string | null) => (b ? s.t(`band_${b}`, b) : "—"), [s]);

  const load = useCallback(async () => {
    if (tab === "report") { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (tab === "mine") q.set("mine", "1");
      if (period) q.set("period", period);
      if (status) q.set("status", status);
      setRows((await apiGet<{ appraisals: Row[] }>(`/api/erp/hr/appraisals?${q}`)).appraisals ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [tab, period, status]);
  useEffect(() => { void load(); }, [load]);

  const periods = useMemo(() => [...new Set(rows.map((r) => r.period_label))].sort().reverse(), [rows]);
  const [search, setSearch] = useState("");

  // one role + country (Super Admin) / branch (Country Admin) dropdown over the rows the API returned (the API enforces scope)
  const sf = useScopeFilter<Row>(rows, (r) => r.country_name, (r) => r.city_branch_name);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sf.filtered.filter((r) => !q || [r.employee_name, r.employee_code, r.appraisal_no, r.department, r.reviewer_name].some((x) => String(x ?? "").toLowerCase().includes(q)));
  }, [sf.filtered, search]);
  const scopeText = `${roleLabel(s.lang, sf.scope)} · ${sf.value || (sf.level === "super_admin" ? tGlobal(s.lang, "tb.scope_all_countries", "All Countries (Global)") : sf.scope.branchDisplayName || sf.scope.countryName || "")}`;

  const cards = useMemo(() => {
    const by = (st: string) => shown.filter((r) => r.status === st).length;
    const rated = shown.filter((r) => r.overall_rating != null);
    const avg = rated.length ? rated.reduce((x, r) => x + Number(r.overall_rating), 0) / rated.length : null;
    const bands: Record<string, number> = {};
    for (const r of rated) bands[r.rating_band] = (bands[r.rating_band] ?? 0) + 1;
    return { total: shown.length, draft: by("draft"), submitted: by("submitted"), acknowledged: by("acknowledged"), closed: by("closed"), avg, rated: rated.length, bands };
  }, [shown]);
  const rb = roleBreakdown(s.lang, sf.scope, shown, { country: (r) => r.country_name, branch: (r) => r.city_branch_name, user: (r) => r.reviewer_name });

  const printRegister = () => printStore.openPrint(
    buildAppraisalRegisterPrint({ lang: s.lang, scopeLabel: `${scopeText}${period ? ` · ${period}` : ""}`, rows: shown as any, statusLabel: (x) => tGlobal(s.lang, `perf.st_${x}`, x), bandLabel: (b) => (b ? tGlobal(s.lang, `perf.band_${b}`, b) : "—") }),
    s.t("register_title", "Performance Appraisal Register"),
    { lang: s.lang, templateKey: "hr-appraisal-register", rebuild: ({ lang: l }) => buildAppraisalRegisterPrint({ lang: l, scopeLabel: `${scopeText}${period ? ` · ${period}` : ""}`, rows: shown as any, statusLabel: (x) => tGlobal(l, `perf.st_${x}`, x), bandLabel: (b) => (b ? tGlobal(l, `perf.band_${b}`, b) : "—") }) },
  );
  useErpPageMenu([
    { key: "print", label: s.t("print_register", "Print register (A4)"), icon: <Printer className="h-3.5 w-3.5" />, onSelect: printRegister, hidden: tab === "report" || !!openId },
    { key: "report", label: s.t("tab_report", "Quarterly / annual report"), icon: <BarChart3 className="h-3.5 w-3.5" />, onSelect: () => { setTab("report"); setOpenId(null); } },
    { key: "mine", label: s.t("tab_mine", "My appraisals"), icon: <User className="h-3.5 w-3.5" />, onSelect: () => { setTab("mine"); setOpenId(null); } },
    { key: "refresh", label: s.t("refresh", "Refresh"), icon: <RefreshCw className="h-3.5 w-3.5" />, onSelect: () => void load() },
  ], { hideDefaults: ["print", "pdf"] });

  const sel = `${demoListBtn} bg-white/10 [&>option]:text-slate-900`;

  return (
    <div dir={s.dir} className="space-y-3 text-xs" data-testid="perf-view">
      <DemoTopBar testId="perf-top" icon={<Award />} title={s.t("title", "Employee Performance & Appraisal")}>
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("search", "Search employee, appraisal no…")} aria-label={s.t("search", "Search employee, appraisal no…")} data-testid="perf-search" className={`${demoInput} w-full sm:w-56`} />
        <button type="button" data-testid="perf-new" onClick={() => setShowNew(true)} className={demoNewBtn}>
          <Plus className="h-4 w-4" /> {s.t("new", "New appraisal")}
        </button>
      </DemoTopBar>

      {tab !== "report" && !openId && (
        <DemoCards>
          <DemoCard testId="perf-card-total" title={s.t("kpi_total", "Appraisals")} sub={period || s.t("all_periods", "All periods")} icon={<ClipboardList />} color={DEMO_CARD_COLORS[0]}>
            <DemoTileRow cols={4}>
              <DemoTile color="#64748b" label={s.t("st_draft", "Draft")} value={cards.draft} onClick={() => setStatus(status === "draft" ? "" : "draft")} on={status === "draft"} />
              <DemoTile color="#d97706" label={s.t("st_submitted", "Submitted")} value={cards.submitted} onClick={() => setStatus(status === "submitted" ? "" : "submitted")} on={status === "submitted"} />
              <DemoTile color="#2563eb" label={s.t("st_acknowledged", "Acknowledged")} value={cards.acknowledged} onClick={() => setStatus(status === "acknowledged" ? "" : "acknowledged")} on={status === "acknowledged"} />
              <DemoTile color="#059669" label={s.t("st_closed", "Closed")} value={cards.closed} onClick={() => setStatus(status === "closed" ? "" : "closed")} on={status === "closed"} />
            </DemoTileRow>
          </DemoCard>
          <DemoCard testId="perf-card-avg" title={s.t("avg_rating", "Average rating")} sub={`${s.t("rated", "Rated")}: ${cards.rated}`} icon={<Target />} color={DEMO_CARD_COLORS[1]}>
            <DemoBigFigure testId="perf-avg" value={cards.avg == null ? "—" : cards.avg.toFixed(2)} badge="/ 5" />
            <DemoRows rows={(["outstanding", "exceeds", "meets", "needs_improvement", "unsatisfactory"] as const).filter((b) => cards.bands[b]).map((b) => [<span key={b} className={BAND_TONE[b]}>{bandLabel(b)}</span>, cards.bands[b]] as [React.ReactNode, React.ReactNode])} />
          </DemoCard>
          <DemoCard testId="perf-card-role" title={rb.title} sub={rb.sub} icon={<Globe />} color={DEMO_CARD_COLORS[2]}>
            <DemoRows rows={rb.rows.length ? rb.rows.slice(0, 6) : [["—", s.t("empty", "No appraisals yet.")]]} />
          </DemoCard>
        </DemoCards>
      )}

      {error && <p data-testid="perf-error" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {notice && <p data-testid="perf-notice" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</p>}

      {tab === "report" ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {(["list", "mine", "report"] as Tab[]).map((id) => <button key={id} type="button" data-testid={`perf-tab-${id}`} onClick={() => { setTab(id); setOpenId(null); }} className={`rounded-full border px-3 py-1 text-xs font-bold ${tab === id ? "border-indigo-700 bg-indigo-700 text-white" : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}>{s.t(`tab_${id}`, id)}</button>)}
          </div>
          <ReportTab s={s} bandLabel={bandLabel} statusLabel={statusLabel} setError={setError} />
        </>
      ) : openId ? (
        <AppraisalDetail s={s} id={openId} onClose={() => { setOpenId(null); void load(); }} statusLabel={statusLabel} bandLabel={bandLabel} setError={setError} setNotice={setNotice} />
      ) : (
        <DemoTablePanel>
          <DemoListBar testId="perf-list-bar" title={tab === "mine" ? s.t("tab_mine", "My appraisals") : s.t("register_title", "Performance Appraisal Register")} count={shown.length}>
            {(["list", "mine", "report"] as Tab[]).map((id) => <DemoChip key={id} testId={`perf-tab-${id}`} on={tab === id} onClick={() => { setTab(id); setOpenId(null); }}>{s.t(`tab_${id}`, id)}</DemoChip>)}
            <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label={s.t("period", "Period")} className={sel}>
              <option value="">{s.t("all_periods", "All periods")}</option>
              {periods.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={s.t("status", "Status")} className={sel}>
              <option value="">{s.t("all_status", "All statuses")}</option>
              {["draft", "submitted", "acknowledged", "closed", "cancelled"].map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
            </select>
          </DemoListBar>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse" data-testid="perf-list">
              <thead><tr>
                <th className={rgTh}>{s.t("no", "Appraisal No.")}</th>
                <th className={rgTh}>{s.t("employee", "Employee")}</th>
                {sf.level !== "branch" && <th className={rgTh}>{s.t("branch", "Branch")}</th>}
                <th className={rgTh}>{s.t("department", "Department")}</th>
                <th className={rgTh}>{s.t("period", "Period")}</th>
                <th className={rgTh}>{s.t("reviewer", "Reviewer")}</th>
                <th className={`${rgTh} ${rgNum}`}>{s.t("goals", "Goals")}</th>
                <th className={`${rgTh} ${rgNum}`}>{s.t("score_short", "Score")}</th>
                <th className={rgTh}>{s.t("band", "Band")}</th>
                <th className={rgTh}>{s.t("status", "Status")}</th>
              </tr></thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} className={`${rgTd} py-8 text-center`}><Loader2 className="mx-auto h-4 w-4 animate-spin text-indigo-700" /></td></tr>
                ) : shown.length === 0 ? (
                  <tr><td colSpan={10} className={`${rgTd} py-8 text-center text-slate-400`}>{s.t("empty", "No appraisals yet.")}</td></tr>
                ) : shown.map((r) => (
                  <tr key={r.id} data-testid="perf-row" data-status={r.status} onClick={() => setOpenId(r.id)} className="cursor-pointer hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20">
                    <td className={rgTd}><span className="font-mono font-semibold" dir="ltr">{r.appraisal_no}</span>{r.submitted_at && <div className="text-[10.5px] text-slate-500" dir="ltr">{String(r.submitted_at).slice(0, 10)}</div>}</td>
                    <td className={rgTd}><b>{r.employee_name}</b><div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{r.employee_code}</div></td>
                    {sf.level !== "branch" && <td className={rgTd}>{r.city_branch_name ?? "—"}{sf.level === "super_admin" && <div className="text-[10.5px] text-slate-500">{r.country_name ?? ""}</div>}</td>}
                    <td className={rgTd}>{r.department ?? "—"}</td>
                    <td className={rgTd}><span className="font-mono" dir="ltr">{r.period_label}</span></td>
                    <td className={rgTd}>{r.reviewer_name ?? "—"}</td>
                    <td className={`${rgTd} ${rgNum}`}>{r.goal_count}</td>
                    <td className={`${rgTd} ${rgNum} font-bold`}>{r.overall_rating != null ? Number(r.overall_rating).toFixed(2) : "—"}</td>
                    <td className={`${rgTd} font-bold ${BAND_TONE[r.rating_band] ?? ""}`}>{bandLabel(r.rating_band)}</td>
                    <td className={rgTd}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[r.status]}`}>{statusLabel(r.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DemoTablePanel>
      )}
      {showNew && <NewAppraisalModal s={s} onClose={() => setShowNew(false)} onCreated={(id) => { setShowNew(false); setTab("list"); setOpenId(id); }} />}
    </div>
  );
}

type Common = { s: ReturnType<typeof useErpScreen>; setError: (e: string | null) => void };

function AppraisalDetail({ s, id, onClose, statusLabel, bandLabel, setError, setNotice }: Common & { id: string; onClose: () => void; statusLabel: (x: string) => string; bandLabel: (x: string | null) => string; setNotice: (n: string | null) => void }) {
  const [d, setD] = useState<Row | null>(null);
  const [goals, setGoals] = useState<Row[]>([]);
  const [form, setForm] = useState<Row>({});
  const [ackText, setAckText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiGet<Row>(`/api/erp/hr/appraisals/${id}`);
      setD(r);
      setGoals((r.goals ?? []).map((g: Row) => ({ ...g })));
      setForm({ managerComments: r.appraisal.manager_comments ?? "", strengths: r.appraisal.strengths ?? "", improvementPlan: r.appraisal.improvement_plan ?? "", improvementDue: r.appraisal.improvement_due ? String(r.appraisal.improvement_due).slice(0, 10) : "" });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [id, setError]);
  useEffect(() => { void load(); }, [load]);

  if (!d) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-indigo-700" />;
  const a = d.appraisal;
  const can = d.can ?? {};
  const k = d.liveKpis ?? {};
  const kpiLabel = (t: string) => s.t(`kpi_${t}`, t);
  const setGoal = (i: number, key: string, v: any) => setGoals((g) => g.map((x, j) => (j === i ? { ...x, [key]: v } : x)));
  const num = (v: any) => (v === "" || v == null ? null : Number(v));
  const payloadGoals = () => goals.map((g) => ({
    title: g.title, kpiType: g.kpi_type, target: num(g.target), actual: g.kpi_type === "manual" ? num(g.actual) : null,
    unit: g.unit || null, weight: Number(g.weight || 0), score: num(g.score), comments: g.comments || null,
  }));
  const weightSum = goals.reduce((x, g) => x + Number(g.weight || 0), 0);

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true); setError(null); setNotice(null);
    try { const r = await fn(); setNotice(ok + (r?.followUps?.ackTask ? ` · ${r.followUps.ackTask}` : "") + (r?.followUps?.improvementTask ? ` · ${r.followUps.improvementTask}` : "")); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const save = () => run(() => apiPatch(`/api/erp/hr/appraisals/${id}`, { goals: payloadGoals(), managerComments: form.managerComments || null, strengths: form.strengths || null, improvementPlan: form.improvementPlan || null, improvementDue: form.improvementDue || null }), s.t("saved", "Saved."));
  const action = (x: string, extra: Row = {}) => run(() => apiPost(`/api/erp/hr/appraisals/${id}/action`, { action: x, ...extra }), s.t(`done_${x}`, "Done."));

  const printAppraisal = () => {
    const build = (l: string) => buildAppraisalPrint({
      lang: l, appraisal: a, employee: d.employee ?? {}, goals: d.goals ?? [],
      statusLabel: tGlobal(l, `perf.st_${a.status}`, a.status), bandLabel: a.rating_band ? tGlobal(l, `perf.band_${a.rating_band}`, a.rating_band) : "—",
      kpiLabel: (k) => tGlobal(l, `perf.kpi_${k}`, k),
    });
    printStore.openPrint(build(s.lang), `${s.t("print_title", "Employee Performance Appraisal")} — ${a.appraisal_no}`, { lang: s.lang, templateKey: "hr-appraisal", rebuild: ({ lang: l }) => build(l) });
  };

  const ta = (key: string, label: string, testid: string) => (
    <div>
      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</label>
      <textarea data-testid={testid} disabled={!can.edit} rows={3} className={INP} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="space-y-4" data-testid="perf-detail" data-status={a.status}>
      <section className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="font-mono text-xs text-slate-500">{a.appraisal_no} · {a.period_label}</p>
          <h2 className="text-base font-bold">{d.employee?.name} <span className="font-mono text-xs text-slate-400">{d.employee?.employee_code}</span></h2>
          <p className="text-xs text-slate-500">{[d.employee?.designation, d.employee?.department, d.employee?.city_branch_name].filter(Boolean).join(" · ")} · {s.t("reviewer", "Reviewer")}: {d.employee?.reviewer_name ?? "—"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_TONE[a.status]}`} data-testid="perf-status">{statusLabel(a.status)}</span>
          <span className={`text-sm font-bold ${BAND_TONE[a.rating_band] ?? ""}`} data-testid="perf-rating">{a.overall_rating != null ? `${Number(a.overall_rating).toFixed(2)} · ${bandLabel(a.rating_band)}` : "—"}</span>
          <button type="button" data-testid="perf-print" onClick={printAppraisal} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"><Printer className="h-3.5 w-3.5" />{s.t("print_a4", "Print (A4)")}</button>
          <button type="button" aria-label={s.t("close", "Close")} onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="perf-kpis">
        {[
          ["task_completion", k.task_completion, k.tasks ? `${k.tasks.completed}/${k.tasks.total}` : ""],
          ["task_on_time", k.task_on_time, k.tasks ? `${k.tasks.onTime}/${k.tasks.completed}` : ""],
          ["attendance_rate", k.attendance_rate, k.attendance ? `${k.attendance.present}/${k.attendance.recorded}` : ""],
        ].map(([t, v, sub]) => (
          <div key={t as string} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" data-testid={`perf-kpi-${t}`}>
            <p className="text-[11px] font-semibold text-slate-500">{kpiLabel(t as string)}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{v == null ? "—" : `${v}%`}</p>
            <p className="text-[11px] text-slate-400">{v == null ? (t !== "attendance_rate" && !k.linkedUser ? s.t("no_login", "Employee has no ERP login — no task data") : s.t("no_data", "No records in this period")) : sub}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between border-b border-slate-100 p-3 dark:border-slate-800 gap-x-2">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Target className="h-4 w-4 text-indigo-700" />{s.t("goals_title", "Goals & KPIs")}</h3>
          <span className={`text-xs font-semibold ${Math.abs(weightSum - 100) < 0.001 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`} data-testid="perf-weight">{s.t("weight_total", "Weights")}: {weightSum}/100</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>{[s.t("goal", "Goal / KPI"), s.t("kpi_type", "Measure"), s.t("target", "Target"), s.t("actual", "Actual"), s.t("unit", "Unit"), s.t("weight", "Weight %"), s.t("score", "Score (1–5)"), s.t("comments", "Comments"), ""].map((h, i) => <Th key={i} className={`px-2 py-2 font-bold ${s.textStart}`}>{h}</Th>)}</tr>
            </thead>
            <tbody>
              {goals.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-400">{s.t("no_goals", "No goals yet — add the goals agreed for this period.")}</td></tr>}
              {goals.map((g, i) => (
                <tr key={i} data-testid="perf-goal" className="border-t border-slate-100 align-top dark:border-slate-800">
                  <td className="px-2 py-1.5"><input data-testid="perf-g-title" disabled={!can.edit} className={`${INP} w-56`} value={g.title ?? ""} onChange={(e) => setGoal(i, "title", e.target.value)} /></td>
                  <td className="px-2 py-1.5">
                    <select data-testid="perf-g-type" disabled={!can.edit} className={`${INP} w-40`} value={g.kpi_type ?? "manual"} onChange={(e) => setGoal(i, "kpi_type", e.target.value)}>
                      {KPI_TYPES.map((t) => <option key={t} value={t}>{kpiLabel(t)}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-1.5"><input data-testid="perf-g-target" disabled={!can.edit} type="number" className={`${INP} w-20`} value={g.target ?? ""} onChange={(e) => setGoal(i, "target", e.target.value)} /></td>
                  <td className="px-2 py-1.5">
                    {g.kpi_type === "manual"
                      ? <input data-testid="perf-g-actual" disabled={!can.edit} type="number" className={`${INP} w-20`} value={g.actual ?? ""} onChange={(e) => setGoal(i, "actual", e.target.value)} />
                      : <span className="inline-block min-w-16 rounded bg-indigo-50 px-2 py-1 font-semibold tabular-nums text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200" title={s.t("system_actual", "From real records")}>{g.actual ?? "—"}</span>}
                  </td>
                  <td className="px-2 py-1.5"><input disabled={!can.edit || g.kpi_type !== "manual"} className={`${INP} w-16`} value={g.kpi_type === "manual" ? g.unit ?? "" : "%"} onChange={(e) => setGoal(i, "unit", e.target.value)} /></td>
                  <td className="px-2 py-1.5"><input data-testid="perf-g-weight" disabled={!can.edit} type="number" min={0} max={100} className={`${INP} w-16`} value={g.weight ?? 0} onChange={(e) => setGoal(i, "weight", e.target.value)} /></td>
                  <td className="px-2 py-1.5">
                    <select data-testid="perf-g-score" disabled={!can.edit} className={`${INP} w-16`} value={g.score == null ? "" : String(Number(g.score))} onChange={(e) => setGoal(i, "score", e.target.value)}>
                      <option value="">—</option>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-1.5"><input disabled={!can.edit} className={`${INP} w-48`} value={g.comments ?? ""} onChange={(e) => setGoal(i, "comments", e.target.value)} /></td>
                  <td className="px-2 py-1.5">{can.edit && <button type="button" aria-label={s.t("remove", "Remove")} onClick={() => setGoals((x) => x.filter((_, j) => j !== i))} className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {can.edit && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 p-3 dark:border-slate-800">
            <button type="button" data-testid="perf-add-goal" onClick={() => setGoals((g) => [...g, { title: "", kpi_type: "manual", weight: 0 }])} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700"><Plus className="h-3.5 w-3.5" />{s.t("add_goal", "Add goal")}</button>
            <button type="button" disabled={busy} onClick={() => void action("refresh_metrics")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700"><RefreshCw className="h-3.5 w-3.5" />{s.t("refresh_metrics", "Refresh system KPIs")}</button>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-2">
        {ta("managerComments", s.t("manager_comments", "Manager review comments"), "perf-mgr")}
        {ta("strengths", s.t("strengths", "Strengths"), "perf-strengths")}
        {ta("improvementPlan", s.t("improvement_plan", "Improvement plan"), "perf-plan")}
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">{s.t("improvement_due", "Improvement review date")}</label>
          <input data-testid="perf-plan-due" disabled={!can.edit} type="date" className={INP} value={form.improvementDue ?? ""} onChange={(e) => setForm({ ...form, improvementDue: e.target.value })} />
          {a.employee_comments && <div className="mt-3 rounded-lg bg-blue-50 p-2 text-xs dark:bg-blue-950/30" data-testid="perf-emp-comments"><b>{s.t("employee_comments", "Employee comments")}:</b> {a.employee_comments}</div>}
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        {can.edit && <button type="button" data-testid="perf-save" disabled={busy} onClick={() => void save()} className="rounded-xl border border-indigo-700 px-3.5 py-2 text-xs font-bold text-indigo-800 disabled:opacity-50 dark:text-indigo-200">{s.t("save_draft", "Save draft")}</button>}
        {can.submit && <button type="button" data-testid="perf-submit" disabled={busy} onClick={() => void action("submit")} className="rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50">{s.t("submit", "Submit review")}</button>}
        {can.reopen && <button type="button" data-testid="perf-reopen" disabled={busy} onClick={() => void action("reopen")} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold disabled:opacity-50 dark:border-slate-700">{s.t("reopen", "Reopen")}</button>}
        {can.close && <button type="button" data-testid="perf-close" disabled={busy} onClick={() => void action("close")} className="rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50">{s.t("close_appraisal", "Close appraisal")}</button>}
        {can.cancel && <button type="button" data-testid="perf-cancel" disabled={busy} onClick={() => void action("cancel")} className="rounded-xl border border-rose-300 px-3.5 py-2 text-xs font-bold text-rose-700 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300">{s.t("cancel", "Cancel appraisal")}</button>}
        {can.acknowledge && (
          <div className="flex w-full flex-wrap items-end gap-2">
            <textarea data-testid="perf-ack-text" rows={2} className={`${INP} max-w-lg`} placeholder={s.t("ack_placeholder", "Your comments (optional)")} value={ackText} onChange={(e) => setAckText(e.target.value)} />
            <button type="button" data-testid="perf-ack" disabled={busy} onClick={() => void action("acknowledge", { employeeComments: ackText || null })} className="inline-flex items-center gap-1 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />{s.t("acknowledge", "Acknowledge")}</button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{s.t("history", "Audit history")}</h4>
        <ul className="mt-2 space-y-1 text-xs" data-testid="perf-events">
          {(d.events as Row[]).map((e) => (
            <li key={e.id} className="flex flex-wrap gap-2 border-s-2 border-indigo-600 ps-2">
              <span className="tabular-nums text-slate-500">{new Date(e.created_at).toLocaleString()}</span>
              <b>{s.t(`ev_${e.action}`, e.action)}</b>
              {e.from_status && e.from_status !== e.to_status && <span>{statusLabel(e.from_status)} → {statusLabel(e.to_status)}</span>}
              {e.actor_name && <span className="text-slate-500">· {e.actor_name}</span>}
              {e.detail?.ackTask && <span className="font-mono">· {e.detail.ackTask}</span>}
              {e.detail?.improvementTask && <span className="font-mono">· {e.detail.improvementTask}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function NewAppraisalModal({ s, onClose, onCreated }: { s: ReturnType<typeof useErpScreen>; onClose: () => void; onCreated: (id: string) => void }) {
  const [emps, setEmps] = useState<Row[]>([]);
  const [users, setUsers] = useState<Row[]>([]);
  const [f, setF] = useState({ employeeId: "", periodType: "quarterly", periodLabel: currentQuarter(), periodStart: "", periodEnd: "", reviewerId: "" });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    apiGet<{ rows: Row[] }>("/api/erp/hr/employees").then((r) => setEmps(r.rows ?? [])).catch(() => setEmps([]));
    apiGet<{ users: Row[] }>("/api/erp/user-tasks/assignees").then((r) => setUsers(r.users ?? [])).catch(() => setUsers([]));
  }, []);
  const submit = async () => {
    setSaving(true); setErr(null);
    try {
      const r = await apiPost<Row>("/api/erp/hr/appraisals", {
        employeeId: f.employeeId, periodType: f.periodType, periodLabel: f.periodType === "custom" ? null : f.periodLabel,
        periodStart: f.periodType === "custom" ? f.periodStart : null, periodEnd: f.periodType === "custom" ? f.periodEnd : null, reviewerId: f.reviewerId || null, goals: [],
      });
      onCreated(r.id);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" dir={s.dir}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900" data-testid="perf-new-modal">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-2">
          <h3 className="text-sm font-bold">{s.t("new", "New appraisal")}</h3>
          <button type="button" aria-label={s.t("close", "Close")} onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <L label={s.t("employee", "Employee")}>
              <select data-testid="perf-f-emp" className={INP} value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}>
                <option value="">{s.t("select", "Select…")}</option>
                {emps.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.employee_code})</option>)}
              </select>
            </L>
          </div>
          <L label={s.t("period_type", "Review period")}>
            <select data-testid="perf-f-type" className={INP} value={f.periodType} onChange={(e) => setF({ ...f, periodType: e.target.value, periodLabel: e.target.value === "annual" ? String(new Date().getFullYear()) : e.target.value === "quarterly" ? currentQuarter() : "" })}>
              {["quarterly", "annual", "custom"].map((t) => <option key={t} value={t}>{s.t(`pt_${t}`, t)}</option>)}
            </select>
          </L>
          {f.periodType !== "custom" ? (
            <L label={s.t("period", "Period")}><input data-testid="perf-f-label" className={INP} dir="ltr" value={f.periodLabel} onChange={(e) => setF({ ...f, periodLabel: e.target.value })} placeholder={f.periodType === "annual" ? "2026" : "2026-Q3"} /></L>
          ) : (
            <L label={`${s.t("from", "From")} → ${s.t("to", "To")}`}>
              <ErpDateRangeField from={f.periodStart} to={f.periodEnd} onChange={(a, b) => setF({ ...f, periodStart: a, periodEnd: b })} className="w-full" />
            </L>
          )}
          <div className="sm:col-span-2">
            <L label={s.t("reviewer", "Reviewer")}>
              <select data-testid="perf-f-reviewer" className={INP} value={f.reviewerId} onChange={(e) => setF({ ...f, reviewerId: e.target.value })}>
                <option value="">{s.t("reviewer_default", "Reporting manager (from employee record)")}</option>
                {users.map((u) => <option key={u.userId} value={u.userId}>{u.name ?? u.userId}</option>)}
              </select>
            </L>
          </div>
        </div>
        {err && <p data-testid="perf-new-error" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" data-testid="perf-f-save" disabled={saving || !f.employeeId} onClick={() => void submit()} className="flex-1 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : s.t("create", "Create appraisal")}</button>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.t("cancel_btn", "Cancel")}</button>
        </div>
      </div>
    </div>
  );
}

function ReportTab({ s, bandLabel, statusLabel, setError }: Common & { bandLabel: (b: string | null) => string; statusLabel: (x: string) => string }) {
  const [period, setPeriod] = useState(currentQuarter());
  const [r, setR] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setR(await apiGet<Row>(`/api/erp/hr/appraisals/report?period=${encodeURIComponent(period)}`)); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [period, setError]);
  useEffect(() => { void load(); }, [load]);
  const printConfig = () => ({
    moduleType: "register" as const, reportType: "register" as const, lang: s.lang, orientation: "landscape" as const,
    title: `${s.t("tab_report", "Quarterly / annual report")} — ${period}`,
    subtitle: r?.totals ? `${s.t("kpi_total", "Appraisals")}: ${r.totals.appraisals} · ${s.t("avg_rating", "Average rating")}: ${r.totals.averageRating ?? "—"}` : "",
    columns: [
      { key: "appraisal_no", label: s.t("no", "Appraisal No.") },
      { key: "employee_name", label: s.t("employee", "Employee") },
      { key: "department", label: s.t("department", "Department") },
      { key: "overall_rating", label: s.t("rating", "Rating") },
      { key: "rating_band", label: s.t("band", "Band"), render: (x: any) => bandLabel(x.rating_band) },
      { key: "status", label: s.t("status", "Status"), render: (x: any) => statusLabel(x.status) },
    ],
    rows: r?.rows ?? [],
  });
  return (
    <div className="space-y-4" data-testid="perf-report">
      <div className="flex flex-wrap items-center gap-2">
        <input data-testid="perf-r-period" className={`${INP} w-32`} dir="ltr" value={period} onChange={(e) => setPeriod(e.target.value)} />
        <span className="text-[11px] text-slate-500">{s.t("period_hint", "e.g. 2026-Q3 or 2026")}</span>
        <div className="ms-auto"><UniversalPrintActionButton reportConfig={printConfig as any} /></div>
      </div>
      {loading || !r ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-indigo-700" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            {[["appraisals", s.t("kpi_total", "Appraisals"), r.totals.appraisals], ["draft", s.t("st_draft", "Draft"), r.totals.draft], ["submitted", s.t("st_submitted", "Submitted"), r.totals.submitted], ["acknowledged", s.t("st_acknowledged", "Acknowledged"), r.totals.acknowledged], ["closed", s.t("st_closed", "Closed"), r.totals.closed], ["avg", s.t("avg_rating", "Average rating"), r.totals.averageRating ?? "—"]].map(([k, l, v]) => (
              <div key={k as string} data-testid={`perf-r-${k}`} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"><p className="text-[11px] font-semibold text-slate-500">{l}</p><p className="mt-1 text-xl font-bold tabular-nums">{v}</p></div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{s.t("by_band", "Rating distribution")}</h4>
              {Object.keys(r.byBand).length === 0 ? <p className="mt-2 text-xs text-slate-400">{s.t("no_rated", "No submitted appraisals in this period.")}</p> : (
                <ul className="mt-2 space-y-1 text-xs">{["outstanding", "exceeds", "meets", "needs_improvement", "unsatisfactory"].filter((b) => r.byBand[b]).map((b) => <li key={b} className="flex flex-wrap justify-between gap-x-2"><span className={BAND_TONE[b]}>{bandLabel(b)}</span><b className="tabular-nums">{r.byBand[b]}</b></li>)}</ul>
              )}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{s.t("by_department", "Average rating by department")}</h4>
              {r.byDepartment.length === 0 ? <p className="mt-2 text-xs text-slate-400">{s.t("no_rated", "No submitted appraisals in this period.")}</p> : (
                <ul className="mt-2 space-y-1 text-xs">{r.byDepartment.map((x: Row) => <li key={x.department} className="flex flex-wrap justify-between gap-x-2"><span>{x.department} <span className="text-slate-400">({x.count})</span></span><b className="tabular-nums">{x.averageRating.toFixed(2)}</b></li>)}</ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/** Label + control. Module-level so inputs keep focus while typing. */
function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</label>{children}</div>;
}
