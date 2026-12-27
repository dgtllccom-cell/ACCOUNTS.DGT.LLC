"use client";

/**
 * DGT demo design kit — the ONE look for every ERP page (owner-approved 25 Dec 2026, same as the register pages:
 * Purchase Booking / Local Purchase / Sales Booking / Local Sales).
 *
 *   <DemoTopBar>     thin indigo→blue bar: icon · title · role/scope chips · search · actions (one line)
 *   <DemoCards>      white box holding the 3 page cards in one row
 *   <DemoCard>       card with a coloured top line, coloured icon tile, title + sub, then content
 *   <DemoBigFigure>  big figure line (currency · amount · badge) for a card
 *   <DemoBar>        two-colour bar (e.g. paid / balance)
 *   <DemoTileRow> + <DemoTile>  flush figure tiles: small label with a dot, big number, small note
 *   <DemoRows>       label · value rows for a card (one level, thin dividers)
 *   <DemoListBar>    gradient bar right above a table: title · scope · count · chips/actions
 *   <DemoChip>       chip on a DemoListBar
 *   demoGhostBtn / demoNewBtn / demoWhiteBtn   button classes for actions on the top bar
 *
 * Rules (owner): never change labels, fields, data or formulas when moving a page onto this kit; one level only
 * (no boxes inside cards); no "…" truncation; RTL works through logical classes (ms-/me-/ps-/pe-/text-start).
 * Display only.
 */

