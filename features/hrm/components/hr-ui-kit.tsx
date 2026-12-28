"use client";

/**
 * HR UI kit — ONE visual system for the 9 Employees pages (+ HR Country Rules), owner request 28-Dec-2026
 * ("make the design of all 9 Employees pages a bit better"). It sits on the ERP-wide demo kit
 * (components/design/demo-kit: thin navy→blue top bar, 3 page cards, list bar) and only adds the pieces every
 * HR page repeated in its own way: page shell, full-grid table with a sticky header, one status-chip style,
 * one input / label / form grid, one modal frame, one alert, loading / empty / error rows and a bottom pager.
 *
 * Display only — no data, fields, labels or behaviour change. Logical CSS only (ms/me/ps/pe/start/end) so the
 * whole page mirrors in UR / AR / FA / PS. No "…" truncation anywhere (text wraps).
 */
import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Inbox, Loader2, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import { rgTd, rgTh, rgNum } from "@/components/design/register-cells";

export {
  DemoTopBar as HrBar, DemoTablePanel as HrPanel, DemoListBar as HrListBar, DemoChip as HrListChip,
  DEMO_CARD_COLORS as HR_CARD_COLORS, demoGhostBtn, demoWhiteBtn, demoNewBtn, demoInput, demoSelect, demoListBtn, demoTabClass,
} from "@/components/design/demo-kit";
export { HrTopBar, HrCards, HrChip, useHrPrintMenu, downloadCsv } from "./hr-d-page-kit";

/* ------------------------------------------------------------------ page shell */

/** Same outer rhythm on every HR page: 12px between blocks, xs text, slate ink. */
export function HrPage({ dir, children, className, testId }: { dir?: string; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <div dir={dir} data-testid={testId} data-hr-page="" className={cn("min-w-0 space-y-3 pb-6 text-xs text-slate-800 dark:text-slate-100", className)}>
      {children}
    </div>
  );
}

/** A plain white section (form blocks, detail headers) — same border / radius / shadow as the table panel. */
export const hrSection =
  "rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 sm:p-4";
/** Small heading inside a section. */
export const hrSectionTitle = "m-0 flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-slate-100 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-blue-700";

/* ------------------------------------------------------------------ tables */

/** Scroll box for a register: horizontal scroll on small screens, header stays on top while the rows scroll. */
export const hrTableWrap = "max-h-[calc(100vh-15rem)] min-h-[8rem] overflow-auto overscroll-contain";
/** Full-grid table (owner: lines on every row and column). */
export const hrTableCls = "w-full border-collapse text-xs";
/** Header cell — the register style, sticky. */
export const hrTh = cn(rgTh, "sticky top-0 z-10 whitespace-nowrap shadow-[inset_0_-1px_0_rgb(203_213_225)] dark:shadow-[inset_0_-1px_0_rgb(51_65_85)]");
/** Body cell — compact row height, wraps instead of cutting text. */
export const hrTd = cn(rgTd, "break-words [&_.font-mono]:whitespace-nowrap");
/** Numbers: end-aligned, tabular figures. */
export const hrNum = cn(rgNum, "whitespace-nowrap font-semibold");
/** Row hover / click affordance. */
export const hrTr = "transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-950/20";
export const hrTrClick = cn(hrTr, "cursor-pointer");
/** Small mono text (codes, serials) and the grey line under a value. */
export const hrMono = "font-mono font-semibold";
export const hrSub = "mt-px block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400";

/** Loading / empty / error row inside a table — one look on every page. */
export function HrStateRow({ colSpan, state, text, onRetry }: { colSpan: number; state: "loading" | "empty" | "error"; text?: React.ReactNode; onRetry?: () => void }) {
  return (
    <tr>
      <td colSpan={colSpan} className={cn(rgTd, "py-8 text-center")}>
        <HrStateBody state={state} text={text} onRetry={onRetry} />
      </td>
    </tr>
  );
}

