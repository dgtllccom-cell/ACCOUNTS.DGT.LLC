"use client";

/**
 * Shared table tools for the register / board pages (Purchase AND Sales use the same ones — keep them generic):
 *
 *   (the filter modal is components/filters/search-filters-modal.tsx)
 *   <ColumnsButton> + useColumnPrefs()  ⚙ Columns chooser: tick which columns show; remembered per user in localStorage
 *   <GoodsLine>  quantity · gross · net (+ goods name) on ONE line, e.g. "2,700 PP BAGS · G 135,675 · N 135,000 kg"
 *
 * Display only — never changes data, formulas or API calls. All text goes through lib/i18n/ui.ts (tt.* keys).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Columns3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { demoGhostBtn } from "./demo-kit-classes";

/* ------------------------------------------------------------------ popover */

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

const panelCls = "absolute end-0 top-full z-50 mt-1.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.35)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

export { inDateRange } from "@/components/filters/search-filters-modal";

/* ------------------------------------------------------------------ columns */

export type ColumnDef = { key: string; label: React.ReactNode; /** cannot be hidden (e.g. Actions) */ locked?: boolean };

/** Which columns are shown. Default = all; remembered per user/page in localStorage (errors ignored). */
export function useColumnPrefs(storageKey: string, columns: ColumnDef[]) {
  const all = useMemo(() => columns.map((c) => c.key), [columns]);
  const [hidden, setHidden] = useState<string[]>([]);
  const fullKey = `erp_cols:${storageKey}`;
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(fullKey);
      const v = raw ? JSON.parse(raw) : [];
      if (Array.isArray(v)) setHidden(v.filter((k) => typeof k === "string"));
    } catch { /* ignore */ }
  }, [fullKey]);
  const save = useCallback((next: string[]) => {
    setHidden(next);
    try { window.localStorage.setItem(fullKey, JSON.stringify(next)); } catch { /* ignore */ }
  }, [fullKey]);
  const locked = useMemo(() => new Set(columns.filter((c) => c.locked).map((c) => c.key)), [columns]);
  const isOn = useCallback((key: string) => locked.has(key) || !hidden.includes(key), [hidden, locked]);
  const toggle = useCallback((key: string) => { if (!locked.has(key)) save(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]); }, [hidden, locked, save]);
  const showAll = useCallback(() => save([]), [save]);
  const shownCount = all.filter(isOn).length;
  return { columns, isOn, toggle, showAll, shownCount, total: all.length };
}

export function ColumnsButton({ prefs, testId = "tt-columns", buttonClassName }: {
  prefs: ReturnType<typeof useColumnPrefs>; testId?: string; buttonClassName?: string;
}) {
  const lang = useActiveLanguage();
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative" data-testid={testId}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" data-testid={`${testId}-btn`}
        className={buttonClassName ?? demoGhostBtn}>
        <Columns3 className="h-3.5 w-3.5" aria-hidden />{t(lang, "tblt.columns", "Columns")}
        {prefs.shownCount < prefs.total ? <span className="text-[10px] font-black opacity-80" dir="ltr">{prefs.shownCount}/{prefs.total}</span> : null}
      </button>
      {open ? (
        <div role="dialog" className={cn(panelCls, "w-[min(280px,calc(100vw-1.5rem))]")} data-testid={`${testId}-panel`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <b className="flex items-center gap-1.5 text-[13px] font-extrabold"><Columns3 className="h-3.5 w-3.5 text-blue-600" aria-hidden />{t(lang, "tblt.columns", "Columns")}</b>
            <button type="button" onClick={prefs.showAll} className="rounded-lg px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800" data-testid={`${testId}-all`}>{t(lang, "tblt.show_all", "Show all")}</button>
          </div>
          <div className="max-h-[60vh] space-y-0.5 overflow-y-auto">
            {prefs.columns.map((c) => (
              <label key={c.key} className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800", c.locked ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
                <input type="checkbox" checked={prefs.isOn(c.key)} disabled={c.locked} onChange={() => prefs.toggle(c.key)} className="h-4 w-4 rounded accent-blue-600" data-testid={`${testId}-${c.key}`} />
                <span className="break-words">{c.label}</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ goods line */

const nf = (n: number, lang: string) => new Intl.NumberFormat(lang === "en" ? "en-US" : lang, { maximumFractionDigits: 2 }).format(Number(n) || 0);

/** "2,700 PP BAGS · G 135,675 · N 135,000 kg" on one line (never wraps; tables scroll sideways on small screens). */
export function GoodsLine({ qty, unit, gross, net, name, weightUnit = "kg", className, tone = "slate" }: {
  qty?: number | null; unit?: string | null; gross?: number | null; net?: number | null; name?: React.ReactNode;
  weightUnit?: string; className?: string; tone?: "slate" | "emerald" | "rose" | "amber" | "blue";
}) {
  const lang = useActiveLanguage();
  const toneCls = { slate: "text-slate-900 dark:text-slate-100", emerald: "text-emerald-700", rose: "text-rose-600", amber: "text-amber-700", blue: "text-blue-700" }[tone];
  const parts: React.ReactNode[] = [];
  if (name) parts.push(<span key="n" className="font-bold">{name}</span>);
  if (qty != null) parts.push(<span key="q" className={cn("font-mono font-extrabold tabular-nums", toneCls)} dir="ltr">{nf(qty, lang)}{unit ? ` ${unit}` : ""}</span>);
  if (gross != null) parts.push(<span key="g" className="whitespace-nowrap text-slate-600 dark:text-slate-300"><span className="text-[11px] font-bold text-slate-400">{t(lang, "tblt.gross_short", "G")}</span> <span className="font-mono tabular-nums" dir="ltr">{nf(gross, lang)}</span></span>);
  if (net != null) parts.push(<span key="w" className="whitespace-nowrap text-slate-600 dark:text-slate-300"><span className="text-[11px] font-bold text-slate-400">{t(lang, "tblt.net_short", "N")}</span> <span className="font-mono tabular-nums" dir="ltr">{nf(net, lang)} {weightUnit}</span></span>);
  return (
    <span className={cn("inline-flex items-baseline gap-x-1.5 whitespace-nowrap text-[12.5px] leading-5", className)}>
      {parts.map((p, i) => <React.Fragment key={i}>{i > 0 ? <span className="text-slate-300" aria-hidden>·</span> : null}{p}</React.Fragment>)}
    </span>
  );
}
