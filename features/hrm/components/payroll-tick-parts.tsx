"use client";

/**
 * Payroll tick register — presentational parts (cards, table, dialogs). No data loading here: the container
 * (payroll-tick-register.tsx) passes everything in, so the same parts render in the screen and in design previews.
 * One level only (no boxes inside cards), full grid lines, no "…" truncation, logical classes for RTL.
 */
import React from "react";
import { AlertTriangle, CheckCircle2, Clock3, Loader2, Printer, Users, Wallet, X } from "lucide-react";
import { DEMO_CARD_COLORS, DemoBar, DemoCard, DemoCards, DemoListBar, DemoTablePanel, DemoTile, DemoTileRow, type DemoLevel } from "@/components/design/demo-kit";
import { rgTd, rgTh, rgNum } from "@/components/design/register-cells";
import { cn } from "@/lib/utils";
import { isPostedStatus, payrollSummary, type PayrollTickRow } from "@/lib/hr/payroll-tick-model";
import { money, payrollBlockLabel, payrollStatusLabel, periodLabel } from "@/lib/hr/payroll-print";

export type TT = (key: string, fallback: string) => string;

export function PayrollCards({ rows, tt, lang }: { rows: PayrollTickRow[]; tt: TT; lang: string }) {
  const sum = payrollSummary(rows);
  const pct = sum.employees ? Math.round((sum.postedCount / Math.max(1, sum.postedCount + sum.pendingCount)) * 100) : 0;
  return (
    <DemoCards>
      <DemoCard testId="prl-card-due" icon={<Users />} color={DEMO_CARD_COLORS[0]} title={tt("card_due", "Employees due this month")} sub={tt("card_due_sub", "Active employees in your scope")}>
        <DemoTileRow cols={3} flushTop>
          <DemoTile color="#2563eb" label={tt("card_employees", "Employees")} value={sum.employees} />
          <DemoTile color="#b45309" label={tt("card_pending", "Pending")} value={sum.pendingCount} />
          <DemoTile color="#b91c1c" label={tt("card_blocked", "Cannot post")} value={sum.blockedCount} />
        </DemoTileRow>
      </DemoCard>
      <DemoCard testId="prl-card-total" icon={<Wallet />} color={DEMO_CARD_COLORS[1]} title={tt("card_total", "Total salary by currency")} sub={tt("card_total_sub", "Currencies are never added together")}>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sum.totals.length === 0 ? <p className="m-0 py-1.5 text-xs text-slate-500">—</p> : sum.totals.map((c) => (
            <div key={c.currency} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
              <span className="font-semibold text-slate-500">{tt("card_employees", "Employees")}: {c.count}</span>
              <b dir="ltr" className="font-mono text-sm font-extrabold tabular-nums text-slate-900 dark:text-slate-100">{money(c.amount)} <small className="font-sans text-[11px] text-slate-500">{c.currency}</small></b>
            </div>
          ))}
        </div>
      </DemoCard>
      <DemoCard testId="prl-card-posted" icon={<CheckCircle2 />} color={DEMO_CARD_COLORS[3]} title={tt("card_posted_pending", "Posted vs pending")} sub={`${periodLabel(lang, rows[0]?.period ?? "")}`}>
        <DemoBar pct={pct} a="#059669" b="#d97706" />
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="flex items-center gap-1 font-extrabold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{tt("card_posted", "Posted")} · {sum.postedCount}</span>
            {sum.postedTotals.map((c) => <b key={c.currency} dir="ltr" className="block font-mono tabular-nums">{money(c.amount)} {c.currency}</b>)}
          </div>
          <div>
            <span className="flex items-center gap-1 font-extrabold text-amber-700"><Clock3 className="h-3.5 w-3.5" />{tt("card_pending", "Pending")} · {sum.pendingCount}</span>
            {sum.pendingTotals.map((c) => <b key={c.currency} dir="ltr" className="block font-mono tabular-nums">{money(c.amount)} {c.currency}</b>)}
          </div>
        </div>
      </DemoCard>
    </DemoCards>
  );
}

function StatusCell({ r, tt, lang }: { r: PayrollTickRow; tt: TT; lang: string }) {
  const tone = r.status === "blocked" ? "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
    : r.status === "pending" ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
    : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200";
  return (
    <>
      <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-bold", tone)}>{payrollStatusLabel(lang, r.status)}</span>
      {r.blockReason ? <span className="mt-0.5 block text-[11px] font-semibold text-rose-700 dark:text-rose-300">{payrollBlockLabel(lang, r.blockReason)}</span> : null}
      {r.voucherNo ? <span dir="ltr" className="mt-0.5 block font-mono text-[11px] text-slate-600 dark:text-slate-300">{r.voucherNo}</span> : null}
      {r.roznamchaSerial ? <span dir="ltr" className="block font-mono text-[11px] text-slate-500">{r.roznamchaSerial}</span> : null}
      {r.status === "posted_run" || r.status === "posted_transfer" ? <span className="mt-0.5 block text-[11px] text-slate-500">{tt("note_posted_elsewhere", "Already in the Roznamcha — cannot be ticked again.")}</span> : null}
    </>
  );
}