/** The same states outside a table (cards area, detail panels). */
export function HrState({ state, text, onRetry, className }: { state: "loading" | "empty" | "error"; text?: React.ReactNode; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn("rounded-[18px] border border-dashed border-slate-300 bg-white px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-900", className)}>
      <HrStateBody state={state} text={text} onRetry={onRetry} />
    </div>
  );
}

function HrStateBody({ state, text, onRetry }: { state: "loading" | "empty" | "error"; text?: React.ReactNode; onRetry?: () => void }) {
  const lang = useActiveLanguage();
  if (state === "loading") {
    return (
      <span className="inline-flex flex-col items-center gap-1.5 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-blue-700" aria-hidden />
        <span className="text-xs font-semibold">{text ?? t(lang, "common.loading", "Loading...")}</span>
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="inline-flex flex-col items-center gap-1.5 text-rose-700 dark:text-rose-300">
        <AlertTriangle className="h-5 w-5" aria-hidden />
        <span className="break-words text-xs font-semibold">{text}</span>
        {onRetry ? <button type="button" onClick={onRetry} className={hrBtnSecondary}>{t(lang, "hrui.retry", "Try again")}</button> : null}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-center gap-1.5 text-slate-400">
      <Inbox className="h-5 w-5" aria-hidden />
      <span className="break-words text-xs font-semibold">{text ?? t(lang, "common.no_records", "No Records Found")}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ pager */

/** Client-side pager over the rows the page already shows (display only). */
export function useHrPager<T>(rows: T[], initialSize = 50) {
  const [size, setSize] = useState(initialSize);
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const slice = useMemo(() => rows.slice((page - 1) * size, page * size), [rows, page, size]);
  return { rows: slice, page, pages, size, total: rows.length, offset: (page - 1) * size, setPage, setSize: (n: number) => { setSize(n); setPage(1); } };
}

/** Pager at the bottom of a table panel: rows per page · from–to of total · previous / next. */
export function HrPager({ pager, sizes = [10, 25, 50, 100], testId = "hr-pager" }: { pager: ReturnType<typeof useHrPager<unknown>> | { page: number; pages: number; size: number; total: number; setPage: (n: number) => void; setSize: (n: number) => void }; sizes?: number[]; testId?: string }) {
  const lang = useActiveLanguage();
  const { page, pages, size, total, setPage, setSize } = pager;
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  return (
    <div data-testid={testId} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 print:hidden">
      <label className="inline-flex items-center gap-1.5">
        <span>{t(lang, "hrui.rows", "Rows")}</span>
        <select value={size} onChange={(e) => setSize(Number(e.target.value))} className={cn(hrSelect, "h-7 min-h-7 w-auto py-0")}>
          {sizes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <span className="tabular-nums" dir="ltr">{t(lang, "hrui.range", "{from}–{to} of {total}").replace("{from}", String(from)).replace("{to}", String(to)).replace("{total}", String(total))}</span>
      <span className="inline-flex items-center gap-1">
        <button type="button" aria-label={t(lang, "common.previous_page", "Previous page")} disabled={page <= 1} onClick={() => setPage(page - 1)} className={hrIconBtn}>
          <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
        </button>
        <span className="min-w-[3.5rem] text-center tabular-nums" dir="ltr">{page} / {pages}</span>
        <button type="button" aria-label={t(lang, "common.next_page", "Next page")} disabled={page >= pages} onClick={() => setPage(page + 1)} className={hrIconBtn}>
          <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
        </button>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ chips */

export type HrTone = "green" | "amber" | "red" | "slate" | "blue" | "violet";
const TONE: Record<HrTone, string> = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  red: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  slate: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  blue: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300",
  violet: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300",
};
/** Class string of the one status chip (for places that already render their own <span>). */
export const hrChipCls = (tone: HrTone) => cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold leading-4", TONE[tone]);

/** Status word → chip colour, shared by every HR register (unknown words stay slate). */
export function hrStatusTone(status: string | null | undefined): HrTone {
  const s = String(status ?? "").toLowerCase();
  if (/^(active|approved|verified|present|closed|paid|posted|completed|done|valid|ticked|settled|ok|on_time|issued|accepted|submitted_ok)$/.test(s)) return "green";
  if (/^(pending|pending_verification|submitted|draft_pending|late|half_day|expiring|in_progress|processing|on_leave|probation|review|awaiting|open|calculated)$/.test(s)) return "amber";
  if (/^(rejected|expired|absent|cancelled|canceled|terminated|incomplete|failed|missing|reversed|overdue|resigned|inactive|blocked)$/.test(s)) return "red";
  if (/^(acknowledged|approved_pending|sent|generated|leave|holiday|weekend)$/.test(s)) return "blue";
  return "slate";
}

/** One status chip with a dot. */
export function HrStatus({ status, label, tone, testId, dot = false }: { status?: string | null; label: React.ReactNode; tone?: HrTone; testId?: string; dot?: boolean }) {
  const tn = tone ?? hrStatusTone(status);
  return (
    <span data-testid={testId} data-status={status ?? undefined} className={hrChipCls(tn)}>
      {dot ? <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" aria-hidden /> : null}
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ alerts */

/** One alert line (errors, saved notices, hints) — never nested in a card. */
export function HrAlert({ tone = "error", children, onClose, testId, className }: { tone?: "error" | "success" | "info" | "warning"; children: React.ReactNode; onClose?: () => void; testId?: string; className?: string }) {
  const lang = useActiveLanguage();
  const cls = {
    error: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
    info: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200",
    warning: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  }[tone];
  const Icon = tone === "error" || tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : Info;
  return (
    <div role={tone === "error" ? "alert" : "status"} data-testid={testId} className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold", cls, className)}>
      <Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onClose ? <button type="button" onClick={onClose} aria-label={t(lang, "common.close", "Close")} className="-m-0.5 shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"><X className="h-3.5 w-3.5" aria-hidden /></button> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ forms */

/** One input look for every HR form (white, slate border, blue focus ring). */
export const hrInput =
  "min-h-8 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-900 shadow-[inset_0_1px_1px_rgba(15,23,42,0.04)] outline-none transition placeholder:font-medium placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800";
export const hrSelect = cn(hrInput, "cursor-pointer pe-7");
export const hrLabel = "mb-0.5 block text-[11px] font-bold text-slate-600 dark:text-slate-300";

const GRID: Record<1 | 2 | 3 | 4, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
};
/** Compact labelled grid: 1 column on phones, up to 4 on wide screens. */
export function HrFormGrid({ cols = 3, children, className }: { cols?: 1 | 2 | 3 | 4; children: React.ReactNode; className?: string }) {
  return <div className={cn("grid gap-x-3 gap-y-2.5", GRID[cols], className)}>{children}</div>;
}
export const hrFormGridCls = (cols: 1 | 2 | 3 | 4 = 3) => cn("grid gap-x-3 gap-y-2.5", GRID[cols]);

/** A label above its control. `span` widens it inside an HrFormGrid. */
export function HrField({ label, children, span, hint, className, required }: { label: React.ReactNode; children: React.ReactNode; span?: 2 | 3 | 4 | "full"; hint?: React.ReactNode; className?: string; required?: boolean }) {
  const sp = span === "full" ? "col-span-full" : span === 2 ? "sm:col-span-2" : span === 3 ? "sm:col-span-2 lg:col-span-3" : span === 4 ? "col-span-full" : "";
  return (
    <label className={cn("block min-w-0", sp, className)}>
      <span className={hrLabel}>{label}{required ? <b className="ms-0.5 text-rose-600">*</b> : null}</span>
      {children}
      {hint ? <small className="mt-0.5 block break-words text-[10.5px] font-medium text-slate-500">{hint}</small> : null}
    </label>
  );
}

/* ------------------------------------------------------------------ buttons */

const btnBase = "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5";
export const hrBtnPrimary = cn(btnBase, "bg-blue-700 text-white shadow-[0_6px_16px_-8px_rgba(29,78,216,0.8)] hover:bg-blue-800");
export const hrBtnSuccess = cn(btnBase, "bg-emerald-600 text-white shadow-[0_6px_16px_-8px_rgba(5,150,105,0.8)] hover:bg-emerald-700");
export const hrBtnDanger = cn(btnBase, "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40");
export const hrBtnSecondary = cn(btnBase, "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800");
/** Small action button inside a table row. */
export const hrRowBtn = "inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 text-[11px] font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 [&_svg]:h-3.5 [&_svg]:w-3.5";
export const hrIconBtn = "inline-grid h-7 w-7 place-items-center rounded-md border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
/** Pill tabs on a white background (page sub-views). */
export const hrTab = (on: boolean) =>
  cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 [&_svg]:h-3.5 [&_svg]:w-3.5",
    on ? "border-blue-700 bg-blue-700 text-white shadow-[0_6px_16px_-10px_rgba(29,78,216,0.9)]" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300");

/* ------------------------------------------------------------------ modal */

const MODAL_W = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-[794px]", xl: "max-w-5xl" } as const;

/**
 * One modal frame: dimmed backdrop, centred white panel (A4 width at "lg"), thin navy header with icon + title +
 * extra buttons + ✕, scrolling body, footer row for the buttons. Esc and the backdrop close it.
 */
export function HrModal({ title, sub, icon, onClose, children, footer, actions, size = "md", dir, testId, closeLabel, zClass = "z-50" }: {
  title: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; onClose: () => void; children: React.ReactNode;
  footer?: React.ReactNode; actions?: React.ReactNode; size?: keyof typeof MODAL_W; dir?: string; testId?: string; closeLabel?: string;
  /** stacking level when the modal opens over another overlay */
  zClass?: string;
}) {
  const lang = useActiveLanguage();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className={cn("fixed inset-0 flex items-start justify-center overflow-y-auto bg-slate-950/55 p-2 backdrop-blur-[2px] sm:p-6", zClass)} onClick={onClose}>
      <div dir={dir} role="dialog" aria-modal="true" data-testid={testId} onClick={(e) => e.stopPropagation()}
        className={cn("my-auto flex max-h-[calc(100dvh-1rem)] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10 sm:max-h-[calc(100dvh-3rem)]", MODAL_W[size])}>
        <header className="flex flex-wrap items-center gap-2 bg-[linear-gradient(120deg,#1e1b4b_0%,#312e81_45%,#2563eb_100%)] px-3.5 py-2.5 text-white">
          {icon ? <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/15 [&_svg]:h-4 [&_svg]:w-4">{icon}</span> : null}
          <span className="min-w-0 flex-1">
            <h3 className="m-0 break-words text-sm font-extrabold leading-tight">{title}</h3>
            {sub ? <small className="block break-words text-[11px] font-medium text-indigo-100">{sub}</small> : null}
          </span>
          {actions ? <span className="flex flex-wrap items-center gap-1.5 [&_button]:text-slate-900">{actions}</span> : null}
          <button type="button" onClick={onClose} aria-label={closeLabel ?? t(lang, "common.close", "Close")} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">{children}</div>
        {footer ? <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">{footer}</footer> : null}
      </div>
    </div>
  );
}

/** Classes for pages that keep their own modal markup: backdrop + panel. */
export const hrModalBackdrop = "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/55 p-2 backdrop-blur-[2px] sm:p-6";
export const hrModalPanel = "my-auto w-full rounded-2xl bg-white p-3.5 shadow-[0_30px_80px_-20px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10 sm:p-4";
export const hrModalHead = "flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800";
