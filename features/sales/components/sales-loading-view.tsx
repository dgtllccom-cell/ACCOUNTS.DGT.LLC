"use client";

import { printScreen } from "@/lib/reports/print-dom-fragment";
import React, { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Eye, FileText, Filter, MoreVertical, Plus, Printer, RefreshCw, Truck } from "lucide-react";
import { AdvancedRegisterSearch, type RegisterSearchField } from "@/components/purchase-ui/advanced-register-search";
import {
  LsAccounts, LsBranch, LsCard, LsCards, LsHead, LsKpis, LsLoadingNos, LsMoney3, LsMoney3Head, LsPanel, LsPlace, LsQty, LsRows, LsStatus, LsSub, LsTableTitle, LsTopBar, LsUser, LsWeight,
  fmtN, lsBtn, lsG1, lsGroupTh, lsIconBtn, lsStickyEdge, lsStickyTd, lsStickyTh, lsTableSticky, lsTd, pctOf, useLsSticky, type LsLevel,
} from "@/features/purchases/components/loading-statement-chrome";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { loadingProgress, loadingValues, type LoadedLine, type LoadingOrder, type LoadingRecord, type LoadingStatus, type SalesLoadingSource } from "@/lib/sales/loading-workflow";
import { translateHeader } from "@/lib/i18n/table-headers";
import { loadSalesLoadingPages, type LoadingRegisterData, type LoadingRegisterOrder } from "@/lib/sales/loading-pagination";
import { carrierNameOf } from "@/lib/loading/carrier-name";
import { SalesLoadingEntry, type LoadingText } from "./sales-loading-entry";
import { LocalSalesLoadingQueueView } from "./local-sales-loading-queue-view";
import { SalesLoadDetails } from "./sales-load-details";
import { billLedger, billTotals } from "@/lib/sales/load-details-model";
import { saleDetailMoney, saleEntryKey, saleShareAmounts } from "@/lib/sales/loading-bill-detail";
import type { LoadingFinance } from "@/lib/sales/loading-finance";
import { LoadingPartiesFields } from "@/components/erp/loading-parties";
import { ScopeFilter, useScopeFilter } from "@/components/layout/top-bar-tools";
import { ColumnsButton, useColumnPrefs } from "@/components/design/table-tools";
import type { LoadingParties } from "@/lib/sales/loading-workflow";

