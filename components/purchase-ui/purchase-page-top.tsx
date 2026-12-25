"use client";

/**
 * Page top for the Purchase Booking and Local Purchase main pages (the approved reference layout):
 * title + Super Admin badge + breadcrumb, one toolbar (Reports, Filter, Search, Reset, Refresh, Apply, menu),
 * a reports panel, and three cards (Summary, Booking Status, Country Wise). Every figure is computed from the rows
 * the page already loaded, through the same computePayTotals() the approved header uses. No sample data.
 */

import { useState, type ReactNode } from "react";
import { ShoppingCart, SlidersHorizontal, RotateCcw, RefreshCw, ChevronDown, Crown, BarChart3, Globe2, ListChecks } from "lucide-react";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoRows, DemoTopBar, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import type { LucideIcon } from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { fmtInt, fmtMoney, fmtPct } from "@/lib/purchase-ui/money-unit";
import { computePayTotals, type PayRow } from "@/features/purchases/components/purchase-payments-approved-header";

export type PurchaseReportLink = { label: string; href: string };

/**
 * Optional wording for the cards and the country table. The caller passes text that is already translated (use tr(...));
 * when a value is omitted the Purchase Booking wording is used, so the Purchase page renders exactly as before.
 */
export type PurchasePageTopLabels = Partial<{
  summary: string;
  totalBills: string;
  totalAmount: string;
  totalPaid: string;
  balance: string;
  countryTitle: string;
  countryAmount: string;
}>;

