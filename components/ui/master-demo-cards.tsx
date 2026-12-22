"use client";

import { useState, type ReactNode } from "react";
import { Globe2, Layers, ListChecks } from "lucide-react";
import { DemoCard } from "@/components/ui/demo-card";
import { t as uiT } from "@/lib/i18n/ui";

/**
 * Owner-approved master-data card trio (design demo):
 *  1. Total records with a status bar and status cells
 *  2. "By …" list (category / type) — click filters the table
 *  3. Countries list with search — click filters the table
 * Display only: counts come from the rows the page already loaded.
 */
export type MasterStatus = { key: string; label: string; value: number; color: string };
export type MasterGroup = { key: string; label: string; value: number; color?: string; selected?: boolean; onClick?: () => void };

export function MasterDemoCards({
  lang,
  title,
  sub,
  total,
  statuses,
  groupTitle,
  groups,
  countries,
}: {
  lang: string;
  title: ReactNode;
  sub?: ReactNode;
  total: number;
  statuses: MasterStatus[];
  groupTitle: ReactNode;
  groups: MasterGroup[];
  countries?: MasterGroup[];
}) {
  const t = (key: string, fallback: string) => uiT(lang as never, ("mdc." + key) as never, fallback);
  const [q, setQ] = useState("");
  const shownCountries = (countries ?? []).filter((c) => !q.trim() || c.label.toLowerCase().includes(q.trim().toLowerCase()));
  const sumStatus = statuses.reduce((n, s) => n + s.value, 0);
  const DOTS = ["bg-blue-600", "bg-emerald-500", "bg-amber-500", "bg-violet-600", "bg-rose-500", "bg-teal-600", "bg-slate-500"];
  return (
    <div className={`grid grid-cols-1 gap-3 ${countries ? "md:grid-cols-3" : "md:grid-cols-2"}`} data-testid="master-3-cards">
      <DemoCard tone="blue" icon={<ListChecks className="h-4 w-4" />} title={title} sub={sub}>
        <div className="flex items-end justify-between gap-2">
          <span className="font-mono text-2xl font-black text-slate-900 dark:text-slate-100" dir="ltr">
            <small className="me-1 text-xs text-slate-500">{t("total", "Total")}</small>
            {total}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{t("records", "records")}</span>
        </div>
        <div className="my-2 flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {statuses.map((s) => (
            <span key={s.key} className={`h-full ${s.color}`} style={{ width: `${sumStatus > 0 ? (s.value / sumStatus) * 100 : 0}%` }} />
          ))}
        </div>
        <div className={`grid divide-x divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse ${statuses.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {statuses.map((s) => (
            <div key={s.key} className="min-w-0 p-2.5">
              <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500">
                <span className={`h-1.5 w-1.5 flex-none rounded-full ${s.color}`} />
                {s.label}
              </span>
              <b className="block font-mono text-lg font-black text-slate-900 dark:text-slate-100" dir="ltr">{s.value}</b>
            </div>
          ))}
        </div>
      </DemoCard>

      <DemoCard tone="violet" icon={<Layers className="h-4 w-4" />} title={groupTitle} sub={t("click_filter", "Click to filter the table")}>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
          {groups.length === 0 ? (
            <li className="py-2 text-xs text-slate-500">—</li>
          ) : (
            groups.map((g, i) => (
              <li key={g.key}>
                <button
                  type="button"
                  aria-pressed={g.selected}
                  onClick={g.onClick}
                  className={`flex w-full items-center gap-2 py-2 text-start text-xs ${g.selected ? "bg-violet-50 dark:bg-violet-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}
                >
                  <span className={`h-2 w-2 flex-none rounded-full ${g.color ?? DOTS[i % DOTS.length]}`} />
                  <b className="min-w-0 flex-1 break-words text-slate-900 dark:text-slate-100">{g.label}</b>
                  <span className="rounded-full bg-slate-100 px-2 text-[10.5px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">{g.value}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </DemoCard>

      {countries && (
      <DemoCard tone="teal" icon={<Globe2 className="h-4 w-4" />} title={t("countries", "Countries")} sub={t("click_country", "Click a country to open it")}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search_country", "Search country…")}
          className="mb-1 h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-teal-400 dark:border-slate-700 dark:bg-slate-800"
        />
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
          {shownCountries.length === 0 ? (
            <li className="py-2 text-xs text-slate-500">—</li>
          ) : (
            shownCountries.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  aria-pressed={c.selected}
                  onClick={c.onClick}
                  className={`flex w-full items-center gap-2 py-2 text-start text-xs ${c.selected ? "bg-teal-50 dark:bg-teal-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}
                >
                  <b className="min-w-0 flex-1 break-words text-slate-900 dark:text-slate-100">{c.label}</b>
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300" dir="ltr">{c.value} {t("records", "records")}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </DemoCard>
      )}
    </div>
  );
}

/** Count rows by a key → MasterGroup list (largest first). */
export function countBy<T>(rows: T[], keyOf: (r: T) => string | null | undefined, labelOf?: (k: string) => string): Array<{ key: string; label: string; value: number }> {
  const m = new Map<string, number>();
  rows.forEach((r) => {
    const k = keyOf(r);
    if (!k) return;
    m.set(k, (m.get(k) ?? 0) + 1);
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, label: labelOf ? labelOf(key) : key, value }));
}
