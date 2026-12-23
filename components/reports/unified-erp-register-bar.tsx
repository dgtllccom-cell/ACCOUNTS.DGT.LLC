"use client";
import { CurrencyName } from "@/components/i18n/currency-name";
import { translateHeader } from "@/lib/i18n/table-headers";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ClipboardList,
  BadgeDollarSign,
  Building2,
  Calendar,
  Search,
  Printer,
  RotateCcw,
  Plus,
  MoreVertical,
  SlidersHorizontal
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { localizeCountryName } from "@/lib/i18n/country-names";

export interface UnifiedRegisterKpiData {
  totalRecords: number;
  draftCount: number;
  acceptedCount: number;
  transferredCount: number;
  completedCount: number;
  currency: string;
  totalAmount: number;
  acceptedAmount?: number;
  transferredAmount?: number;
  completedAmount?: number;
  totalBranches: number;
  activeBranches: number;
  inactiveBranches: number;
  thisMonthCreated: number;
  thisMonthAmount: number;
  thisMonthTransferred?: number;
  thisMonthCompleted?: number;
  quickInfo?: {
    currency?: string;
    exchangeRate?: string;
    company?: string;
    financialYear?: string;
    userName?: string;
    branchName?: string;
  };
}

export interface UnifiedErpRegisterBarProps {
  title: string;
  subtitle?: string;
  countries?: (string | { id: string; name: string })[];
  branches?: (string | { id: string; name: string })[];
  selectedCountry: string;
  selectedBranch: string;
  selectedStatus: string;
  onCountryChange: (val: string) => void;
  onBranchChange: (val: string) => void;
  onStatusChange: (val: string) => void;
  searchText: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  onPrint?: () => void;
  onResetRefresh?: () => void;
  primaryAction?: {
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
  };
  extraActions?: Array<{
    label: string;
    onClick: () => void;
  }>;
  kpiSummary: UnifiedRegisterKpiData;
  lockedCountry?: string;
  lockedBranch?: string;
  recordTypeName?: string; // e.g. "Bills", "Orders", "Entries"
  /** Extra label/value rows appended to the three cards (a page's own extra figures, so it needs no second row of tiles). */
  extraCardRows?: { bills?: Array<[React.ReactNode, React.ReactNode]>; month?: Array<[React.ReactNode, React.ReactNode]>; branches?: Array<[React.ReactNode, React.ReactNode]> };
}

