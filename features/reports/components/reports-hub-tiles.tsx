"use client";

import React from "react";

/**
 * All Reports Hub (owner-approved demo, Dec 2026): every report category the login may open, as one row of flat tiles
 * above the Reports Center register. The list comes from the server (accessibleCategories), so nobody sees a tile
 * for a report he may not open. Navigation only.
 */
import Link from "next/link";
import type { Route } from "next";
import { BarChart3, Building2, CreditCard, FileText, Globe2, History, ListChecks, Ship, ShieldCheck, Trash2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

const ICON: Record<string, typeof Globe2> = {
  country: Globe2, branch: Building2, handover: FileText, payments: CreditCard, shipping: Ship,
  super_admin: ShieldCheck, audit: BarChart3, edit_history: History, deleted: Trash2, forms: ListChecks
};
const DESC: Record<string, string> = {
  country: "One country, all its branches",
  branch: "One branch",
  handover: "Journal / handover PDF",
  payments: "Receipts, payments, settlements",
  shipping: "Loads, customs, clearing",
  super_admin: "All countries and branches",
  audit: "Audit and monitoring",
  edit_history: "Every edit, +1 +2 +3 …",
  deleted: "Deleted records",
  forms: "Every form in the ERP"
};

export function ReportsHubTiles({ lang, items }: { lang: string; items: Array<{ key: string; href: string; labelKey: string; fallback: string }> }) {
  const s = useErpScreen("rc", lang as never);
  const tiles = items.filter((c) => c.key !== "center");
  if (!tiles.length) return null;
  return (
    <section dir={s.dir} data-testid="reports-hub" className="mb-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-2 text-sm font-black text-slate-900 dark:text-slate-100">{s.t("hub.title", "All Reports Hub")}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((c) => {
          const Icon = ICON[c.key] ?? FileText;
          return (
            <Link key={c.key} href={c.href as Route} data-testid={`rc-hub-${c.key}`}
              className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-2.5 transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-700 dark:hover:bg-slate-800">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Icon className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0">
                <b className="block text-xs font-extrabold text-slate-900 dark:text-slate-100">{s.tGlobal(c.labelKey, c.fallback)}</b>
                <small className="block text-[11px] text-slate-500">{s.t(`hub.${c.key}_desc`, DESC[c.key] ?? "")}</small>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
