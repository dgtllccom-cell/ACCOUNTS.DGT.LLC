"use client";

import { useState, type ReactNode } from "react";
import { Boxes, Building2, Globe2 } from "lucide-react";
import { DemoCard } from "@/components/ui/demo-card";
import { t as uiT } from "@/lib/i18n/ui";

/**
 * Owner-approved stock card trio (design demo):
 *  1. Purchase & Sales — 2×2 cells (bills, net weights), thin dividers only
 *  2. Remaining stock  — big KG, % pill, sold/remaining bar, 2 cells
 *  3. Places           — searchable list (countries or branches); click filters the table
 * Display only: every number comes from the page's existing totals.
 */
export type StockTotals = { bills?: number; lots?: number; qtyLabel: string; grossKg: number; netKg: number };
export type StockPlace = { key: string; name: string; value?: string; badge?: string | number; selected?: boolean; onClick?: () => void };

function Cell({ testId, dot, label, big, small }: { testId?: string; dot: string; label: ReactNode; big: ReactNode; small?: ReactNode }) {
  return (
    <div data-testid={testId} className="min-w-0 p-2.5">
      <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500">
        <span className={`h-1.5 w-1.5 flex-none rounded-full ${dot}`} />
        {label}
      </span>
      <b className="mt-0.5 block break-words font-mono text-lg font-black text-slate-900 dark:text-slate-100" dir="ltr">{big}</b>
      {small != null && <small className="block break-words font-mono text-[10.5px] text-slate-500" dir="ltr">{small}</small>}
    </div>
  );
}

export function StockDemoCards({
  lang,
  fmt,
  purchaseTitle,
  salesTitle,
  billsTitle,
  billsSub,
  purchase,
  sales,
  remaining,
  places,
  placesTitle,
  placesSub,
  placesSearch,
  allLabel,
  onAll,
  allActive,
  isCountry = true,
  testIds = {},
}: {
  lang: string;
  fmt: (n: number) => string;
  purchaseTitle: string;
  salesTitle: string;
  billsTitle: string;
  billsSub?: string;
  purchase?: StockTotals;
  sales?: StockTotals;
  remaining?: StockTotals;
  places?: StockPlace[];
  placesTitle?: string;
  placesSub?: string;
  placesSearch?: string;
  allLabel?: string;
  onAll?: () => void;
  allActive?: boolean;
  isCountry?: boolean;
  testIds?: Partial<Record<"wrap" | "bills" | "purchase" | "sales" | "remaining" | "places", string>>;
}) {
  const t = (key: string, fallback: string) => uiT(lang as never, ("sdc." + key) as never, fallback);
  const [q, setQ] = useState("");
  const pNet = purchase?.netKg ?? 0;
  const rNet = remaining?.netKg ?? 0;
  const remPct = pNet > 0 ? Math.max(0, Math.min(100, Math.round((rNet / pNet) * 100))) : 0;
  const showPlaces = Array.isArray(places);
  const shown = (places ?? []).filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className={`grid grid-cols-1 gap-3 ${showPlaces ? "md:grid-cols-3" : "md:grid-cols-2"}`} data-testid={testIds.wrap}>
      <DemoCard tone="blue" icon={<Building2 className="h-4 w-4" />} title={billsTitle} sub={billsSub} testId={testIds.bills}>
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
          <Cell testId={testIds.purchase} dot="bg-blue-600" label={purchaseTitle} big={`${t("bills", "Bills")}: ${purchase?.bills ?? 0}`} small={purchase?.qtyLabel || "0"} />
          <Cell testId={testIds.sales} dot="bg-emerald-500" label={salesTitle} big={`${t("bills", "Bills")}: ${sales?.bills ?? 0}`} small={sales?.qtyLabel || "0"} />
          <Cell dot="bg-blue-600" label={t("p_net", "Purchase Net Wt (Kg)")} big={fmt(purchase?.netKg ?? 0)} small={`${t("gross", "Gross")} ${fmt(purchase?.grossKg ?? 0)}`} />
          <Cell dot="bg-emerald-500" label={t("s_net", "Sales Net Wt (Kg)")} big={fmt(sales?.netKg ?? 0)} small={`${t("gross", "Gross")} ${fmt(sales?.grossKg ?? 0)}`} />
        </div>
      </DemoCard>

      <DemoCard
        tone="orange"
        icon={<Boxes className="h-4 w-4" />}
        title={t("remaining", "Remaining Stock")}
        sub={`${t("lots", "Lots")}: ${remaining?.lots ?? 0} · ${t("still_in_stock", "what is still in stock")}`}
        testId={testIds.remaining}
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <span className={`font-mono text-2xl font-black ${rNet < 0 ? "text-rose-600" : "text-slate-900 dark:text-slate-100"}`} dir="ltr">
            <small className="me-1 text-xs text-slate-500">KG</small>
            {fmt(rNet)}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {t("net_remaining", "Net remaining")} · {remPct}%
          </span>
        </div>
        <div className="my-2 flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <span className="h-full bg-emerald-600" style={{ width: pNet > 0 ? `${100 - remPct}%` : "0%" }} />
          <span className="h-full bg-orange-500" style={{ width: `${remPct}%` }} />
        </div>
        <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
          <Cell dot="bg-orange-500" label={t("remaining_qty", "Remaining Qty")} big={`${remaining?.lots ?? 0} ${t("lots", "Lots")}`} small={remaining?.qtyLabel || "0"} />
          <Cell dot="bg-rose-500" label={t("gross_kg", "Gross Wt (Kg)")} big={fmt(remaining?.grossKg ?? 0)} small={`${t("sold_net", "Sold net")} ${fmt(sales?.netKg ?? 0)}`} />
        </div>
      </DemoCard>

      {showPlaces && (
        <DemoCard
          tone="violet"
          icon={isCountry ? <Globe2 className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
          title={placesTitle ?? (isCountry ? t("countries", "Countries") : t("branches", "Branches"))}
          sub={placesSub ?? (isCountry ? t("click_country", "Click a country to open it") : t("click_branch", "Click a branch to open it"))}
          testId={testIds.places}
        >
          <div className="mb-1 flex items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={placesSearch ?? (isCountry ? t("search_country", "Search country…") : t("search_branch", "Search branch…"))}
              className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800"
            />
            {onAll && (
              <button
                type="button"
                onClick={onAll}
                className={`h-8 flex-none rounded-lg px-2 text-[11px] font-bold ${allActive ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-200"}`}
              >
                {allLabel}
              </button>
            )}
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
            {shown.length === 0 ? (
              <li className="py-2 text-xs text-slate-500">—</li>
            ) : (
              shown.map((p) => (
                <li key={p.key}>
                  <button
                    type="button"
                    aria-pressed={p.selected}
                    onClick={p.onClick}
                    className={`flex w-full min-w-0 items-center gap-2 py-2 text-start ${p.selected ? "bg-violet-50 dark:bg-violet-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}
                  >
                    <b className="min-w-0 flex-1 break-words text-xs text-slate-900 dark:text-slate-100">{p.name}</b>
                    {p.value && <b className="font-mono text-xs text-emerald-700 dark:text-emerald-300" dir="ltr">{p.value}</b>}
                    {p.badge != null && (
                      <span className="rounded-full bg-violet-50 px-1.5 text-[10.5px] font-bold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" dir="ltr">
                        {p.badge}
                      </span>
                    )}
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
