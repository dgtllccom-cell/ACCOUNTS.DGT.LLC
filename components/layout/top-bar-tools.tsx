"use client";

import React from "react";

/**
 * Owner-approved demo design (Dec 2026, "batch 2"): every register page has ONE thin top bar —
 * Back → small title → one role + country/branch dropdown → the page's own search, dropdowns and buttons → ⋮ Actions → ✕.
 *
 *  - <TopBarTools>      portals the page's title and controls into the global ERP bar (components/layout/erp-page-actions.tsx).
 *  - <ScopeFilter>      the ONE combined dropdown: the logged-in role + the country (Super Admin) or branch (Country Admin) to show.
 *                       Branch users see their branch only, no choices. It only narrows rows the page already loaded — the
 *                       server still enforces scope; nothing here widens access.
 *  - useScopeFilter()   builds those choices from the page's own rows and returns the narrowed rows.
 *  - roleBreakdown()    the 3rd card: Country-wise (Super Admin) / Branch-wise (Country Admin) / User-wise (Branch).
 *  - <RowMoreMenu>      a small ⋮ menu for secondary row actions (View / Print stay visible).
 *
 * Presentation only: no data, formula or posting changes.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, MoreVertical, X } from "lucide-react";
import { useTopBarSlots } from "@/components/layout/use-top-bar-slots";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { useErpPageMenuState } from "@/components/layout/erp-page-menu";
import { useErpScope, type ErpScope } from "@/lib/hooks/use-erp-scope";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

export function TopBarTools({ title, children }: { title?: ReactNode; children?: ReactNode }) {
  const slots = useTopBarSlots();
  const lang = useActiveLanguage();
  const nav = useErpPageNav();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const titleNode = title ? <span className="truncate text-xs font-black tracking-tight text-slate-900 dark:text-slate-100 sm:text-sm">{title}</span> : null;
  if (!slots.actions) {
    // Pages that draw their own chrome (the global bar steps aside there): the same one thin bar, with its own Back and ✕.
    return (
      <section data-page-chrome data-testid="tb-bar" className="no-print mb-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
        <button type="button" onClick={nav.back} title={t(lang, "pa.back", "Back")} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <ArrowLeft className="h-3 w-3 rtl:rotate-180" aria-hidden />
          {t(lang, "pa.back", "Back")}
        </button>
        {titleNode ? <h1 className="m-0 min-w-0">{titleNode}</h1> : null}
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          {children}
          <FallbackActionsMenu />
          <button type="button" onClick={nav.close} title={t(lang, "pa.close", "Close")} aria-label={t(lang, "pa.close_current_page", "Close current page")} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400">
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </section>
    );
  }
  return (
    <>
      {titleNode && slots.title ? createPortal(titleNode, slots.title) : null}
      {children ? createPortal(<div className="flex flex-wrap items-center gap-1.5">{children}</div>, slots.actions) : null}
    </>
  );
}

/** The page's own ⋮ items (useErpPageMenu) when the global bar is not on screen. */
function FallbackActionsMenu() {
  const lang = useActiveLanguage();
  const { items } = useErpPageMenuState();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const list = items.filter((it) => !it.hidden);
  if (!list.length) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} data-testid="tb-actions" className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
        <MoreVertical className="h-3.5 w-3.5 text-slate-500" aria-hidden />
        {t(lang, "pa.actions", "Actions")}
      </button>
      {open ? (
        <div role="menu" className="absolute end-0 top-full z-50 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          {list.map((it) => (
            <button key={it.key} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onSelect(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800">
              {it.icon}{it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Search box sized for the thin bar. */
export function TopBarSearch({ value, onChange, placeholder, testId }: { value: string; onChange: (v: string) => void; placeholder: string; testId?: string }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      data-testid={testId}
      className="h-7 w-56 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11.5px] font-medium text-slate-800 outline-none focus:border-blue-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
    />
  );
}

/** Select sized for the thin bar (status / type filters that used to be rows of small buttons). */
export function TopBarSelect({ value, onChange, options, label, testId }: { value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; label: string; testId?: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      title={label}
      data-testid={testId}
      className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-bold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
    >
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

type ScopeLevel = "super_admin" | "country" | "branch";

export function scopeLevel(scope: ErpScope): ScopeLevel {
  if (scope.isSuperAdmin || scope.mode === "super_admin") return "super_admin";
  if (scope.mode === "country") return "country";
  return "branch";
}

export function roleLabel(lang: string, scope: ErpScope) {
  const lv = scopeLevel(scope);
  return lv === "super_admin" ? t(lang, "tb.role_super_admin", "Super Admin") : lv === "country" ? t(lang, "tb.role_country_admin", "Country Admin") : t(lang, "tb.role_branch_admin", "Branch Admin");
}

export type ScopeChoice = { key: string; label: string };

/**
 * Choices + narrowed rows. `getCountry` / `getBranch` read the page's own row fields (names as shown in the table).
 * Super Admin chooses a country, Country Admin a branch, Branch users have nothing to choose.
 */
export function useScopeFilter<T>(rows: T[], getCountry: (r: T) => string | null | undefined, getBranch: (r: T) => string | null | undefined) {
  const scope = useErpScope();
  const lv = scopeLevel(scope);
  const [value, setValue] = useState("");
  const choices = useMemo<ScopeChoice[]>(() => {
    if (lv === "branch") return [];
    const pick = lv === "super_admin" ? getCountry : getBranch;
    const set = new Set<string>();
    for (const r of rows) { const v = (pick(r) || "").trim(); if (v) set.add(v); }
    return Array.from(set).sort().map((v) => ({ key: v, label: v }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, lv]);
  const filtered = useMemo(() => {
    if (!value || lv === "branch") return rows;
    const pick = lv === "super_admin" ? getCountry : getBranch;
    return rows.filter((r) => (pick(r) || "").trim() === value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, value, lv]);
  return { scope, level: lv, value, setValue, choices, filtered };
}

export type ViewAsOption = { key: string; label: string; enabled: boolean };

export function ScopeFilter({ scope, choices, value, onChange, viewAs, roleText }: {
  scope: ErpScope;
  choices: ScopeChoice[];
  value: string;
  onChange: (v: string) => void;
  /** Pages that already let a Super Admin look as a Country / Branch Admin put those choices in the same dropdown. */
  viewAs?: { options: ViewAsOption[]; value: string; onChange: (v: string) => void };
  /** Overrides the role shown on the button (e.g. the role being viewed as). */
  roleText?: string;
}) {
  const lang = useActiveLanguage();
  const lv = scopeLevel(scope);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const allLabel = lv === "super_admin"
    ? t(lang, "tb.scope_all_countries", "All Countries (Global)")
    : lv === "country"
      ? `${t(lang, "tb.scope_all_branches", "All branches")}${scope.countryName ? ` — ${scope.countryName}` : ""}`
      : scope.branchDisplayName || scope.cityBranchName || "—";
  const current = value ? value : allLabel;
  const dot = lv === "super_admin" ? "bg-indigo-600" : lv === "country" ? "bg-emerald-600" : "bg-amber-500";
  if (scope.loading) return <span className="inline-block h-7 w-44 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" aria-hidden />;
  const canChoose = lv !== "branch" || Boolean(viewAs && viewAs.options.some((o) => o.enabled && o.key !== viewAs.value));
  return (
    <div ref={ref} className="relative" data-testid="tb-scope">
      <button
        type="button"
        onClick={() => canChoose && setOpen((o) => !o)}
        className={cn("inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200", !canChoose && "cursor-default")}
        aria-haspopup={canChoose ? "menu" : undefined}
        aria-expanded={canChoose ? open : undefined}
      >
        <i className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />
        <span className="whitespace-nowrap">{roleText || roleLabel(lang, scope)} · {current}</span>
        {canChoose ? <ChevronDown className="h-3 w-3 text-slate-400" aria-hidden /> : null}
      </button>
      {open && canChoose ? (
        <div role="menu" className="absolute start-0 top-full z-50 mt-1 min-w-[230px] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          {viewAs ? (
            <>
              <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">{t(lang, "tb.view_as", "View as")}</p>
              {viewAs.options.map((o) => (
                <button key={o.key} type="button" role="menuitemradio" aria-checked={viewAs.value === o.key} disabled={!o.enabled}
                  onClick={() => { viewAs.onChange(o.key); setOpen(false); }}
                  className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800", viewAs.value === o.key ? "text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200")}>
                  {o.label}
                </button>
              ))}
            </>
          ) : null}
          {lv !== "branch" ? <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
            {lv === "super_admin" ? t(lang, "tb.scope_country", "Country") : t(lang, "tb.scope_branch", "Branch")}
          </p> : null}
          {lv !== "branch" ? <>
          {[{ key: "", label: allLabel }, ...choices].map((c) => (
            <button
              key={c.key || "_all"}
              type="button"
              role="menuitemradio"
              aria-checked={value === c.key}
              onClick={() => { onChange(c.key); setOpen(false); }}
              className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800", value === c.key ? "text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200")}
            >
              {c.label}
            </button>
          ))}
          </> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Rows for the role card: counts per country (Super Admin), branch (Country Admin) or user (Branch). */
export function roleBreakdown<T>(lang: string, scope: ErpScope, rows: T[], get: { country: (r: T) => string | null | undefined; branch: (r: T) => string | null | undefined; user: (r: T) => string | null | undefined }) {
  const lv = scopeLevel(scope);
  const pick = lv === "super_admin" ? get.country : lv === "country" ? get.branch : get.user;
  const m = new Map<string, number>();
  for (const r of rows) { const k = (pick(r) || "").trim() || "—"; m.set(k, (m.get(k) || 0) + 1); }
  const title = lv === "super_admin" ? t(lang, "tb.country_wise", "Country-wise") : lv === "country" ? t(lang, "tb.branch_wise", "Branch-wise") : t(lang, "tb.user_wise", "User-wise");
  const sub = `${roleLabel(lang, scope)} · ${lv === "super_admin" ? t(lang, "tb.scope_all_countries", "All Countries (Global)") : scope.branchDisplayName || scope.countryName || ""}`;
  return { title, sub, rows: Array.from(m.entries()).sort((a, b) => b[1] - a[1]) };
}

/** Secondary row actions behind a small ⋮ (fixed position, so a scrolling table never clips it). */
export function RowMoreMenu({ children, label }: { children: ReactNode; label?: string }) {
  const lang = useActiveLanguage();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!pos) return;
    const off = (e: MouseEvent) => {
      if (menu.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      setPos(null);
    };
    const close = () => setPos(null);
    document.addEventListener("mousedown", off);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("mousedown", off); window.removeEventListener("scroll", close, true); };
  }, [pos]);
  return (
    <>
      <button
        ref={btn}
        type="button"
        title={label || t(lang, "tb.more_actions", "More actions")}
        aria-label={label || t(lang, "tb.more_actions", "More actions")}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        onClick={(e) => {
          e.stopPropagation();
          if (pos) { setPos(null); return; }
          const r = e.currentTarget.getBoundingClientRect();
          const rtl = document.documentElement.dir === "rtl";
          setPos({ top: r.bottom + 4, left: rtl ? r.left : Math.max(8, r.right - 160) });
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        <MoreVertical className="h-3.5 w-3.5" aria-hidden />
      </button>
      {pos && typeof document !== "undefined"
        ? createPortal(
            <div ref={menu} role="menu" style={{ position: "fixed", top: pos.top, left: pos.left }} onClick={() => setPos(null)}
              className="z-[80] min-w-[160px] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-slate-900 [&>button]:flex [&>button]:w-full [&>button]:items-center [&>button]:gap-2 [&>button]:rounded-lg [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-start [&>button]:text-xs [&>button]:font-bold [&>button:hover]:bg-slate-50 dark:[&>button:hover]:bg-slate-800">
              {children}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
