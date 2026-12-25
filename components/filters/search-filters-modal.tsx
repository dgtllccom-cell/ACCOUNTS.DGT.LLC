"use client";

/**
 * ONE shared "Search & Filters" modal for every register / board page (Purchase, Sales, Goods movement …).
 * Generalised from features/journal/components/payment-journal-v2-filter-modal.tsx (owner-approved look):
 *   header (icon · "Search & Filters" · "Set filters to view specific records")
 *   2-column field grid: Country · Status · Branch · Date Range · City · Search · page-specific fields
 *   "Quick Status" chips (the page's own statuses)
 *   footer: Save Filter · Reset · Apply Filters
 *
 * Role-wise (pass `level`): Super Admin sees Country + Branch + City; Country Admin sees Branch + City (country fixed);
 * Branch sees no country / branch / city selectors. A field shows only when the page passes its handler, so each page
 * keeps only the fields it really filters on. Display only: filters are controlled by the page (no API / formula change).
 */

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, Filter, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { demoGhostBtn } from "@/components/design/demo-kit-classes";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { scopeLevel } from "@/components/layout/top-bar-tools";

export type FilterLevel = "super" | "country" | "branch";
export type FilterOption = { label: string; value: string };
export type QuickStatusTone = "blue" | "emerald" | "amber" | "sky" | "rose" | "violet" | "slate";
export type QuickStatus = { value: string; label: string; tone?: QuickStatusTone; count?: number };