export function PurchasePageTop({
  lang, title, superAdmin, breadcrumb, rows, countryRows, selectedCountry, onSelectCountry, rates, reports, search, onSearch, filterCount, onOpenFilters,
  onReset, onRefresh, onApply, loading, menu, labels, searchPlaceholder, advancedOnly = false, icon: Icon = ShoppingCart,
}: {
  lang: string;
  title: string;
  superAdmin: boolean;
  breadcrumb: string[];
  rows: PayRow[];
  /** Optional unfiltered-by-country-card rows so all countries remain visible & clickable when a country filter is active */
  countryRows?: PayRow[];
  selectedCountry?: string | null;
  onSelectCountry?: (country: string | null) => void;
  rates?: Record<string, number>;
  reports: PurchaseReportLink[];
  search: string;
  onSearch: (value: string) => void;
  filterCount: number;
  onOpenFilters: () => void;
  onReset: () => void;
  onRefresh: () => void;
  onApply: () => void;
  loading?: boolean;
  menu: ReactNode;
  labels?: PurchasePageTopLabels;
  /** already-translated placeholder for the toolbar search box (default: the translated "Search") */
  searchPlaceholder?: string;
  /** Expose only the shared search popup on opted-in registers. */
  advancedOnly?: boolean;
  /** page icon in the title row (default: the shopping cart used by Purchase Booking) */
  icon?: LucideIcon;
}) {
  const t = (label: string) => translateHeader(lang, label);
  const [reportsOpen, setReportsOpen] = useState(false);
  const m = computePayTotals(rows, rates);
  const countriesList = countryRows ? computePayTotals(countryRows, rates).countries : m.countries;
  const completed = rows.filter((r) => r.settled).length;
  const partial = rows.filter((r) => !r.settled && r.advance + r.remainingPaid + r.credit > 0.005).length;
  const pending = rows.filter((r) => !r.settled && r.advance + r.remainingPaid + r.credit <= 0.005).length;
  const totalBills = rows.length;
  const pct = (n: number): string => fmtPct(n, totalBills) ?? "—";

  return (
    <div className="space-y-3">
      {/* Thin demo top bar: title · Super Admin chip · breadcrumb, then one toolbar (Reports, Filter, Search, Reset, Refresh, Apply, menu) */}
      <DemoTopBar
        title={title}
        icon={<Icon aria-hidden="true" />}
        chips={[
          ...(superAdmin ? [<span key="sa" className="inline-flex items-center gap-1"><Crown aria-hidden="true" />{t("Super Admin View")}</span>] : []),
          <nav key="bc" aria-label="breadcrumb">{breadcrumb.join(" / ")}</nav>,
        ]}
        search={advancedOnly ? undefined : search}
        onSearch={advancedOnly ? undefined : onSearch}
        searchPlaceholder={searchPlaceholder ?? t("Search")}
        below={reportsOpen ? (
          <div className="grid w-full grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-4">
            {reports.map((r) => (
              <a key={r.href} href={r.href} className="rounded-lg px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15">
                {r.label}
              </a>
            ))}
          </div>
        ) : undefined}
      >
        <button type="button" onClick={() => setReportsOpen((v) => !v)} aria-expanded={reportsOpen} className={demoGhostBtn}>
          <BarChart3 className="h-4 w-4" aria-hidden="true" />
          {t("Reports")}
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button type="button" onClick={onOpenFilters} className={demoGhostBtn}>
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {t(advancedOnly ? "Advanced Search & Filter" : "Filter")}{filterCount ? ` (${filterCount})` : ""}
        </button>
        {!advancedOnly && <button type="button" onClick={onReset} className={demoGhostBtn}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{t("Reset")}
        </button>}
        <button type="button" onClick={onRefresh} className={demoGhostBtn} aria-label={t("Refresh")}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
        </button>
        {!advancedOnly && <button type="button" onClick={onApply} className={demoWhiteBtn}>
          {t("Apply")}
        </button>}
        {menu}
      </DemoTopBar>

      {/* Three cards */}
      <DemoCards>
        <DemoCard title={labels?.summary ?? t("Purchase Booking Summary")} icon={<ShoppingCart />} color={DEMO_CARD_COLORS[0]}>
          <DemoRows rows={[
            [labels?.totalBills ?? t("Total Bills"), fmtInt(totalBills)],
            [labels?.totalAmount ?? t("Total Purchase"), <span key="a" className="font-mono">{fmtMoney(m.unit, m.total)}</span>],
            [labels?.totalPaid ?? t("Total Paid"), <span key="p" className="font-mono">{fmtMoney(m.unit, m.paid)}</span>],
            [t("Finalized"), fmtInt(completed)],
            [t("Pending"), fmtInt(pending)],
            [labels?.balance ?? t("Balance (To Be Paid)"), <span key="b" className="font-mono font-black text-red-700">{fmtMoney(m.unit, m.due)}</span>],
          ]} />
        </DemoCard>

        <DemoCard title={t("Booking Status")} icon={<ListChecks />} color={DEMO_CARD_COLORS[1]}>
          <table className="w-full text-xs">
            <thead className="text-[10px] font-bold uppercase text-slate-500">
              <tr><th className="text-start py-1">{t("Status")}</th><th className="text-end py-1">{t("Bills")}</th><th className="text-end py-1">{t("% of Bills")}</th></tr>
            </thead>
            <tbody className="font-semibold text-slate-800 dark:text-slate-100">
              <StatusRow label={t("Completed")} n={completed} p={pct(completed)} dot="bg-emerald-500" />
              <StatusRow label={t("Partially Completed")} n={partial} p={pct(partial)} dot="bg-blue-500" />
              <StatusRow label={t("Pending")} n={pending} p={pct(pending)} dot="bg-amber-500" />
            </tbody>
          </table>
        </DemoCard>

        <DemoCard
          title={labels?.countryTitle ?? t("Country Wise Purchase Booking")}
          icon={<Globe2 />}
          color={DEMO_CARD_COLORS[2]}
          right={onSelectCountry && selectedCountry ? (
              <button
                type="button"
                onClick={() => onSelectCountry(null)}
                className="rounded-full border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-900 hover:bg-cyan-100 cursor-pointer"
              >
                {t("All Countries")} ×
              </button>
            ) : undefined}
        >
          {countriesList.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">{t("No records found.")}</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-[10px] font-bold uppercase text-slate-500">
                <tr><th className="text-start py-1">#</th><th className="text-start py-1">{t("Country")}</th><th className="text-end py-1">{t("Bills")}</th><th className="text-end py-1">{labels?.countryAmount ?? t("Purchase Amount")}</th></tr>
              </thead>
              <tbody className="font-semibold text-slate-800 dark:text-slate-100">
                {countriesList.map((c, i) => {
                  const clickable = Boolean(onSelectCountry && c.name !== "—");
                  const isActive = Boolean(selectedCountry && selectedCountry === c.name);
                  return (
                    <tr
                      key={c.name}
                      onClick={clickable ? () => onSelectCountry?.(isActive ? null : c.name) : undefined}
                      className={`border-t border-slate-100 ${clickable ? "cursor-pointer transition-colors hover:bg-cyan-50" : ""} ${isActive ? "bg-cyan-50 font-black text-cyan-950" : ""}`}
                    >
                      <td className="py-1 ps-1">{i + 1}</td>
                      <td className="py-1">{t(c.name)}</td>
                      <td className="py-1 text-end font-mono">{fmtInt(c.count)}</td>
                      <td className="py-1 pe-1 text-end font-mono">{c.text}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </DemoCard>
      </DemoCards>
    </div>
  );
}

function StatusRow({ label, n, p, dot }: { label: string; n: number; p: string; dot: string }) {
  return (
    <tr className="border-t border-slate-100">
      <td className="py-1"><span className="inline-flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden="true" />{label}</span></td>
      <td className="py-1 text-end font-mono">{fmtInt(n)}</td>
      <td className="py-1 text-end font-mono">{p}</td>
    </tr>
  );
}
