"use client";

/**
 * Owner-approved demo design (26 Dec 2026) for the two loading tables — Purchase Loading Booking and Loading & Dispatch:
 * ONE blue top bar (Back · title · role chip · search · buttons · ⋮ Actions · ✕), three cards with a coloured top line,
 * a coloured table heading, and a full-grid table with grouped headers. Presentation only: every figure comes from the page.
 */
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, MoreVertical, Search, X } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

export type LsLevel = "super" | "country" | "branch";
export type LsMenuItem = { key: string; label: ReactNode; icon?: ReactNode; onClick: () => void; disabled?: boolean };

/** Button on the blue top bar. */
export const lsBtn =
  "inline-flex h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/[0.12] px-[11px] text-[12.5px] font-bold text-white hover:bg-white/20 disabled:opacity-50";
const lsWhiteBtn =
  "inline-flex h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white bg-white px-[11px] text-[12.5px] font-bold text-[#1e3a8a] hover:bg-white/90";

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open, close]);
  return ref;
}

/** A small dropdown on the top bar (⋮ Actions, Filters). */
export function LsMenu({ label, icon, items, testId, children, active }: {
  label: ReactNode; icon?: ReactNode; items?: LsMenuItem[]; testId?: string; children?: ReactNode; active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button type="button" data-testid={testId} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn(lsBtn, active && "bg-white/25")}>
        {icon}{label}
      </button>
      {open ? (
        <div role="menu" className="absolute end-0 top-full z-50 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
          {(items || []).map((it) => (
            <button key={it.key} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800">
              {it.icon}{it.label}
            </button>
          ))}
          {children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The page's ONE top bar. It carries data-page-chrome, so the ERP's own bar steps aside. Back is the one way out; ✕ is drawn only where there is no Back.
 */
export function LsTopBar({ lang, title, icon, role, search, onSearch, searchPlaceholder, children, actions, onBack, onClose, testId = "ls-top" }: {
  lang: string; title: ReactNode; icon?: ReactNode; role?: ReactNode;
  /** optional: a page without a search (e.g. the one-bill detail) leaves these out */
  search?: string; onSearch?: (v: string) => void; searchPlaceholder?: string;
  children?: ReactNode; actions?: LsMenuItem[]; onBack?: () => void; onClose?: () => void; testId?: string;
}) {
  return (
    <section data-page-chrome data-testid={testId}
      className="relative z-30 flex flex-wrap items-center gap-2 rounded-xl bg-[linear-gradient(90deg,#312e81,#1d4ed8)] px-2.5 py-2 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.55)] print:hidden">
      <button type="button" onClick={onBack} className={lsWhiteBtn} data-testid={`${testId}-back`}>
        <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{t(lang, "pa.back", "Back")}
      </button>
      <h1 className="m-0 flex items-center gap-2 text-base font-extrabold leading-tight text-white [&_svg]:h-[18px] [&_svg]:w-[18px]">{icon}{title}</h1>
      {role ? <div className="flex items-center [&_[data-testid=tb-scope]>button]:h-[30px] [&_[data-testid=tb-scope]>button]:rounded-full [&_[data-testid=tb-scope]>button]:border-white [&_[data-testid=tb-scope]>button]:px-3 [&_[data-testid=tb-scope]>button]:text-xs [&_[data-testid=tb-scope]>button]:text-slate-800">{role}</div> : null}
      <span className="hidden flex-1 lg:block" />
      {onSearch ? <label className="relative block w-full sm:w-60">
        <span className="sr-only">{searchPlaceholder}</span>
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
        <input type="search" value={search ?? ""} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder} data-testid={`${testId}-search`}
          className="h-[34px] w-full rounded-lg border-0 bg-white pe-3 ps-8 text-[12.5px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60" />
      </label> : null}
      <div className="flex flex-wrap items-center gap-1.5 [&_[data-testid=view-mode-toggle]]:border-white/30">
        {children}
        {actions && actions.length ? <LsMenu testId={`${testId}-actions`} icon={<MoreVertical className="h-3.5 w-3.5" aria-hidden />} label={t(lang, "pa.actions", "Actions")} items={actions} /> : null}
        {onClose && !onBack ? <button type="button" onClick={onClose} title={t(lang, "pa.close", "Close")} aria-label={t(lang, "pa.close", "Close")} data-testid={`${testId}-close`}
          className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-lg border border-white bg-white text-[#b91c1c] hover:bg-rose-50">
          <X className="h-4 w-4" aria-hidden />
        </button> : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ cards */

export function LsCards({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 print:hidden">{children}</div>;
}

export function LsCard({ title, sub, color, children, testId }: { title: ReactNode; sub?: ReactNode; color: string; children?: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="flex min-w-0 flex-col gap-2 rounded-xl border border-t-[3px] border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900" style={{ borderTopColor: color }}>
      <div>
        <h3 className="m-0 break-words text-[13.5px] font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
        {sub ? <p className="m-0 break-words text-[11.5px] text-slate-500">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Three figures side by side, each with a coloured start line. */
export function LsKpis({ items }: { items: Array<{ label: ReactNode; value: ReactNode; note?: ReactNode; color: string }> }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((k, i) => (
        <div key={i} className="min-w-0 border-s-2 ps-2" style={{ borderColor: k.color }}>
          <small className="block break-words text-[10.5px] font-extrabold uppercase text-slate-500">{k.label}</small>
          <b className="block break-words text-[19px] font-extrabold leading-tight tabular-nums" style={{ color: k.color }} dir="ltr">{k.value}</b>
          {k.note != null && k.note !== "" ? <i className="block break-words text-[11px] not-italic text-slate-500">{k.note}</i> : null}
        </div>
      ))}
    </div>
  );
}

/** label · value rows (optional coloured dot). */
export function LsRows({ rows }: { rows: Array<{ label: ReactNode; value: ReactNode; dot?: string; key?: string }> }) {
  return (
    <div>
      {rows.map((r, i) => (
        <div key={r.key ?? i} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1 text-[13px] last:border-0 dark:border-slate-800">
          <span className="flex min-w-0 items-center gap-[7px] break-words text-slate-700 dark:text-slate-300">{r.dot ? <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.dot }} /> : null}{r.label}</span>
          <b className="text-end tabular-nums text-slate-900 dark:text-slate-100">{r.value}</b>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ table */

/** Coloured table heading: title · count badge · chips on the end side. */
export function LsTableTitle({ title, count, chips, testId }: { title: ReactNode; count: ReactNode; chips?: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex flex-wrap items-center gap-2.5 border-b-[3px] border-[#4f46e5] bg-[linear-gradient(90deg,#eef2ff,#fff)] px-3.5 py-2.5 dark:bg-none">
      <h2 className="m-0 bg-[linear-gradient(90deg,#4338ca,#0e7490)] bg-clip-text text-base font-black tracking-[0.2px] text-transparent">{title}</h2>
      <span className="rounded-full bg-[#4f46e5] px-2.5 py-px text-xs font-extrabold text-white">{count}</span>
      {chips ? <div className="ms-auto flex flex-wrap items-center gap-2">{chips}</div> : null}
    </div>
  );
}

export function LsChip({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs text-slate-600 [&_b]:text-slate-900">{children}</span>;
}

export function LsPanel({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">{children}</div>;
}

/** Table classes: full grid lines on every cell, grouped header row, first column of a group with a darker line. */
export const lsTable = "w-full border-collapse text-[13px] [&_td]:border [&_td]:border-slate-300 [&_th]:border [&_th]:border-slate-300 dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700";
export const lsTh = "bg-[#eff6ff] px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 whitespace-nowrap dark:bg-slate-800 dark:text-slate-100";
export const lsThN = cn(lsTh, "text-end");
export const lsTd = "px-[7px] py-[9px] align-top";
export const lsTdN = cn(lsTd, "text-end tabular-nums whitespace-nowrap");
/** first column of a group (TOTAL / ROUTE / LOADED / BALANCE / Status) */
export const lsG1 = "!border-s-2 !border-s-slate-500";
export const lsGroupTh = "px-[5px] py-[5px] text-center text-[11px] font-extrabold uppercase tracking-[0.4px]";

export function LsSub({ children, className }: { children: ReactNode; className?: string }) {
  return <small className={cn("block text-[11.5px] text-slate-500", className)}>{children}</small>;
}

/** Header cell: label with a small second line. */
export function LsHead({ label, sub, numeric, className }: { label: ReactNode; sub?: ReactNode; numeric?: boolean; className?: string }) {
  return (
    <th className={cn(numeric ? lsThN : lsTh, className)}>
      {label}
      {sub ? <small className="block text-[10.5px] font-bold text-slate-500">{sub}</small> : null}
    </th>
  );
}

/** Quantity cell: big number, packing below. */
export function LsQty({ qty, unit, tone = "slate", className, extra }: { qty: number; unit: ReactNode; tone?: "slate" | "blue" | "red" | "green"; className?: string; extra?: ReactNode }) {
  const c = { slate: "text-slate-900 dark:text-slate-100", blue: "text-[#1d4ed8]", red: "text-[#b91c1c]", green: "text-[#047857]" }[tone];
  return (
    <td className={cn(lsTdN, className)}>
      <div className={cn("text-[13.5px] font-extrabold", c)} dir="ltr">{fmtN(qty)}</div>
      <small className="block text-[10.5px] font-extrabold uppercase tracking-[0.3px] text-slate-500">{unit}</small>
      {extra}
    </td>
  );
}

/** Weight cell: gross, net below. */
export function LsWeight({ gross, net, tone = "slate", className }: { gross: number; net: number; tone?: "slate" | "blue" | "red" | "green"; className?: string }) {
  const c = { slate: "text-slate-700 dark:text-slate-300", blue: "text-[#1d4ed8]", red: "text-[#b91c1c]", green: "text-[#047857]" }[tone];
  return (
    <td className={cn(lsTdN, className)}>
      <div className={c} dir="ltr">{fmtN(gross)}</div>
      <small className="block text-[11.5px] text-slate-500" dir="ltr">{fmtN(net)}</small>
    </td>
  );
}

/** Money cell: one line per figure — label, then the amount in the bill currency and in the final currency. */
export function LsMoney({ lines, purchaseCur, finalCur, className }: { lines: Array<{ label: ReactNode; p: number; f: number; tone?: "slate" | "green" | "red" | "blue"; bold?: boolean }>; purchaseCur: string; finalCur: string; className?: string }) {
  const c = { slate: "text-slate-900 dark:text-slate-100", green: "text-[#047857]", red: "text-[#b91c1c]", blue: "text-[#1d4ed8]" };
  return (
    <td className={cn(lsTdN, "min-w-[150px]", className)}>
      {lines.map((l, i) => (
        <div key={i} className={i > 0 ? "mt-1" : undefined}>
          <small className="block text-[10.5px] font-extrabold uppercase tracking-[0.3px] text-slate-500">{l.label}</small>
          <div className={cn("text-[13px]", l.bold ? "font-extrabold" : "font-bold", c[l.tone || "slate"])} dir="ltr">{fmtN(l.p)} <span className="text-[10.5px] font-bold text-slate-500">{purchaseCur}</span></div>
          {finalCur && finalCur !== purchaseCur ? <small className="block text-[11.5px] text-slate-500" dir="ltr">{fmtN(l.f)} {finalCur}</small> : null}
        </div>
      ))}
    </td>
  );
}

/** Country (bold) · port · 📅 date — "—" for anything not stored. */
export function LsPlace({ country, port, date, className }: { country: string; port: string; date: string; className?: string }) {
  return (
    <td className={cn(lsTd, "whitespace-nowrap", className)}>
      <b className="block text-[12.5px]">{country || "—"}</b>
      <LsSub>{port || "—"}</LsSub>
      <small className="mt-0.5 block text-[11.5px] font-bold text-slate-700 dark:text-slate-300"><span aria-hidden>📅 </span><span dir="ltr">{date || "—"}</span></small>
    </td>
  );
}

/** P / S account lines. */
export function LsAccounts({ p, s }: { p: { no: string; name: string }; s: { no: string; name: string } }) {
  const line = (tag: string, cls: string, a: { no: string; name: string }) => (
    <div className="break-words">
      <em className={cn("inline-block w-[14px] font-extrabold not-italic", cls)}>{tag}</em>
      {a.no ? <b className="me-1">{a.no}</b> : null}{a.name || (a.no ? "" : "—")}
    </div>
  );
  return (
    <td className={cn(lsTd, "min-w-[190px] max-w-[240px] text-[11.5px] leading-[1.45]")}>
      {line("P", "text-[#1d4ed8]", p)}
      <div className="mt-[3px]">{line("S", "text-[#047857]", s)}</div>
    </td>
  );
}

/** Branch cell, role-wise: Super Admin = short code with "Country › Main branch › City branch" on hover; Country Admin = branch name. */
export function LsBranch({ level, code, name, path }: { level: LsLevel; code: string; name: string; path: string }) {
  if (level === "super") {
    return (
      <td className={cn(lsTd, "whitespace-nowrap")}>
        <b tabIndex={0} title={path} className="group relative cursor-help border-b border-dotted border-slate-500">
          {code || name || "—"}
          {path ? <span role="tooltip" className="pointer-events-none absolute start-0 top-[calc(100%+6px)] z-20 hidden whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white group-hover:block group-focus:block">{path}</span> : null}
        </b>
      </td>
    );
  }
  return <td className={cn(lsTd, "whitespace-nowrap")}><b>{name || code || "—"}</b></td>;
}

/** Status: pill + progress bar + small lines. */
export function LsStatus({ tone, label, pct, lines, className }: { tone: "pending" | "partial" | "full"; label: ReactNode; pct: number; lines: ReactNode[]; className?: string }) {
  const pill = { pending: "bg-[#fee2e2] text-[#b91c1c]", partial: "bg-[#fef3c7] text-[#b45309]", full: "bg-[#d1fae5] text-[#047857]" }[tone];
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return (
    <td className={cn(lsTd, "min-w-[128px]", className)}>
      <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11px] font-extrabold", pill)}>{label}</span>
      <div className="mb-[3px] mt-1.5 h-1.5 w-[120px] overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><i className="block h-full bg-[linear-gradient(90deg,#2563eb,#059669)]" style={{ width: `${p}%` }} /></div>
      {lines.map((l, i) => <small key={i} className="block whitespace-nowrap text-[11.5px] text-slate-500">{l}</small>)}
    </td>
  );
}

export const lsIconBtn = "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";

export const fmtN = (n: unknown) => {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
};
export const fmt2 = (n: unknown) => {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
export const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/* ── Owner demo 26-Dec 14:19: 3-step amounts, loading numbers, user column, columns kept in place while scrolling ── */

/** Grid table whose first columns stay in place while the rest scrolls (separate borders so the frozen cells keep their lines). */
export const lsTableSticky =
  "w-full border-separate border-spacing-0 text-[13px] border-s border-t border-slate-300 dark:border-slate-700 [&_td]:border-e [&_td]:border-b [&_th]:border-e [&_th]:border-b [&_td]:border-slate-300 [&_th]:border-slate-300 dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700";
/** A frozen cell (mark it with data-ls-sticky so useLsSticky can place it). */
export const lsStickyTd = "sticky z-[2] bg-white dark:bg-slate-900";
export const lsStickyTh = "sticky z-[4] bg-[#eff6ff] dark:bg-slate-800";
/** Last frozen column: a thick line shows where scrolling starts. */
export const lsStickyEdge = "shadow-[inset_-3px_0_0_#6366f1] rtl:shadow-[inset_3px_0_0_#6366f1]";

/** Places the frozen cells: each row's cells marked data-ls-sticky get an inline start offset = widths of the frozen cells before them. */
export function useLsSticky(deps: unknown[]) {
  // a callback ref, so the offsets are set again whenever the table is mounted anew (e.g. back from a detail screen)
  const [table, setTable] = useState<HTMLTableElement | null>(null);
  useEffect(() => {
    if (!table) return;
    const place = () => {
      const head = table.querySelector<HTMLTableRowElement>("thead tr[data-ls-head]");
      if (!head) return;
      const widths = Array.from(head.querySelectorAll<HTMLElement>("[data-ls-sticky]")).map((c) => c.getBoundingClientRect().width);
      const starts = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
      const rtl = getComputedStyle(table).direction === "rtl";
      table.querySelectorAll<HTMLTableRowElement>("tr").forEach((tr) => {
        tr.querySelectorAll<HTMLElement>("[data-ls-sticky]").forEach((cell, i) => {
          const v = `${tr.hasAttribute("data-ls-group") ? 0 : starts[i] ?? 0}px`;
          cell.style.left = rtl ? "" : v;
          cell.style.right = rtl ? v : "";
        });
      });
    };
    place();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(table);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, ...deps]);
  return setTable;
}

/** Three money cells — ① full amount · ② advance paid · ③ remaining — each in the bill currency with the final currency below. */
export function LsMoney3({ full, advance, remaining, purchaseCur, finalCur, fullTone = "slate", className, empty }: {
  full: { p: number | null; f: number | null }; advance: { p: number | null; f: number | null }; remaining: { p: number | null; f: number | null };
  purchaseCur: string; finalCur: string; fullTone?: "slate" | "blue" | "red" | "green"; className?: string; empty?: boolean;
}) {
  const c = { slate: "text-slate-900 dark:text-slate-100", green: "text-[#047857]", red: "text-[#b91c1c]", blue: "text-[#1d4ed8]" };
  const cell = (v: { p: number | null; f: number | null }, tone: keyof typeof c, extra?: string) => (
    <td className={cn(lsTdN, extra)}>
      {empty || v.p == null ? <span className="text-slate-400">—</span> : <>
        <div className={cn("text-[12.5px] font-extrabold", c[tone])} dir="ltr">{fmt2(v.p)} <span className="text-[10.5px] font-bold text-slate-500">{purchaseCur}</span></div>
        {finalCur && finalCur !== purchaseCur && v.f != null ? <small className="block text-[11px] text-slate-500" dir="ltr">{fmt2(v.f)} {finalCur}</small> : null}
      </>}
    </td>
  );
  return <>{cell(full, fullTone, className)}{cell(advance, "green")}{cell(remaining, "red")}</>;
}

/** Header cells for LsMoney3. */
export function LsMoney3Head({ lang, sub, className }: { lang: string; sub: ReactNode; className?: string }) {
  const tt = (k: string, fb: string) => t(lang as never, k as never, fb);
  return <>
    <LsHead numeric className={className} label={<>① {tt("lsx.col_full_amount", "Full amount")}</>} sub={sub} />
    <LsHead numeric label={<>② {tt("lsx.col_advance_paid", "Advance paid")}</>} sub={sub} />
    <LsHead numeric label={<>③ {tt("lsx.col_remaining", "Remaining")}</>} sub={sub} />
  </>;
}

/** Loading entries of one bill: only how many there are (a bill can have dozens); a click opens them, each with its number, date and four serials on hover. */
export function LsLoadingNos({ entries, emptyText, className }: { entries: Array<{ key: string; no: string; date: string; serials: string[] }>; emptyText: ReactNode; className?: string }) {
  const lang = useActiveLanguage();
  const [open, setOpen] = useState(false);
  const entry = t(lang, "lsx.entry" as never, "Entry");
  if (!entries.length) return <td data-ls-sticky className={cn(lsTd, lsStickyTd, "whitespace-nowrap", className)}><span className="font-bold text-slate-400">{emptyText}</span></td>;
  return (
    <td data-ls-sticky className={cn(lsTd, lsStickyTd, "whitespace-nowrap", className)}>
      <button type="button" data-testid="ls-entries" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[12px] font-bold text-[#7c3aed] hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
        <span dir="ltr">{entries.length}</span> {entries.length === 1 ? entry : t(lang, "lsx.entries" as never, "Entries")}
        <ChevronDown aria-hidden className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
      </button>
      {open ? <div className="mt-1.5 space-y-1.5">{entries.map((e, i) => (
        <div key={e.key}>
          <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">{entry} <span dir="ltr">{i + 1}</span></span>
          <b title={e.serials.join("\n")} className="cursor-help border-b border-dotted border-[#7c3aed] font-mono text-[#7c3aed]" dir="ltr">{e.no || "—"}</b>
          <LsSub><span dir="ltr">{e.date || "—"}</span></LsSub>
        </div>
      ))}</div> : null}
    </td>
  );
}

/** User cell (Branch users see who made the booking instead of the branch): code, name below. */
export function LsUser({ code, name }: { code: string; name: string }) {
  return <td className={cn(lsTd, "whitespace-nowrap")}><b dir="ltr">{code || name || "—"}</b>{code && name ? <LsSub>{name}</LsSub> : null}</td>;
}