const TONE: Record<QuickStatusTone, [string, string]> = {
  blue: ["bg-blue-600 text-white shadow-sm", "bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"],
  emerald: ["bg-emerald-600 text-white shadow-sm", "bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800"],
  amber: ["bg-amber-600 text-white shadow-sm", "bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800"],
  sky: ["bg-sky-600 text-white shadow-sm", "bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-400 dark:border-sky-800"],
  rose: ["bg-rose-600 text-white shadow-sm", "bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800"],
  violet: ["bg-violet-600 text-white shadow-sm", "bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800"],
  slate: ["bg-blue-600 text-white shadow-sm", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
};

export const sfLabel = "mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300";
export const sfControl = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200";

/** A page-specific field in the 2-column grid (e.g. Supplier). `wide` spans both columns. */
export function SearchFilterField({ label, wide, children }: { label: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return <div className={wide ? "sm:col-span-2" : undefined}><label className={sfLabel}>{label}</label>{children}</div>;
}

export interface SearchFiltersModalProps {
  isOpen: boolean;
  onClose: () => void;
  level?: FilterLevel;
  country?: string; onCountryChange?: (v: string) => void; countryOptions?: FilterOption[];
  branch?: string; onBranchChange?: (v: string) => void; branchOptions?: FilterOption[];
  city?: string; onCityChange?: (v: string) => void; cityOptions?: FilterOption[];
  status?: string; onStatusChange?: (v: string) => void;
  /** The page's own statuses. The first one should be "All" (value ""). Used for the Status select AND Quick Status chips. */
  statuses?: QuickStatus[];
  dateRange?: { from?: string | null; to?: string | null };
  onDateRangeChange?: (from: string, to: string) => void;
  searchQuery?: string; onSearchQueryChange?: (v: string) => void; searchPlaceholder?: string;
  /** Page-specific fields (use <SearchFilterField>). */
  children?: React.ReactNode;
  onReset: () => void;
  onApply?: () => void;
  /** localStorage key for "Save Filter"; the button is hidden without it. */
  saveKey?: string;
  /** What "Save Filter" stores. */
  preset?: Record<string, unknown>;
  onSaveFilter?: () => void;
  /** Override header text (defaults: "Search & Filters" / "Set filters to view specific records"). */
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
}

export function SearchFiltersModal(p: SearchFiltersModalProps) {
  const lang = useActiveLanguage();
  const [saved, setSaved] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!p.isOpen) return null;
  const level = p.level ?? "super";
  const showCountry = level === "super" && Boolean(p.onCountryChange);
  const showBranch = level !== "branch" && Boolean(p.onBranchChange);
  const showCity = level !== "branch" && Boolean(p.onCityChange);
  const statuses = p.statuses ?? [];
  const save = () => {
    if (!p.saveKey) return;
    try {
      window.localStorage.setItem(p.saveKey, JSON.stringify(p.preset ?? {}));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      p.onSaveFilter?.();
    } catch { /* ignore */ }
  };
  const node = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs" onClick={p.onClose} data-testid="search-filters-modal">
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200/90 bg-white p-5 text-slate-900 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2563eb] dark:bg-blue-950"><SlidersHorizontal className="h-5 w-5" /></div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{p.title ?? t(lang, "tblt.sf_title", "Search & Filters")}</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{p.subtitle ?? t(lang, "tblt.sf_sub", "Set filters to view specific records")}</p>
            </div>
          </div>
          <button type="button" onClick={p.onClose} aria-label={t(lang, "tblt.close", "Close")} className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>

        <div className="space-y-4 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {showCountry ? (
              <SearchFilterField label={t(lang, "tblt.country", "Country")}>
                <select value={p.country ?? ""} onChange={(e) => p.onCountryChange?.(e.target.value)} className={sfControl} data-testid="sf-country">
                  <option value="">{t(lang, "tblt.all_countries", "All Countries")}</option>
                  {(p.countryOptions ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </SearchFilterField>
            ) : null}
            {p.onStatusChange && statuses.length ? (
              <SearchFilterField label={t(lang, "tblt.status", "Status")}>
                <select value={p.status ?? ""} onChange={(e) => p.onStatusChange?.(e.target.value)} className={sfControl} data-testid="sf-status">
                  {statuses.map((s) => <option key={s.value || "_all"} value={s.value}>{s.label}{s.count != null ? ` (${s.count})` : ""}</option>)}
                </select>
              </SearchFilterField>
            ) : null}
            {showBranch ? (
              <SearchFilterField label={t(lang, "tblt.branch", "Branch")}>
                <select value={p.branch ?? ""} onChange={(e) => p.onBranchChange?.(e.target.value)} className={sfControl} data-testid="sf-branch">
                  <option value="">{t(lang, "tblt.all_branches", "All Branches")}</option>
                  {(p.branchOptions ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </SearchFilterField>
            ) : null}
            {p.onDateRangeChange ? (
              <SearchFilterField label={t(lang, "tblt.date_range", "Date Range")}>
                <ErpDatePicker mode="range" lang={lang} size="sm" value={{ from: p.dateRange?.from || null, to: p.dateRange?.to || null }}
                  onApply={(v) => p.onDateRangeChange?.(v.from ?? "", v.to ?? "")} />
              </SearchFilterField>
            ) : null}
            {showCity ? (
              <SearchFilterField label={t(lang, "tblt.city", "City")}>
                <select value={p.city ?? ""} onChange={(e) => p.onCityChange?.(e.target.value)} className={sfControl} data-testid="sf-city">
                  <option value="">{t(lang, "tblt.all_cities", "All Cities")}</option>
                  {(p.cityOptions ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </SearchFilterField>
            ) : null}
            {p.onSearchQueryChange ? (
              <SearchFilterField label={t(lang, "tblt.search", "Search")}>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input type="text" value={p.searchQuery ?? ""} onChange={(e) => p.onSearchQueryChange?.(e.target.value)} placeholder={p.searchPlaceholder}
                    className={cn(sfControl, "ps-9 placeholder:text-slate-400")} data-testid="sf-search" />
                </div>
              </SearchFilterField>
            ) : null}
            {p.children}
          </div>

          {p.onStatusChange && statuses.length ? (
            <div className="pt-1">
              <label className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300">{t(lang, "tblt.quick_status", "Quick Status")}</label>
              <div className="flex flex-wrap items-center gap-2">
                {statuses.map((s, i) => {
                  const on = (p.status ?? "") === s.value;
                  const [a, b] = TONE[s.tone ?? (i === 0 ? "slate" : "blue")];
                  return (
                    <button key={s.value || "_all"} type="button" onClick={() => p.onStatusChange?.(s.value)} aria-pressed={on} data-testid={`sf-quick-${s.value || "all"}`}
                      className={cn("cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition active:scale-95", on ? a : b)}>
                      {s.label}{s.count != null ? <span className="ms-1 opacity-75">{s.count}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          {p.saveKey ? (
            <button type="button" onClick={save} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800">
              {saved ? <Check className="h-4 w-4 text-emerald-600" /> : <Bookmark className="h-4 w-4 text-blue-600" />}
              <span>{saved ? t(lang, "tblt.saved", "Saved!") : t(lang, "tblt.save_filter", "Save Filter")}</span>
            </button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <button type="button" onClick={p.onReset} data-testid="sf-reset" className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800">
              <RotateCcw className="h-3.5 w-3.5" /><span>{t(lang, "tblt.reset", "Reset")}</span>
            </button>
            <button type="button" onClick={() => { p.onApply?.(); p.onClose(); }} data-testid="sf-apply" className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]">
              <SlidersHorizontal className="h-3.5 w-3.5" /><span>{t(lang, "tblt.apply_filters", "Apply Filters")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return mounted && typeof document !== "undefined" ? createPortal(node, document.body) : node;
}

/** Read a preset saved with "Save Filter" (null when none / unreadable). */
export function readSavedFilter<T = Record<string, unknown>>(saveKey: string): T | null {
  try { const raw = window.localStorage.getItem(saveKey); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}

/** Top-bar "Filters" button with an active-count badge that opens the shared modal. */
export function SearchFiltersButton({ activeCount = 0, onOpen, className, testId = "sf-open" }: { activeCount?: number; onOpen: () => void; className?: string; testId?: string }) {
  const lang = useActiveLanguage();
  return (
    <button type="button" onClick={onOpen} data-testid={testId} className={className ?? demoGhostBtn}>
      <Filter className="h-3.5 w-3.5" aria-hidden />{t(lang, "tblt.filters", "Filters")}
      {activeCount > 0 ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-slate-900">{activeCount}</span> : null}
    </button>
  );
}

/**
 * Convenience: button + modal in one (state of the open flag kept here). Pass every SearchFiltersModal prop except
 * isOpen / onClose.
 */
export function SearchFilters({ activeCount, buttonClassName, testId, ...modal }: Omit<SearchFiltersModalProps, "isOpen" | "onClose"> & { activeCount?: number; buttonClassName?: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SearchFiltersButton activeCount={activeCount} onOpen={() => setOpen(true)} className={buttonClassName} testId={testId} />
      <SearchFiltersModal {...modal} isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Unique, sorted select options from the rows already loaded (e.g. country / branch / city names). */
export function optionsOf<T>(rows: T[], get: (r: T) => string | null | undefined): FilterOption[] {
  const set = new Set<string>();
  for (const r of rows) { const v = (get(r) ?? "").trim(); if (v) set.add(v); }
  return [...set].sort((a, b) => a.localeCompare(b)).map((v) => ({ label: v, value: v }));
}

/** Rows whose date (yyyy-mm-dd…) falls inside [from, to]; empty bounds are open. Display filter only. */
export function inDateRange(date: string | null | undefined, from?: string | null, to?: string | null) {
  if (!from && !to) return true;
  const d = String(date ?? "").slice(0, 10);
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

/** The signed-in user's filter level (Super Admin → "super", Country Admin → "country", otherwise "branch"). */
export function useFilterLevel(): FilterLevel {
  const lv = scopeLevel(useErpScope());
  return lv === "super_admin" ? "super" : lv;
}
