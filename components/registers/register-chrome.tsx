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
import { ArrowLeft, ChevronLeft, ChevronRight, DollarSign, Filter, Globe2, ListChecks, Search, ShieldCheck } from "lucide-react";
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
  super: { from: "#1e1b4b", to: "#2563eb", accent: "#3730a3", soft: "#eef2ff", text: "text-indigo-700" },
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
      className="relative z-30 rounded-[14px] px-3.5 py-2 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.15)] print:hidden"
      style={{ backgroundImage: `linear-gradient(120deg, ${th.from} 0%, ${view === "super" ? "#312e81" : th.from} 45%, ${th.to} 100%)` }}
    >
      <div className="flex flex-wrap items-center gap-2">
        {onBack && (
          <button type="button" onClick={onBack} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] bg-white px-3 text-xs font-bold shadow-xs hover:bg-white/90 cursor-pointer" style={{ color: th.accent }}>
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />{tt("reg.back", "Back")}
          </button>
        )}
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">{icon}</div>
        <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2">
          <h1 className="m-0 text-base font-extrabold leading-tight tracking-[-0.01em] text-white">{title}</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <span data-testid={`${testId}-role`} className="inline-flex items-center gap-1 rounded-full border border-white bg-white px-2 py-0.5 text-[11px] font-bold" style={{ color: th.accent }}>
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />{roleLabel}
            </span>
            <span data-testid={`${testId}-scope`} className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/[0.12] px-2 py-0.5 text-[11px] font-bold text-indigo-100">
              <Globe2 className="h-3 w-3" aria-hidden="true" />{scopeLabel}
            </span>
          </div>
          <span className="sr-only">{crumbs.join(" / ")}</span>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <label className="relative block">
            <span className="sr-only">{tt("reg.search", "Search")}</span>
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              data-testid={`${testId}-search`}
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={searchPlaceholder || tt("reg.search_ph", "Search bill no., party, goods…")}
              className="h-8 w-52 rounded-[9px] border-0 bg-white ps-8 pe-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-[240px]"
            />
          </label>
          <button type="button" data-testid={`${testId}-filter`} onClick={onFilter}
            className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-white px-3 text-xs font-bold shadow-xs hover:bg-white/90 cursor-pointer" style={{ color: th.accent }}>
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />{tt("reg.filter", "Filter")}
            {filterCount > 0 && <span className="rounded-full px-1.5 text-[10px] text-white" style={{ background: th.accent }}>{filterCount}</span>}
          </button>
          {children}
        </div>
      </div>
      {below && <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-2">{below}</div>}
    </section>
  );
}

/** Button style for actions placed on the coloured top bar. */
export const regGhostBtn =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-white/30 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20 cursor-pointer";
export const regNewBtn =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-gradient-to-b from-green-500 to-green-600 px-3.5 text-xs font-extrabold text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.7),inset_0_1px_0_rgba(255,255,255,0.3)] hover:from-green-600 hover:to-green-700 cursor-pointer";
export const regTabClass = (on: boolean) =>
  cn("inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition", on ? "bg-white text-slate-900" : "text-white/85 hover:bg-white/15");

/* ------------------------------------------------------------------ cards */

const cardCls = "relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-t-[3px] border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900";

/* Owner-approved flat card design (Dec 2026): white card with a coloured top line, one level only —
   no boxes or tables inside a card, values separated by thin dividers, nothing cut off with "…". */
function CardHead({ title, sub, right, color, icon }: { view?: RegisterLevel; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; color: string; icon: React.ReactNode }) {
  return (
    <header className="flex items-center gap-2.5 px-3.5 pt-3 pb-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px]" style={{ background: `color-mix(in srgb, ${color} 11%, #fff)`, color }}>{icon}</span>
      <span className="min-w-0 flex-1">
        <h3 className="m-0 break-words text-sm font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
        {sub && <small className="mt-px block break-words text-[11.5px] font-medium text-slate-500 dark:text-slate-400">{sub}</small>}
      </span>
      {right}
    </header>
  );
}