import React, { useEffect, useLayoutEffect, useRef } from "react";
import { registerPageBand } from "@/components/layout/page-band";
import { ArrowLeft, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { demoWhiteBtn } from "./demo-kit-classes";

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type DemoLevel = "super" | "country" | "branch";

export const DEMO_THEME: Record<DemoLevel, { from: string; mid: string; to: string; accent: string }> = {
  super: { from: "#1e1b4b", mid: "#312e81", to: "#2563eb", accent: "#3730a3" },
  country: { from: "#064e48", mid: "#064e48", to: "#0f766e", accent: "#0f766e" },
  branch: { from: "#3b1585", mid: "#3b1585", to: "#6d28d9", accent: "#6d28d9" },
};

/** Card colours in page order: card 1 blue, card 2 violet, card 3 cyan (then green, amber). */
export const DEMO_CARD_COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#059669", "#d97706"] as const;

export { demoGhostBtn, demoWhiteBtn, demoNewBtn, demoTabClass, demoListBtn, demoInput, demoSelect } from "./demo-kit-classes";

/* ------------------------------------------------------------------ top bar */

export function DemoTopBar({
  title, icon, chips, search, onSearch, searchPlaceholder, onBack, backLabel = "Back", children, below, level = "super", className, testId = "demo-top",
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  /** Small chips next to the title, e.g. role / scope. The first chip is white. */
  chips?: React.ReactNode[];
  search?: string;
  onSearch?: (v: string) => void;
  searchPlaceholder?: string;
  onBack?: () => void;
  backLabel?: React.ReactNode;
  /** Actions on the right (use demoGhostBtn / demoWhiteBtn / demoNewBtn). */
  children?: React.ReactNode;
  /** Optional second line (tabs / filters). */
  below?: React.ReactNode;
  level?: DemoLevel;
  className?: string;
  testId?: string;
}) {
  const th = DEMO_THEME[level];
  const bar = useRef<HTMLElement | null>(null);
  // the ERP's Back and Actions come into this bar (see page-band.ts), so the page has one bar only
  useBeforePaint(() => (bar.current ? registerPageBand(bar.current) : undefined), []);
  return (
    <section
      ref={bar}
      data-testid={testId}
      className={cn("relative z-30 rounded-[14px] px-3.5 py-2 text-white [&_[role=menu]]:text-slate-900 [&_[role=listbox]]:text-slate-900 [&_[role=dialog]]:text-slate-900 shadow-[0_10px_24px_-14px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.15)] print:hidden", className)}
      style={{ backgroundImage: `linear-gradient(120deg, ${th.from} 0%, ${th.mid} 45%, ${th.to} 100%)` }}
    >
      <div className="flex flex-wrap items-center gap-2">
        {onBack ? (
          <button type="button" onClick={onBack} className={cn(demoWhiteBtn, "shrink-0")}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />{backLabel}</button>
        ) : null}
        <div data-band-start={onBack ? "own" : ""} className="contents" />
        {icon ? <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] [&_svg]:h-4 [&_svg]:w-4">{icon}</div> : null}
        <div className="flex min-w-[200px] flex-1 flex-wrap items-center gap-2">
          <h1 className="m-0 text-base font-extrabold leading-tight tracking-[-0.01em] text-white">{title}</h1>
          {chips && chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((c, i) => (
                <span key={i} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold [&_svg]:h-3 [&_svg]:w-3",
                  i === 0 ? "border border-white bg-white" : "border border-white/25 bg-white/[0.12] text-indigo-100")} style={i === 0 ? { color: th.accent } : undefined}>{c}</span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          {onSearch ? (
            <label className="relative block">
              <span className="sr-only">{searchPlaceholder || "Search"}</span>
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input value={search ?? ""} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder} data-testid={`${testId}-search`}
                className="h-8 w-52 rounded-[9px] border-0 bg-white ps-8 pe-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60" />
            </label>
          ) : null}
          {children}
          <div data-band-end className="contents" />
        </div>
      </div>
      {below ? <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-2">{below}</div> : null}
    </section>
  );
}

/* ------------------------------------------------------------------ cards */

const DEMO_COLS: Record<number, string> = {
  1: "md:grid-cols-1", 2: "md:grid-cols-2", 3: "md:grid-cols-2 xl:grid-cols-3", 4: "md:grid-cols-2 xl:grid-cols-4",
  5: "md:grid-cols-3 xl:grid-cols-5", 6: "md:grid-cols-3", 8: "md:grid-cols-2 xl:grid-cols-4",
};

/** The page's cards in one white box. Default 3 in a row; `cols` for pages that really have 2, 4, 5, 6 or 8 cards. */
export function DemoCards({ children, className, boxed = true, cols = 3 }: { children: React.ReactNode; className?: string; boxed?: boolean; cols?: number }) {
  const grid = <div className={cn("grid grid-cols-1 gap-3.5", DEMO_COLS[cols] ?? "md:grid-cols-2 xl:grid-cols-3", !boxed && className)}>{children}</div>;
  if (!boxed) return grid;
  return <div className={cn("rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 print:hidden", className)}>{grid}</div>;
}

export function DemoCard({ title, sub, icon, color = DEMO_CARD_COLORS[0], right, children, className, testId, onClick }: {
  title: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; color?: string; right?: React.ReactNode;
  children?: React.ReactNode; className?: string; testId?: string; onClick?: () => void;
}) {
  return (
    <section data-testid={testId} onClick={onClick}
      className={cn("relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-t-[3px] border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900", onClick && "cursor-pointer", className)}
      style={{ borderTopColor: color }}>
      <header className="flex items-center gap-2.5 px-3.5 pt-3 pb-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] [&_svg]:h-[18px] [&_svg]:w-[18px]" style={{ background: `color-mix(in srgb, ${color} 11%, #fff)`, color }}>
          {icon ?? <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
        </span>
        <span className="min-w-0 flex-1">
          <h3 className="m-0 break-words text-sm font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
          {sub ? <small className="mt-px block break-words text-[11.5px] font-medium text-slate-500 dark:text-slate-400">{sub}</small> : null}
        </span>
        {right}
      </header>
      {children != null ? <div className="flex-1 px-3.5 pb-3">{children}</div> : null}
    </section>
  );
}

export function DemoBigFigure({ currency, value, badge, testId }: { currency?: React.ReactNode; value: React.ReactNode; badge?: React.ReactNode; testId?: string }) {
  return (
    <div className="mb-2.5 flex items-baseline gap-2">
      <b data-testid={testId} className="min-w-0 whitespace-normal break-words font-mono text-[clamp(18px,1.9vw,26px)] font-extrabold leading-tight tracking-[-0.02em] text-slate-900 tabular-nums dark:text-slate-100">
        {currency ? <small className="me-1.5 font-sans text-xs font-extrabold text-slate-500">{currency}</small> : null}{currency ? " " : ""}{value}
      </b>
      {badge ? <span className="ms-auto shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-[3px] text-[10.5px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-200">{badge}</span> : null}
    </div>
  );
}

export function DemoBar({ pct, a = "#059669", b = "#ea580c" }: { pct: number; a?: string; b?: string }) {
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return (
    <div className="mb-3 flex h-2 overflow-hidden rounded-[9px] bg-slate-100">
      <i className="block h-full" style={{ width: `${p}%`, background: a }} />
      <i className="block h-full" style={{ width: `${100 - p}%`, background: b }} />
    </div>
  );
}

export function DemoTileRow({ cols = 3, children, flushTop }: { cols?: 2 | 3 | 4; children: React.ReactNode; flushTop?: boolean }) {
  return <div className={cn("-mx-px grid gap-px border-y border-[#e9eef5] bg-[#e9eef5] dark:border-slate-800 dark:bg-slate-800", cols === 4 ? "grid-cols-2 sm:grid-cols-4" : cols === 3 ? "grid-cols-3" : "grid-cols-2", flushTop && "border-t-0")}>{children}</div>;
}

export function DemoTile({ color = "#334155", label, value, note, testId, onClick, on }: {
  color?: string; label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; testId?: string; onClick?: () => void; on?: boolean;
}) {
  return (
    <div data-testid={testId} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter") onClick(); } : undefined}
      className={cn("min-w-0 bg-white px-3 py-2.5 dark:bg-slate-900", onClick && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60")}
      style={on ? { background: `color-mix(in srgb, ${color} 8%, #fff)`, boxShadow: `inset 0 -3px 0 ${color}` } : undefined}>
      <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.06em] text-slate-500"><i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />{label}</span>
      <b className="mt-[3px] block whitespace-normal break-words text-[clamp(15px,1.5vw,22px)] font-extrabold leading-tight tracking-[-0.02em] text-slate-900 tabular-nums dark:text-slate-100">{value}</b>
      {note != null && note !== "" ? <small className="mt-0.5 block break-words font-mono text-[10.5px] font-bold text-slate-400">{note}</small> : null}
    </div>
  );
}

export function DemoRows({ rows }: { rows: Array<[React.ReactNode, React.ReactNode]> }) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {rows.map(([l, v], i) => (
        <div key={i} className="flex items-start justify-between gap-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-500">{l}</span>
          <b className="break-words text-end font-bold text-slate-900 dark:text-slate-100">{v}</b>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ list bar */

export function DemoListBar({ title, suffix, count, countLabel, children, level = "super", testId = "demo-list-bar", className }: {
  title: React.ReactNode; suffix?: React.ReactNode; count?: number | string; countLabel?: React.ReactNode; children?: React.ReactNode; level?: DemoLevel; testId?: string; className?: string;
}) {
  const th = DEMO_THEME[level];
  return (
    <div data-testid={testId} className={cn("flex flex-wrap items-center gap-2.5 px-4 py-2 text-white", className)} style={{ backgroundImage: `linear-gradient(120deg, ${th.from}, ${th.to})` }}>
      <h2 className="m-0 flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-extrabold uppercase tracking-[0.02em]">{title}</span>
        {suffix ? <span className="text-xs font-semibold normal-case text-indigo-200">({suffix})</span> : null}
      </h2>
      {count !== undefined ? <span className="rounded-full bg-white px-[9px] py-0.5 text-[11px] font-extrabold" style={{ color: th.accent }}>{count}{countLabel ? <> {countLabel}</> : null}</span> : null}
      {children ? <div className="ms-auto flex flex-wrap items-center gap-1.5">{children}</div> : null}
    </div>
  );
}

export function DemoChip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" data-testid={testId} aria-pressed={on} onClick={onClick}
      className={cn("inline-flex h-[30px] items-center gap-1 rounded-full border px-3 text-xs font-bold transition cursor-pointer",
        on ? "border-white bg-white text-indigo-950" : "border-white/35 bg-white/[0.08] text-white hover:bg-white/20")}>
      {children}
    </button>
  );
}

/** Panel that holds a DemoListBar + table, as on the register pages. */
export function DemoTablePanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900", className)}>{children}</div>;
}
