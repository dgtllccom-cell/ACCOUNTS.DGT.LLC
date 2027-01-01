"use client";

import { printScreen } from "@/lib/reports/print-dom-fragment";
import React, { Fragment, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  Layers,
  Loader2,
  MoreVertical,
  Package,
  Plus,
  Printer,
  Send,
} from "lucide-react";
import { laneReportHref, sendLoadedToJournal } from "@/lib/purchases/lane-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Th } from "@/components/ui/translated-th";
import { ColumnsButton, GoodsLine, useColumnPrefs } from "@/components/design/table-tools";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import {
  UnifiedErpRegisterBar,
  type UnifiedRegisterKpiData,
} from "@/components/reports/unified-erp-register-bar";
import {
  destinationReference,
  parseDestination,
  shiftTargetOf,
} from "@/lib/loading/entry-model";
import { translateHeader } from "@/lib/i18n/table-headers";
import { pl } from "@/lib/reports/print-label";
import type { LoadingRegisterLocation, LoadingRegisterOrder } from "@/lib/sales/loading-pagination";
import {
  loadingProgress,
  loadingValues,
  NO_TRUCK_PREFIX,
  type LoadingRecord,
  type LoadingStatus,
} from "@/lib/sales/loading-workflow";
import type { LoadingText } from "./sales-loading-entry";
import { LoadingPapers, type LoadingPapersRequest } from "@/components/bill-check/loading-papers";
import { LoadingDocumentsDialog, LoadingDocumentsMenuItems, type LoadingDocRequest } from "@/components/invoices/loading-documents";
import { combineLoadingOverrides, salesLoadingOverride } from "@/lib/reports/trade-documents/loading-documents";

// ⚙ Columns of the Local Sales Loading queue table (keys; labels go through translateHeader).
const LQ_COLUMNS = ["Expand", "BILL NO. / DATE", "COUNTRY", "BRANCH NAME", "Purchase / Sales Accounts", "GOODS NAME (BRAND / SIZE)", "Origin", "ORIGINAL SALES", "TOTAL LOADED", "REMAINING TO LOAD", "LOADING STATUS", "ACTIONS"];

/** A loading recorded without a truck keeps a LOAD-… row key; it is never shown as a truck number. */
const truckLabel = (containerNumber?: string | null) => (!containerNumber || String(containerNumber).startsWith(NO_TRUCK_PREFIX) ? "—" : containerNumber);

export interface LocalSalesLoadingRow {
  order: LoadingRegisterOrder;
  records: LoadingRecord[];
  status: LoadingStatus;
}

export interface LocalSalesLoadingQueueViewProps {
  lang: string;
  dir: "ltr" | "rtl";
  tt: LoadingText;
  rows: LocalSalesLoadingRow[];
  locations: LoadingRegisterLocation[];
  canLoad: boolean;
  financials: boolean;
  isLoading: boolean;
  error: boolean;
  notice: boolean;
  complete: boolean;
  directOrderId: string;
  entryMissing: boolean;
  onExitDirectEntry: () => void;
  onRefresh: () => void;
  onOpenLoading: (orderId: string) => void;
  onOpenView: (orderId: string) => void;
  entryScreen: React.ReactNode;
  detailDialog: React.ReactNode;
}

function deriveCountryShort(name?: string | null): string {
  const s = String(name || "").toLowerCase();
  if (s.includes("emirates") || s.includes("uae") || s.includes("dubai")) return "AE";
  if (s.includes("pakistan")) return "PK";
  if (s.includes("afghanistan")) return "AF";
  if (s.includes("iran")) return "IR";
  if (s.includes("india")) return "IN";
  if (s.includes("china")) return "CN";
  if (s.includes("oman")) return "OM";
  return String(name || "AE").slice(0, 2).toUpperCase();
}

function formatBillDate(raw?: string | null): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw).slice(0, 10) || "—";
  return parsed.toLocaleDateString("en-GB");
}

function entryNumberText(record: LoadingRecord): string {
  return record.entry_no != null ? `LE-${String(record.entry_no).padStart(6, "0")}` : "—";
}

function totalByKey(
  goods: LoadingRegisterOrder["goods"],
  key: "quantity" | "gross" | "net"
): number {
  return goods.reduce((sum, line) => sum + Number(line[key] || 0), 0);
}

function loadedByKey(
  records: LoadingRecord[],
  key: "quantity" | "gross" | "net"
): number {
  return records.reduce(
    (sum, rec) => sum + rec.goods.reduce((inner, g) => inner + Number(g[key] || 0), 0),
    0
  );
}