function Bar({ pct }: { pct: number }) {
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div className="flex h-2 overflow-hidden rounded-[9px] bg-slate-100">
      <i className="block h-full bg-emerald-600" style={{ width: `${p}%` }} />
      <i className="block h-full bg-orange-600" style={{ width: `${100 - p}%` }} />
    </div>
  );
}

/** One figure tile, as in the approved demo: small label with a coloured dot, big number, small note; tiles sit flush on one level. */
function Tile({ color, label, value, note, testId, onClick, on }: { color: string; label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; testId?: string; onClick?: () => void; on?: boolean }) {
  return (
    <div
      data-testid={testId}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter") onClick(); } : undefined}
      className={cn("min-w-0 bg-white px-3 py-2.5 dark:bg-slate-900", onClick && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60")}
      style={on ? { background: `color-mix(in srgb, ${color} 8%, #fff)`, boxShadow: `inset 0 -3px 0 ${color}` } : undefined}
    >
      <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.06em] text-slate-500"><i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />{label}</span>
      <b className="mt-[3px] block whitespace-nowrap text-[clamp(15px,1.5vw,22px)] font-extrabold leading-tight tracking-[-0.02em] text-slate-900 tabular-nums dark:text-slate-100">{value}</b>
      {note != null && note !== "" && <small className="mt-0.5 block break-words font-mono text-[10.5px] font-bold text-slate-400">{note}</small>}
    </div>
  );
}

function TileRow({ cols, children, flushTop }: { cols: 2 | 3; children: React.ReactNode; flushTop?: boolean }) {
  return <div className={cn("-mx-px grid gap-px border-y border-[#e9eef5] bg-[#e9eef5]", cols === 3 ? "grid-cols-3" : "grid-cols-2", flushTop && "border-t-0")}>{children}</div>;
}

/** Card 1 — totals in ONE currency (USD for Super Admin, the local currency for a country / branch). */
export function RegisterSummaryCard({ lang, view, title, amountLabel, lines, missing = [], testId = "reg-summary", sub, children }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; amountLabel: string; lines: MoneyLine[]; missing?: string[]; testId?: string;
  /** replaces the note under the title (and the rate note) */ sub?: React.ReactNode; /** the page's own tiles under the totals */ children?: React.ReactNode;
}) {
  const tt = useT(lang);
  const pctOf = (l: MoneyLine) => (l.amount > 0 ? Math.round((l.paid / l.amount) * 100) : 0);
  const color = "#2563eb";
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: color }}>
      <CardHead color={color} icon={<DollarSign className="h-[18px] w-[18px]" aria-hidden="true" />} title={title} sub={sub ? sub : view === "super" ? tt("reg.usd_note", "In USD at the latest daily USD rate.") : tt("reg.sub_local", "In the local currency")} />
      <div className="px-3.5 pb-3">
        {lines.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400" data-testid={`${testId}-empty`}>—</p>
        ) : lines.map((l) => (
          <div key={l.currency} className="pb-1">
            <div className="mb-2.5 flex flex-wrap items-baseline gap-2">
              <b className="min-w-0 whitespace-nowrap font-mono text-[clamp(18px,1.9vw,26px)] font-extrabold leading-none tracking-[-0.02em] text-slate-900 tabular-nums dark:text-slate-100" data-testid={`${testId}-amount-${l.currency}`}><small className="me-1.5 font-sans text-xs font-extrabold text-slate-500">{l.currency}</small> {fmt(l.amount)}</b>
              <span className="ms-auto shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-[3px] text-[10.5px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-200">{amountLabel}</span>
            </div>
            <div className="mb-3"><Bar pct={pctOf(l)} /></div>
            <TileRow cols={2}>
              <Tile color="#059669" label={tt("reg.paid", "Paid")} value={fmt(l.paid)} note={`${l.currency} · ${tt("reg.paid_pct", "Paid {pct}% of total").replace("{pct}", String(pctOf(l)))}`} />
              <Tile color="#ea580c" label={tt("reg.balance", "Balance")} value={fmt(l.balance)} note={l.currency} />
            </TileRow>
          </div>
        ))}
        {children}
        {!sub && view === "super" && (missing.length > 0 || lines.some((l) => l.currency !== "USD")) && (
          <p className="pt-2 text-[10.5px] text-slate-400" data-testid={`${testId}-rate-note`}>
            {lines.some((l) => l.currency !== "USD") && <>{tt("reg.native_note", "Shown in its own currency where there is no daily USD rate.")} </>}
            {missing.length > 0 && <>{tt("reg.no_rate", "No daily rate (not included):")} {missing.join(", ")}</>}
          </p>
        )}
      </div>
    </section>
  );
}

