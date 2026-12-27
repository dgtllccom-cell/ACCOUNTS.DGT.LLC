"use client";

import { Fragment, type ReactNode } from "react";
import { billTotals, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { t } from "@/lib/i18n/ui";

export type ReportNeed = "amount" | "accounts" | "sent" | "with_admin" | "done";
export type ReportItem = { country: string; branch: string; kind: string; need: ReportNeed; bill: OrderExpenseBill };
type Pick = { country: string; branch?: string; need?: ReportNeed };
const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const group = (l: ReportItem[], of: (x: ReportItem) => string) => [...l.reduce((m, x) => m.set(of(x), [...(m.get(of(x)) ?? []), x]), new Map<string, ReportItem[]>())].sort((a, b) => b[1].length - a[1].length);

/** What the Super Admin sees of the bills (every country with its branches) and what a Country Admin sees (every branch with its kinds of bill): how many wait at each step, and the money that is and is not in the ledger. A number opens its bills. */
export function BillLevelReport({ lang, level, items, onPick }: { lang: string; level: "super" | "country"; items: ReportItem[]; onPick: (p: Pick) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f);
  const needs: Array<[ReportNeed, string, string]> = [["amount", tt("amount_not_written", "Amount not written"), "text-rose-700 dark:text-rose-300"], ["accounts", tt("accounts_open", "DR / CR not chosen"), "text-rose-700 dark:text-rose-300"], ["sent", tt("not_sent", "Not transferred"), "text-rose-700 dark:text-rose-300"], ["with_admin", tt("tab_admin", "In Roznamcha, not posted"), "text-amber-700 dark:text-amber-300"], ["done", tt("st_posted", "Posted"), "text-emerald-700 dark:text-emerald-300"]];
  const th = "px-3 py-2.5 align-bottom font-semibold", td = "px-3 py-2.5 align-top";
  const sum = (l: ReportItem[]) => { const s = billTotals(l.map((x) => x.bill)); return s.length ? s.map(([c, v]) => <span key={c} className="block whitespace-nowrap">{money(v)} {c}</span>) : <span className="text-slate-400">—</span>; };
  const row = (key: string, name: ReactNode, l: ReportItem[], pick: Pick | null, look: string) => { const done = l.filter((x) => x.need === "done"), open = l.filter((x) => x.need !== "done"); return (
    <tr key={key} data-testid="level-row" className={`border-b border-slate-100 dark:border-slate-800 ${look}`}>
      <td className={`${td} min-w-[170px]`}>{name}</td><td className={`${td} text-end tabular-nums`}>{l.length}</td>
      {needs.map(([id, label, ink]) => { const n = l.filter((x) => x.need === id).length; return <td key={id} className={`${td} text-end tabular-nums`}>{!n ? <span className="text-slate-400">0</span> : pick ? <button type="button" aria-label={`${label}: ${n}`} onClick={() => onPick({ ...pick, need: id })} className={`-m-1.5 min-w-8 rounded-lg p-1.5 text-end font-bold underline-offset-2 hover:bg-slate-100 hover:underline dark:hover:bg-slate-800 ${ink}`}>{n}</button> : <b className={ink}>{n}</b>}</td>; })}
      <td className={`${td} text-end tabular-nums text-rose-700 dark:text-rose-300`}>{sum(open)}</td><td className={`${td} text-end tabular-nums text-emerald-700 dark:text-emerald-300`}>{sum(done)}</td><td className={`${td} text-end font-bold tabular-nums`}>{sum(l)}</td>
    </tr>); };
  const link = (label: string, press: () => void, more: string) => <button type="button" onClick={press} className={`text-start hover:underline ${more}`}>{label}</button>;
  const country = level === "super" ? "" : group(items, (x) => x.country).length === 1 ? items[0]?.country ?? "" : "";
  return (
    <div className="overflow-x-auto"><table data-no-cards className="w-full border-collapse text-xs" data-testid={`report-${level}`}>
      <thead className="border-b border-blue-100 bg-blue-50 text-indigo-950 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200"><tr>
        <th className={`${th} !text-start`}>{level === "super" ? tt("lv_country_branch", "Country and Branch") : `${tt("lv_branch_kind", "Branch and Kind of Bill")}${country ? `, ${country}` : ""}`}</th><th className={`${th} !text-end`}>{tt("lv_bills", "Bills")}</th>
        {needs.map(([id, name]) => <th key={id} className={`${th} min-w-[84px] !whitespace-normal !text-end`}>{name}</th>)}<th className={`${th} !text-end`}>{tt("lv_open_sum", "Not Posted Amount")}</th><th className={`${th} !text-end`}>{tt("lv_done_sum", "Posted Amount")}</th><th className={`${th} !text-end`}>{tt("total", "Total")}</th></tr></thead>
      <tbody>{level === "super"
        ? group(items, (x) => x.country).map(([c, l]) => <Fragment key={c}>{row(c, link(c, () => onPick({ country: c }), "font-bold text-blue-800 dark:text-blue-300"), l, { country: c }, "bg-slate-50 font-bold dark:bg-slate-800/40")}
          {group(l, (x) => x.branch).map(([b, bl]) => row(`${c}|${b}`, link(b, () => onPick({ country: c, branch: b }), "ps-5 font-semibold"), bl, { country: c, branch: b }, ""))}</Fragment>)
        : group(items, (x) => `${x.country}|${x.branch}`).map(([k, l]) => { const { country: c, branch: b } = l[0]; return <Fragment key={k}>{row(k, link(b, () => onPick({ country: c, branch: b }), "font-bold text-blue-800 dark:text-blue-300"), l, { country: c, branch: b }, "bg-slate-50 font-bold dark:bg-slate-800/40")}
          {group(l, (x) => x.kind).length > 1 && group(l, (x) => x.kind).map(([kind, kl]) => row(`${k}|${kind}`, <span className="block ps-5 font-semibold">{kind}</span>, kl, null, ""))}</Fragment>; })}</tbody>
      <tfoot>{row("all", tt("total", "Total"), items, null, "bg-blue-50 font-bold text-indigo-950 dark:bg-slate-800 dark:text-slate-200")}</tfoot>
    </table></div>
  );
}
