"use client";

import React, { useEffect, useState } from "react";
import { t } from "@/lib/i18n/ui";

const money = (value: number | null | undefined, currency?: string | null) => {
  if (value === null || value === undefined) return "—";
  const text = Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${text}` : text;
};
const signed = (value: number | null | undefined, currency?: string | null) => (value === null || value === undefined ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${money(Math.abs(value), currency)}`);
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
};

/**
 * "Edit history" under a posted bill: every correction made after transfer, newest first. Shows nothing until the
 * bill has been corrected at least once, and nothing for people who may not correct posted bills.
 */
export function PostedEditHistory({ lang, kind, orderId, reloadKey }: { lang: any; kind: "sales" | "purchase"; orderId: string; reloadKey?: number }) {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    if (!orderId) return undefined;
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/erp/posted-edit-history?kind=${kind}&id=${encodeURIComponent(orderId)}&lang=${encodeURIComponent(lang)}`, { credentials: "same-origin", cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (live) setRows(res.ok && Array.isArray(json?.data?.history) ? json.data.history : []);
      } catch { if (live) setRows([]); }
    })();
    return () => { live = false; };
  }, [kind, orderId, reloadKey]);
  if (!rows.length) return null;
  return (
    <section data-testid="posted-edit-history" className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-900 dark:bg-violet-950/20">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-black text-violet-900 dark:text-violet-200">
        {t(lang, "peh.title" as any)}
        <span className="rounded bg-violet-100 px-1.5 text-[11px] font-black text-violet-800 dark:bg-violet-900 dark:text-violet-100">{rows.length}</span>
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-start text-xs">
          <thead>
            <tr className="text-violet-900/80 dark:text-violet-200/80">
              <th className="p-1.5 text-start font-bold">{t(lang, "peh.when" as any)}</th>
              <th className="p-1.5 text-start font-bold">{t(lang, "peh.by" as any)}</th>
              <th className="p-1.5 text-start font-bold">{t(lang, "peh.kind" as any)}</th>
              <th className="p-1.5 text-start font-bold">{t(lang, "peh.change" as any)}</th>
              <th className="p-1.5 text-start font-bold">{t(lang, "peh.reason" as any)}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.at}-${index}`} data-testid="posted-edit-history-row" className="border-t border-violet-100 align-top dark:border-violet-900/50">
                <td className="whitespace-nowrap p-1.5">{when(row.at)}</td>
                <td className="p-1.5">{row.byName || "—"}</td>
                <td className="p-1.5">{t(lang, (row.kind === "accounts" ? "peh.kind_accounts" : "peh.kind_amount") as any)}</td>
                <td className="whitespace-nowrap p-1.5">
                  {row.kind === "amount" && row.from !== null && row.to !== null
                    ? <>{money(row.from, row.currency)} → {money(row.to, row.currency)} <b className={row.delta > 0 ? "text-emerald-700" : "text-rose-700"}>({signed(row.delta, row.currency)})</b></>
                    : signed(row.delta, row.currency)}
                  {row.serial ? <div className="text-[10px] text-slate-500">{t(lang, "peh.entry" as any)}: {row.serial}</div> : null}
                </td>
                <td className="p-1.5">{row.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
