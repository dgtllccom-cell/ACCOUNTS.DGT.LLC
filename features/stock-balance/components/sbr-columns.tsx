"use client";

/**
 * ⚙ Columns chooser for the Goods movement & stock report tables (display only).
 * Every column of the table is listed; default = all shown; the choice is remembered per user and per table in localStorage
 * (wrapped in try/catch — a blocked storage simply falls back to "all shown"). Hiding a column never changes a figure.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Settings2 } from "lucide-react";

export type ColDef = { key: string; label: string };

const storageKey = (table: string, user?: string | null) => `erp_cols:sbr:${table}:${(user || "me").toLowerCase()}`;

/** hidden-column set for one table, remembered per user */
export function useHiddenColumns(table: string, user?: string | null) {
  const key = storageKey(table, user);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      const v = raw ? JSON.parse(raw) : [];
      setHidden(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
    } catch { setHidden([]); }
  }, [key]);
  const save = useCallback((next: string[]) => {
    setHidden(next);
    try { if (next.length) window.localStorage.setItem(key, JSON.stringify(next)); else window.localStorage.removeItem(key); } catch { /* storage blocked: keep in memory only */ }
  }, [key]);
  const toggle = useCallback((k: string) => save(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k]), [hidden, save]);
  const show = useCallback((k: string) => !hidden.includes(k), [hidden]);
  return { hidden, show, toggle, reset: () => save([]) };
}

/** the ⚙ Columns button + popover, drawn on a table's list bar */
export function ColumnsButton({ cols, show, toggle, reset, label, resetLabel, testId }: {
  cols: ColDef[]; show: (k: string) => boolean; toggle: (k: string) => void; reset: () => void; label: string; resetLabel: string; testId: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const hiddenCount = cols.filter((c) => !show(c.key)).length;
  return (
    <div ref={ref} className="relative">
      <button type="button" data-testid={testId} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-white/40 bg-white/[0.12] px-3 text-xs font-bold text-white hover:bg-white/25">
        <Settings2 className="h-3.5 w-3.5" aria-hidden />{label}
        {hiddenCount > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10.5px] font-extrabold text-slate-900"><bdi dir="ltr">{cols.length - hiddenCount}/{cols.length}</bdi></span>}
      </button>
      {open && (
        <div role="dialog" aria-label={label} data-testid={`${testId}-panel`}
          className="absolute end-0 top-full z-40 mt-1.5 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2 dark:border-slate-700">
            <span className="text-[12px] font-extrabold">{label}</span>
            <button type="button" data-testid={`${testId}-reset`} onClick={reset} className="text-[12px] font-bold text-blue-700 hover:underline dark:text-blue-300">{resetLabel}</button>
          </div>
          <ul className="max-h-[min(60vh,22rem)] overflow-y-auto py-1">
            {cols.map((c) => {
              const on = show(c.key);
              return (
                <li key={c.key}>
                  <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 px-3 text-[13px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(c.key)} data-testid={`${testId}-${c.key}`} />
                    <span aria-hidden className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"}`}>{on && <Check className="h-3 w-3" />}</span>
                    <span className="break-words">{c.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