/** Card 2 — bills: total, fully paid, still with a balance (+ pending / partial / completed when given). Click a cell to filter. */
export function RegisterStatusCard({ lang, total, paid, balance, extra, onPick, title, testId = "reg-status", children }: {
  lang: string; title?: React.ReactNode; view: RegisterLevel; total: number; paid: number; balance: number;
  extra?: { pending: number; partial: number; completed: number }; onPick?: (key: "all" | "pending" | "partial" | "completed") => void; testId?: string; children?: React.ReactNode;
}) {
  const tt = useT(lang);
  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : "0%");
  const tile = (color: string, label: string, value: number, id: string, p: string, pick?: "all" | "pending" | "partial" | "completed") => (
    <Tile key={id} color={color} label={label} value={value} note={p} testId={`${testId}-${id}`} onClick={pick && onPick ? () => onPick(pick) : undefined} />
  );
  const color = "#7c3aed";
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: color }}>
      <CardHead color={color} icon={<ListChecks className="h-[18px] w-[18px]" aria-hidden="true" />} title={title ?? tt("reg.status_title", "Booking Status (Bills)")} sub={tt("reg.status_sub", "Click to filter the list")} />
      <div className="px-3.5 pb-3">
        <TileRow cols={3}>
          {tile("#334155", tt("reg.total_bills", "Total Bills"), total, "total", "100%", "all")}
          {tile("#059669", tt("reg.paid_bills", "Paid Bills"), paid, "paid", pct(paid))}
          {(() => {
            // long label: the name on the label line, the "(unpaid / partial)" part with the % below, so nothing wraps badly
            const full = tt("reg.balance_bills", "Balance Bills (unpaid / partial)");
            const m = full.match(/^(.*?)\s*[(（](.+)[)）]\s*$/);
            return tile("#ea580c", m ? m[1] : full, balance, "balance", m ? `${pct(balance)} · ${m[2]}` : pct(balance));
          })()}
        </TileRow>
        {extra && (
          <TileRow cols={3} flushTop>
            {tile("#d97706", tt("reg.pending", "Pending"), extra.pending, "pending", pct(extra.pending), "pending")}
            {tile("#2563eb", tt("reg.partial", "Partial"), extra.partial, "partial", pct(extra.partial), "partial")}
            {tile("#0f172a", tt("reg.completed", "Completed"), extra.completed, "completed", pct(extra.completed), "completed")}
          </TileRow>
        )}
        {children}
      </div>
    </section>
  );
}

