"use client";

/**
 * Payroll — monthly salary register with tick → Business Roznamcha (owner decision 28-Dec-2026).
 *
 * One thin top bar (Back → title → role + country dropdown → month → search → ⋮ Print / PDF / Template / Export → ✕),
 * 3 cards with this page's own figures, then the role-scoped table: Super Admin all countries, Country Admin own country,
 * Branch own branch. Ticking a row posts that salary once (DR company salary expense / CR employee account) through the
 * server route; un-ticking posts a reversal entry. Works in every country, each salary in its own currency.
 * The batch Payroll Runs screen stays available from the ⋮ menu.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, LayoutTemplate, ListChecks, Printer, RefreshCw, Search, Wallet } from "lucide-react";
import { DemoTopBar, demoInput, demoSelect, type DemoLevel } from "@/components/design/demo-kit";
import { ScopeFilter, scopeLevel, useScopeFilter } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPost } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { currentPeriod, tickableRows, type PayrollTickRow } from "@/lib/hr/payroll-tick-model";
import { payrollRegisterCsv, renderPayrollRegisterHtml, renderSalarySlipsHtml } from "@/lib/hr/payroll-print";
import { PayrollCards, PayrollTable, ReverseDialog, TickAllDialog } from "./payroll-tick-parts";
import { HrAlert, HrPage, HrState } from "./hr-ui-kit";
import { PayrollRunView } from "./payroll-run-view";

type ListResponse = { period: string; rows: PayrollTickRow[]; canPost: boolean; postingsReady: boolean };
type PostResult = { employeeId: string; posted?: boolean; alreadyPosted?: boolean; blocked?: boolean; error?: boolean; message?: string };

export function PayrollTickRegister({ lang }: { lang?: string }) {
  const s = useErpScreen("prl", lang);
  const tt = s.t;
  const [view, setView] = useState<"register" | "runs">("register");
  const [period, setPeriod] = useState(currentPeriod());
  const [rows, setRows] = useState<PayrollTickRow[]>([]);
  const [canPost, setCanPost] = useState(false);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failures, setFailures] = useState<Array<{ name: string; message: string }>>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [reverseRow, setReverseRow] = useState<PayrollTickRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiGet<ListResponse>(`/api/erp/hr/payroll/salary-ticks?period=${encodeURIComponent(period)}&lang=${encodeURIComponent(s.lang)}`);
      setRows(r.rows ?? []);
      setCanPost(Boolean(r.canPost));
      setReady(r.postingsReady !== false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [period, s.lang]);

  useEffect(() => { void load(); }, [load]);

  const scopeF = useScopeFilter(rows, (r) => r.countryName, (r) => r.branchName);
  const level: DemoLevel = (() => {
    const lv = scopeLevel(scopeF.scope);
    return lv === "super_admin" ? "super" : lv === "country" ? "country" : "branch";
  })();
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopeF.filtered;
    return scopeF.filtered.filter((r) =>
      [r.employeeCode, r.employeeName, r.designation, r.branchName, r.countryName, r.voucherNo, r.currency].some((v) => String(v ?? "").toLowerCase().includes(q)),
    );
  }, [scopeF.filtered, search]);
  const pendingVisible = useMemo(() => tickableRows(visible), [visible]);

  const nameOf = useCallback((id: string) => rows.find((r) => r.employeeId === id)?.employeeName ?? id, [rows]);

  const post = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    setBusy((b) => new Set([...b, ...ids]));
    setError(null);
    setNotice(null);
    setFailures([]);
    try {
      const res = await apiPost<{ posted: number; alreadyPosted: number; failed: number; results: PostResult[] }>(`/api/erp/hr/payroll/salary-ticks?lang=${encodeURIComponent(s.lang)}`, { period, employeeIds: ids });
      setNotice(`${tt("done_posted", "Posted")}: ${res.posted} · ${tt("done_already", "Already posted")}: ${res.alreadyPosted} · ${tt("done_failed", "Not posted")}: ${res.failed}`);
      setFailures(res.results.filter((r) => r.blocked || r.error).map((r) => ({ name: nameOf(r.employeeId), message: r.message ?? "" })));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy((b) => { const n = new Set(b); ids.forEach((i) => n.delete(i)); return n; });
      await load();
    }
  }, [load, nameOf, period, s.lang, tt]);

  const reverse = useCallback(async (row: PayrollTickRow, reason: string) => {
    if (!row.postingId) return;
    setBusy((b) => new Set([...b, row.employeeId]));
    setError(null);
    try {
      await apiPost(`/api/erp/hr/payroll/salary-ticks/reverse?lang=${encodeURIComponent(s.lang)}`, { postingId: row.postingId, reason });
      setNotice(tt("done_reversed", "Reversal posted. The row can be ticked again."));
      setReverseRow(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(row.employeeId); return n; });
      await load();
    }
  }, [load, s.lang, tt]);

  const scopeLabel = scopeF.value || scopeF.scope.branchDisplayName || scopeF.scope.countryName || "";
  const printedBy = scopeF.scope.userName ?? undefined;

  const printRegister = useCallback(() => {
    const list = visible;
    const html = renderPayrollRegisterHtml(list, period, { lang: s.lang, printedBy, scopeLabel });
    printStore.openPrint(html, `${tt("register_title", "Payroll Register")} — ${period}`, {
      lang: s.lang,
      templateKey: "hr-payroll-register",
      formKey: "hr-payroll-register",
      rebuild: ({ lang: l, orientation }) => renderPayrollRegisterHtml(list, period, { lang: l, orientation, printedBy, scopeLabel }),
    });
  }, [period, printedBy, s.lang, scopeLabel, tt, visible]);

  const printSlips = useCallback((list: PayrollTickRow[]) => {
    if (!list.length) return;
    const html = renderSalarySlipsHtml(list, { lang: s.lang, printedBy });
    const title = list.length === 1 ? `${tt("slip_title", "Salary Slip")} — ${list[0].employeeCode} — ${period}` : `${tt("slip_title", "Salary Slip")} — ${period}`;
    printStore.openPrint(html, title, {
      lang: s.lang,
      templateKey: "hr-salary-slip",
      formKey: "hr-salary-slip",
      rebuild: ({ lang: l, orientation }) => renderSalarySlipsHtml(list, { lang: l, orientation, printedBy }),
    });
  }, [period, printedBy, s.lang, tt]);

  const exportCsv = useCallback(() => {
    const blob = new Blob([payrollRegisterCsv(visible, s.lang)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll-register-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [period, s.lang, visible]);

  useErpPageMenu(
    view === "register"
      ? [
          { key: "prl-print", label: tt("menu_print", "Print register"), icon: <Printer className="h-4 w-4" />, onSelect: printRegister },
          { key: "prl-pdf", label: tt("menu_pdf", "PDF register"), icon: <FileText className="h-4 w-4" />, onSelect: printRegister },
          { key: "prl-slips", label: tt("menu_slips", "Salary slips (all visible)"), icon: <Printer className="h-4 w-4" />, onSelect: () => printSlips(visible), disabled: visible.length === 0 },
          { key: "prl-template", label: tt("menu_template", "Salary slip template"), icon: <LayoutTemplate className="h-4 w-4" />, onSelect: () => printSlips(visible.slice(0, 1)), disabled: visible.length === 0 },
          { key: "prl-csv", label: tt("menu_export", "Export CSV"), icon: <Download className="h-4 w-4" />, onSelect: exportCsv },
          { key: "prl-runs", label: tt("menu_runs", "Payroll Runs (batch)"), icon: <ListChecks className="h-4 w-4" />, onSelect: () => setView("runs"), separatorBefore: true },
          { key: "prl-refresh", label: tt("menu_refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" />, onSelect: () => void load() },
        ]
      : [{ key: "prl-back-register", label: tt("menu_register", "Salary register (tick)"), icon: <Wallet className="h-4 w-4" />, onSelect: () => setView("register") }],
    { hideDefaults: ["print", "pdf", "edit", "refresh"] },
  );

  if (view === "runs") return <PayrollRunView lang={lang} />;

  return (
    <HrPage dir={s.dir} testId="prl-register">
      <DemoTopBar
        testId="prl-top"
        level={level}
        icon={<Wallet />}
        title={tt("title", "Payroll & Salary Slips")}
      >
        <ScopeFilter scope={scopeF.scope} choices={scopeF.choices} value={scopeF.value} onChange={scopeF.setValue} />
        <label className="relative block w-full sm:w-52">
          <span className="sr-only">{tt("search_ph", "Employee, code, branch")}</span>
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tt("search_ph", "Employee, code, branch")} data-testid="prl-top-search" className={`${demoInput} w-full ps-8`} />
        </label>
        <label className="inline-flex items-center gap-1.5">
          <span className="sr-only">{tt("col_month", "Month")}</span>
          <input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} data-testid="prl-month"
            className={demoSelect} />
        </label>
      </DemoTopBar>

      {!ready ? <HrAlert tone="warning">{tt("not_ready", "Salary posting is not set up on this database yet. The list is shown; ticking is disabled until the update is installed.")}</HrAlert> : null}
      {error ? <HrAlert onClose={() => setError(null)}>{error}</HrAlert> : null}
      {notice ? <HrAlert tone="success" testId="prl-notice" onClose={() => setNotice(null)}>{notice}</HrAlert> : null}
      {failures.length ? (
        <HrAlert>
          <ul className="m-0 list-none space-y-0.5 p-0">
            {failures.map((f, i) => <li key={i}><b>{f.name}</b>: {f.message}</li>)}
          </ul>
        </HrAlert>
      ) : null}

      {loading ? (
        <HrState state="loading" text={tt("loading", "Loading salaries…")} />
      ) : (
        <>
          <PayrollCards rows={visible} tt={tt} lang={s.lang} />
          <PayrollTable
            rows={visible}
            tt={tt}
            lang={s.lang}
            level={level}
            canPost={canPost && ready}
            busy={busy}
            onTick={(r) => void post([r.employeeId])}
            onUntick={(r) => setReverseRow(r)}
            onSlip={(r) => printSlips([r])}
            onTickAll={() => setConfirmAll(true)}
            tickAllCount={pendingVisible.length}
          />
        </>
      )}

      {confirmAll ? (
        <TickAllDialog rows={pendingVisible} tt={tt} busy={busy.size > 0}
          onCancel={() => setConfirmAll(false)}
          onConfirm={() => { setConfirmAll(false); void post(pendingVisible.map((r) => r.employeeId)); }} />
      ) : null}
      {reverseRow ? (
        <ReverseDialog row={reverseRow} tt={tt} busy={busy.has(reverseRow.employeeId)} onCancel={() => setReverseRow(null)} onConfirm={(reason) => void reverse(reverseRow, reason)} />
      ) : null}
    </HrPage>
  );
}