export function PayrollTable({
  rows, tt, lang, level, canPost, busy, onTick, onUntick, onSlip, onTickAll, tickAllCount,
}: {
  rows: PayrollTickRow[];
  tt: TT;
  lang: string;
  level: DemoLevel;
  canPost: boolean;
  busy: Set<string>;
  onTick: (r: PayrollTickRow) => void;
  onUntick: (r: PayrollTickRow) => void;
  onSlip: (r: PayrollTickRow) => void;
  onTickAll: () => void;
  tickAllCount: number;
}) {
  const showCountry = level === "super";
  return (
    <DemoTablePanel>
      <DemoListBar level={level} title={tt("list_title", "Salaries this month")} suffix={periodLabel(lang, rows[0]?.period ?? "")} count={rows.length} countLabel={tt("card_employees", "Employees")}>
        {canPost ? (
          <button type="button" data-testid="prl-tick-all" disabled={tickAllCount === 0} onClick={onTickAll}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-white bg-white px-3 text-xs font-extrabold text-indigo-950 disabled:cursor-not-allowed disabled:opacity-50">
            <CheckCircle2 className="h-3.5 w-3.5" />{tt("tick_all", "Tick all visible")} ({tickAllCount})
          </button>
        ) : (
          <span className="rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-bold">{tt("view_only", "View only — no Roznamcha post right")}</span>
        )}
      </DemoListBar>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs" data-testid="prl-table">
          <thead>
            <tr>
              <th className={cn(rgTh, "w-10 text-center")}>{tt("col_tick", "Tick")}</th>
              <th className={cn(rgTh, "w-8", rgNum)}>#</th>
              <th className={rgTh}>{tt("col_employee", "Employee")}</th>
              {showCountry ? <th className={rgTh}>{tt("col_country", "Country")}</th> : null}
              {level === "branch" ? <th className={rgTh}>{tt("col_posted_by", "Posted by")}</th> : <th className={rgTh}>{tt("col_branch", "Branch")}</th>}
              <th className={rgTh}>{tt("col_month", "Month")}</th>
              <th className={cn(rgTh, rgNum)}>{tt("col_salary", "Salary")}</th>
              <th className={rgTh}>{tt("col_currency", "Currency")}</th>
              <th className={rgTh}>{tt("col_accounts", "DR expense / CR employee")}</th>
              <th className={rgTh}>{tt("col_status", "Status")}</th>
              <th className={cn(rgTh, "w-12 text-center")} data-print-hide>{tt("col_slip", "Slip")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={showCountry ? 11 : 10} className={cn(rgTd, "py-8 text-center text-slate-500")}>{tt("empty", "No employees for this month.")}</td></tr>
            ) : rows.map((r, i) => {
              const posted = isPostedStatus(r.status);
              const isBusy = busy.has(r.employeeId);
              const canToggle = canPost && !isBusy && (r.status === "pending" || r.status === "posted");
              const title = r.status === "blocked" ? payrollBlockLabel(lang, r.blockReason)
                : r.status === "posted" ? tt("untick_hint", "Un-tick posts a reversal entry")
                : r.status === "pending" ? tt("tick_hint", "Tick to post this salary to the Business Roznamcha")
                : tt("note_posted_elsewhere", "Already in the Roznamcha — cannot be ticked again.");
              return (
                <tr key={r.employeeId} data-testid={`prl-row-${r.employeeCode}`} className={cn(posted ? "bg-emerald-50/40 dark:bg-emerald-950/20" : r.status === "blocked" ? "bg-rose-50/40 dark:bg-rose-950/20" : "")}>
                  <td className={cn(rgTd, "text-center align-middle")}>
                    {isBusy ? <Loader2 className="mx-auto h-4 w-4 animate-spin text-indigo-600" /> : (
                      <input type="checkbox" aria-label={title} title={title} data-testid={`prl-tick-${r.employeeCode}`}
                        checked={posted} disabled={!canToggle}
                        onChange={() => (r.status === "posted" ? onUntick(r) : onTick(r))}
                        className="h-4 w-4 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed" />
                    )}
                  </td>
                  <td className={cn(rgTd, rgNum)}>{i + 1}</td>
                  <td className={rgTd}>
                    <b dir="ltr" className="font-mono text-[11px]">{r.employeeCode}</b>
                    <span className="block font-bold">{r.employeeName}</span>
                    {r.designation ? <span className="block text-[11px] text-slate-500">{r.designation}</span> : null}
                  </td>
                  {showCountry ? <td className={rgTd}>{r.countryName || "—"}</td> : null}
                  {level === "branch" ? (
                    <td className={rgTd}>{r.postedByName || "—"}</td>
                  ) : level === "super" ? (
                    <td className={rgTd}><b tabIndex={0} title={[r.countryName, r.branchName].filter(Boolean).join(" › ")} dir="ltr" className="cursor-help whitespace-nowrap border-b border-dotted border-slate-400 font-mono">{r.branchCode || r.branchName || "—"}</b></td>
                  ) : (
                    <td className={rgTd}><b>{r.branchName || "—"}</b></td>
                  )}
                  <td className={rgTd}><span dir="ltr" className="whitespace-nowrap">{r.period}</span></td>
                  <td className={cn(rgTd, rgNum, "font-mono font-extrabold")}>{money(r.amount)}</td>
                  <td className={rgTd}><b dir="ltr">{r.currency}</b></td>
                  <td className={rgTd}>
                    <div className="whitespace-nowrap"><b className="text-[11px] text-[#b45309]">{tt("dr", "DR")}</b> <b dir="ltr" className="font-mono">{r.expenseLedgerCode || "—"}</b></div>
                    {r.expenseLedgerName ? <span className="block text-[11px] text-slate-500">{r.expenseLedgerName}</span> : null}
                    <div className="mt-0.5 whitespace-nowrap"><b className="text-[11px] text-[#047857]">{tt("cr", "CR")}</b> <b dir="ltr" className="font-mono">{r.employeeLedgerCode || "—"}</b></div>
                    {r.employeeLedgerName ? <span className="block text-[11px] text-slate-500">{r.employeeLedgerName}</span> : null}
                  </td>
                  <td className={rgTd}><StatusCell r={r} tt={tt} lang={lang} /></td>
                  <td className={cn(rgTd, "text-center align-middle")} data-print-hide>
                    <button type="button" onClick={() => onSlip(r)} title={tt("print_slip", "Print salary slip")} aria-label={tt("print_slip", "Print salary slip")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </DemoTablePanel>
  );
}

function Modal({ title, children, onClose, testId }: { title: string; children: React.ReactNode; onClose: () => void; testId?: string }) {
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-900/50 p-3" role="dialog" aria-modal="true" data-testid={testId}>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="m-0 flex-1 text-sm font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function TickAllDialog({ rows, tt, busy, onCancel, onConfirm }: { rows: PayrollTickRow[]; tt: TT; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const sum = payrollSummary(rows);
  return (
    <Modal title={tt("confirm_title", "Post these salaries to the Business Roznamcha?")} onClose={onCancel} testId="prl-confirm">
      <p className="m-0 text-xs text-slate-600 dark:text-slate-300">{tt("confirm_body", "Each salary is posted once: DR the company salary-expense account, CR the employee's account.")}</p>
      <table className="mt-3 w-full border-collapse text-xs">
        <tbody>
          <tr><th className={rgTh}>{tt("card_employees", "Employees")}</th><td className={cn(rgTd, rgNum, "font-extrabold")}>{rows.length}</td></tr>
          {sum.totals.map((c) => (
            <tr key={c.currency}><th className={rgTh}><span dir="ltr">{c.currency}</span> · {c.count}</th><td className={cn(rgTd, rgNum, "font-mono font-extrabold")}>{money(c.amount)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{tt("cancel", "Cancel")}</button>
        <button type="button" data-testid="prl-confirm-post" disabled={busy || rows.length === 0} onClick={onConfirm}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}{tt("post_now", "Post now")}
        </button>
      </div>
    </Modal>
  );
}

export function ReverseDialog({ row, tt, busy, onCancel, onConfirm }: { row: PayrollTickRow; tt: TT; busy: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = React.useState("");
  return (
    <Modal title={tt("reverse_title", "Un-tick: reverse this salary posting?")} onClose={onCancel} testId="prl-reverse">
      <p className="m-0 flex gap-1.5 text-xs text-slate-600 dark:text-slate-300"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />{tt("reverse_body", "A reversal entry is posted (DR employee account, CR salary expense). The original entry stays in the Roznamcha.")}</p>
      <p className="mb-1 mt-3 text-xs font-bold"><span dir="ltr">{row.employeeCode}</span> · {row.employeeName} · <span dir="ltr">{money(row.amount)} {row.currency}</span></p>
      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">{tt("reason", "Reason")}</label>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} data-testid="prl-reverse-reason"
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800" />
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{tt("cancel", "Cancel")}</button>
        <button type="button" data-testid="prl-reverse-post" disabled={busy || reason.trim().length < 3} onClick={() => onConfirm(reason.trim())}
          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{tt("reverse_post", "Post reversal")}
        </button>
      </div>
    </Modal>
  );
}
