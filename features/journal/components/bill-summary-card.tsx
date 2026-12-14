"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type SummaryRow = [label: string, value: React.ReactNode, tone?: "good" | "bad" | "strong"];
export type SummaryBlock = { title: string; rows: SummaryRow[] };

const TONE = { good: "text-emerald-600 dark:text-emerald-400", bad: "text-rose-600 dark:text-rose-400", strong: "text-blue-700 dark:text-blue-300" };

/** The whole bill in one card: every figure appears once. */
export function BillSummaryCard({ title, note, blocks }: { title: string; note?: string; blocks: SummaryBlock[] }) {
  return (
    <section data-testid="bill-summary-card" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0c1427]">
      <header className="flex flex-wrap items-center justify-between gap-2 bg-[#1e40af] px-4 py-2 text-white">
        <span className="text-xs font-black uppercase tracking-wider">{title}</span>
        {note && <span className="text-[11px] font-bold">{note}</span>}
      </header>
      <div className="grid grid-cols-1 gap-px bg-slate-200 md:grid-cols-3 dark:bg-slate-800">
        {blocks.map((block) => (
          <div key={block.title} className="bg-white p-3 dark:bg-[#0c1427]">
            <h4 className="mb-1.5 border-b border-slate-100 pb-1 text-[11px] font-black uppercase tracking-wider text-blue-700 dark:border-slate-800 dark:text-blue-400">{block.title}</h4>
            <dl className="space-y-1 text-xs">
              {block.rows.map(([label, value, tone]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className={cn("text-end font-bold text-slate-800 dark:text-slate-200", tone && TONE[tone])} dir="auto">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Loading, transit and receiving as one table. */
export function BillRouteTable({ title, headings, stages }: { title: string; headings: [string, string, string, string]; stages: Array<{ stage: string; country?: string; port?: string; date?: string }> }) {
  return (
    <section data-testid="bill-route-table" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0c1427]">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:border-slate-800 dark:bg-[#091022] dark:text-slate-300">{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-100 text-[11px] font-black uppercase text-slate-600 dark:border-slate-800 dark:bg-[#0b1329] dark:text-slate-400">
              {headings.map((heading) => <th key={heading} className="px-3 py-2 text-start">{heading}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-semibold text-slate-800 dark:divide-slate-800/60 dark:text-slate-200">
            {stages.map((s) => (
              <tr key={s.stage}>
                <td className="px-3 py-2 font-black text-blue-700 dark:text-blue-400">{s.stage}</td>
                <td className="px-3 py-2">{s.country || "—"}</td>
                <td className="px-3 py-2">{s.port || "—"}</td>
                <td className="px-3 py-2 font-mono">{s.date || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