/** Card 3 — country-wise (super), branch-wise (country) or payment-type-wise (branch). A row opens the next view down. */
export function RegisterBreakdownCard({ lang, view, title, rows, labelOf, onPick, onBack, backLabel, testId = "reg-breakdown", firstCol: firstColName }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; rows: BreakdownRow[]; labelOf?: (key: string) => string;
  onPick?: (key: string) => void; onBack?: () => void; backLabel?: string; testId?: string; /** what the rows are, when they are not countries, branches or payment types */ firstCol?: string;
}) {
  const tt = useT(lang);
  const [q, setQ] = React.useState("");
  const shownRows = rows.filter((r) => !q.trim() || (labelOf ? labelOf(r.key) : r.label).toLowerCase().includes(q.trim().toLowerCase()));
  const firstCol = firstColName ? firstColName : view === "super" ? tt("reg.col_country", "Country") : view === "country" ? tt("reg.col_branch", "Branch") : tt("reg.col_payment_type", "Payment Type");
  return (
    <section data-testid={testId} className={cardCls} style={{ borderTopColor: "#0891b2" }}>
      <CardHead
        color="#0891b2"
        icon={<Globe2 className="h-[18px] w-[18px]" aria-hidden="true" />}
        title={title}
        sub={tt("reg.breakdown_sub", "Bills · amount · balance — click to open")}
        right={onBack ? (
          <button type="button" onClick={onBack} data-testid={`${testId}-back`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <ChevronLeft className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />{backLabel}
          </button>
        ) : null}
      />
      {rows.length > 0 && (
        <div className="px-3.5 pb-1.5">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${tt("reg.search_rows", "Search…").replace(/…$/, "")} ${firstCol}…`} data-testid={`${testId}-search`}
            className="h-8 w-full rounded-[9px] border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-800" />
        </div>
      )}
      <div className="flex max-h-[230px] flex-col overflow-auto px-3 pb-2">
        {shownRows.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">{tt("reg.no_records", "No records found.")}</p>
        ) : shownRows.map((r) => {
          const clickable = Boolean(onPick);
          const main = r.lines[0];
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
              className={cn("grid grid-cols-[minmax(0,1fr)_auto_28px_12px] items-center gap-2 rounded-lg border-b border-dashed border-slate-100 px-1.5 py-[7px] text-start", clickable && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50")}
            >
              <span className="min-w-0">
                <b className="block break-words text-[11.5px] font-bold leading-tight text-slate-900 dark:text-slate-100">{labelOf ? labelOf(r.key) : r.label}</b>
                {main && <small className="block text-[10px] font-semibold text-slate-400">{tt("reg.col_amount", "Amount")} {fmt(main.amount)} · {tt("reg.balance", "Balance")}</small>}
              </span>
              <span className="text-end">
                {r.lines.length === 0 ? <span className="text-xs text-slate-400">—</span> : r.lines.map((l) => (
                  <span key={l.currency} className={cn("block whitespace-nowrap font-mono text-[11.5px] font-bold", l.balance > 0 ? "text-emerald-700" : "text-slate-500")}>{l.currency} {fmt(l.balance)}</span>
                ))}
              </span>
              <span className="rounded-full bg-indigo-50 py-px text-center text-[10.5px] font-extrabold text-indigo-700">{r.bills}</span>
              <ChevronRight className="h-3 w-3 text-slate-400 rtl:rotate-180" aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The 3 cards in one row. */
export function RegisterCards({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 print:hidden"><div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3.5">{children}</div></div>;
}

/* ------------------------------------------------------------------ list bar */

/** The coloured bar directly above the table: the list's name, its record count and quick chips. */
export function RegisterListBar({ lang, view, title, suffix, count, children, testId = "reg-list-bar" }: {
  lang: string; view: RegisterLevel; title: React.ReactNode; suffix?: string; count: number; children?: React.ReactNode; testId?: string;
}) {
  const tt = useT(lang);
  const th = REGISTER_THEME[view];
  return (
    <div data-testid={testId} className="flex flex-wrap items-center gap-2.5 px-4 py-2 text-white" style={{ backgroundImage: `linear-gradient(120deg, ${th.from}, ${th.to})` }}>
      <h2 className="flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-extrabold uppercase tracking-[0.02em]">{title}</span>
        {suffix && <span className="text-xs font-semibold normal-case text-indigo-200">({suffix})</span>}
      </h2>
      <span className="rounded-full bg-white px-[9px] py-0.5 text-[11px] font-extrabold" style={{ color: th.accent }} data-testid={`${testId}-count`}>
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
      className={cn("inline-flex h-[30px] items-center gap-1 rounded-full border px-3 text-xs font-bold transition cursor-pointer",
        on ? "border-white bg-white text-indigo-950" : "border-white/35 bg-white/[0.08] text-white hover:bg-white/20")}>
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
