"use client";

/**
 * Sales-side page chrome (wave 6): the same top-bar tools the Purchase Booking pages use, kept in the Sales area so
 * Sales pages can look the same as Purchase without editing shared Purchase components.
 *
 *  - <SalesFilterButton>   a "Filters" button on the thin top bar that opens the "Search & Filters" modal (same look as the
 *                          Daily Payment Entry filter). Presentation only — the page keeps its own filter state.
 *  - useSalesColumns()     which table columns are shown; default = all; remembered per browser in localStorage.
 *  - <SalesColumnsButton>  ⚙ "Columns" popover with one tick per table column.
 *
 * No data, formula, posting or API changes.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bookmark, Check, Columns3, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { demoGhostBtn } from "@/components/design/demo-kit-classes";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return { open, setOpen, ref };
}

const panelClass =
  "absolute end-0 top-full z-50 mt-1.5 w-[calc(100vw-1.5rem)] max-w-[300px] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100";
export const salesFieldClass =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export function SalesFilterField({ label, children, wide }: { label: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cn("block", wide && "sm:col-span-2")}>
      <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">{label}</span>
      {children}
    </label>
  );
}

export type SalesQuickStatus = { value: string; label: string; tone?: "blue" | "green" | "amber" | "sky" | "rose" | "slate" };
const toneOff: Record<string, string> = {
  blue: "border-blue-200 bg-blue-50 text-blue-700", green: "border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700", sky: "border-sky-200 bg-sky-50 text-sky-700",
  rose: "border-rose-200 bg-rose-50 text-rose-700", slate: "border-slate-200 bg-slate-50 text-slate-700",
};

/**
 * "Search & Filters" — the same modal as the Daily Payment Entry filter (payment-journal-v2-filter-modal): a 2-column
 * field grid (the page's own fields as children + Date Range), Quick Status chips, footer Save Filter · Reset · Apply Filters.
 * The page keeps its own filter state; Save Filter remembers `saveState` in localStorage and `onRestore` gets it back.
 */
