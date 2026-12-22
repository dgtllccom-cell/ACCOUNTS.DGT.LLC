"use client";

/**
 * Register (list page) design — owner-approved 18 Dec 2026, ONE look for Purchase Booking, Local Purchase, Local Sales and
 * Sales Booking lists, with a colour per viewing level:
 *   Super Admin  → blue,   country-wise card; a country row opens that country's view (drill-down on this page)
 *   Country      → teal,   branch-wise card;  a branch row opens that branch's view
 *   Branch       → violet, payment-type card
 * Search + one Filter button sit in the top bar; the list title sits in the coloured bar right above the table.
 * Display only: nothing here posts, saves or changes a bill. Amounts are the rows' own figures; the Super Admin summary shows
 * them in USD at the latest daily USD rate (GET /api/erp/purchases/usd-rates) and "—" when a currency has no rate.
 */

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, Filter, Globe2, Search, ShieldCheck } from "lucide-react";
import { COUNTRY_LEVEL_ROLES } from "@/lib/permissions/enterprise-roles";
import { t, type UiKey } from "@/lib/i18n/ui";
import { normalizeSupportedLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";

export type RegisterLevel = "super" | "country" | "branch";

/** The viewer's own level — the same rule as the Transfer Board: global scope → super, a country role → country, else branch. */
export function registerLevelOf(session: { isSuperAdmin?: boolean; isGlobalScope?: boolean; roles?: string[] } | null | undefined): RegisterLevel {
  if (!session) return "branch";
  if (session.isSuperAdmin || session.isGlobalScope
    || (session.roles ?? []).some((r: string) => ["super_admin_reports", "business_super_admin", "shipping_super_admin"].includes(r))) return "super";
  if ((session.roles ?? []).some((r: string) => COUNTRY_LEVEL_ROLES.includes(r))) return "country";
  return "branch";
}

/** What the page shows now: the viewer's level, narrowed by the country / branch they clicked. */
export function registerViewLevel(base: RegisterLevel, country: string, branch: string): RegisterLevel {
  const hasCountry = Boolean(country && country !== "all");
  const hasBranch = Boolean(branch && branch !== "all");
  if (base === "super") return hasBranch ? "branch" : hasCountry ? "country" : "super";
  if (base === "country") return hasBranch ? "branch" : "country";
  return "branch";
}

export const REGISTER_THEME: Record<RegisterLevel, { from: string; to: string; accent: string; soft: string; text: string }> = {
  super: { from: "#0f2a6b", to: "#1d4ed8", accent: "#1d4ed8", soft: "#eff6ff", text: "text-blue-700" },
  country: { from: "#064e48", to: "#0f766e", accent: "#0f766e", soft: "#f0fdfa", text: "text-teal-700" },
  branch: { from: "#3b1585", to: "#6d28d9", accent: "#6d28d9", soft: "#f5f3ff", text: "text-violet-700" },
};

/** One bill as the register cards read it. `currency` is the bill's final (local) currency. */
export type RegLine = {
  country: string;
  branch: string;
  group: string;
  currency: string | null;
  amount: number;
  paid: number;
  isPaid: boolean;
};

export type MoneyLine = { currency: string; amount: number; paid: number; balance: number };

export function registerMoney(lines: RegLine[]): MoneyLine[] {
  const m = new Map<string, MoneyLine>();
  for (const l of lines) {
    if (!l.currency) continue;
    const e = m.get(l.currency) ?? { currency: l.currency, amount: 0, paid: 0, balance: 0 };
    e.amount += l.amount || 0;
    e.paid += l.paid || 0;
    e.balance += Math.max(0, (l.amount || 0) - (l.paid || 0));
    m.set(l.currency, e);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

export type BreakdownRow = { key: string; label: string; bills: number; lines: MoneyLine[] };

/** super → by country, country → by branch, branch → by payment type. Currencies are never added together. */
export function registerBreakdown(lines: RegLine[], view: RegisterLevel): BreakdownRow[] {
  const keyOf = (l: RegLine) => (view === "super" ? l.country : view === "country" ? l.branch : l.group) || "—";
  const g = new Map<string, RegLine[]>();
  for (const l of lines) g.set(keyOf(l), [...(g.get(keyOf(l)) ?? []), l]);
  return [...g.entries()]
    .map(([key, ls]) => ({ key, label: key, bills: ls.length, lines: registerMoney(ls) }))
    .sort((a, b) => b.bills - a.bills || a.label.localeCompare(b.label));
}

export function registerStatus(lines: RegLine[]) {
  const total = lines.length;
  const paid = lines.filter((l) => l.isPaid).length;
  return { total, paid, balance: total - paid };
}

/** Latest daily USD rate per currency (units of currency per 1 USD). null = not loaded / not allowed. */
export function useUsdRates(enabled: boolean): Record<string, number> | null {
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch("/api/erp/purchases/usd-rates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live) setRates(j?.ok ? { USD: 1, ...(j.data?.rates ?? {}) } : null); })
      .catch(() => { if (live) setRates(null); });
    return () => { live = false; };
  }, [enabled]);
  return rates;
}

/** USD totals of the given lines; `missing` lists currencies with no daily rate (left out of the total). */
export function usdTotals(lines: MoneyLine[], rates: Record<string, number> | null) {
  if (!rates) return { line: null as MoneyLine | null, missing: lines.map((l) => l.currency) };
  const out: MoneyLine = { currency: "USD", amount: 0, paid: 0, balance: 0 };
  const missing: string[] = [];
  let any = false;
  for (const l of lines) {
    const rate = rates[l.currency];
    if (!(rate > 0)) { missing.push(l.currency); continue; }
    any = true;
    out.amount += l.amount / rate;
    out.paid += l.paid / rate;
    out.balance += l.balance / rate;
  }
  return { line: any ? out : null, missing };
}

/** Super-admin summary: USD total, plus any currency without a daily USD rate in its own currency (never an empty card). */
export function usdSummary(lines: MoneyLine[], rates: Record<string, number> | null) {
  const usd = usdTotals(lines, rates);
  const native = lines.filter((l) => usd.missing.includes(l.currency));
  return { lines: [...(usd.line ? [usd.line] : []), ...native], missing: [] as string[] };
}

const fmt = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function countryFlag(country: string) {
  const c = String(country || "").toLowerCase();
  if (c.includes("uae") || c.includes("emirates") || c.includes("dubai")) return "🇦🇪";
  if (c.includes("pakistan")) return "🇵🇰";
  if (c.includes("afghanistan")) return "🇦🇫";
  if (c.includes("iran")) return "🇮🇷";
  if (c.includes("china")) return "🇨🇳";
  if (c.includes("india")) return "🇮🇳";
  if (c.includes("vietnam")) return "🇻🇳";
  if (c.includes("saudi")) return "🇸🇦";
  if (c.includes("oman")) return "🇴🇲";
  return "🌐";
}

function useT(lang: string) {
  const l = normalizeSupportedLanguage(lang);
  return (key: UiKey, fb: string) => t(l, key, fb);
}

/* ------------------------------------------------------------------ top bar */

export function RegisterHero({
  lang, view, title, scopeLabel, crumbs, icon, search, onSearch, searchPlaceholder, filterCount, onFilter, onBack, children, below, testId = "reg-hero",
}: {
  lang: string; view: RegisterLevel; title: React.ReactNode; scopeLabel: string; crumbs: string[]; icon?: React.ReactNode;
  search: string; onSearch: (v: string) => void; searchPlaceholder?: string; filterCount: number; onFilter: () => void;
  onBack?: () => void; children?: React.ReactNode; below?: React.ReactNode; testId?: string;
}) {
  const tt = useT(lang);
  const th = REGISTER_THEME[view];
  const roleLabel = view === "super" ? tt("reg.view_super", "Super Admin View") : view === "country" ? tt("reg.view_country", "Country View") : tt("reg.view_branch", "Branch View");
  return (
    <section
      data-testid={testId}
      data-level={view}
      className="relative z-30 rounded-2xl px-4 py-3 text-white shadow-[0_6px_18px_rgba(15,23,42,0.12)] print:hidden"
      style={{ backgroundImage: `linear-gradient(120deg, ${th.from}, ${th.to})` }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-white">{icon}</div>
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-lg font-extrabold leading-tight sm:text-xl">
            <span>{title}</span>
            <span data-testid={`${testId}-role`} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold" style={{ color: th.accent }}>
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />{roleLabel}
            </span>
            <span data-testid={`${testId}-scope`} className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
              <Globe2 className="h-3 w-3" aria-hidden="true" />{scopeLabel}
            </span>
          </h1>
          <span className="sr-only">{crumbs.join(" / ")}</span>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <label className="relative block">
            <span className="sr-only">{tt("reg.search", "Search")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              data-testid={`${testId}-search`}
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={searchPlaceholder || tt("reg.search_ph", "Search bill no., party, goods…")}
              className="h-9 w-48 rounded-xl border-0 bg-white ps-8 pe-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-60"
            />
          </label>
          {onBack && (
            <button type="button" onClick={onBack} className={regGhostBtn}>
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />{tt("reg.back", "Back")}
            </button>
          )}
          <button type="button" data-testid={`${testId}-filter`} onClick={onFilter}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold shadow-xs hover:bg-white/90" style={{ color: th.accent }}>
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />{tt("reg.filter", "Filter")}
            {filterCount > 0 && <span className="rounded-full px-1.5 text-[10px] text-white" style={{ background: th.accent }}>{filterCount}</span>}
          </button>
          {children}
        </div>
      </div>
      {below && <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-2.5">{below}</div>}
    </section>
  );
}

/** Button style for actions placed on the coloured top bar. */
export const regGhostBtn =
  "inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/35 bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 cursor-pointer";
export const regNewBtn =
  "inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-600 cursor-pointer";
export const regTabClass = (on: boolean) =>
  cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition", on ? "bg-white text-slate-900" : "text-white/85 hover:bg-white/15");

/* ------------------------------------------------------------------ cards */

const cardCls = "min-w-0 overflow-hidden rounded-2xl border border-t-[3px] border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900";

/* Owner-approved flat card design (Dec 2026): white card with a coloured top line, one level only —
   no boxes or tables inside a card, values separated by thin dividers, nothing cut off with "…". */
function CardHead({ view, title, sub, right }: { view: RegisterLevel; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  const th = REGISTER_THEME[view];
  return (
    <header className="flex items-center gap-2.5 px-4 pt-3 pb-1.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: th.soft }}><span className="h-2.5 w-2.5 rounded-full" style={{ background: th.accent }} /></span>
      <span className="min-w-0 flex-1">
        <h3 className="break-words text-sm font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
        {sub && <small className="block break-words text-[11px] text-slate-500 dark:text-slate-400">{sub}</small>}
      </span>
      {right}
    </header>
  );
}

function CurTag({ view, children }: { view: RegisterLevel; children: React.ReactNode }) {
  const th = REGISTER_THEME[view];
  return <span className="inline-block rounded-md border px-1.5 py-px font-mono text-[10.5px] font-extrabold" style={{ color: th.accent, background: th.soft, borderColor: `${th.accent}33` }}>{children}</span>;
}

function Bar({ pct }: { pct: number }) {
  return <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-orange-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

/** Card 1 — totals in ONE currency (USD for Super Admin, the local currency for a country / branch). */
export function RegisterSummaryCard({ lang, view, title, amountLabel, lines, missing = [], testId = "reg-summary" }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; amountLabel: string; lines: MoneyLine[]; missing?: string[]; testId?: string;
}) {
  const tt = useT(lang);
  const pctOf = (l: MoneyLine) => (l.amount > 0 ? Math.round((l.paid / l.amount) * 100) : 0);
  const th = REGISTER_THEME[view];
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: th.accent }}>
      <CardHead view={view} title={title} sub={view === "super" ? tt("reg.usd_note", "In USD at the latest daily USD rate.") : tt("reg.sub_local", "In the local currency")} right={lines.length === 1 ? <CurTag view={view}>{lines[0].currency}</CurTag> : null} />
      <div className="divide-y divide-slate-100 px-4 pb-3 dark:divide-slate-800">
        {lines.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400" data-testid={`${testId}-empty`}>—</p>
        ) : lines.map((l) => (
          <div key={l.currency} className="py-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <b className="block break-words font-mono text-2xl tabular-nums text-slate-900 dark:text-slate-100" data-testid={`${testId}-amount-${l.currency}`}><small className="text-xs text-slate-500">{l.currency}</small>{" "}{fmt(l.amount)}</b>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{amountLabel}</span>
            </div>
            <Bar pct={pctOf(l)} />
            <div className="mt-2 grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-800 rtl:divide-x-reverse">
              <div className="pe-3">
                <small className="block text-[10.5px] font-bold uppercase text-slate-500">{tt("reg.paid", "Paid")}</small>
                <b className="block break-words font-mono text-sm tabular-nums text-emerald-700">{l.currency} {fmt(l.paid)}</b>
              </div>
              <div className="ps-3">
                <small className="block text-[10.5px] font-bold uppercase text-slate-500">{tt("reg.balance", "Balance")}</small>
                <b className="block break-words font-mono text-sm tabular-nums text-orange-700">{l.currency} {fmt(l.balance)}</b>
              </div>
            </div>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">{tt("reg.paid_pct", "Paid {pct}% of total").replace("{pct}", String(pctOf(l)))}</p>
          </div>
        ))}
        {view === "super" && (
          <p className="pt-2 text-[10.5px] text-slate-400" data-testid={`${testId}-rate-note`}>
            {tt("reg.usd_note", "In USD at the latest daily USD rate.")}
            {lines.some((l) => l.currency !== "USD") && <> {tt("reg.native_note", "Shown in its own currency where there is no daily USD rate.")}</>}
            {missing.length > 0 && <> {tt("reg.no_rate", "No daily rate (not included):")} {missing.join(", ")}</>}
          </p>
        )}
      </div>
    </section>
  );
}

/** Card 2 — bills: total, fully paid, still with a balance (+ pending / partial / completed when given). Click a cell to filter. */
export function RegisterStatusCard({ lang, view, total, paid, balance, extra, onPick, title, testId = "reg-status" }: {
  lang: string; title?: React.ReactNode; view: RegisterLevel; total: number; paid: number; balance: number;
  extra?: { pending: number; partial: number; completed: number }; onPick?: (key: "all" | "pending" | "partial" | "completed") => void; testId?: string;
}) {
  const tt = useT(lang);
  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : "0%");
  const cell = (dot: string, label: string, value: number, valueCls: string, id: string, p: string, pick?: "all" | "pending" | "partial" | "completed") => (
    <div
      className={cn("min-w-0 p-2.5", pick && onPick && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50")}
      data-testid={`${testId}-${id}`}
      role={pick && onPick ? "button" : undefined}
      onClick={pick && onPick ? () => onPick(pick) : undefined}
    >
      <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500"><span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dot)} />{label}</span>
      <b className={cn("block font-mono text-xl", valueCls)}>{value}</b>
      <small className="block text-[10.5px] text-slate-500">{p}</small>
    </div>
  );
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: "#7c3aed" }}>
      <CardHead view={view} title={title ?? tt("reg.status_title", "Booking Status (Bills)")} sub={tt("reg.status_sub", "Click to filter the list")} />
      <div className="mx-4 mb-3 grid grid-cols-3 divide-x divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
        {cell("bg-slate-500", tt("reg.total_bills", "Total Bills"), total, "text-slate-900 dark:text-slate-100", "total", "100%", "all")}
        {cell("bg-emerald-500", tt("reg.paid_bills", "Paid Bills"), paid, "text-emerald-700", "paid", pct(paid))}
        {cell("bg-orange-500", tt("reg.balance_bills", "Balance Bills (unpaid / partial)"), balance, "text-orange-700", "balance", pct(balance))}
        {extra && cell("bg-amber-500", tt("reg.pending", "Pending"), extra.pending, "text-amber-700", "pending", pct(extra.pending), "pending")}
        {extra && cell("bg-blue-500", tt("reg.partial", "Partial"), extra.partial, "text-blue-700", "partial", pct(extra.partial), "partial")}
        {extra && cell("bg-emerald-600", tt("reg.completed", "Completed"), extra.completed, "text-emerald-700", "completed", pct(extra.completed), "completed")}
      </div>
    </section>
  );
}

