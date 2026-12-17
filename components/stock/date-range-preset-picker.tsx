"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";

export function defaultAugToToday(): { from: string; to: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const augFirst = `${now.getUTCMonth() + 1 < 8 ? y - 1 : y}-08-01`;
  const today = now.toISOString().slice(0, 10);
  return { from: augFirst, to: today };
}

function formatDisplayDate(iso: string, lang: string = "en"): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "—";
  const [y, m, d] = iso.split("-");
  const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
  const monthName = months[Number(m) - 1] || m;
  return `${d} ${monthName} ${y}`;
}

function isoOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function DateRangePresetPicker({
  dateFrom,
  dateTo,
  onChange,
  tr: trProp,
  lang,
  inlinePanel = false,
}: {
  dateFrom: string;
  dateTo: string;
  onChange: (from: string, to: string) => void;
  tr?: (key: string, fallback: string) => string;
  lang?: string;
  inlinePanel?: boolean;
}) {
  const s = useErpScreen("war", lang);
  const tr = (key: string, fallback: string) => (trProp ? s.t(key, fallback) || trProp(key, fallback) : s.t(key, fallback));
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(dateFrom);
  const [draftTo, setDraftTo] = useState(dateTo);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftFrom(dateFrom);
    setDraftTo(dateTo);
  }, [dateFrom, dateTo]);

  useEffect(() => {
    if (!open || inlinePanel) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, inlinePanel]);

  const applyPreset = (key: string) => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth();
    let from = dateFrom;
    let to = today;

    if (key === "today") {
      from = today;
      to = today;
    } else if (key === "yesterday") {
      const yest = isoOffset(-1);
      from = yest;
      to = yest;
    } else if (key === "last_7") {
      from = isoOffset(-6);
    } else if (key === "this_month") {
      from = `${y}-${String(m + 1).padStart(2, "0")}-01`;
    } else if (key === "last_month") {
      const pm = m === 0 ? 11 : m - 1;
      const py = m === 0 ? y - 1 : y;
      const lastDay = new Date(Date.UTC(py, pm + 1, 0)).getUTCDate();
      from = `${py}-${String(pm + 1).padStart(2, "0")}-01`;
      to = `${py}-${String(pm + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    } else if (key === "last_3_months") {
      const d3 = new Date(Date.UTC(y, m - 2, 1));
      from = d3.toISOString().slice(0, 10);
    } else if (key === "aug_to_today") {
      const def = defaultAugToToday();
      from = def.from;
      to = def.to;
    } else if (key === "this_year") {
      from = `${y}-01-01`;
    }
    setDraftFrom(from);
    setDraftTo(to);
    onChange(from, to);
    setOpen(false);
  };

  const presets = [
    { key: "today", label: tr("dr_today", "Today") },
    { key: "yesterday", label: tr("dr_yesterday", "Yesterday") },
    { key: "last_7", label: tr("dr_last_7", "Last 7 days") },
    { key: "this_month", label: tr("dr_this_month", "This month") },
    { key: "last_month", label: tr("dr_last_month", "Last month") },
    { key: "last_3_months", label: tr("dr_last_3m", "Last 3 months") },
    { key: "aug_to_today", label: tr("dr_aug_today", "1 Aug to today") },
    { key: "this_year", label: tr("dr_this_year", "This year") },
  ];

  const panel = (
    <div className="space-y-2.5">
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
        {tr("dr_one_choice", "DATE RANGE (one choice)")}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => applyPreset(p.key)}
            className="min-h-[36px] sm:min-h-[28px] rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <input
          type="date"
          dir="ltr"
          aria-label={tr("f_date_from", "Date From")}
          value={draftFrom}
          onChange={(e) => setDraftFrom(e.target.value)}
          className="min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
        />
        <span className="text-xs font-bold text-slate-400">→</span>
        <input
          type="date"
          dir="ltr"
          aria-label={tr("f_date_to", "Date To")}
          value={draftTo}
          onChange={(e) => setDraftTo(e.target.value)}
          className="min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
        />
        <button
          type="button"
          onClick={() => {
            onChange(draftFrom, draftTo);
            setOpen(false);
          }}
          className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-blue-700 px-3.5 text-xs font-black text-white hover:bg-blue-800"
        >
          {tr("btn_apply", "Apply")}
        </button>
      </div>
    </div>
  );

  if (inlinePanel) return panel;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        data-testid="date-range-trigger"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        <Calendar className="h-3.5 w-3.5 text-rose-600" aria-hidden />
        <span dir="ltr" className="font-mono">
          {formatDisplayDate(dateFrom, s.lang)} → {formatDisplayDate(dateTo, s.lang)}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden />
      </button>

      {open && (
        <div
          data-testid="date-range-popover"
          className="fixed inset-x-3 top-20 z-50 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-1.5 sm:w-[370px] dark:border-slate-700 dark:bg-slate-900"
        >
          {panel}
        </div>
      )}
    </div>
  );
}