type ViewOrder = LoadingRegisterOrder;
type FilterState = Record<string, string>;
const empty: LoadingRegisterData = { orders: [], records: [], locations: [], canLoad: false, financials: false, canManage: false, complete: true };
const card = "rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const selectClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800";
const blue = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800";
const green = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const statuses: LoadingStatus[] = ["loaded", "partial", "pending"];
const tones = { loaded: "text-emerald-700 dark:text-emerald-400", partial: "text-blue-700 dark:text-blue-400", pending: "text-rose-700 dark:text-rose-400" };
const statusKeys = { loaded: ["sales_loading.complete", "Loaded / Completed"], partial: ["sales_loading.partial", "Partially Loaded"], pending: ["sales_loading.pending", "Pending / Awaiting Loading"] } as const;
const readinessKeys: Record<string, [string, string]> = { awaiting_invoice: ["sales_loading.wait_invoice", "Awaiting finalized invoice"], awaiting_lot: ["sales_loading.wait_lot", "Awaiting source lot"] };
const entryNo = (r?: LoadingRecord) => r?.entry_no != null ? `LE-${String(r.entry_no).padStart(6, "0")}` : "–";
const dateText = (d?: string | null) => d?.slice(0, 10) || "–";
/** yyyy-mm-dd → dd/mm/yyyy (display only); empty stays empty so the cell shows "—". */
const dmy = (d?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const dollar = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = (n?: number) => n == null ? "–" : n.toLocaleString(undefined, { maximumFractionDigits: 6 });
const includesText = (query: string | undefined, ...values: (string | null | undefined)[]) => {
  const needle = query?.trim().toLowerCase();
  return !needle || values.some(value => value?.toLowerCase().includes(needle));
};
const matchesID = (selection: string | undefined, id: string) => !selection || id === selection;
const optionList = (pairs: readonly (readonly [string, string])[]) => [...new Map(pairs.filter(([id]) => id)).entries()]
  .map(([value, label]) => ({ value, label: label || value })).sort((a, b) => a.label.localeCompare(b.label));

function matchesRecord(order: LoadingOrder, record: LoadingRecord | undefined, filter: FilterState) {
  const goods = record?.goods ?? order.goods;
  const details = record?.details;
  const vessel = carrierNameOf(details?.transportMode, details, details?.vessel || order.vessel);
  const billOfLading = details?.bl || order.bl;
  const date = record?.loading_date?.slice(0, 10);
  // A booking planned for loading does not match a filter for actual loading/receiving dates.
  const inDates = (!filter.fromDate || (date != null && date >= filter.fromDate)) && (!filter.toDate || (date != null && date <= filter.toDate))
    && (!filter.receivedDate || record?.received_date?.slice(0, 10) === filter.receivedDate);
  return inDates && includesText(filter.booking, order.bookingNo, order.contractNo) && includesText(filter.entry, entryNo(record))
    && includesText(filter.container, record?.container_number) && includesText(filter.vessel, vessel) && includesText(filter.bl, billOfLading)
    && includesText(filter.lot, ...goods.map(line => line.lot)) && includesText(filter.goods, ...goods.map(line => line.goods))
    && includesText(filter.loadingCountry, details?.loadingCountry || order.loadingCountry) && includesText(filter.loadingPort, details?.loadingPort || order.loadingPort)
    && includesText(filter.receivedCountry, details?.receivedCountry || order.receivedCountry) && includesText(filter.receivedPort, details?.receivedPort || order.receivedPort)
    && includesText(filter.query, order.bookingNo, order.contractNo, order.customer, vessel, billOfLading, ...goods.flatMap(line => [line.goods, line.lot]), record?.container_number, entryNo(record));
}
const bookingName = (order: ViewOrder) => [order.bookingNo, order.customer].filter(Boolean).join(" · ");

export function SalesLoadingView({ source = "booking", initialOrderId = "", initialAction = "", initialReport = "" }: { source?: SalesLoadingSource; initialOrderId?: string; initialAction?: string; initialReport?: string }) {
  const local = source === "local";
  const lang = useActiveLanguage();
  const dir = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";
  const tt: LoadingText = (key, fallback) => key ? t(lang, key as never, fallback) : translateHeader(lang, fallback);
  const statusLabel = (status: LoadingStatus) => tt(statusKeys[status][0], statusKeys[status][1]);
  const [data, setData] = useState(empty);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState(false);
  const [filter, setFilter] = useState<FilterState>(initialReport === "confirmed" ? { status: "loaded" } : {});
  const [filterOpen, setFilterOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [menu, setMenu] = useState("");
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [entryOrderId, setEntryOrderId] = useState(initialOrderId && initialAction === "loading" ? initialOrderId : "");
  const [picker, setPicker] = useState(initialAction === "loading" && !initialOrderId);
  const [picked, setPicked] = useState("");
  const [directOrderId, setDirectOrderId] = useState(initialAction === "loading" ? initialOrderId : "");
  const requestRef = useRef<AbortController | null>(null);
  const [view, setView] = useState<{ order: string; record?: string } | null>(null);
  // Sales Booking: the Load Details Form (brief) replaces the old full-page entry. startNew opens the left panel at once.
  const [loadDetails, setLoadDetails] = useState<{ orderId: string; startNew: boolean } | null>(!local && initialOrderId && initialAction === "loading" ? { orderId: initialOrderId, startNew: true } : null);
  const [entriesFor, setEntriesFor] = useState("");

  const backendQuery = new URLSearchParams({ lang });
  if (local) backendQuery.set("source", source);
  if (directOrderId) backendQuery.set("orderId", directOrderId);
  else for (const [key, value] of Object.entries({ countryId: filter.country, mainBranchId: filter.mainBranch, cityBranchId: filter.cityBranch,
    booking: filter.booking, container: filter.container, fromDate: filter.fromDate, toDate: filter.toDate, receivedDate: filter.receivedDate })) {
    if (value) backendQuery.set(key, value);
  }
  const serializedQuery = backendQuery.toString();
  const refresh = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setError(false);
    setIsLoading(true);
    // Clear old rows and old authorization capabilities before a new filtered or manual request.
    setData(empty);
    const current = () => requestRef.current === controller && !controller.signal.aborted;
    try {
      const result = await loadSalesLoadingPages(new URLSearchParams(serializedQuery), controller.signal);
      if (current()) setData(result);
    } catch {
      if (current()) { setData(empty); setError(true); }
    } finally {
      if (current()) setIsLoading(false);
    }
  }, [serializedQuery]);
  useEffect(() => {
    void refresh();
    return () => requestRef.current?.abort();
  }, [refresh]);
  useEffect(() => {
    if (!picker && !view && !menu && !reportsOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setPicker(false); setView(null); setMenu(""); setReportsOpen(false); }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [picker, view, menu, reportsOpen]);

  const orders = useMemo(() => {
    const index = new Map<string, LoadingRecord[]>();
    for (const record of data.records) {
      const bucket = index.get(record.sales_order_id) ?? [];
      bucket.push(record);
      index.set(record.sales_order_id, bucket);
    }
    return data.orders.map(order => {
      const records = index.get(order.id) ?? [];
      return { order, records, status: loadingProgress(order.goods, records).status };
    });
  }, [data]);
  const choices = orders.filter(row => row.order.canLoad !== false && row.status !== "loaded" && row.order.readiness === "ready" && row.order.goods.length > 0);
  const countryChoices = optionList(data.locations.map(loc => [loc.countryId, loc.country]));
  const scopedChoices = (draft: FilterState) => data.locations.filter(loc => matchesID(draft.country, loc.countryId));
  const searchFields: RegisterSearchField[] = [
    { key: "query", label: tt("sales_loading.search", "Search bill, customer, goods…"), wide: true },
    { key: "booking", label: tt("dintake.f_booking_number", "Booking Number") },
    { key: "entry", label: tt("sales_loading.entry_no", "Loading Entry No. / Date") },
    { key: "container", label: tt("sales.ster_container_number", "Container Number") },
    { key: "country", label: tt("sales_loading.country", "Country"), type: "select", options: countryChoices, clearOnChange: ["mainBranch", "cityBranch"] },
    { key: "mainBranch", label: tt("sales_loading.main_branch", "Main Branch"), type: "select", optionsFor: draft => optionList(scopedChoices(draft).map(loc => [loc.mainBranchId, loc.mainBranch])), clearOnChange: ["cityBranch"] },
    { key: "cityBranch", label: tt("sales_loading.city_branch", "City Branch"), type: "select", optionsFor: draft => optionList(scopedChoices(draft).filter(loc => matchesID(draft.mainBranch, loc.mainBranchId)).map(loc => [loc.cityBranchId, loc.cityBranch])) },
    { key: "status", label: tt("sales_loading.status", "Loading Status"), type: "select", options: statuses.map(value => ({ value, label: statusLabel(value) })) },
    { key: "vessel", label: tt("sales_loading.vessel", "Vessel Name") },
    { key: "bl", label: tt("sales_loading.bl", "B/L Number") },
    { key: "goods", label: tt("sales_loading.goods", "Goods Name") },
    { key: "lot", label: tt("sales_loading.lot", "Lot Name") },
    { key: "loadingCountry", label: tt("sales_loading.loading_country", "Loading Country"), group: "origin" },
    { key: "loadingPort", label: tt("sales_loading.loading_port", "Loading Port"), group: "origin" },
    { key: "receivedCountry", label: tt("sales_loading.received_country", "Receiving Country"), group: "destination" },
    { key: "receivedPort", label: tt("sales_loading.received_port", "Receiving Port"), group: "destination" },
    { key: "fromDate", label: tt("report.filter_date_from", "From Date"), type: "date", group: "dates" },
    { key: "toDate", label: tt("report.filter_date_to", "To Date"), type: "date", group: "dates" },
    { key: "receivedDate", label: tt("sales_loading.received_date", "Actual Received Date"), type: "date", group: "dates" },
  ];
  const visibleAll = orders.flatMap(({ order, records, status }) => {
    if (!matchesID(filter.country, order.countryId) || !matchesID(filter.mainBranch, order.mainBranchId) || !matchesID(filter.cityBranch, order.cityBranchId) || !matchesID(filter.status, status)) return [];
    const recordMatches = records.filter(record => matchesRecord(order, record, filter));
    return (recordMatches.length || (!records.length && matchesRecord(order, undefined, filter))) ? [{ order, records: recordMatches, status }] : [];
  });
  // Same top bar as Purchase Loading: role + country (Super Admin) / branch (Country Admin) dropdown narrows the rows already loaded.
  const sf = useScopeFilter(visibleAll, (r) => r.order.country, (r) => r.order.mainBranch);
  const visible = sf.filtered;
  // ── Owner-approved demo (26 Dec): same table as Purchase Loading Booking — one row per booking, grouped TOTAL / ROUTE / LOADED / BALANCE ──
  // Role card grouping and branch column: Super Admin (code + hover path) · Country Admin (branch name) · Branch user (no branch column).
  // While the session is unknown the page stays Super Admin, as before.
  const roleLevel = sf.scope.loading || sf.scope.error || sf.scope.mode === "unknown" ? "super_admin" : sf.level;
  const level: LsLevel = roleLevel === "super_admin" ? "super" : roleLevel === "country" ? "country" : "branch";
  const showBranch = level !== "branch";
  const colDefs = [
    { key: "sr", label: tt("lsx.col_sr", "SR#") },
    { key: "booking", label: tt("lsx.col_booking_no", "Booking no.") },
    { key: "loadingNo", label: tt("lsx.col_loading_no", "Loading no.") },
    { key: "branch", label: showBranch ? tt("lsx.col_branch", "Branch") : tt("lsx.col_user", "User") },
    { key: "accounts", label: tt("lsx.col_accounts", "Accounts") },
    { key: "goods", label: tt("lsx.col_goods", "Goods") },
    { key: "total", label: tt("lsx.g_total", "Total") },
    { key: "loadingRoute", label: tt("lsx.col_loading_country", "Loading country") },
    { key: "receivedRoute", label: tt("lsx.col_received_country", "Received country") },
    { key: "loaded", label: tt("lsx.g_loaded", "Loaded") },
    { key: "balance", label: tt("lsx.g_balance", "Balance") },
    { key: "status", label: tt("common.status", "Status") },
    { key: "actions", label: tt("common.actions", "Actions"), locked: true },
  ];
  const cols = useColumnPrefs(local ? "local-sales-loading-v3" : "sales-loading-v3", colDefs);
  const on = (k: string) => cols.isOn(k);
  // SR# · Booking no. · Loading no. stay in place while the rest scrolls; money in three steps (owner 26-Dec).
  const stickyKeys = ["sr", "booking", "loadingNo"].filter(on);
  const lastSticky = stickyKeys[stickyKeys.length - 1];
  const edge = (k: string) => (k === lastSticky ? lsStickyEdge : undefined);
  const restLead = ["branch", "accounts", "goods"].filter(on).length;
  const routeCount = ["loadingRoute", "receivedRoute"].filter(on).length;
  const tailCount = ["status", "actions"].filter(on).length;
  const colCount = stickyKeys.length + restLead + (on("total") ? 5 : 0) + routeCount + (on("loaded") ? 5 : 0) + (on("balance") ? 5 : 0) + tailCount;
  const groupOf = (o: ViewOrder) => roleLevel === "super_admin" ? o.country : roleLevel === "country" ? o.mainBranch : (o.cityBranch || o.mainBranch);
  const totals = new Map<string, { loading: number; received: number; paid: number; due: number }>();
  const countries = new Map<string, { country: string; currency: string; bills: number; amount: number }>();
  const statusCounts = { loaded: 0, partial: 0, pending: 0 };
  for (const { order, records, status } of visible) {
    statusCounts[status]++;
    const values = loadingValues(order, records);
    if (order.finalCurrency) {
      const total = totals.get(order.finalCurrency) ?? { loading: 0, received: 0, paid: 0, due: 0 };
      total.loading += values.loading; total.received += values.received;
      // Money (owner 09-Dec-2026): customer receipts and what is still to collect, beside the goods values.
      const fin = (order as LoadingOrder & { finance?: { finalCurrency: string; received: number | null; remaining: number | null } | null }).finance;
      if (fin && fin.finalCurrency === order.finalCurrency) { total.paid += fin.received ?? 0; total.due += fin.remaining ?? 0; }
      totals.set(order.finalCurrency, total);
    }
    const key = `${groupOf(order)}/${order.finalCurrency}`;
    const country = countries.get(key) ?? { country: groupOf(order), currency: order.finalCurrency, bills: 0, amount: 0 };
    country.bills++;
    country.amount += values.loading;
    countries.set(key, country);
  }
  const sum = (key: "loading" | "received" | "balance" | "paid" | "due") => [...totals.entries()].map(([cc, value]) => `${cc} ${dollar(key === "balance" ? Math.max(0, value.loading - value.received) : value[key])}`).join(" · ") || "–";
  const exitEntry = () => { setEntryOrderId(""); if (directOrderId) setDirectOrderId(""); };
  const selectedEntry = entryOrderId && choices.find(row => row.order.id === entryOrderId);
  const detail = view && orders.find(row => row.order.id === view.order);
  const detailRecord = detail && view?.record ? detail.records.find(r => r.id === view.record) : undefined;
  // Display rows (one per booking). Loaded figures count every loading of the bill (as the old Quantity / Status cells did);
  // the route shows the latest loading that matches the filter, else the booking's own route. Missing data → "—".
  const recordsOf = (id: string) => orders.find(row => row.order.id === id)?.records ?? [];
  const latest = (list: LoadingRecord[], pick: (r: LoadingRecord) => string | null | undefined) =>
    list.map(pick).map(v => String(v ?? "").slice(0, 10)).filter(Boolean).sort().at(-1) ?? "";
  const rowsView = visible.map(({ order, records, status }) => {
    const all = recordsOf(order.id);
    const contract = order.goods.reduce((n, g) => n + g.quantity, 0);
    const bt = billTotals(contract, all);
    const sumOf = (lines: LoadedLine[], k: "gross" | "net") => lines.reduce((n, g) => n + (Number(g[k]) || 0), 0);
    const loadedLines = all.flatMap(r => r.goods);
    const gross = sumOf(order.goods, "gross"), net = sumOf(order.goods, "net");
    const loadedGross = sumOf(loadedLines, "gross"), loadedNet = sumOf(loadedLines, "net");
    const units = [...new Set(order.goods.map(g => g.unit).filter(Boolean))];
    const routeRecord = [...(records.length ? records : all)].sort((a, b) => String(a.loading_date).localeCompare(String(b.loading_date))).at(-1);
    const d = routeRecord?.details ?? {};
    const last = latest(all, r => r.loading_date);
    // Money (read only): the bill's sale money from the page's finance picture, the loaded part = loadingShare, balance = bill − loaded.
    const fin = data.financials ? ((order as LoadingOrder & { finance?: LoadingFinance | null }).finance ?? null) : null;
    const sm = saleDetailMoney(fin, contract);
    const ld = saleShareAmounts(sm, bt.loaded);
    const sub = (a: number | null, b: number | null) => (a == null ? null : Math.max(0, a - (b ?? 0)));
    const money = {
      cur: sm.purchaseCurrency, fcur: sm.finalCurrency, empty: !fin,
      whole: { full: { p: sm.total, f: sm.final }, advance: { p: sm.paid, f: sm.paidFinal }, remaining: { p: sm.billRemaining, f: sm.billRemainingFinal } },
      loaded: { full: { p: ld.purchase, f: ld.final }, advance: { p: ld.advance, f: ld.advanceFinal }, remaining: { p: ld.remaining, f: ld.remainingFinal } },
      balance: {
        full: { p: sub(sm.total, ld.purchase), f: sub(sm.final, ld.final) }, advance: { p: sub(sm.paid, ld.advance), f: sub(sm.paidFinal, ld.advanceFinal) },
        remaining: { p: sub(sm.billRemaining, ld.remaining), f: sub(sm.billRemainingFinal, ld.remainingFinal) },
      },
    };
    // One line per loading entry (containers of one New Loading), oldest first; LE number = global serial; hover = four serials.
    const groups = new Map<string, LoadingRecord[]>();
    for (const r of all) { const k = saleEntryKey(r); groups.set(k, [...(groups.get(k) ?? []), r]); }
    const firsts = [...groups.entries()].map(([k, list]) => ({ k, r: [...list].sort((a, b) => Number(a.entry_no) - Number(b.entry_no))[0] }))
      .sort((a, b) => Number(a.r.entry_no) - Number(b.r.entry_no));
    const entries = firsts.map(({ k, r }, i) => ({
      key: k, no: entryNo(r), date: dmy(r.loading_date),
      serials: [
        `${tt("lsx.serial_global", "Global serial")}: ${entryNo(r)}`,
        `${tt("lsx.serial_country", "Country serial")}: ${r.country_seq ? String(r.country_seq).padStart(5, "0") : "—"}${order.country ? ` · ${order.country}` : ""}`,
        `${tt("lsx.serial_branch", "Branch serial")}: ${r.branch_seq ? String(r.branch_seq).padStart(5, "0") : "—"}${order.cityBranch || order.mainBranch ? ` · ${order.cityBranch || order.mainBranch}` : ""}`,
        `${tt("lsx.serial_loading", "Loading serial (this bill)")}: L${i + 1} / ${firsts.length}`,
      ],
    }));
    return {
      money, entries, user: { code: "", name: order.byUser },
      order, records, status, all, bt, units: units.join(" · "),
      gross, net, loadedGross, loadedNet, balanceGross: Math.max(0, gross - loadedGross), balanceNet: Math.max(0, net - loadedNet),
      route: {
        loadingCountry: d.loadingCountry || order.loadingCountry, loadingPort: d.loadingPort || order.loadingPort, loadingDate: dmy(latest(records.length ? records : all, r => r.loading_date)),
        receivedCountry: d.receivedCountry || order.receivedCountry, receivedPort: d.receivedPort || order.receivedPort, receivedDate: dmy(latest(records.length ? records : all, r => r.received_date)),
      },
      branch: { code: "", name: order.cityBranch || order.mainBranch, path: [order.country, order.mainBranch, order.cityBranch].filter(Boolean).join(" › ") },
      p: { no: order.purchaseDR.length > 1 ? order.purchaseDR[0] : "", name: order.purchaseDR.length > 1 ? order.purchaseDR[1] : (order.purchaseDR[0] ?? "") },
      s: { no: order.salesCR.length > 1 ? order.salesCR[0] : "", name: order.salesCR.length > 1 ? order.salesCR[1] : (order.salesCR[0] ?? "") },
      last: dmy(last),
    };
  });
  const tableRef = useLsSticky([rowsView.length, stickyKeys.join(","), lang]);
  const ready = data.complete && !isLoading && !error;
  const kpi = rowsView.reduce((k, r) => ({ booked: k.booked + r.bt.contract, loaded: k.loaded + Math.min(r.bt.loaded, r.bt.contract || r.bt.loaded), left: k.left + r.bt.remaining }), { booked: 0, loaded: 0, left: 0 });
  const kpiUnits = [...new Set(rowsView.flatMap(r => r.order.goods.map(g => g.unit)).filter(Boolean))];
  const unitText = kpiUnits.length === 1 ? kpiUnits[0] : "";
  const groupRows = (() => {
    const m = new Map<string, { qty: number; bills: number }>();
    for (const r of rowsView) { const k = groupOf(r.order) || "—"; const g = m.get(k) ?? { qty: 0, bills: 0 }; g.qty += r.bt.contract; g.bills++; m.set(k, g); }
    return [...m.entries()].sort((a, b) => b[1].qty - a[1].qty);
  })();
  const ym = new Date().toISOString().slice(0, 7);
  const loadingsThisMonth = rowsView.reduce((n, r) => n + r.all.filter(x => String(x.loading_date).startsWith(ym)).length, 0);
  const bills = tt("lsx.bills", "bills");
  const show = (v: React.ReactNode) => ready ? v : "—";
  const rowCount = rowsView.length;

  const entryScreen = selectedEntry && data.canLoad
    ? <SalesLoadingEntry key={selectedEntry.order.id} source={source} order={selectedEntry.order} records={selectedEntry.records} tt={tt} onBack={exitEntry} onSaved={() => { exitEntry(); setNotice(true); if (!directOrderId) void refresh(); }}/>
    : null;
  const detailsRow = !local && loadDetails ? orders.find(row => row.order.id === loadDetails.orderId) : undefined;
  if (detailsRow) {
    return <SalesLoadDetails key={detailsRow.order.id} order={detailsRow.order} records={detailsRow.records}
      canLoad={data.canLoad && detailsRow.order.canLoad !== false && detailsRow.order.readiness === "ready" && detailsRow.order.goods.length > 0}
      canManage={Boolean(data.canManage) && detailsRow.order.canLoad !== false} financials={data.financials} startNew={loadDetails?.startNew}
      onBack={() => { setLoadDetails(null); if (directOrderId) setDirectOrderId(""); }} onChanged={refresh} />;
  }
  const detailDialog = detail ? <Dialog title={`${tt("sales_loading.view", "View")} · ${detail.order.bookingNo}`} onClose={() => setView(null)} tt={tt}>
      <p className={`font-semibold ${tones[detail.status]}`}>{statusLabel(detail.status)}</p>
      {detail.order.readiness !== "ready" && readinessKeys[detail.order.readiness] && <p className="my-2 rounded bg-amber-50 p-2 text-sm text-amber-800">{tt(...readinessKeys[detail.order.readiness])}</p>}
      <p className="my-2 text-sm">{detail.order.customer}</p>
      {(detailRecord ? [detailRecord] : detail.records).map(record => <ReceiveRecord key={record.id} source={source} record={record} tt={tt} canLoad={data.canLoad && detail.order.canLoad !== false} onSaved={() => { setView(null); setNotice(true); void refresh(); }}/>) }
      {detail.records.length === 0 && <p className="text-sm text-slate-500">{tt("plrf.no_loading_yet", "No Loading Records Yet")}</p>}
    </Dialog> : null;
  // Local Sales opens the side panel over the register (below).
  if (entryScreen && !local) return <div dir={dir}>{entryScreen}</div>;
  if (local) {
    return <LocalSalesLoadingQueueView lang={lang} dir={dir} tt={tt} rows={orders} locations={data.locations}
      canLoad={data.canLoad} financials={data.financials} isLoading={isLoading} error={error} notice={notice}
      complete={data.complete} directOrderId={directOrderId} entryMissing={Boolean(entryOrderId && !selectedEntry)}
      onExitDirectEntry={exitEntry} onRefresh={() => void refresh()}
      onOpenLoading={id => setEntryOrderId(id)} onOpenView={id => setView({ order: id })}
      entryScreen={entryScreen} detailDialog={detailDialog} />;
  }

  const goBack = () => window.location.assign(local ? "/dashboard/sales/local-sales" : "/dashboard/sales/new-sales-booking-order");
  const groupValue = (qty: number, n: number) => <>{fmtN(qty)}{unitText ? ` ${unitText}` : ""} <small className="font-extrabold text-emerald-600">· {n}</small></>;
  return <div dir={dir} className="space-y-3" data-testid="sales-loading-dashboard">
    <LsTopBar
      lang={lang}
      testId="sl-top"
      title={(local ? tt("", "Local Sales Loading (Global & Country Wise)") : tt("nav.sales_loading", "Sales Loading"))}
      icon={<Truck/>}
      role={<ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />}
      search={filter.query ?? ""}
      onSearch={value => setFilter(f => ({ ...f, query: value }))}
      searchPlaceholder={tt("sales_loading.search", "Search bill, customer, goods…")}
      onBack={goBack}
      onClose={() => window.location.assign("/dashboard/sales")}
      actions={[
        { key: "print", label: tt("sales_loading.print", "Print Register"), icon: <Printer className="h-3.5 w-3.5"/>, onClick: () => printScreen() },
        { key: "confirmed", label: (local ? tt("", "Confirmed Local Sales Loading") : tt("sales_loading.confirmed", "Confirmed Sales Loading")), icon: <FileText className="h-3.5 w-3.5"/>, onClick: () => setFilter(f => ({ ...f, status: "loaded" })) },
      ]}
    >
      <button type="button" className={lsBtn} data-testid="sl-filters" aria-haspopup="dialog" aria-expanded={filterOpen} onClick={() => setFilterOpen(true)}>
        <Filter className="h-3.5 w-3.5"/>{tt("tblt.filters", "Filters")}
        {Object.values(filter).filter(Boolean).length > 0 ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-slate-900">{Object.values(filter).filter(Boolean).length}</span> : null}
      </button>
      <ColumnsButton prefs={cols} testId="sales-columns" buttonClassName={lsBtn} />
      <button type="button" onClick={() => void refresh()} className={lsBtn} aria-label={tt("sales_loading.refresh", "Refresh")}><RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}/>{tt("common.refresh", "Refresh")}</button>
      <button type="button" onClick={() => printScreen()} className={lsBtn} data-testid="sl-print"><Printer className="h-3.5 w-3.5"/>{tt("common.print", "Print")}</button>
      {data.canLoad && <button type="button" className={lsBtn} disabled={isLoading} onClick={() => {
        // Brief §1: top-right "New Loading" opens the first bill that still has remaining quantity.
        if (!local && choices[0]) { setLoadDetails({ orderId: choices[0].order.id, startNew: true }); return; }
        setPicked(""); setPicker(true);
      }}><Plus className="h-3.5 w-3.5"/>{tt("sales_loading.new", "New Loading")}</button>}
    </LsTopBar>
    {notice && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">{tt("sales_loading.saved", "Sales Loading saved")}</p>}
    {(error || (!isLoading && entryOrderId && !selectedEntry)) && <div role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">{error ? tt("sales_loading.load_error", "Sales Loading is unavailable. Refresh to try again.") : (local ? tt("", "Loading is not available for this Local Sale.") : tt("sales_loading.entry_unavailable", "Loading is not available for this Sales Booking."))}{directOrderId && <button type="button" className={`${btn} ms-3`} onClick={exitEntry}>{tt("plrf.back_to_dashboard", "Dashboard")}</button>}</div>}
    {!data.complete && <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">{translateHeader(lang, "Only part of this scope is shown. Narrow by country, branch, booking or date for complete totals.")}</p>}
    <LsCards>
      <LsCard color="#2563eb" testId="sl-card-summary" title={(local ? tt("", "Local Sales Loading Summary") : tt("sales_loading.summary", "Sales Loading Summary"))}
        sub={`${show(fmtN(rowsView.length))} ${tt("lsx.bookings", "bookings")}${kpiUnits.length ? ` · ${kpiUnits.join(" · ")}` : ""}`}>
        <LsKpis items={[
          { label: tt("lsx.booked", "Booked"), value: show(fmtN(kpi.booked)), note: ready ? `${fmtN(rowsView.length)} ${bills}` : "", color: "#0f172a" },
          { label: tt("pap.loaded", "Loaded"), value: show(fmtN(kpi.loaded)), note: ready ? `${pctOf(kpi.loaded, kpi.booked)}% ${tt("lsx.pct_loaded", "loaded")}` : "", color: "#1d4ed8" },
          { label: tt("pap.leftToLoad", "Left to Load"), value: show(fmtN(kpi.left)), note: ready ? `${pctOf(kpi.left, kpi.booked)}% ${tt("lsx.pct_pending", "pending")}` : "", color: "#b91c1c" },
        ]} />
        {data.financials && <LsRows rows={([["sales_loading.total_loading", "Total Loading", sum("loading")], ["sales_loading.received_at_destination", "Received at Destination (goods value)", sum("received")], ["sales_loading.in_transit_value", "In Transit (loaded, not received)", sum("balance")], ["sales_loading.payments_received", "Payments Received (advance + receipts)", sum("paid")], ["sales_loading.payment_remaining", "Payment Remaining (receivable)", sum("due")]] as const)
          .map(([key, name, val]) => ({ key, label: tt(key, name), value: <span dir="ltr" className="whitespace-nowrap">{show(val)}</span> }))} />}
      </LsCard>
      <LsCard color="#7c3aed" testId="sl-card-status" title={tt("sales_loading.status", "Loading Status")} sub={tt("pap.currentPeriod", "Current period")}>
        <LsRows rows={([["pending", "#dc2626"], ["partial", "#d97706"], ["loaded", "#059669"]] as const).map(([s, dot]) => ({
          key: s, dot, label: statusLabel(s),
          value: ready ? <>{statusCounts[s]} {bills} <small className="font-bold text-slate-500">· {(visible.length ? statusCounts[s] / visible.length * 100 : 0).toFixed(1)}%</small></> : "—",
        }))} />
      </LsCard>
      {level === "super" ? (
        <LsCard color="#0d9488" testId="sl-card-role" title={`${tt("pap.countries", "Countries")} (${groupRows.length})`} sub={tt("sales_loading.country_summary", "Country Wise Loading")}>
          <LsRows rows={(ready && groupRows.length ? groupRows : [["—", { qty: 0, bills: 0 }] as const]).map(([k, g]) => ({ key: k, label: k, value: ready ? groupValue(g.qty, g.bills) : "—" }))} />
          {data.financials && ready && countries.size > 0 && <LsRows rows={[...countries.entries()].map(([k, r]) => ({ key: k, label: <span className="text-slate-500">{r.country || "—"} · {r.currency || "—"}</span>, value: <span dir="ltr">{r.currency ? dollar(r.amount) : "—"}</span> }))} />}
        </LsCard>
      ) : level === "country" ? (
        <LsCard color="#0d9488" testId="sl-card-role" title={`${tt("lsx.branches", "Branches")} (${groupRows.length})`} sub={tt("tb.branch_wise", "Branch-wise")}>
          <LsRows rows={(ready && groupRows.length ? groupRows : [["—", { qty: 0, bills: 0 }] as const]).map(([k, g]) => ({ key: k, label: k, value: ready ? groupValue(g.qty, g.bills) : "—" }))} />
          {data.financials && ready && countries.size > 0 && <LsRows rows={[...countries.entries()].map(([k, r]) => ({ key: k, label: <span className="text-slate-500">{r.country || "—"} · {r.currency || "—"}</span>, value: <span dir="ltr">{r.currency ? dollar(r.amount) : "—"}</span> }))} />}
        </LsCard>
      ) : (
        <LsCard color="#0d9488" testId="sl-card-role" title={groupRows[0]?.[0] || "—"} sub={tt("lsx.your_branch", "Your branch")}>
          <LsRows rows={[
            { key: "b", label: tt("lsx.bookings_cap", "Bookings"), value: ready ? groupValue(kpi.booked, rowsView.length) : "—" },
            { key: "m", label: tt("lsx.loadings_month", "Loadings this month"), value: ready ? fmtN(loadingsThisMonth) : "—" },
          ]} />
        </LsCard>
      )}
    </LsCards>
    <LsPanel>
      <LsTableTitle testId="sl-list-bar" title={<>{(local ? tt("", "Local Sales Loading List") : tt("sales_loading.list", "Sales Loading List"))}{filter.country ? ` (${countryChoices.find(option => option.value === filter.country)?.label ?? "—"})` : ""}</>}
        count={`${rowCount} ${bills}`} />
      <div className="overflow-x-auto">
        <table ref={tableRef} className={lsTableSticky}>
          <thead>
            <tr data-ls-group>
              {stickyKeys.length > 0 && <th data-ls-sticky colSpan={stickyKeys.length} className={cn(lsGroupTh, lsStickyTh, lsStickyEdge, "bg-[#e0e7ff] dark:bg-slate-800")} />}
              {restLead > 0 && <th colSpan={restLead} className={cn(lsGroupTh, "bg-[#e0e7ff] dark:bg-slate-800")} />}
              {on("total") && <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_total_whole", "Total (whole bill)")}</th>}
              {routeCount > 0 && <th colSpan={routeCount} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_route", "Route")}</th>}
              {on("loaded") && <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#dbeafe] text-[#1d4ed8]")}>{tt("lsx.g_loaded", "Loaded")}</th>}
              {on("balance") && <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#fee2e2] text-[#b91c1c]")}>{tt("lsx.g_balance_left", "Balance (still to load)")}</th>}
              {tailCount > 0 && <th colSpan={tailCount} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] dark:bg-slate-800")} />}
            </tr>
            <tr data-ls-head>
              {on("sr") && <th data-ls-sticky className={cn(lsStickyTh, edge("sr"), "whitespace-nowrap px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_sr", "SR#")}</th>}
              {on("booking") && <th data-ls-sticky className={cn(lsStickyTh, edge("booking"), "whitespace-nowrap px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_booking_no", "Booking no.")}<small className="block text-[10.5px] font-bold text-slate-500">{tt("lsx.col_date", "Date")}</small></th>}
              {on("loadingNo") && <th data-ls-sticky className={cn(lsStickyTh, edge("loadingNo"), "whitespace-nowrap px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_loading_no", "Loading no.")}<small className="block text-[10.5px] font-bold text-slate-500">{tt("lsx.col_loading_date", "Loading date")}</small></th>}
              {on("branch") && (showBranch ? <LsHead label={tt("lsx.col_branch", "Branch")} /> : <LsHead label={tt("lsx.col_user", "User")} sub={tt("lsx.col_user_sub", "Code · Name")} />)}
              {on("accounts") && <LsHead label={tt("lsx.col_accounts", "Accounts")} sub={tt("sales_loading.accounts_sub", "P: Purchase DR · S: Sales CR")} />}
              {on("goods") && <LsHead label={tt("lsx.col_goods", "Goods")} sub={tt("lsx.col_goods_sub", "Brand · Size")} />}
              {on("total") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={lang} sub={tt("lsx.col_amt3_sub_sale", "Sale · Final")} /></>}
              {on("loadingRoute") && <LsHead className={lsG1} label={tt("lsx.col_loading_country", "Loading country")} sub={tt("lsx.col_loading_port_date", "Loading port · Loading date")} />}
              {on("receivedRoute") && <LsHead className={on("loadingRoute") ? undefined : lsG1} label={tt("lsx.col_received_country", "Received country")} sub={tt("lsx.col_received_port_date", "Received port · Received date")} />}
              {on("loaded") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={lang} sub={tt("lsx.col_amt3_sub_sale", "Sale · Final")} /></>}
              {on("balance") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={lang} sub={tt("lsx.col_amt3_sub_sale", "Sale · Final")} /></>}
              {on("status") && <LsHead className={lsG1} label={tt("common.status", "Status")} sub={tt("lsx.col_status_sub", "Progress · loadings")} />}
              {on("actions") && <LsHead className={on("status") ? undefined : lsG1} label={tt("common.actions", "Actions")} />}
            </tr>
          </thead>
          <tbody className="font-medium">
            {!rowsView.length && <tr><td colSpan={colCount} className="py-12 text-center text-slate-400">{isLoading ? tt("sales_loading.wait", "Loading sales bookings…") : data.complete ? tt("sales_loading.empty", "No matching sales loading records") : "—"}</td></tr>}
            {rowsView.map((v, i) => {
              const { order, status, bt } = v;
              const rowId = order.id;
              const loadAllowed = data.canLoad && order.canLoad !== false && status !== "loaded" && order.readiness === "ready" && order.goods.length > 0;
              const done = bt.contract > 0 && bt.remaining <= 0;
              const tone = bt.status === "loaded" ? "full" : bt.status === "partial" ? "partial" : "pending";
              const statusName = bt.status === "loaded" ? tt("sld.st_loaded", "Loaded") : bt.status === "partial" ? tt("sld.st_partial", "Partial") : tt("sld.st_pending", "Pending");
              return <tr key={rowId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                {on("sr") && <td data-ls-sticky className={cn(lsTd, lsStickyTd, edge("sr"))}><b>{String(i + 1).padStart(2, "0")}</b></td>}
                {on("booking") && <td data-ls-sticky className={cn(lsTd, lsStickyTd, edge("booking"), "whitespace-nowrap")}><b className="font-mono text-[#1d4ed8] dark:text-blue-400">{order.bookingNo || "—"}</b><LsSub>{dmy(order.orderDate) || "—"}</LsSub></td>}
                {on("loadingNo") && <LsLoadingNos className={edge("loadingNo")} entries={v.entries} emptyText={tt("lsx.no_loading_yet", "No loading yet")} />}
                {on("branch") && (showBranch ? <LsBranch level={level} code={v.branch.code} name={v.branch.name} path={v.branch.path} /> : <LsUser code={v.user.code} name={v.user.name} />)}
                {on("accounts") && <LsAccounts p={v.p} s={v.s} />}
                {on("goods") && <td className={cn(lsTd, "min-w-[130px]")}>{order.goods.length ? order.goods.map(g => {
                  const sub = [g.brand, g.size].filter(Boolean).join(" · ");
                  return <div key={g.line} className="mb-1 last:mb-0"><b>{g.goods || "—"}</b>{sub ? <LsSub>{sub}</LsSub> : null}</div>;
                }) : "—"}</td>}
                {on("total") && <><LsQty className={lsG1} qty={bt.contract} unit={v.units || "—"} /><LsWeight gross={v.gross} net={v.net} /><LsMoney3 {...v.money.whole} empty={v.money.empty} purchaseCur={v.money.cur} finalCur={v.money.fcur} /></>}
                {on("loadingRoute") && <LsPlace className={lsG1} country={v.route.loadingCountry} port={v.route.loadingPort} date={v.route.loadingDate} />}
                {on("receivedRoute") && <LsPlace className={on("loadingRoute") ? undefined : lsG1} country={v.route.receivedCountry} port={v.route.receivedPort} date={v.route.receivedDate} />}
                {on("loaded") && <><LsQty className={lsG1} tone="blue" qty={bt.loaded} unit={v.units || "—"} /><LsWeight tone="blue" gross={v.loadedGross} net={v.loadedNet} /><LsMoney3 {...v.money.loaded} empty={v.money.empty} fullTone="blue" purchaseCur={v.money.cur} finalCur={v.money.fcur} /></>}
                {on("balance") && <><LsQty className={lsG1} tone={done ? "green" : "red"} qty={bt.remaining} unit={v.units || "—"} /><LsWeight tone={done ? "green" : "red"} gross={v.balanceGross} net={v.balanceNet} /><LsMoney3 {...v.money.balance} empty={v.money.empty} fullTone={done ? "green" : "red"} purchaseCur={v.money.cur} finalCur={v.money.fcur} /></>}
                {on("status") && <LsStatus className={lsG1} tone={tone} label={statusName} pct={bt.percent} lines={[
                  <button key="n" type="button" className="whitespace-nowrap text-start hover:underline" onClick={() => setEntriesFor(order.id)}>{bt.percent}% · {v.all.length} {tt("lsx.loadings", "loadings")} ↗</button>,
                  ...(v.last ? [`${tt("lsx.last", "Last")} ${v.last}`] : []),
                ]} />}
                {on("actions") && <td className={cn(lsTd, "whitespace-nowrap", on("status") ? undefined : lsG1)}><div className="relative flex items-center gap-1">
                  <button type="button" className={lsIconBtn} title={tt("sales_loading.view", "View")} data-testid="sl-row-view" onClick={() => setView({ order: order.id })}><Eye className="h-4 w-4"/></button>
                  <button aria-label={tt("sales_loading.actions", "Actions")} aria-expanded={menu === rowId} type="button" className={lsIconBtn} onClick={event => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMenuPosition({ left: Math.max(4, Math.min(window.innerWidth - 204, dir === "rtl" ? rect.left : rect.right - 200)), top: rect.bottom + 130 < window.innerHeight ? rect.bottom : Math.max(4, rect.top - 126) });
                    setMenu(id => id === rowId ? "" : rowId);
                  }}><MoreVertical className="h-4 w-4"/></button>
                  {menu === rowId && <div style={menuPosition} className="fixed z-40 w-48 rounded-lg border bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-950">{!local && <><button type="button" data-testid="sld-menu-new" disabled={!loadAllowed} title={status === "loaded" ? tt("sld.fully_loaded", "Bill is fully loaded") : undefined} onClick={() => { setLoadDetails({ orderId: order.id, startNew: true }); setMenu(""); }} className="w-full p-2 text-start font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-300 dark:hover:bg-slate-800">+ {tt("sld.new_entry", "New Loading Entry")}</button><div className="my-0.5 border-t dark:border-slate-800"/></>}<button type="button" disabled={local ? !loadAllowed : false} onClick={() => { if (local) setEntryOrderId(order.id); else setLoadDetails({ orderId: order.id, startNew: false }); setMenu(""); }} className="w-full p-2 text-start font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:text-blue-300 dark:hover:bg-slate-800">{tt("sales_loading.loading", "Loading")}</button><button type="button" onClick={() => { setView({ order: order.id }); setMenu(""); }} className="w-full p-2 text-start font-bold hover:bg-slate-100 dark:hover:bg-slate-800">{tt("sales_loading.view", "View")}</button></div>}
                </div></td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </LsPanel>
    <AdvancedRegisterSearch open={filterOpen} onClose={() => setFilterOpen(false)} onApply={setFilter} value={filter} fields={searchFields} lang={lang}/>
    {entriesFor && (() => {
      const row = orders.find(x => x.order.id === entriesFor);
      if (!row) return null;
      const contract = row.order.goods.reduce((n, g) => n + g.quantity, 0);
      const ledger = billLedger(contract, row.records);
      const bt = billTotals(contract, row.records);
      return <Dialog title={`${tt("sld.entries_short", "All entries")} · ${row.order.bookingNo}`} onClose={() => setEntriesFor("")} tt={tt}>
        <table className="w-full text-xs" data-testid="sales-loading-entries"><tbody>
          <tr className="font-black"><td className="p-1.5" colSpan={2}>{tt("sld.contract", "Contract")}</td><td className="p-1.5 text-end">{number(contract)}</td><td className="p-1.5 text-end">{number(contract)}</td></tr>
          {ledger.map(l => <tr key={l.id} className="border-t"><td className="p-1.5 font-bold text-blue-700">{l.entryNo}</td><td className="p-1.5">{l.date} · {l.container}</td><td className="p-1.5 text-end text-rose-700">− {number(l.quantity)}</td><td className="p-1.5 text-end font-bold">{number(l.balanceAfter)}</td></tr>)}
          <tr className="border-t font-black"><td className="p-1.5" colSpan={3}>{tt("sld.remaining_to_load", "Remaining to load")}</td><td className="p-1.5 text-end">{number(bt.remaining)}</td></tr>
        </tbody></table>
      </Dialog>;
    })()}
    {picker && <Dialog title={tt("sales_loading.new", "New Loading")} onClose={() => setPicker(false)} tt={tt}><form className="space-y-3" onSubmit={event => { event.preventDefault(); if (picked) { setEntryOrderId(picked); setPicker(false); } }}>
      <label className="grid gap-1 text-sm">{(local ? tt("", "Select transferred Local Sale") : tt("sales_loading.select_booking", "Select transferred Sales Booking"))}<select autoFocus required className={selectClass} value={picked} onChange={e => setPicked(e.target.value)}><option value="">–</option>{choices.map(({ order }) => <option key={order.id} value={order.id}>{bookingName(order)}</option>)}</select></label>
      {!choices.length && !isLoading && <p className="text-sm text-slate-500">{tt("sales_loading.none_ready", "No transferred booking is ready for loading.")}</p>}
      <button className={green} disabled={!picked}>{tt("sales_loading.loading", "Loading")}</button>
    </form></Dialog>}
    {detailDialog}
    {local && entryScreen}
  </div>;
}

function Dialog({ title, children, onClose, tt }: { title: string; children: React.ReactNode; onClose: () => void; tt: LoadingText }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-3" onMouseDown={e => { if (e.currentTarget === e.target) onClose(); }}><div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-auto rounded-xl bg-white p-4 shadow-xl dark:bg-slate-950"><div className="flex items-center justify-between border-b pb-2 dark:border-slate-700"><h2 className="font-bold">{title}</h2><button type="button" className={btn} onClick={onClose}>{tt("sales_loading.close", "Close")}</button></div>{children}</div></div>;
}
function ReceiveRecord({ source, record, tt, canLoad, onSaved }: { source: SalesLoadingSource; record: LoadingRecord; tt: LoadingText; canLoad: boolean; onSaved: () => void }) {
  const [parties, setParties] = useState<Partial<LoadingParties>>({
    notifyParty: record.details.notifyParty, notifyPartyCompanyId: record.details.notifyPartyCompanyId, consignee: record.details.consignee, shipper: record.details.shipper,
  });
  const [partiesChanged, setPartiesChanged] = useState(false);
  const [receivedDate, setDate] = useState(record.received_date?.slice(0, 10) || "");
  const [receivedCountry, setCountry] = useState(record.details.receivedCountry ?? "");
  const [receivedPort, setPort] = useState(record.details.receivedPort ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  async function save(event: FormEvent, updateParties = false) {
    event.preventDefault(); setSaving(true); setError(false);
    try {
      const res = await fetch("/api/erp/sales/loading", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, id: record.id, ...(updateParties ? { parties } : { receivedDate: receivedDate || null, receivedCountry, receivedPort }) }) });
      if (!res.ok) throw new Error("Save failed");
      onSaved();
    } catch { setError(true); } finally { setSaving(false); }
  }
  return <div className="space-y-2 rounded-lg border p-3 dark:border-slate-700"><strong>{entryNo(record)} · {record.container_number}</strong><p className="text-xs">{dateText(record.loading_date)} · {record.container_type}</p><ul className="space-y-1 text-sm">{record.goods.map(g => <li key={g.line}>{g.goods} · {g.lot || "–"} · {number(g.quantity)} {g.unit}</li>)}</ul>
    <form className="space-y-2" onSubmit={event => void save(event, true)}>
      <fieldset disabled={saving} className="space-y-2">
        <LoadingPartiesFields value={parties} tt={tt} onChange={canLoad ? value => { setParties(value); setPartiesChanged(true); } : undefined}/>
        {partiesChanged && <button className={blue}>{tt("common.save", "Save")} {tt("plrf.tab_parties", "Parties")}</button>}
      </fieldset>
    </form>
    {error && <p className="text-sm text-rose-700" role="alert">{tt("sales_loading.save_error", "Could not save loading. Check the fields and try again.")}</p>}
    {canLoad ? <form className="space-y-2" onSubmit={event => void save(event)}>
      <div className="grid gap-2 sm:grid-cols-3"><label className="grid gap-1 text-xs">{tt("sales_loading.received_date", "Actual Received Date")}<input type="date" className={selectClass} value={receivedDate} min={dateText(record.loading_date)} onChange={e => setDate(e.target.value)}/></label><label className="grid gap-1 text-xs">{tt("sales_loading.received_country", "Receiving Country")}<input className={selectClass} value={receivedCountry} maxLength={160} onChange={e => setCountry(e.target.value)}/></label><label className="grid gap-1 text-xs">{tt("sales_loading.received_port", "Receiving Port")}<input className={selectClass} value={receivedPort} maxLength={160} onChange={e => setPort(e.target.value)}/></label></div>
      <button className={blue} disabled={saving}>{saving ? tt("plrf.saving", "Saving…") : tt("sales_loading.save_receiving", "Save Receiving")}</button>
    </form> : <p className="text-sm">{tt("sales_loading.received_date", "Actual Received Date")}: {dateText(record.received_date)} · {record.details.receivedCountry} {record.details.receivedPort}</p>}
  </div>;
}
