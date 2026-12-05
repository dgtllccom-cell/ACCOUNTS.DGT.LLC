"use client";

/**
 * Roznamcha date navigation (owner brief, 05 Dec 2026): click the date to open a calendar, Previous / Next day, Today, and a
 * From – To range. ONE small control reused by the Cash, Bank and General Roznamcha views; it only picks dates — the records,
 * totals and role scope (Super Admin / Country / Branch) still come from the server for the selected dates.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { addDays, todayIso } from "@/lib/datetime/erp-date";
import { rtlLanguages } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

type Lang = Parameters<typeof t>[0];
const btn = "inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";

/** Previous day · Next day · Today. Moves the selection to ONE day (from = to = that day). */
export function RoznamchaDayStep({ lang, day, onDay, className }: { lang: string; day: string; onDay: (iso: string) => void; className?: string }) {
  const rtl = rtlLanguages.includes(lang as any);
  const base = day || todayIso();
  const l = lang as Lang;
  const Prev = rtl ? ChevronRight : ChevronLeft;
  const Next = rtl ? ChevronLeft : ChevronRight;
  return (
    <span className={cn("inline-flex items-center gap-1", className)} data-testid="roz-day-step">
      <button type="button" className={btn} onClick={() => onDay(addDays(base, -1))} title={t(l, "rozdate.prev_day" as any, "Previous day")} aria-label={t(l, "rozdate.prev_day" as any, "Previous day")} data-testid="roz-prev-day"><Prev className="h-3.5 w-3.5" /></button>
      <button type="button" className={btn} onClick={() => onDay(addDays(base, 1))} title={t(l, "rozdate.next_day" as any, "Next day")} aria-label={t(l, "rozdate.next_day" as any, "Next day")} data-testid="roz-next-day"><Next className="h-3.5 w-3.5" /></button>
      <button type="button" className={btn} onClick={() => onDay(todayIso())} data-testid="roz-today">{t(l, "roz.today" as any, "Today")}</button>
    </span>
  );
}

/** Full control for the Cash register: Day (calendar + prev/next/today) or From–To range. */
export function RoznamchaDateNav({
  lang, mode, day, from, to, onDay, onRange, onMode,
}: {
  lang: string; mode: "day" | "range" | "all"; day: string; from: string; to: string;
  onDay: (iso: string) => void; onRange: (from: string, to: string) => void; onMode: (m: "day" | "range") => void;
}) {
  const l = lang as Lang;
  const isRange = mode === "range";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="roz-date-nav">
      {isRange ? (
        <ErpDatePicker mode="range" size="sm" lang={lang} value={{ from: from || null, to: to || null }} onApply={(v) => onRange(v.from ?? "", v.to ?? "")} applyLabel="update" />
      ) : (
        <>
          <RoznamchaDayStep lang={lang} day={day} onDay={onDay} className="order-first" />
          <ErpDatePicker mode="single" size="sm" lang={lang} clearable={false} value={{ from: day || null }} onApply={(v) => v.from && onDay(v.from)} />
        </>
      )}
      <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-[11px] font-bold dark:border-slate-700" role="group">
        <button type="button" onClick={() => onMode("day")} aria-pressed={!isRange} className={cn("px-2 py-1.5", !isRange ? "bg-blue-600 text-white" : "bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300")} data-testid="roz-mode-day">{t(l, "rozdate.day_mode" as any, "Day")}</button>
        <button type="button" onClick={() => onMode("range")} aria-pressed={isRange} className={cn("px-2 py-1.5", isRange ? "bg-blue-600 text-white" : "bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300")} data-testid="roz-mode-range">{t(l, "rozdate.range_mode" as any, "From – To")}</button>
      </span>
    </span>
  );
}