function formatMoney(amount: number) {
  return Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function UnifiedErpRegisterBar({
  title,
  subtitle,
  countries = [],
  branches = [],
  selectedCountry,
  selectedBranch,
  selectedStatus,
  onCountryChange,
  onBranchChange,
  onStatusChange,
  searchText,
  onSearchChange,
  searchPlaceholder,
  onPrint,
  onResetRefresh,
  primaryAction,
  extraActions,
  kpiSummary,
  extraCardRows,
  lockedCountry,
  lockedBranch,
  recordTypeName
}: UnifiedErpRegisterBarProps) {
  const activeLang = useActiveLanguage();
  const [mounted, setMounted] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
    // Phones: the page header holds only Back + title. The filters and actions wrap into a block taller than the
    // screen there (an iPhone showed nothing but filters), so on narrow screens they stay inline with the register.
    const wide = typeof window === "undefined" || !window.matchMedia || window.matchMedia("(min-width: 768px)").matches;
    if (!wide) return;
    setTitleSlot(document.getElementById("erp-page-title-slot"));
    setActionsSlot(document.getElementById("erp-page-actions-slot"));
  }, []);

  const headerTitleNode = (
    <div className="flex flex-col justify-center leading-tight">
      <h1 className="text-xs font-black tracking-tight text-slate-900 dark:text-slate-100 sm:text-sm">
        {title}
      </h1>
      {subtitle && (
        <p className="hidden break-words text-[11px] font-medium text-slate-400 sm:block">
          {subtitle}
        </p>
      )}
    </div>
  );

  const countryList = countries.map((c) =>
    typeof c === "string" ? { id: c, name: c } : c
  );
  const branchList = branches.map((b) =>
    typeof b === "string" ? { id: b, name: b } : b
  );

  const activeFilters = [selectedCountry, selectedBranch, selectedStatus].filter(Boolean).length;
  const menuItems: Array<{ label: string; onClick: () => void }> = [
    ...(onPrint ? [{ label: t(activeLang, "common.print", "Print"), onClick: onPrint }] : []),
    ...(onResetRefresh ? [{ label: t(activeLang, "pb_register.reset_refresh", "Reset & Refresh"), onClick: onResetRefresh }] : []),
    ...(extraActions ?? []),
  ];
  const selectCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200";

  const headerControlsNode = (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {/* Search */}
      <div className="relative min-w-[170px] sm:min-w-[230px]">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={searchText}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder || t(activeLang, "pb_register.search_placeholder", "Search booking, supplier, branch...")}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white ps-8 pe-2.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>

      {/* Filters popup: the same country / branch / status filters */}
      <div className="relative">
        <button
          type="button"
          onClick={() => { setShowFilters((p) => !p); setShowMore(false); }}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
          <span>{t(activeLang, "common.filters", "Filters")}</span>
          {activeFilters > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-[10px] font-black text-white">{activeFilters}</span>}
        </button>
        {showFilters && (
          <div className="absolute end-0 top-full z-50 mt-1 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <select disabled={!!lockedCountry} value={selectedCountry} onChange={(e) => onCountryChange(e.target.value)} className={selectCls}>
              <option value="">{t(activeLang, "pb_register.select_country_all", "Select Country (All)")}</option>
              {countryList.map((c) => (
                <option key={c.id} value={c.id}>{localizeCountryName(c.name, activeLang)}</option>
              ))}
            </select>
            <select disabled={!!lockedBranch} value={selectedBranch} onChange={(e) => onBranchChange(e.target.value)} className={selectCls}>
              <option value="">{t(activeLang, "pb_register.select_branch_all", "Select Branch (All)")}</option>
              {branchList.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select value={selectedStatus} onChange={(e) => onStatusChange(e.target.value)} className={selectCls}>
              <option value="">{t(activeLang, "pb_register.select_status_all", "Select Status (All)")}</option>
              <option value="Draft">{t(activeLang, "pb_register.status_draft", "Draft")}</option>
              <option value="Accepted">{t(activeLang, "pb_register.status_accepted", "Accepted")}</option>
              <option value="Transferred">{t(activeLang, "pb_register.status_transferred", "Transferred")}</option>
              <option value="Completed">{t(activeLang, "pb_register.status_completed", "Completed")}</option>
            </select>
          </div>
        )}
      </div>

      {/* Primary Action Button */}
      {primaryAction && (
        <button
          type="button"
          onClick={primaryAction.onClick}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 transition"
        >
          {primaryAction.icon || <Plus className="h-3.5 w-3.5" />}
          <span>{primaryAction.label}</span>
        </button>
      )}

      {/* ⋮ More: print, reset & refresh and the page's extra actions */}
      {menuItems.length > 0 && (
        <div className="relative">
          <button
            type="button"
            data-testid="print-action"
            onClick={() => { setShowMore((prev) => !prev); setShowFilters(false); }}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label={t(activeLang, "common.more_options", "More Options")}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {showMore && (
            <div className="absolute end-0 top-full mt-1 z-50 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-800 dark:bg-slate-900">
              {menuItems.map((act, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setShowMore(false);
                    act.onClick();
                  }}
                  className="w-full text-start px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {act.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3.5 mb-4">
      {/* Portaled Header or Fallback Inline Header */}
      {mounted && titleSlot ? createPortal(headerTitleNode, titleSlot) : null}
      {mounted && actionsSlot ? createPortal(headerControlsNode, actionsSlot) : null}

      {!titleSlot && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
          {headerTitleNode}
          {headerControlsNode}
        </div>
      )}

      {/* ── 3 flat summary cards (same figures as before; one level, thin dividers, no inner boxes) ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Card 1: Bill summary + amounts by status */}
        <FlatCard tone="border-t-blue-600" icon={<ClipboardList className="h-4 w-4 text-blue-600" />} title={t(activeLang, "pb_register.card_bill_summary", "BILL SUMMARY")}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2">
            <span className="text-xs font-semibold text-slate-500">{recordTypeName ? translateHeader(activeLang, recordTypeName) : t(activeLang, "pb_register.total_bills", "Total Bills")}: <b className="text-slate-900 dark:text-slate-100">{kpiSummary.totalRecords}</b></span>
            <span className="font-mono text-lg font-black text-slate-900 dark:text-slate-100" dir="ltr"><CurrencyName code={kpiSummary.currency || "AED"} /> {formatMoney(kpiSummary.totalAmount)}</span>
          </div>
          <FlatRow dot="bg-slate-400" label={t(activeLang, "pb_register.status_draft", "Draft")} count={kpiSummary.draftCount} />
          <FlatRow dot="bg-orange-500" label={t(activeLang, "pb_register.accepted_not_transferred", "Accepted (Not Transferred)")} count={kpiSummary.acceptedCount} amount={formatMoney(kpiSummary.acceptedAmount ?? 0)} amountCls="text-red-600" />
          <FlatRow dot="bg-blue-600" label={t(activeLang, "pb_register.status_transferred", "Transferred")} count={kpiSummary.transferredCount} amount={formatMoney(kpiSummary.transferredAmount ?? 0)} />
          <FlatRow dot="bg-emerald-500" label={t(activeLang, "pb_register.status_completed", "Completed")} count={kpiSummary.completedCount} amount={formatMoney(kpiSummary.completedAmount ?? 0)} amountCls="text-emerald-600" />
          {(extraCardRows?.bills ?? []).map(([l, v], i) => <FlatRow key={`xb${i}`} label={l} text={v} />)}
        </FlatCard>

        {/* Card 2: This month */}
        <FlatCard tone="border-t-orange-500" icon={<Calendar className="h-4 w-4 text-orange-600" />} title={t(activeLang, "pb_register.card_this_month", "THIS MONTH")}>
          <FlatRow label={t(activeLang, "pb_register.bills_created", "Bills Created")} count={kpiSummary.thisMonthCreated} />
          <FlatRow label={<>{t(activeLang, "pb_register.amount_label", "Amount")} (<CurrencyName code={kpiSummary.currency || "AED"} />)</>} amount={formatMoney(kpiSummary.thisMonthAmount)} amountCls="text-blue-600" />
          <FlatRow label={t(activeLang, "pb_register.status_transferred", "Transferred")} count={kpiSummary.thisMonthTransferred ?? 0} />
          <FlatRow label={t(activeLang, "pb_register.status_completed", "Completed")} count={kpiSummary.thisMonthCompleted ?? 0} />
          {(extraCardRows?.month ?? []).map(([l, v], i) => <FlatRow key={`xm${i}`} label={l} text={v} />)}
        </FlatCard>

        {/* Card 3: Branches + register info */}
        <FlatCard tone="border-t-violet-600" icon={<Building2 className="h-4 w-4 text-violet-600" />} title={t(activeLang, "pb_register.card_branches", "BRANCHES")}>
          <FlatRow label={t(activeLang, "pb_register.total_branches", "Total Branches")} count={kpiSummary.totalBranches} />
          <FlatRow label={t(activeLang, "pb_register.active_branches", "Active Branches")} count={kpiSummary.activeBranches} />
          <FlatRow label={t(activeLang, "pb_register.inactive_branches", "Inactive Branches")} count={kpiSummary.inactiveBranches} />
          <FlatRow label={t(activeLang, "pb_register.currency", "Currency")} text={<CurrencyName code={kpiSummary.quickInfo?.currency || kpiSummary.currency || "AED"} />} />
          <FlatRow label={t(activeLang, "pb_register.company", "Company")} text={kpiSummary.quickInfo?.company || "DGT LLC"} />
          <FlatRow label={t(activeLang, "pb_register.financial_year", "Financial Year")} text={kpiSummary.quickInfo?.financialYear || "2026"} />
          {(extraCardRows?.branches ?? []).map(([l, v], i) => <FlatRow key={`xr${i}`} label={l} text={v} />)}
        </FlatCard>
      </div>
    </div>
  );
}

function FlatCard({ tone, icon, title, children }: { tone: string; icon: React.ReactNode; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`rounded-2xl border border-t-[3px] border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 ${tone}`}>
      <div className="mb-1.5 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-800">{icon}</span>
        <span className="break-words text-sm font-black text-slate-900 dark:text-slate-100">{title}</span>
      </div>
      <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">{children}</div>
    </div>
  );
}

function FlatRow({ label, count, amount, text, dot, amountCls }: { label: React.ReactNode; count?: number; amount?: string; text?: React.ReactNode; dot?: string; amountCls?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-400">
        {dot ? <i className={`h-1.5 w-1.5 flex-none rounded-full ${dot}`} /> : null}
        <span className="break-words">{label}</span>
      </span>
      <span className="flex items-baseline gap-2 text-end">
        {count !== undefined ? <b className="text-slate-900 dark:text-slate-100">{count}</b> : null}
        {amount !== undefined ? <span className={`font-mono font-bold ${amountCls ?? "text-slate-800 dark:text-slate-200"}`} dir="ltr">{amount}</span> : null}
        {text !== undefined ? <b className="break-words text-slate-800 dark:text-slate-200">{text}</b> : null}
      </span>
    </div>
  );
}
