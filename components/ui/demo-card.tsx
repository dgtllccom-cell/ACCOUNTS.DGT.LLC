"use client";

import type { ReactNode } from "react";

/**
 * Owner-approved card look (design demo): white card, coloured top line,
 * icon tile + title + one grey sub line, optional pill, then flat rows with
 * thin dividers. No boxes inside the card, text wraps (never "…").
 */
export type DemoTone = "blue" | "orange" | "green" | "violet" | "rose" | "teal" | "slate";

const TONE: Record<DemoTone, { bar: string; icon: string; tile: string }> = {
  blue: { bar: "border-t-blue-600", icon: "text-blue-600", tile: "bg-blue-50 dark:bg-blue-950/40" },
  orange: { bar: "border-t-orange-500", icon: "text-orange-600", tile: "bg-orange-50 dark:bg-orange-950/40" },
  green: { bar: "border-t-emerald-600", icon: "text-emerald-600", tile: "bg-emerald-50 dark:bg-emerald-950/40" },
  violet: { bar: "border-t-violet-600", icon: "text-violet-600", tile: "bg-violet-50 dark:bg-violet-950/40" },
  rose: { bar: "border-t-rose-500", icon: "text-rose-600", tile: "bg-rose-50 dark:bg-rose-950/40" },
  teal: { bar: "border-t-teal-600", icon: "text-teal-600", tile: "bg-teal-50 dark:bg-teal-950/40" },
  slate: { bar: "border-t-slate-500", icon: "text-slate-600", tile: "bg-slate-50 dark:bg-slate-800" },
};

export function DemoCard({
  tone = "blue",
  icon,
  title,
  sub,
  pill,
  children,
  className = "",
  testId,
}: {
  tone?: DemoTone;
  icon?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  pill?: ReactNode;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  const t = TONE[tone];
  return (
    <section
      data-testid={testId}
      className={`min-w-0 rounded-2xl border border-t-[3px] border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 ${t.bar} ${className}`}
    >
      <header className="mb-2 flex items-center gap-2.5">
        {icon && <span className={`grid h-9 w-9 flex-none place-items-center rounded-xl ${t.tile} ${t.icon}`}>{icon}</span>}
        <span className="min-w-0 flex-1">
          <b className="block break-words text-sm font-black text-slate-900 dark:text-slate-100">{title}</b>
          {sub && <small className="block break-words text-[11px] text-slate-500 dark:text-slate-400">{sub}</small>}
        </span>
        {pill && (
          <span className="flex-none rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            {pill}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

export function DemoRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">{children}</div>;
}

export function DemoRow({ label, value, valueClass = "", ltr }: { label: ReactNode; value: ReactNode; valueClass?: string; ltr?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <b className={`break-words text-end font-bold text-slate-900 dark:text-slate-100 ${valueClass}`} dir={ltr ? "ltr" : undefined}>
        {value}
      </b>
    </div>
  );
}

/** User block: initials circle + name + one grey line (role • scope). */
export function DemoWho({ name, sub }: { name?: string | null; sub?: ReactNode }) {
  const initials = (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className="mb-1 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
      <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-blue-700 text-xs font-black text-white">{initials}</span>
      <span className="min-w-0">
        <b className="block break-words text-sm text-slate-900 dark:text-slate-100">{name || "—"}</b>
        {sub && <small className="block break-words text-[11px] text-slate-500 dark:text-slate-400">{sub}</small>}
      </span>
    </div>
  );
}

/** Horizontal bar row: label · bar · value (e.g. Users by Role). */
export function DemoBarRow({ label, value, max, color = "bg-emerald-500" }: { label: ReactNode; value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-3 py-1.5 text-xs">
      <span className="w-2/5 min-w-0 break-words text-slate-500 dark:text-slate-400">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <span className={`block h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </span>
      <b className="w-8 text-end font-mono text-slate-900 dark:text-slate-100" dir="ltr">{value}</b>
    </div>
  );
}