export function SalesFilterButton({ dateFrom, dateTo, onDateFrom, onDateTo, onClear, children, activeCount = 0, testId = "sales-filter",
  quickStatus, storageKey, saveState, onRestore }: {
  dateFrom?: string; dateTo?: string;
  onDateFrom?: (v: string) => void; onDateTo?: (v: string) => void;
  onClear?: () => void;
  /** The page's own search fields (selects / inputs it already had), wrapped in <SalesFilterField>. */
  children?: ReactNode;
  activeCount?: number;
  testId?: string;
  quickStatus?: { options: SalesQuickStatus[]; value: string; onChange: (v: string) => void };
  storageKey?: string;
  saveState?: Record<string, string>;
  onRestore?: (v: Record<string, string>) => void;
}) {
  const lang = useActiveLanguage();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const hasDates = Boolean(onDateFrom && onDateTo);
  useEffect(() => {
    if (!storageKey || !onRestore) return;
    try {
      const raw = window.localStorage.getItem(`erp_filter:${storageKey}`);
      if (raw) { const v = JSON.parse(raw); if (v && typeof v === "object") onRestore(v); }
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const save = () => {
    if (storageKey && saveState) { try { window.localStorage.setItem(`erp_filter:${storageKey}`, JSON.stringify(saveState)); } catch { /* storage unavailable */ } }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1500);
  };
  const tr = (s: string) => translateHeader(lang, s);
  return (
    <div className="relative" data-testid={testId}>
      <button type="button" onClick={() => setOpen(true)} className={demoGhostBtn} aria-haspopup="dialog">
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
        <span>{tr("Filters")}</span>
        {activeCount > 0 ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-white px-1 text-[10px] font-black text-indigo-700">{activeCount}</span> : null}
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-3 text-slate-900 backdrop-blur-xs dark:text-slate-100" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" data-testid={`${testId}-modal`} onClick={(e) => e.stopPropagation()}
            className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200/90 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2563eb] dark:bg-blue-950"><SlidersHorizontal className="h-5 w-5" /></div>
                <div>
                  <h2 className="m-0 text-base font-extrabold text-slate-900 dark:text-white">{t(lang, "salesf.title", "Search & Filters")}</h2>
                  <p className="m-0 mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t(lang, "salesf.subtitle", "Set filters to view specific records")}</p>
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t(lang, "common.close", "Close")} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-4 py-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {children}
                {hasDates ? (
                  <SalesFilterField label={tr("Date Range")}>
                    <span className="grid grid-cols-2 gap-2">
                      <input type="date" aria-label={t(lang, "audit.filter_from_date", "From Date")} value={dateFrom || ""} onChange={(e) => onDateFrom!(e.target.value)} className={salesFieldClass} />
                      <input type="date" aria-label={t(lang, "audit.filter_to_date", "To Date")} value={dateTo || ""} onChange={(e) => onDateTo!(e.target.value)} className={salesFieldClass} />
                    </span>
                  </SalesFilterField>
                ) : null}
              </div>
              {quickStatus && quickStatus.options.length ? (
                <div className="pt-1">
                  <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300">{t(lang, "salesf.quick_status", "Quick Status")}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {quickStatus.options.map((qs) => {
                      const on = quickStatus.value === qs.value;
                      return (
                        <button key={qs.value || "_all"} type="button" onClick={() => quickStatus.onChange(qs.value)}
                          className={cn("rounded-xl border px-3.5 py-1.5 text-xs font-bold transition active:scale-95", on ? "border-[#2563eb] bg-[#2563eb] text-white" : toneOff[qs.tone || "slate"])}>
                          {qs.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button type="button" onClick={save} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800">
                {saved ? <Check className="h-4 w-4 text-emerald-600" /> : <Bookmark className="h-4 w-4 text-blue-600" />}
                <span>{saved ? t(lang, "salesf.saved", "Saved!") : t(lang, "salesf.save_filter", "Save Filter")}</span>
              </button>
              <div className="flex items-center gap-2">
                {onClear ? (
                  <button type="button" onClick={onClear} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800">
                    <RotateCcw className="h-3.5 w-3.5" /><span>{tr("Reset")}</span>
                  </button>
                ) : null}
                <button type="button" onClick={() => setOpen(false)} className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700">
                  <SlidersHorizontal className="h-3.5 w-3.5" /><span>{tr("Apply Filters")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type SalesColumn = { key: string; label: ReactNode };

/** Visible columns, default all, remembered in localStorage under `erp_cols:<storageKey>` (try/catch). */
export function useSalesColumns(storageKey: string, columns: SalesColumn[]) {
  const allKeys = useMemo(() => columns.map((c) => c.key), [columns]);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`erp_cols:${storageKey}`);
      if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) setHidden(v.filter((k) => typeof k === "string")); }
    } catch { /* storage unavailable */ }
  }, [storageKey]);
  const save = (next: string[]) => {
    setHidden(next);
    try { window.localStorage.setItem(`erp_cols:${storageKey}`, JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const show = (key: string) => !hidden.includes(key);
  const toggle = (key: string) => {
    if (show(key)) {
      // Keep at least one column on screen.
      if (allKeys.filter((k) => !hidden.includes(k)).length <= 1) return;
      save([...hidden, key]);
    } else save(hidden.filter((k) => k !== key));
  };
  const visibleCount = allKeys.filter(show).length;
  return { columns, show, toggle, reset: () => save([]), visibleCount };
}

export function SalesColumnsButton({ cols, testId = "sales-columns" }: { cols: ReturnType<typeof useSalesColumns>; testId?: string }) {
  const lang = useActiveLanguage();
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative" data-testid={testId}>
      <button type="button" onClick={() => setOpen((o) => !o)} className={demoGhostBtn} aria-expanded={open} aria-haspopup="dialog" title={t(lang, "common.columns", "Columns")}>
        <Columns3 className="h-3.5 w-3.5" aria-hidden />
        <span>{t(lang, "common.columns", "Columns")}</span>
      </button>
      {open ? (
        <div role="dialog" className={cn(panelClass, "max-w-[280px]")}>
          <div className="max-h-[60vh] space-y-0.5 overflow-y-auto">
            {cols.columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                <input type="checkbox" checked={cols.show(c.key)} onChange={() => cols.toggle(c.key)} className="h-3.5 w-3.5 accent-blue-600" />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
          <div className="mt-2 flex justify-end border-t border-slate-100 pt-2 dark:border-slate-800">
            <button type="button" onClick={cols.reset} className="h-7 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
              {t(lang, "common.reset", "Reset")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