export function LocalSalesLoadingQueueView({
  lang,
  dir,
  tt,
  rows,
  locations,
  canLoad,
  financials,
  isLoading,
  error,
  notice,
  complete,
  directOrderId,
  entryMissing,
  onExitDirectEntry,
  onRefresh,
  onOpenLoading,
  onOpenView,
  entryScreen,
  detailDialog,
}: LocalSalesLoadingQueueViewProps) {
  const th = (label: string) => translateHeader(lang, label);
  // ⚙ Columns (owner 25-Dec-2026: same table tools as the other Sales / Purchase registers) — expand toggle and Actions always shown.
  const lqColDefs = useMemo(() => LQ_COLUMNS.map((c, i) => ({ key: c, label: i === 0 ? "#" : th(c), locked: i === 0 || i === LQ_COLUMNS.length - 1 })), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const lqCols = useColumnPrefs("local-sales-loading-queue", lqColDefs);
  const lqOn = (index: number) => lqCols.isOn(LQ_COLUMNS[index]);

  const [selectedCountry, setSelectedCountry] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [docReq, setDocReq] = useState<LoadingDocRequest | null>(null);
  // Print opens the paper window; paperDoc is the document request behind it (other documents, or when the bill cannot be read)
  const [papers, setPapers] = useState<LoadingPapersRequest | null>(null);
  const [paperDoc, setPaperDoc] = useState<LoadingDocRequest | null>(null);
  const [journalBusy, setJournalBusy] = useState<string | null>(null);
  const [journalError, setJournalError] = useState("");
  // After loading: every saved loading of this bill goes to the P/S General Transfer Journal (one row per loading, never twice).
  const sendToJournal = async (orderId: string, recordIds: string[]) => {
    setJournalError("");
    setJournalBusy(orderId);
    try {
      const laneIds = await sendLoadedToJournal({ salesLoadingRecordIds: recordIds });
      window.location.assign(laneReportHref({ laneIds, action: "transfer", source: "local_sales" }));
    } catch (e) {
      setJournalError(e instanceof Error ? e.message : String(e));
    } finally {
      setJournalBusy(null);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-row-menu]")) {
        setOpenRowMenuId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const countries = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations) {
      if (loc.countryId && loc.country) map.set(loc.countryId, loc.country);
    }
    for (const { order } of rows) {
      if (order.countryId && order.country) map.set(order.countryId, order.country);
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [locations, rows]);

  const branches = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations) {
      if (selectedCountry && loc.countryId !== selectedCountry) continue;
      if (loc.mainBranchId && loc.mainBranch) map.set(loc.mainBranchId, loc.mainBranch);
    }
    for (const { order } of rows) {
      if (selectedCountry && order.countryId !== selectedCountry) continue;
      if (order.mainBranchId && order.mainBranch) map.set(order.mainBranchId, order.mainBranch);
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [locations, rows, selectedCountry]);

  const filteredRows = useMemo(() => {
    let result = rows;
    if (selectedCountry) {
      result = result.filter((r) => r.order.countryId === selectedCountry);
    }
    if (selectedBranch) {
      result = result.filter(
        (r) =>
          r.order.mainBranchId === selectedBranch || r.order.cityBranchId === selectedBranch
      );
    }
    if (selectedStatus) {
      if (selectedStatus === "Completed" || selectedStatus === "loaded") {
        result = result.filter((r) => r.status === "loaded");
      } else if (selectedStatus === "Draft" || selectedStatus === "Accepted") {
        result = [];
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(({ order, records }) => {
        const goodsText = order.goods
          .map((g) => `${g.goods} ${g.brand} ${g.size} ${g.lot}`)
          .join(" ");
        const trucksText = records
          .map((rec) => `${rec.container_number} ${rec.details?.vehicle || ""} ${rec.details?.driver || ""} ${entryNumberText(rec)}`)
          .join(" ");
        return [
          order.bookingNo,
          order.contractNo,
          order.customer,
          order.country,
          order.mainBranch,
          order.cityBranch,
          order.salesCR.join(" "),
          order.purchaseDR.join(" "),
          goodsText,
          trucksText,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
    }
    return result;
  }, [rows, selectedCountry, selectedBranch, selectedStatus, searchQuery]);

  const loadingTotals = useMemo(() => {
    let ordered = 0;
    let loaded = 0;
    for (const { order, records } of filteredRows) {
      const bookedQty = totalByKey(order.goods, "quantity");
      const loadedQty = loadedByKey(records, "quantity");
      ordered += bookedQty;
      loaded += Math.min(bookedQty, loadedQty);
    }
    const remaining = Math.max(0, ordered - loaded);
    const progressPct = ordered > 0 ? Math.min(100, Math.round((loaded / ordered) * 100)) : 0;
    return { ordered, loaded, remaining, progressPct };
  }, [filteredRows]);

  const countryGroups = useMemo(() => {
    const map: Record<
      string,
      {
        countryName: string;
        currency: string;
        rows: LocalSalesLoadingRow[];
        totalAmount: number;
      }
    > = {};

    for (const row of filteredRows) {
      const cName = row.order.country || "—";
      const curr = row.order.finalCurrency || "AED";
      const val = financials ? loadingValues(row.order, row.records).total : 0;
      if (!map[cName]) {
        map[cName] = { countryName: cName, currency: curr, rows: [], totalAmount: 0 };
      }
      map[cName].rows.push(row);
      map[cName].totalAmount += val;
    }

    return Object.values(map);
  }, [filteredRows, financials]);

  const primaryCurrency = useMemo(
    () =>
      filteredRows.find((r) => r.order.finalCurrency)?.order.finalCurrency ||
      rows.find((r) => r.order.finalCurrency)?.order.finalCurrency ||
      "AED",
    [filteredRows, rows]
  );

  const kpiSummary: UnifiedRegisterKpiData = useMemo(() => {
    const completedRows = filteredRows.filter((r) => r.status === "loaded");
    const totalAmount = financials
      ? filteredRows.reduce((sum, r) => sum + loadingValues(r.order, r.records).total, 0)
      : 0;
    const completedAmount = financials
      ? completedRows.reduce((sum, r) => sum + loadingValues(r.order, r.records).total, 0)
      : 0;

    return {
      totalRecords: rows.length,
      draftCount: 0,
      acceptedCount: 0,
      transferredCount: filteredRows.length,
      completedCount: completedRows.length,
      currency: primaryCurrency,
      totalAmount,
      acceptedAmount: 0,
      transferredAmount: totalAmount,
      completedAmount,
      totalBranches: Math.max(branches.length, 1),
      activeBranches: Math.max(branches.length, 1),
      inactiveBranches: 0,
      thisMonthCreated: filteredRows.length,
      thisMonthAmount: totalAmount,
      thisMonthTransferred: filteredRows.length,
      thisMonthCompleted: completedRows.length,
      quickInfo: {
        currency: primaryCurrency,
        exchangeRate: "3.6725",
        company: "DGT LLC",
        financialYear: String(new Date().getFullYear()),
      },
    };
  }, [filteredRows, rows.length, financials, primaryCurrency, branches.length]);

  const printRows = useMemo(
    () =>
      countryGroups.flatMap((cg) =>
        cg.rows.map(({ order, records, status }) => {
          const booked = totalByKey(order.goods, "quantity");
          const loaded = loadedByKey(records, "quantity");
          const grossWt = totalByKey(order.goods, "gross");
          const netWt = totalByKey(order.goods, "net");
          const unit = order.goods[0]?.unit || "Cartons";
          const totalCost = financials ? loadingValues(order, records).total : 0;
          const statusLabel =
            status === "loaded"
              ? th("FULLY LOADED")
              : status === "partial"
                ? th("PARTIALLY LOADED")
                : th("PENDING LOADING");
          const latestRecord = records[records.length - 1];
          const truckDriver = [
            latestRecord?.details?.vehicle || truckLabel(latestRecord?.container_number),
            latestRecord?.details?.driver,
          ]
            .filter(Boolean)
            .join(" / ");

          return {
            voucher_no: order.bookingNo,
            date: order.orderDate || "",
            branch_name: order.mainBranch || "",
            country_name: order.country || "",
            sales_acc: order.salesCR.join(" / "),
            customer_acc: order.customer || "",
            goods_name: order.goods.map((g) => g.goods).filter(Boolean).join(", "),
            origin: order.loadingCountry || "Local",
            qty: booked,
            loaded_qty: loaded,
            unit,
            gross_wt: grossWt,
            net_wt: netWt,
            currency: order.finalCurrency || cg.currency,
            total_cost: totalCost,
            destination: truckDriver,
            status: statusLabel,
          } as Record<string, unknown>;
        })
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [countryGroups, financials, lang]
  );

  const entryDestinationText = (record: LoadingRecord): string => {
    const d = parseDestination(record.details?.destination);
    if (!d) return "—";
    if (d.kind === "warehouse") {
      return `${tt("lent.to_warehouse", "To warehouse")}: ${d.warehouse?.name || "—"}`;
    }
    if (d.kind === "shift") {
      return `${tt("lent.shifted_to", "Shifted to")} ${d.shift?.toTruckNo || "—"}`;
    }
    const mode = d.export?.mode;
    const ref = destinationReference(d);
    return `${tt("lent.export_by", "Export — {mode}").replace("{mode}", mode ? tt(`lent.mode_${mode}`, mode) : "")}${ref ? ` · ${ref}` : ""}`;
  };

  const entryShifted = (record: LoadingRecord): boolean => {
    const d = parseDestination(record.details?.destination);
    const truckNo = record.details?.vehicle || truckLabel(record.container_number);
    return !!shiftTargetOf(d, truckNo);
  };

  const pageTitle = th("LOCAL SALES LOADING QUEUE");
  const tableTitle = th("TRANSACTION LOG & SEARCH REPORT (LOCAL SALES LOADING)");

  return (
    <div
      dir={dir}
      data-testid="sales-loading-dashboard"
      className="min-h-screen space-y-5 bg-slate-50/50 p-4 text-slate-900 sm:p-6 dark:bg-slate-950 dark:text-slate-100"
    >
      {journalError && (
        <div role="alert" data-testid="ls-journal-error" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{journalError}</div>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {tt("sales_loading.saved", "Sales Loading saved")}
        </p>
      )}
      {(error || (!isLoading && entryMissing)) && (
        <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          {error
            ? tt("sales_loading.load_error", "Sales Loading is unavailable. Refresh to try again.")
            : tt("", "Loading is not available for this Local Sale.")}
          {directOrderId && (
            <button
              type="button"
              className="ms-3 inline-flex items-center rounded-full border border-rose-300 bg-white px-3 py-1 text-xs font-bold text-rose-800"
              onClick={onExitDirectEntry}
            >
              {tt("plrf.back_to_dashboard", "Dashboard")}
            </button>
          )}
        </div>
      )}
      {!complete && (
        <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {translateHeader(lang, "Only part of this scope is shown. Narrow by country, branch, booking or date for complete totals.")}
        </p>
      )}

      {/* 5 KPI Summary Cards & Unified Filter Bar (matching Local Purchase Loading Queue) */}
      <UnifiedErpRegisterBar
        title={pageTitle}
        subtitle={tt("lpjr.subtitle", "ERP Master Console — Multi-Country Reporting")}
        countries={countries}
        branches={branches}
        selectedCountry={selectedCountry}
        selectedBranch={selectedBranch}
        selectedStatus={selectedStatus}
        onCountryChange={(val) => {
          setSelectedCountry(val);
          setSelectedBranch("");
        }}
        onBranchChange={setSelectedBranch}
        onStatusChange={setSelectedStatus}
        searchText={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={tt("sales_loading.search", "Search bill, customer, goods…")}
        onResetRefresh={() => {
          setSelectedCountry("");
          setSelectedBranch("");
          setSelectedStatus("");
          setSearchQuery("");
          onRefresh();
        }}
        primaryAction={{
          label: th("NEW LOCAL SALE"),
          onClick: () => {
            window.location.assign("/dashboard/sales/local-sales");
          },
        }}
        kpiSummary={kpiSummary}
        recordTypeName={th("TOTAL LOADING BILLS")}
      />

      {/* Loading Dashboard 3 Compact Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {th("TOTAL ORDERED")}
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-black text-slate-900 dark:text-white">
              {loadingTotals.ordered.toLocaleString()}
            </span>
            <span className="text-[11px] font-bold text-slate-400">Units</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            {th("TOTAL LOADED")}
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {loadingTotals.loaded.toLocaleString()}
            </span>
            <span className="text-[11px] font-bold text-emerald-500">
              {loadingTotals.progressPct}%
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
            {th("REMAINING TO LOAD")}
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-black text-rose-600 dark:text-rose-400">
              {loadingTotals.remaining.toLocaleString()}
            </span>
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${loadingTotals.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Transaction Log & Search Report Table (Matching Local Purchase Loading Queue) */}
      <Card className="overflow-hidden rounded-xl border border-slate-200 shadow-sm dark:border-slate-800">
        <CardHeader className="border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {tableTitle}
              </CardTitle>
            </div>
            <div className="flex items-center gap-3">
              {!isLoading && (
                <JournalPrintButton
                  variant="menu"
                  title={tableTitle}
                  columns={[
                    { key: "voucher_no", label: th("VOUCHER NO"), align: "center" },
                    { key: "date", label: th("DATE"), align: "center", format: "date" },
                    { key: "branch_name", label: th("BRANCH NAME") },
                    { key: "country_name", label: th("COUNTRY") },
                    { key: "sales_acc", label: th("SALES ACC (CR)") },
                    { key: "customer_acc", label: th("CUSTOMER") },
                    { key: "goods_name", label: th("GOODS NAME") },
                    { key: "origin", label: th("ORIGIN") },
                    { key: "qty", label: th("QTY"), align: "right", format: "number" },
                    { key: "loaded_qty", label: th("TOTAL LOADED"), align: "right", format: "number" },
                    { key: "unit", label: th("UNIT") },
                    { key: "gross_wt", label: th("GROSS WT"), align: "right", format: "number" },
                    { key: "net_wt", label: th("NET WT"), align: "right", format: "number" },
                    { key: "currency", label: th("CURRENCY"), align: "center" },
                    { key: "total_cost", label: th("TOTAL COST"), align: "right", format: "number" },
                    { key: "destination", label: th("TRUCK / DRIVER") },
                    { key: "status", label: th("STATUS"), align: "center" },
                  ]}
                  rows={printRows}
                  filters={[
                    ...(selectedCountry
                      ? [{ label: th("COUNTRY"), value: countries.find((c) => c.id === selectedCountry)?.name ?? selectedCountry }]
                      : []),
                    ...(selectedBranch
                      ? [{ label: th("BRANCH NAME"), value: branches.find((b) => b.id === selectedBranch)?.name ?? selectedBranch }]
                      : []),
                    ...(selectedStatus ? [{ label: th("STATUS"), value: selectedStatus }] : []),
                    ...(searchQuery.trim() ? [{ label: pl("Search"), value: searchQuery.trim() }] : []),
                  ]}
                  orientation="landscape"
                />
              )}
              <ColumnsButton prefs={lqCols} testId="local-sales-loading-columns" buttonClassName="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" />
              <span className="font-mono text-[11px] font-bold text-slate-500">
                Total Scoped Entries: {filteredRows.length}
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[calc(100vh-320px)] overflow-x-auto overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[11px] font-extrabold uppercase tracking-wider text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  {lqOn(0) && <Th className="w-8 border-r border-slate-200 p-2.5 text-center dark:border-slate-700"></Th>}
                  {lqOn(1) && <Th className="border-r border-slate-200 p-2.5 text-start dark:border-slate-700">
                    {th("BILL NO. / DATE")}
                  </Th>}
                  {lqOn(2) && <Th className="border-r border-slate-200 p-2.5 text-center dark:border-slate-700">
                    {th("COUNTRY")}
                  </Th>}
                  {lqOn(3) && <Th className="border-r border-slate-200 p-2.5 text-start dark:border-slate-700">
                    {th("BRANCH NAME")}
                  </Th>}
                  {lqOn(4) && <Th className="border-r border-slate-200 p-2.5 text-start dark:border-slate-700">
                    {th("Purchase / Sales Accounts")}
                  </Th>}
                  {lqOn(5) && <Th className="border-r border-slate-200 p-2.5 text-start dark:border-slate-700">
                    {th("GOODS NAME (BRAND / SIZE)")}
                  </Th>}
                  {lqOn(6) && <Th className="border-r border-slate-200 p-2.5 text-start dark:border-slate-700">
                    {th("Origin")}
                  </Th>}
                  {lqOn(7) && <Th className="border-r border-slate-200 p-2.5 text-end dark:border-slate-700">
                    <div>{th("ORIGINAL SALES")}</div>
                    <div className="text-[11px] font-normal text-slate-400">Qty · G.W. · N.W.</div>
                  </Th>}
                  {lqOn(8) && <Th className="border-r border-slate-200 p-2.5 text-end text-teal-700 dark:border-slate-700 dark:text-teal-400">
                    <div>{th("TOTAL LOADED")}</div>
                    <div className="text-[11px] font-normal text-teal-600/70">Qty · G.W. · N.W.</div>
                  </Th>}
                  {lqOn(9) && <Th className="border-r border-slate-200 p-2.5 text-end text-rose-700 dark:border-slate-700 dark:text-rose-400">
                    <div>{th("REMAINING TO LOAD")}</div>
                    <div className="text-[11px] font-normal text-rose-600/70">Qty · G.W. · N.W.</div>
                  </Th>}
                  {lqOn(10) && <Th className="border-r border-slate-200 p-2.5 text-center dark:border-slate-700">
                    {th("LOADING STATUS")}
                  </Th>}
                  {lqOn(11) && <Th className="w-12 p-2.5 text-center">{th("ACTIONS")}</Th>}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-[11px] dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={lqCols.shownCount} className="p-8 text-center font-mono text-slate-400">
                      <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-600" />
                      {tt("sales_loading.wait", "Loading sales bookings…")}
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={lqCols.shownCount} className="p-12 text-center font-sans text-slate-400">
                      <Package className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-700" />
                      <p className="font-bold text-slate-700 dark:text-slate-300">
                        {th("NO LOCAL SALES TRANSACTIONS FOUND")}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {tt("sales_loading.empty", "No matching sales loading records")}
                      </p>
                    </td>
                  </tr>
                ) : (
                  countryGroups.map((cg) => (
                    <Fragment key={cg.countryName}>
                      {/* Country Group Header Row */}
                      <tr className="bg-slate-100 text-[11px] font-black text-slate-800 dark:bg-slate-800/80 dark:text-slate-200">
                        <td
                          colSpan={lqCols.shownCount}
                          className="border-y border-slate-200 px-4 py-2 uppercase tracking-wider dark:border-slate-700"
                        >
                          <div className="flex items-center justify-between">
                            <span>
                              {cg.countryName} ({cg.rows.length} RECORDS)
                            </span>
                            {financials && (
                              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                TOTAL: {cg.currency}{" "}
                                {cg.totalAmount.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>

                      {cg.rows.map(({ order, records, status }) => {
                        const progress = loadingProgress(order.goods, records);
                        const booked = totalByKey(order.goods, "quantity");
                        const loaded = Math.min(
                          booked,
                          order.goods.reduce(
                            (sum, g) => sum + Number(progress.loadedByLine.get(g.line) ?? 0),
                            0
                          )
                        );
                        const remaining = Math.max(0, booked - loaded);

                        const totalGross = totalByKey(order.goods, "gross");
                        const totalNet = totalByKey(order.goods, "net");
                        const rawLoadedGross = loadedByKey(records, "gross");
                        const rawLoadedNet = loadedByKey(records, "net");
                        const loadedGross =
                          rawLoadedGross > 0
                            ? rawLoadedGross
                            : booked > 0
                              ? (loaded / booked) * totalGross
                              : 0;
                        const loadedNet =
                          rawLoadedNet > 0
                            ? rawLoadedNet
                            : booked > 0
                              ? (loaded / booked) * totalNet
                              : 0;
                        const remainingGross = Math.max(0, totalGross - loadedGross);
                        const remainingNet = Math.max(0, totalNet - loadedNet);

                        const unit =
                          order.goods[0]?.unit ||
                          records[0]?.goods?.[0]?.unit ||
                          "Cartons";
                        const primaryGoods =
                          order.goods.map((g) => g.goods).filter(Boolean).join(", ") || "—";
                        const brands = [...new Set(order.goods.map((g) => g.brand).filter(Boolean))].join(", ");
                        const sizes = [...new Set(order.goods.map((g) => g.size).filter(Boolean))].join(", ");
                        const topAccount = order.salesCR[0] || order.purchaseDR[0] || "—";
                        const subAccount =
                          order.customer || order.salesCR[1] || order.purchaseDR[1] || "—";

                        const isFullyLoaded = status === "loaded";
                        const isPartiallyLoaded = status === "partial" || (loaded > 0 && !isFullyLoaded);
                        const loadAllowed =
                          canLoad &&
                          order.canLoad !== false &&
                          !isFullyLoaded &&
                          order.readiness === "ready" &&
                          order.goods.length > 0;
                        const isExpanded = !!expandedRows[order.id];
                        const rowMenuOpen = openRowMenuId === order.id;

                        return (
                          <Fragment key={order.id}>
                            <tr className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                              {/* 1. Expand toggle */}
                              {lqOn(0) && <td className="w-8 border-r border-slate-150 p-2 text-center dark:border-slate-800">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [order.id]: !prev[order.id],
                                    }))
                                  }
                                  className="cursor-pointer text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 text-blue-600" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </td>}

                              {/* 2. Bill No. / Date */}
                              {lqOn(1) && <td className="border-r border-slate-150 p-2 font-mono whitespace-nowrap dark:border-slate-800">
                                <button
                                  type="button"
                                  onClick={() => onOpenView(order.id)}
                                  className="block cursor-pointer text-start text-xs leading-tight font-bold text-blue-600 hover:underline dark:text-blue-400"
                                >
                                  {order.bookingNo}
                                </button>
                                <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                                  {formatBillDate(order.orderDate)}
                                </div>
                              </td>}

                              {/* 3. Country (short code) */}
                              {lqOn(2) && <td className="border-r border-slate-150 p-2 text-center whitespace-nowrap dark:border-slate-800">
                                <span className="inline-block rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                                  {deriveCountryShort(order.country)}
                                </span>
                              </td>}

                              {/* 4. Branch Name (Main Branch above, City Branch below) */}
                              {lqOn(3) && <td className="border-r border-slate-150 p-2 whitespace-nowrap dark:border-slate-800">
                                <div
                                  className="max-w-[130px] truncate text-xs font-bold text-slate-800 dark:text-slate-100"
                                  title={order.mainBranch}
                                >
                                  {order.mainBranch || "Main Branch"}
                                </div>
                                <div className="mt-0.5 max-w-[130px] truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  {order.cityBranch || "City Branch"}
                                </div>
                              </td>}

                              {/* 5. Accounts (Account No above, Customer / Counterparty below) */}
                              {lqOn(4) && <td className="border-r border-slate-150 p-2 whitespace-nowrap dark:border-slate-800">
                                <div
                                  className="max-w-[140px] truncate text-xs leading-tight font-bold text-slate-900 dark:text-slate-100"
                                  title={topAccount}
                                >
                                  {topAccount}
                                </div>
                                <div
                                  className="mt-0.5 max-w-[140px] truncate text-[10.5px] leading-tight font-semibold text-blue-600 dark:text-blue-400"
                                  title={subAccount}
                                >
                                  {subAccount}
                                </div>
                              </td>}

                              {/* 6. Goods Name (Brand / Size) */}
                              {lqOn(5) && <td className="border-r border-slate-150 p-2 whitespace-nowrap dark:border-slate-800">
                                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {primaryGoods}
                                </div>
                                {(brands || sizes) && (
                                  <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                                    {brands ? `Brand: ${brands}` : ""}
                                    {brands && sizes ? " | " : ""}
                                    {sizes ? `Size: ${sizes}` : ""}
                                  </div>
                                )}
                              </td>}

                              {/* 7. Origin */}
                              {lqOn(6) && <td className="border-r border-slate-150 p-2 text-xs font-medium text-slate-700 whitespace-nowrap dark:border-slate-800 dark:text-slate-300">
                                {order.loadingCountry || "Local"}
                              </td>}

                              {/* 8. Stock Position 1: Original Sales */}
                              {lqOn(7) && <td className="border-r border-slate-150 p-2 text-end font-mono whitespace-nowrap dark:border-slate-800">
                                <GoodsLine qty={booked} unit={unit} gross={totalGross} net={totalNet} tone="slate" />
                              </td>}

                              {/* 9. Stock Position 2: Total Loaded */}
                              {lqOn(8) && <td className="border-r border-slate-150 bg-teal-50/40 p-2 text-end font-mono whitespace-nowrap dark:border-slate-800 dark:bg-teal-950/20">
                                <GoodsLine qty={loaded} unit={unit} gross={loadedGross} net={loadedNet} tone="emerald" />
                              </td>}

                              {/* 10. Stock Position 3: Remaining to Load */}
                              {lqOn(9) && <td className="border-r border-slate-150 bg-rose-50/40 p-2 text-end font-mono whitespace-nowrap dark:border-slate-800 dark:bg-rose-950/20">
                                <GoodsLine qty={remaining} unit={unit} gross={remainingGross} net={remainingNet} tone="rose" />
                              </td>}

                              {/* 11. Loading Status */}
                              {lqOn(10) && <td className="border-r border-slate-150 p-2 text-center whitespace-nowrap dark:border-slate-800">
                                {isFullyLoaded ? (
                                  <span className="inline-flex items-center rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-black uppercase text-white dark:bg-black">
                                    {th("FULLY LOADED")}
                                  </span>
                                ) : isPartiallyLoaded ? (
                                  <span className="inline-flex items-center rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-950">
                                    {th("PARTIALLY LOADED")} ({booked > 0 ? ((loaded / booked) * 100).toFixed(0) : 0}%)
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                    {th("PENDING LOADING")}
                                  </span>
                                )}
                              </td>}

                              {/* 12. Actions (Clean three-dot ⋮ menu) */}
                              {lqOn(11) && <td className="relative p-2 text-center" data-row-menu>
                                <button
                                  type="button"
                                  aria-label={tt("sales_loading.actions", "Actions")}
                                  aria-expanded={rowMenuOpen}
                                  onClick={() =>
                                    setOpenRowMenuId((prev) =>
                                      prev === order.id ? null : order.id
                                    )
                                  }
                                  className="shadow-2xs inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </button>

                                {rowMenuOpen && (
                                  <div className="animate-in fade-in-50 zoom-in-95 absolute end-2 top-8 z-40 w-44 rounded-xl border border-slate-200 bg-white p-1.5 text-start text-xs text-slate-800 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                                    <button
                                      type="button"
                                      aria-label={tt("sales_loading.loading", "Loading")}
                                      disabled={!loadAllowed}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        onOpenLoading(order.id);
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:hover:bg-emerald-950/40"
                                    >
                                      <Plus className="h-3.5 w-3.5 text-emerald-600" />
                                      <span>{th("ADD LOADING")}</span>
                                    </button>

                                    <button
                                      type="button"
                                      aria-label={tt("sales_loading.view", "View")}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        onOpenView(order.id);
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <Eye className="h-3.5 w-3.5 text-blue-600" />
                                      <span>{th("VIEW")}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setPapers({ kind: "local_sales", billId: order.id });
                                        setPaperDoc({ source: "sales_order", docType: "commercial_invoice", billId: order.id, billNo: order.bookingNo, loading: records.length ? combineLoadingOverrides(records.map(salesLoadingOverride)) : null });
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <Printer className="h-3.5 w-3.5 text-slate-500" />
                                      <span>{th("Print")}</span>
                                    </button>

                                    <button
                                      type="button"
                                      data-testid="ls-send-to-journal"
                                      disabled={records.length === 0 || journalBusy === order.id}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        void sendToJournal(order.id, records.map((r) => r.id));
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 dark:hover:bg-indigo-950/40"
                                    >
                                      <Send className="h-3.5 w-3.5 text-indigo-600" />
                                      <span>{tt("plane.send_to_journal", "Transfer to P/S Journal")}</span>
                                    </button>

                                    {records.length > 0 && (
                                      <LoadingDocumentsMenuItems
                                        onPick={(docType) => {
                                          setOpenRowMenuId(null);
                                          setDocReq({ source: "sales_order", docType, billId: order.id, billNo: order.bookingNo, loading: combineLoadingOverrides(records.map(salesLoadingOverride)) });
                                        }}
                                      />
                                    )}
                                  </div>
                                )}
                              </td>}
                            </tr>

                            {/* 13. Expandable Bill Detail: Clean nested dispatch table */}
                            {isExpanded && (
                              <tr className="bg-slate-50/90 dark:bg-slate-900/60">
                                <td
                                  colSpan={lqCols.shownCount}
                                  className="border-r border-b border-slate-200 p-3 dark:border-slate-800"
                                >
                                  {records.length === 0 ? (
                                    <div className="py-3 text-center font-mono text-[11px] text-slate-400">
                                      No loading dispatch records created yet. Use ⋮ → Add Loading to record trucks.
                                    </div>
                                  ) : (
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                        <span>Recorded Loading Dispatch Records ({records.length} entries)</span>
                                        <span className="font-mono text-emerald-600">
                                          Total Loaded: {loaded.toLocaleString()} {unit}
                                        </span>
                                      </div>
                                      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                                        <table className="w-full border-collapse text-left text-xs">
                                          <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-bold uppercase text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                                            <tr>
                                              <th className="w-8 px-3 py-2 text-center">#</th>
                                              <th className="px-3 py-2">{th("Date")}</th>
                                              <th className="px-3 py-2 font-mono">{th("Truck No")}</th>
                                              <th className="px-3 py-2">{th("Driver Name")}</th>
                                              <th className="px-3 py-2">{th("Destination")}</th>
                                              <th className="px-3 py-2 text-end font-mono">{th("Loaded Qty")}</th>
                                              <th className="px-3 py-2 text-end font-mono">G.W. (KG)</th>
                                              <th className="px-3 py-2 text-end font-mono">N.W. (KG)</th>
                                              <th className="px-3 py-2">{th("Remarks / Status")}</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100 text-[11px] dark:divide-slate-900">
                                            {records.map((entry, eIdx) => {
                                              const entryQty = entry.goods.reduce((s, g) => s + Number(g.quantity || 0), 0);
                                              const entryGross = entry.goods.reduce((s, g) => s + Number(g.gross || 0), 0);
                                              const entryNet = entry.goods.reduce((s, g) => s + Number(g.net || 0), 0);
                                              const entryUnit = entry.goods[0]?.unit || unit;
                                              return (
                                                <tr
                                                  key={entry.id}
                                                  className={
                                                    entryShifted(entry)
                                                      ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300"
                                                      : "hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
                                                  }
                                                >
                                                  <td className="px-3 py-1.5 text-center font-mono text-slate-400">
                                                    {eIdx + 1}
                                                  </td>
                                                  <td className="px-3 py-1.5 font-mono">
                                                    {entry.loading_date?.slice(0, 10) || "—"}
                                                  </td>
                                                  <td className="px-3 py-1.5 font-mono font-bold text-slate-800 dark:text-slate-200">
                                                    {entry.details?.vehicle || truckLabel(entry.container_number)}
                                                  </td>
                                                  <td className="px-3 py-1.5 font-medium">
                                                    {entry.details?.driver || "—"}
                                                  </td>
                                                  <td className="px-3 py-1.5">
                                                    {entryDestinationText(entry)}
                                                  </td>
                                                  <td className="px-3 py-1.5 text-end font-mono font-bold text-emerald-600">
                                                    {entryQty.toLocaleString()} {entryUnit}
                                                  </td>
                                                  <td className="px-3 py-1.5 text-end font-mono">
                                                    {entryGross > 0 ? `${entryGross.toLocaleString()} kg` : "—"}
                                                  </td>
                                                  <td className="px-3 py-1.5 text-end font-mono">
                                                    {entryNet > 0 ? `${entryNet.toLocaleString()} kg` : "—"}
                                                  </td>
                                                  <td className="px-3 py-1.5 italic text-slate-500">
                                                    {entry.details?.remarks || (
                                                      <span className="inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-bold not-italic text-emerald-800">
                                                        Dispatched
                                                      </span>
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {detailDialog}
      {entryScreen}
      <LoadingDocumentsDialog request={docReq} onClose={() => setDocReq(null)} />
      {papers && paperDoc ? <LoadingPapers request={papers} onClose={() => setPapers(null)} fallback={<LoadingDocumentsDialog request={paperDoc} onClose={() => setPapers(null)} />}
        more={paperDoc.loading ? <LoadingDocumentsMenuItems onPick={(docType) => { setPapers(null); setDocReq({ ...paperDoc, docType }); }} /> : undefined} /> : null}
    </div>
  );
}