/** Card 3 — country-wise (super), branch-wise (country) or payment-type-wise (branch). A row opens the next view down. */
export function RegisterBreakdownCard({ lang, view, title, rows, labelOf, onPick, onBack, backLabel, testId = "reg-breakdown" }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; rows: BreakdownRow[]; labelOf?: (key: string) => string;
  onPick?: (key: string) => void; onBack?: () => void; backLabel?: string; testId?: string;
}) {
  const tt = useT(lang);
  const [q, setQ] = React.useState("");
  const shownRows = rows.filter((r) => !q.trim() || (labelOf ? labelOf(r.key) : r.label).toLowerCase().includes(q.trim().toLowerCase()));
  const firstCol = view === "super" ? tt("reg.col_country", "Country") : view === "country" ? tt("reg.col_branch", "Branch") : tt("reg.col_payment_type", "Payment Type");
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: "#059669" }}>
      <CardHead
        view={view}
        title={title}
        sub={tt("reg.breakdown_sub", "Bills · amount · balance — click to open")}
        right={onBack ? (
          <button type="button" onClick={onBack} data-testid={`${testId}-back`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <ChevronLeft className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />{backLabel}
          </button>
        ) : null}
      />
      {rows.length > 3 && (
        <div className="px-4 pb-1.5">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt("reg.search_rows", "Search…")} data-testid={`${testId}-search`}
            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800" />
        </div>
      )}
      <div className="flex items-center justify-between px-4 text-[10px] font-extrabold uppercase text-slate-500">
        <span>{firstCol}</span>
        <span>{tt("reg.col_amount", "Amount")} · {tt("reg.col_bills", "Bills")}</span>
      </div>
      <div className="divide-y divide-slate-100 px-4 pb-2 dark:divide-slate-800">
        {shownRows.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">{tt("reg.no_records", "No records found.")}</p>
        ) : shownRows.map((r) => {
          const pct = r.lines[0] && r.lines[0].amount > 0 ? (r.lines[0].paid / r.lines[0].amount) * 100 : 0;
          const clickable = Boolean(onPick);
          return (
            <div
              key={r.key}
              data-testid={`${testId}-row`}
              data-key={r.key}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              onClick={clickable ? () => onPick!(r.key) : undefined}
              onKeyDown={clickable ? (e) => { if (e.key === "Enter") onPick!(r.key); } : undefined}
              title={clickable ? tt("reg.open_hint", "Click to open its view") : undefined}
              className={cn("flex items-start gap-3 py-2", clickable && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50")}
            >
              <div className="min-w-0 flex-1">
                <b className="block break-words text-xs text-slate-900 dark:text-slate-100">{view === "super" ? `${countryFlag(r.label)} ` : ""}{labelOf ? labelOf(r.key) : r.label}</b>
                <Bar pct={pct} />
                {r.lines.map((l) => (
                  <small key={l.currency} className="mt-0.5 block text-[10.5px] text-slate-500">
                    <span className="text-emerald-700">{tt("reg.paid", "Paid")} {fmt(l.paid)}</span> · <span className="text-orange-700">{tt("reg.balance", "Balance")} {fmt(l.balance)}</span>
                  </small>
                ))}
              </div>
              <div className="text-end">
                {r.lines.length === 0 ? <span className="text-xs text-slate-400">—</span> : r.lines.map((l) => (
                  <div key={l.currency} className="whitespace-nowrap font-mono text-xs font-extrabold tabular-nums text-slate-900 dark:text-slate-100"><CurTag view={view}>{l.currency}</CurTag> {fmt(l.amount)}</div>
                ))}
                <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 text-[10.5px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">{r.bills}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The 3 cards in one row. */
export function RegisterCards({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 md:grid-cols-3 print:hidden">{children}</div>;
}

/* ------------------------------------------------------------------ list bar */

/** The coloured bar directly above the table: the list's name, its record count and quick chips. */
export function RegisterListBar({ lang, view, title, suffix, count, children, testId = "reg-list-bar" }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; suffix?: string; count: number; children?: React.ReactNode; testId?: string;
}) {
  const tt = useT(lang);
  const th = REGISTER_THEME[view];
  return (
    <div data-testid={testId} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-white" style={{ backgroundImage: `linear-gradient(90deg, ${th.from}, ${th.to})` }}>
      <h2 className="flex flex-wrap items-center gap-2 text-sm font-extrabold uppercase tracking-wide">
        <span>{title}</span>
        {suffix && <span className="font-bold opacity-80">({suffix})</span>}
      </h2>
      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold" style={{ color: th.accent }} data-testid={`${testId}-count`}>
        {count} {tt("reg.records", "Records")}
      </span>
      {children && <div className="ms-auto flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

/** A quick-filter chip on the list bar. */
export function RegisterChip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" data-testid={testId} aria-pressed={on} onClick={onClick}
      className={cn("rounded-full border px-3 py-1 text-[11.5px] font-bold transition cursor-pointer",
        on ? "border-white bg-white text-slate-900" : "border-white/35 bg-white/10 text-white hover:bg-white/20")}>
      {children}
    </button>
  );
}

/** Scope text for the top bar and list bar. */
export function useRegisterScope(lang: string, view: RegisterLevel, country: string, branch: string, fallbackCountry?: string) {
  const tt = useT(lang);
  return useMemo(() => {
    const c = country && country !== "all" ? country : fallbackCountry || "";
    const b = branch && branch !== "all" ? branch : "";
    if (view === "super") return tt("reg.scope_global", "Global — All Countries");
    if (view === "country") return `${c || "—"} — ${tt("reg.all_branches", "All Branches")}`;
    return [c, b].filter(Boolean).join(" › ") || tt("reg.my_branch", "My Branch");
  }, [view, country, branch, fallbackCountry, tt]);
}

/** The one value all lines share (e.g. a branch user's own branch), else "". */
export function soleOf(values: string[]): string {
  const set = new Set(values.filter((v) => v && v !== "—" && v !== "-"));
  return set.size === 1 ? [...set][0] : "";
}
