"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback, cloneElement, isValidElement } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ShoppingBag,
  Crown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Printer,
  Eye,
  Pencil,
  Search,
  RefreshCw,
  Sparkles,
  Plus,
  Download,
  CheckCircle2,
  Clock,
  Store,
  MoreVertical,
  ArrowRightLeft,
} from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { cn } from "@/lib/utils";
import { normalizeSupportedLanguage } from "@/lib/i18n/languages";
import {
  REGISTER_THEME, RegisterBreakdownCard, RegisterCards, RegisterChip, RegisterHero, RegisterListBar, RegisterStatusCard, RegisterSummaryCard,
  registerBreakdown, registerLevelOf, registerMoney, registerStatus, registerViewLevel, soleOf, regGhostBtn, regNewBtn, useRegisterScope,
  usdSummary, useUsdRates, type RegLine,
} from "@/components/registers/register-chrome";
import { apiFetch, apiGet } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/api/idempotency-client";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { isDraftSale, localTransferReadiness } from "@/lib/sales/local-transfer-readiness";
import { isSavedLocalSale, LOCAL_SALES_PATH } from "@/lib/sales/local-sales-route";
import { t } from "@/lib/i18n/ui";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { EntryMethodSelector } from "@/features/document-intelligence/components/entry-method-selector";
import { ScannedDraftsStrip } from "@/features/document-intelligence/components/scanned-drafts-strip";
import { SalesOrderWizard } from "@/features/sales/components/sales-order-wizard.jsx";

import { AdvancedRegisterSearch } from "@/components/purchase-ui/advanced-register-search";
import { bookingSearchFields, bookingSearchRow } from "@/lib/sales/booking-register-search";
import { loadScopedRegister, registerPageParams, type RegisterCursor } from "@/lib/sales/register-pagination";
import { matchesRegisterSearch } from "@/lib/sales/register-search";
import { ColumnsButton, useColumnPrefs } from "@/components/design/table-tools";
import { SearchFilterField, SearchFiltersModal, inDateRange, readSavedFilter } from "@/components/filters/search-filters-modal";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { downloadBlob, registerCsv, registerExportColumns, registerExportRows, registerXlsx, totalsByCurrency } from "@/lib/sales/sales-register-export";
// @ts-expect-error JSX view module
import { SalesBookingTransferReport } from "./sales-booking-transfer-report.jsx";
// @ts-expect-error JSX view module
import { SalesBookingDocumentView } from "./sales-booking-document-view.jsx";

interface SalesBookingGlobalRegisterViewProps {
  session: any;
  lang?: string;
  initialOrderId?: string | null;
  initialLotId?: string | null;
  initialSource?: string | null;
  /** Local Sales page path (e.g. /dashboard/sales/local-sales): + New opens `localSalesForm` there. */
  localSalesPath?: string | null;
  /** The dedicated Local Sales entry form shown for + New on `localSalesPath`. */
  localSalesForm?: React.ReactNode;
}

// Column headings of the Sales Booking global register (also each cell's data-label for the phone card layout).
const SALES_GLOBAL_COLUMNS = ["#", "Sales Booking No. / Date", "Location", "User Name (Posted By)", "Purchase DR (Acc. No. / Name)", "Sales CR (Acc. No. / Name)", "Goods Name (Brand / Size)", "Lot Name", "Qty (Unit)", "Weight (KG) Gross / Net", "Exchange Rate", "Amount (Sales / Final)", "Payment Type", "Loading Country / Port", "Received Country / Port", "Dates (Loading / Received)", "Actions"];
const LOCAL_SALES_COLUMNS = ["#", "BILL NO. / DATE", "LOCATION", "ACCOUNTS", "GOODS NAME (BRAND / SIZE)", "QTY (UNIT)", "WEIGHT (KG)", "SALES AMOUNT", "PAYMENT / STATUS", "ACTIONS"] as const;
const LOCAL_SALES_COL_WIDTHS = ["3%", "11%", "11%", "16%", "16%", "7%", "9%", "11%", "10%", "6%"];

export function SalesBookingGlobalRegisterView({
  session,
  lang: propLang,
  initialOrderId = null,
  initialLotId = null,
  initialSource = null,
  localSalesPath = null,
  localSalesForm = null,
}: SalesBookingGlobalRegisterViewProps) {
  const activeLang = useActiveLanguage();
  const lang = propLang || activeLang || "en";
  const tr = useCallback((key: string) => translateHeader(lang, key), [lang]);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);

  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const sourceParam = searchParams.get("source") || initialSource || "";
  const idParam =
    searchParams.get("salesOrderId") ||
    searchParams.get("salesId") ||
    searchParams.get("orderId") ||
    searchParams.get("id") ||
    searchParams.get("salesOrderNo") ||
    initialOrderId;
  const lotParam = searchParams.get("lotId") || initialLotId;

  const isLocalSalesPage = sourceParam.toLowerCase() === "local";
  const canVerifyLocalTransfer = session?.isSuperAdmin || session?.canViewFinancials === true;
  // An admin may correct a transferred (posted) booking; the server posts the change as an adjustment and keeps the history.
  const canEditPosted = Boolean(session?.isSuperAdmin || (session?.roles ?? []).some((r: string) => r === "admin" || r === "country_admin" || r === "super_admin"));
  const canPostReviewedTransfer = canVerifyLocalTransfer && (session?.isSuperAdmin
    || ["sales:post", "sales:*", "*:*"].some(permission => session?.permissions?.includes(permission)));

  // Show Table/Register by default; enter Form/Gate mode only when clicking + New or editing an existing order / lot
  // a scanned draft opened from the red strip goes straight to the filled form (no entry-method gate)
  const [fromScanDraft, setFromScanDraft] = useState(false);
  const [isFormMode, setIsFormMode] = useState<boolean>(
    () => modeParam === "new" || Boolean(idParam) || Boolean(lotParam)
  );

  useEffect(() => {
    if (modeParam === "new" || idParam || lotParam) {
      setIsFormMode(true);
    } else {
      setIsFormMode(false);
    }
  }, [modeParam, idParam, lotParam]);

  // Register data
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  // Popups & Modals
  const [activeAccountPopupId, setActiveAccountPopupId] = useState<string | null>(null);
  const [invoiceRow, setInvoiceRow] = useState<any | null>(null);

  const [review, setReview] = useState<{ id: string; allowPost: boolean; local: boolean; requestKey: string; /** opened as the bill's View */ viewing?: boolean; /** the booking's document instead of the bill page */ doc?: boolean } | null>(null);
  const [reviewOrder, setReviewOrder] = useState<any>(null);
  const [reviewConfirmation, setReviewConfirmation] = useState<any>(null);
  const [reviewError, setReviewError] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const postingReview = useRef(false);

  useEffect(() => {
    if (!review?.id) return;
    const id = review.id;
    let current = true;
    apiGet<{ order: any }>(`/api/erp/sales/orders/${encodeURIComponent(id)}${!review.doc ? `?transfer=1${review.local ? "&source=local" : ""}` : ""}`)
      .then(({ order }) => { if (current) setReviewOrder(order); })
      .catch((error: Error) => { if (current) setReviewError(error.message); })
      .finally(() => { if (current) setReviewBusy(false); });
    return () => { current = false; };
  }, [review?.id, review?.local, review?.doc]);

  const openReview = (id: string, allowPost: boolean, local = false, viewing = false) => {
    setReviewOrder(null);
    setReviewConfirmation(null);
    setReviewError("");
    setReviewBusy(true);
    setReview({ id, allowPost, local, requestKey: newIdempotencyKey(local ? "local-sales-transfer" : "sales-booking-transfer", id), viewing, doc: !local && !canVerifyLocalTransfer }); // the bill page shows the accounts; without that right the booking document opens
  };

  // ?transferBill=<id>: the transfer page of one bill, opened from the transfer list; closing it goes back there
  const fromList = useRef(false);
  const leaveList = () => { if (!fromList.current) return; fromList.current = false; if (window.history.length > 1) router.back(); else router.push(isLocalSalesPage ? "/dashboard/sales/sales-order?transfer=1&source=local" : "/dashboard/sales/sales-order?transfer=1"); };
  const askedBill = searchParams.get("transferBill");
  useEffect(() => {
    if (!askedBill) return;
    fromList.current = true;
    openReview(askedBill, canPostReviewedTransfer, isLocalSalesPage);
  }, [askedBill]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pagination (replaces bottom yellow total bar per owner design standard)
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<Record<string, string>>({});
  const [filterCountry, setFilterCountry] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  // Display-only date range (Search & Filters modal), same as Purchase Booking.
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  // Branch picked on the Branch-wise card (drill-down) or in the Filter panel
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterPopOpen, setFilterPopOpen] = useState<boolean>(false);
  const [reportsOpen, setReportsOpen] = useState<boolean>(false);
  const reportsRef = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (reportsRef.current && target && !reportsRef.current.contains(target)) {
        setReportsOpen(false);
      }
      if (exportRef.current && target && !exportRef.current.contains(target)) {
        setExportOpen(false);
      }
      if (!target?.closest("[data-sales-account-popup]")) {
        setActiveAccountPopupId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const requests = useRef(0);
  const [reportCoverage, setReportCoverage] = useState(true);
  const loadReports = useCallback(async () => {
    const request = ++requests.current;
    const current = () => request === requests.current;
    setLoading(true);
    setError("");
    try {
      const result = await loadScopedRegister(async (cursor) => {
        const params = registerPageParams(cursor);
        params.set("limit", "250");
        params.set("lang", lang);
        if (isLocalSalesPage) params.set("source", "local");
        const res = await apiGet<{ reports: any[]; nextCursor?: RegisterCursor | null }>(`/api/erp/sales/booking-journal-report?${params}`);
        return { rows: res.reports || [], nextCursor: res.nextCursor };
      }, { current });
      if (current()) { setReports(result.rows); setReportCoverage(result.complete); }
    } catch (err: any) {
      if (current()) {
        setReports([]);
        setError(err?.message || "Failed to load sales booking register");
      }
    } finally {
      if (current()) setLoading(false);
    }
  }, [isLocalSalesPage, lang]);

  useEffect(() => {
    if (!isFormMode) {
      void loadReports();
    }
  }, [isFormMode, loadReports]);

  const postReviewedOrder = async () => {
    if (!review?.allowPost || !reviewOrder || postingReview.current) return;
    postingReview.current = true;
    setReviewBusy(true);
    setReviewError("");
    try {
      // A Local Sale still in draft is confirmed first, exactly as the Local Sales form's own Transfer button does,
      // and only when its bill report, accounts, goods, amount and stock are all in place.
      if (review.local && isDraftSale(reviewOrder)) {
        if (!localTransferReadiness(reviewOrder).ready) throw new Error(tr("Complete the checklist first."));
        await apiFetch<unknown>(`/api/erp/sales/orders/${encodeURIComponent(review.id)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ salesStatus: "confirmed" }),
        });
      }
      const url = `/api/erp/sales/orders/${encodeURIComponent(review.id)}/transfer`;
      const result = await apiFetch<unknown>(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": review.requestKey },
        body: JSON.stringify({ transferRegister: true, ...(review.local ? { source: "local" } : {}) }),
      });
      setReviewConfirmation(result);
      if (review.local) {
        // Confirmation was already successful: receipt evidence can refresh without risking a second write.
        void apiGet<{ order: any }>(`/api/erp/sales/orders/${encodeURIComponent(review.id)}?transfer=1&source=local`)
          .then(({ order }) => setReviewOrder((current: any) => current?.id === order?.id ? order : current))
          .catch(() => undefined);
      }
      void loadReports();
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : tr("Transfer failed."));
    } finally {
      postingReview.current = false;
      setReviewBusy(false);
    }
  };

  const isRowLocalSale = useCallback((row: any) => isLocalSalesFormData(row?.form_data), []);

  const isRowTransferred = useCallback((r: any) => {
    const form = r?.form_data?.form || {};
    const wf = r?.workflowState || r?.workflow_state || {};
    const st = String(r?.status || "").toLowerCase();
    if (isLocalSalesPage) return ["posted", "transferred"].includes(String(r?.ledger_posting_status || "").toLowerCase())
      || r?.form_data?.workflow?.transferStatus === "transferred" || Boolean(form.transferAudit);
    // Transferred = really posted to the ledger. A Confirmed/Completed booking that was never transferred stays red.
    return Boolean(
      r?.is_transferred || r?.isTransferred || form?.isTransferred || wf?.isTransferred || wf?.transferredAt
      || ["posted", "transferred"].includes(String(r?.ledger_posting_status || "").toLowerCase())
      || r?.form_data?.workflow?.transferStatus === "transferred" || Boolean(form.transferAudit)
      || ["transferred", "posted"].includes(st)
    );
  }, [isLocalSalesPage]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.countryName && r.countryName !== "-") set.add(r.countryName);
    });
    return Array.from(set).sort();
  }, [reports]);

  const searchRows = useMemo(() => reports.map(r => bookingSearchRow(r, isRowTransferred(r))), [reports, isRowTransferred]);
  const searchFields = useMemo(() => bookingSearchFields(searchRows, tr), [searchRows, tr]);
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r, index) => {
      if (!isLocalSalesPage && !matchesRegisterSearch(searchRows[index], advancedFilters)) return false;
      if (isLocalSalesPage && !isRowLocalSale(r)) return false;
      // A Local Sales bill belongs to the Local Sales register only — never listed under Sales Booking (owner 15-Dec-2026, SO-00000003).
      if (!isLocalSalesPage && isRowLocalSale(r)) return false;
      if (filterCountry !== "all" && r.countryName !== filterCountry) return false;
      if (filterBranch !== "all" && (r.branchName || "—") !== filterBranch) return false;
      if (filterStatus !== "all") {
        const transferred = isRowTransferred(r);
        if (filterStatus === "transferred" && !transferred) return false;
        if (filterStatus === "pending" && transferred) return false;
      }
      if ((filterDateFrom || filterDateTo) && !inDateRange(String(r.salesDate || r.bookingDate || r.createdAt || ""), filterDateFrom, filterDateTo)) return false;
      if (q) {
        const hay = [
          r.salesBookingOrderNumber,
          r.manualBillNumber,
          r.superAdminSerialNo,
          r.countrySerialNo,
          r.branchSerialNo,
          r.customerName,
          r.salesAccountName,
          r.productName,
          r.goodsDescription,
          r.countryName,
          r.branchName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, isRowLocalSale, filterCountry, filterBranch, filterStatus, filterDateFrom, filterDateTo, isRowTransferred, searchQuery, isLocalSalesPage, searchRows, advancedFilters]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterCountry, filterBranch, filterStatus, filterDateFrom, filterDateTo, isLocalSalesPage, advancedFilters]);

  // Awaiting transfer in red at top, transferred in black at bottom (matching Purchase Booking)
  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((a, b) => {
      const aT = isRowTransferred(a);
      const bT = isRowTransferred(b);
      if (!aT && bT) return -1;
      if (aT && !bT) return 1;
      const dA = new Date(a.salesDate || a.bookingDate || a.createdAt || 0).getTime();
      const dB = new Date(b.salesDate || b.bookingDate || b.createdAt || 0).getTime();
      return dB - dA;
    });
  }, [filteredRows, isRowTransferred]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);
  // ⚙ Columns (Sales Booking list): which register columns are shown; default all, remembered per browser.
  const salesColDefs = useMemo(() => SALES_GLOBAL_COLUMNS.map((c) => ({ key: c, label: translateHeader(lang, c) })), [lang]);
  const salesCols = useColumnPrefs("sales-booking-register", salesColDefs);
  const colOn = (index: number) => salesCols.isOn(SALES_GLOBAL_COLUMNS[index]);
  // ⚙ Columns (Local Sales list) — same chooser as Local Purchase; "#" and Actions always shown.
  const localColDefs = useMemo(() => LOCAL_SALES_COLUMNS.map((c, i) => ({ key: c, label: tr(c), locked: i === 0 || i === LOCAL_SALES_COLUMNS.length - 1 })), [tr]);
  const localCols = useColumnPrefs("local-sales-register", localColDefs);
  const lcOn = (index: number) => localCols.isOn(LOCAL_SALES_COLUMNS[index]);
  // Restore a "Save Filter" preset once.
  useEffect(() => {
    const v = readSavedFilter<Record<string, string>>(isLocalSalesPage ? "erp_filter_preset:local-sales-register" : "erp_filter_preset:sales-booking-register");
    if (!v) return;
    if (v.filterCountry) setFilterCountry(v.filterCountry);
    if (v.filterBranch) setFilterBranch(v.filterBranch);
    if (v.filterStatus) setFilterStatus(v.filterStatus);
    if (v.filterDateFrom) setFilterDateFrom(v.filterDateFrom);
    if (v.filterDateTo) setFilterDateTo(v.filterDateTo);
  }, [isLocalSalesPage]);

  // Summary metrics (per-currency — never sum different currencies together)
  const summary = useMemo(() => {
    const totalBills = filteredRows.length;
    const salesByCur: Record<string, number> = {};
    const paidByCur: Record<string, number> = {};
    const remainingByCur: Record<string, number> = {};
    let completed = 0;
    let partial = 0;
    let pending = 0;

    filteredRows.forEach((r) => {
      const cur = String(r.currency || "AED").toUpperCase();
      const amt = Number(r.totalSalesAmount || r.salesAmount || 0);
      const paid = Number(r.paid_amount || 0);
      const rem = r.remaining_amount != null ? Number(r.remaining_amount) : Math.max(0, amt - paid);

      const balCur = String(r.balanceCurrency || cur).toUpperCase();
      salesByCur[cur] = (salesByCur[cur] || 0) + amt;
      paidByCur[balCur] = (paidByCur[balCur] || 0) + paid;
      remainingByCur[balCur] = (remainingByCur[balCur] || 0) + rem;

      if (isRowTransferred(r) || (paid > 0.05 && rem <= 0.05)) {
        completed++;
      } else if (paid > 0.05) {
        partial++;
      } else {
        pending++;
      }
    });

    return {
      totalBills,
      salesByCur,
      paidByCur,
      remainingByCur,
      completed,
      completedPct: totalBills > 0 ? ((completed / totalBills) * 100).toFixed(1) : "0.0",
      partial,
      partialPct: totalBills > 0 ? ((partial / totalBills) * 100).toFixed(1) : "0.0",
      pending,
      pendingPct: totalBills > 0 ? ((pending / totalBills) * 100).toFixed(1) : "0.0",
    };
  }, [filteredRows, isRowTransferred]);

  const countryMetrics = useMemo(() => {
    const map = new Map<
      string,
      { country: string; currency: string; bills: number; salesAmount: number; paidAmount: number }
    >();
    filteredRows.forEach((r) => {
      const rawCountry = String(r.countryName || "UAE").trim();
      const country = rawCountry.toLowerCase().includes("united arab emirates") ? "UAE" : rawCountry;
      const currency = String(r.finalCurrency || r.currency || "AED").toUpperCase();
      const entry = map.get(country) || {
        country,
        currency,
        bills: 0,
        salesAmount: 0,
        paidAmount: 0,
      };
      entry.bills += 1;
      entry.salesAmount += Number(r.finalAmount || r.totalSalesAmount || r.salesAmount || 0);
      entry.paidAmount += Number(r.paid_amount || 0);
      map.set(country, entry);
    });
    return Array.from(map.values()).sort((a, b) => b.bills - a.bills);
  }, [filteredRows]);

  // ── Register cards (owner design 18-Dec-2026). Display only — the same figures the old cards used: final currency,
  //    final amount, paid and remaining as saved on the bill.
  const baseLevel = registerLevelOf(session);
  const viewLevel = registerViewLevel(baseLevel, filterCountry, filterBranch);
  const regUsdRates = useUsdRates(viewLevel === "super");
  const availableBranches = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (filterCountry !== "all" && r.countryName !== filterCountry) return;
      if (r.branchName && r.branchName !== "-") set.add(r.branchName);
    });
    return Array.from(set).sort();
  }, [reports, filterCountry]);
  const regLines = useMemo<RegLine[]>(() => filteredRows.map((r) => {
    const amt = Number(r.finalAmount || r.totalSalesAmount || r.salesAmount || 0);
    const paid = Number(r.paid_amount || 0);
    const rem = r.remaining_amount != null ? Number(r.remaining_amount) : Math.max(0, amt - paid);
    const form = r.form_data?.form || {};
    return {
      country: String(r.countryName || "—"),
      branch: String(r.branchName || "—"),
      group: String(form.paymentType || r.paymentType || "—"),
      currency: String(r.finalCurrency || r.currency || "AED").toUpperCase(),
      amount: amt,
      paid,
      isPaid: amt > 0 && rem <= 0.05,
    };
  }), [filteredRows]);
  const summaryLines = useMemo(() => {
    const lines = registerMoney(regLines);
    if (viewLevel !== "super") return { lines, missing: [] as string[] };
    return usdSummary(lines, regUsdRates);
  }, [regLines, viewLevel, regUsdRates]);
  const billStatus = useMemo(() => registerStatus(regLines), [regLines]);
  const breakdownRows = useMemo(() => registerBreakdown(regLines, viewLevel), [regLines, viewLevel]);
  const soleCountry = availableCountries.length === 1 ? availableCountries[0] : "";
  const shortCountry = (c: string) => (/united arab emirates/i.test(c) ? "UAE" : c);
  const scopeLabel = useRegisterScope(lang, viewLevel, filterCountry === "all" ? "" : shortCountry(filterCountry), filterBranch !== "all" ? filterBranch : soleOf(regLines.map((l) => l.branch)), shortCountry(soleCountry));
  const regT = (key: Parameters<typeof t>[1], fb: string) => t(normalizeSupportedLanguage(lang), key, fb);
  const breakdownTitle = viewLevel === "super" ? regT("reg.country_wise", "Country wise")
    : viewLevel === "country" ? regT("reg.branch_wise", "Branch wise")
    : regT("reg.paytype_wise", "Payment type wise");
  const drillBack = viewLevel === "country" && baseLevel === "super"
    ? { label: tr("All Countries"), run: () => { setFilterCountry("all"); setFilterBranch("all"); } }
    : viewLevel === "branch" && baseLevel !== "branch"
      ? { label: tr("All Branches"), run: () => setFilterBranch("all") }
      : null;
  const activeFilterCount = [filterCountry, filterBranch, filterStatus].filter((v) => v !== "all").length + (filterDateFrom || filterDateTo ? 1 : 0) + Object.keys(advancedFilters).length;

  const fmt = (n: number) =>
    Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const renderCurrencyLines = (values: Record<string, number>) => {
    const keys = Object.keys(values).sort();
    if (keys.length === 0) return <>—</>;
    return (
      <span className="flex flex-col items-end font-mono">
        {keys.map((cur) => (
          <span key={cur}>{cur} {fmt(values[cur])}</span>
        ))}
      </span>
    );
  };

  const formatDashDate = (val: any) => {
    if (!val) return "—";
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val).slice(0, 10) || "—";
    const day = String(d.getDate()).padStart(2, "0");
    const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
    return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
  };

  const getCountryFlag = (country: string) => {
    const c = String(country || "").toLowerCase();
    if (c.includes("uae") || c.includes("dubai") || c.includes("emirates")) return "🇦🇪";
    if (c.includes("pakistan") || c.includes("pk")) return "🇵🇰";
    if (c.includes("afghanistan") || c.includes("af")) return "🇦🇫";
    if (c.includes("iran") || c.includes("ir")) return "🇮🇷";
    if (c.includes("china") || c.includes("cn")) return "🇨🇳";
    if (c.includes("india") || c.includes("in")) return "🇮🇳";
    return "🌐";
  };

  const shortenCountry = (c: string) => {
    if (!c) return "—";
    const s = String(c).trim();
    if (s.toLowerCase().includes("united arab emirates") || s.toLowerCase() === "emirates") return "UAE";
    return s;
  };

  // On the dedicated Local Sales page the register and its + New form live at that page's own URL.
  // Local Sales and Sales Booking are separate screens: every Local Sale opens on the Local Sales page.
  const useLocalSalesPage = isLocalSalesPage;
  const localPath = localSalesPath || LOCAL_SALES_PATH;
  const baseRegisterUrl = useLocalSalesPage ? localPath : "/dashboard/sales/new-sales-booking-order";

  const openNewEntry = () => {
    const nextUrl = useLocalSalesPage ? `${localPath}?mode=new&returnTo=${encodeURIComponent(localPath)}` : "/dashboard/sales/new-sales-booking-order?mode=new";
    setIsFormMode(true);
    router.push(nextUrl as any);
  };

  const openEditOrder = (orderId: string, step?: number) => {
    // On the Local Sales page an existing Local Sale is edited in its own Local Sales form, never in Sales Booking.
    // A Local Sale listed in the Sales Booking register also opens in its own Local Sales form.
    const row = reports.find((x) => x?.id === orderId);
    const localRow = useLocalSalesPage || (row && isSavedLocalSale(row.form_data));
    const nextUrl = localRow
      ? `${localPath}?salesOrderId=${encodeURIComponent(orderId)}&returnTo=${encodeURIComponent(localPath)}`
      : `/dashboard/sales/new-sales-booking-order?salesOrderId=${encodeURIComponent(orderId)}${step ? `&step=${step}` : ""}`;
    if (localRow && !useLocalSalesPage) { router.push(nextUrl as any); return; }
    setIsFormMode(true);
    router.push(nextUrl as any);
  };

  const exitFormMode = () => {
    setIsFormMode(false);
    router.push(baseRegisterUrl as any);
  };

  const handleExportCsv = () => {
    const headers = [
      "#",
      "Bill No",
      "Date",
      "Country",
      "Branch",
      "Customer",
      "Sales Account",
      "Goods",
      "Qty",
      "Unit",
      "Gross Wt",
      "Net Wt",
      "Sales Amount",
      "Currency",
      "Paid",
      "Remaining",
      "Status",
    ];
    const rows = sortedRows.map((r, i) =>
      [
        i + 1,
        `"${r.salesBookingOrderNumber || r.sales_order_no || ""}"`,
        `"${formatDashDate(r.salesDate || r.bookingDate)}"`,
        `"${r.countryName || ""}"`,
        `"${r.branchName || ""}"`,
        `"${(r.customerName || "").replace(/"/g, '""')}"`,
        `"${(r.salesAccountName || "").replace(/"/g, '""')}"`,
        `"${(r.productName || r.goodsDescription || "").replace(/"/g, '""')}"`,
        Number(r.quantity || 0),
        `"${r.unit || ""}"`,
        Number(r.totalGrossWeight || 0),
        Number(r.totalNetWeight || 0),
        Number(r.totalSalesAmount || r.salesAmount || 0).toFixed(2),
        `"${r.currency || "USD"}"`,
        Number(r.paid_amount || 0).toFixed(2),
        Number(r.remaining_amount || 0).toFixed(2),
        `"${isRowTransferred(r) ? "Transferred" : r.status || "Pending"}"`,
      ].join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${isLocalSalesPage ? "local-sales" : "sales-booking"}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ── Print / PDF / Excel / Download: every filtered record (not just the visible page) ──
  const registerTitle = isLocalSalesPage ? tr("Local Sales (Global & Country Wise)") : tr("Sales Booking (Global & Country Wise)");
  const exportFileBase = `${isLocalSalesPage ? "local-sales" : "sales-booking"}-${new Date().toISOString().slice(0, 10)}`;
  const buildExport = () => {
    const columns = registerExportColumns(tr);
    const rows = registerExportRows(sortedRows, isRowTransferred, tr);
    return { columns, rows };
  };
  const printRegisterReport = () => {
    const { columns, rows } = buildExport();
    const dates = rows.map((r) => String(r.date)).filter(Boolean).sort();
    openUniversalPrintReport({
      title: registerTitle,
      subtitle: `${tr("Total Records")}: ${rows.length}`,
      reportType: "register",
      moduleType: "sales_invoice",
      orientation: "landscape",
      lang,
      scope: {
        scopeLevel: registerTitle,
        userName: session?.fullName || "",
        country: filterCountry !== "all" ? filterCountry : tr("All Countries"),
        dateRange: dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : "",
      },
      kpis: [
        { label: tr("Total Bills"), value: rows.length, color: "blue" },
        ...totalsByCurrency(rows).filter((t) => t.bills > 0).map((t) => ({ label: `${tr("Total Sales")} (${t.currency})`, value: t.amount, color: "emerald" as const })),
      ],
      filters: [
        ...(searchQuery.trim() ? [{ label: tr("Search Query"), value: searchQuery.trim() }] : []),
        ...(filterStatus !== "all" ? [{ label: tr("Status"), value: filterStatus === "transferred" ? tr("Transferred") : tr("Awaiting Transfer") }] : []),
      ],
      columns,
      rows,
      autoPrint: false,
    } as any);
  };
  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { columns, rows } = buildExport();
      const blob = await registerXlsx({ title: registerTitle, sheetName: isLocalSalesPage ? "Local Sales" : "Sales Booking",
        columns, rows, rtl: isRtl, totalsLabel: tr("Total") });
      downloadBlob(blob, `${exportFileBase}.xlsx`);
    } finally {
      setExporting(false);
    }
  };
  const downloadCsv = () => {
    const { columns, rows } = buildExport();
    downloadBlob(new Blob([registerCsv(columns, rows)], { type: "text/csv;charset=utf-8;" }), `${exportFileBase}.csv`);
  };

  const selectedInvoiceRecord = useMemo(() => {
    if (!invoiceRow) return {};
    if (invoiceRow.order_date !== undefined) return invoiceRow;
    const form = invoiceRow.form_data?.form || {};
    return {
      ...invoiceRow,
      created_at: invoiceRow.createdAt || invoiceRow.bookingDate || null,
      id: invoiceRow.id,
      sales_order_no: invoiceRow.salesBookingOrderNumber || invoiceRow.sales_order_no,
      sales_contract_no: invoiceRow.sales_contract_no,
      currency_code: invoiceRow.currency || invoiceRow.finalCurrency,
      exchange_rate: invoiceRow.exchange_rate,
      country_id: form.countryId ?? null,
      country_branch_id: invoiceRow.countryBranchId ?? form.countryBranchId ?? null,
      city_branch_id: invoiceRow.cityBranchId ?? form.cityBranchId ?? null,
      country_name: invoiceRow.countryName,
      branch_name: invoiceRow.branchName,
      customer_name: invoiceRow.customerName,
      form_data: invoiceRow.form_data,
    };
  }, [invoiceRow]);

  const selectedInvoiceScope = useMemo(() => {
    if (!invoiceRow) return {};
    const form = invoiceRow.form_data?.form || {};
    return {
      countryId: form.countryId || null,
      countryBranchId: invoiceRow.country_branch_id || invoiceRow.countryBranchId || form.countryBranchId || null,
      cityBranchId: invoiceRow.city_branch_id || invoiceRow.cityBranchId || form.cityBranchId || null,
      countryName: invoiceRow.countryName || null,
      branchName: invoiceRow.branchName || null,
    };
  }, [invoiceRow]);

  // The order being edited is named by its booking number, not its internal id.
  const editingRow = idParam ? reports.find((r: any) => r.id === idParam || r.sales_order_no === idParam) : null;
  const editingBillNo = editingRow ? editingRow.salesBookingOrderNumber || editingRow.sales_order_no || "" : "";

  // ── FORM / ENTRY METHOD GATE MODE ──
  if (isFormMode) {
    return (
      <div dir={isRtl ? "rtl" : "ltr"} data-page-chrome="true" className="w-full max-w-[1920px] mx-auto px-2 sm:px-4 py-3 space-y-3">
        {/* Same as Purchase Booking: the booking draws ONE top bar (title, Draft badge, actions, steps) — no extra Back strip */}
        <div className={cn("hidden flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900", "hidden")}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={exitFormMode}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-black text-slate-800 shadow-sm transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              ← {tr("Back to Register")}
            </button>
            <span className="h-4 w-px bg-slate-300 dark:bg-slate-700" />
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <Sparkles className={cn("h-4 w-4", isLocalSalesPage ? "text-amber-600" : "text-blue-600")} />
              {idParam
                ? `${tr("Sales Booking")} (${editingBillNo || idParam})`
                : isLocalSalesPage
                ? tr("Local Sales")
                : tr("New Sales Booking")}
            </div>
          </div>
        </div>

        {useLocalSalesPage && localSalesForm && !lotParam ? (
          <div data-testid="local-sales-new-form" key={idParam || "new"}>
            {idParam && isValidElement(localSalesForm) ? cloneElement(localSalesForm as React.ReactElement<any>, { orderId: idParam }) : localSalesForm}
          </div>
        ) : (
          <EntryMethodSelector
            // Re-mount when an existing order / lot is opened from the register, so editing never shows the
            // "Select Entry Method" gate (the gate reads skipGate only on mount).
            key={idParam ? `order-${idParam}` : lotParam ? `lot-${lotParam}` : fromScanDraft ? "scan-draft" : "new"}
            targetModule="sales_orders"
            domain="business"
            lang={lang}
            skipGate={Boolean(idParam) || Boolean(lotParam) || fromScanDraft}
            onCancel={exitFormMode}
          >
            <SalesOrderWizard session={session} useSalesBookingTransferReport={!isLocalSalesPage} />
          </EntryMethodSelector>
        )}
      </div>
    );
  }

  // ── REGISTER TABLE VIEW (DEFAULT) ──

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      data-page-chrome="true"
      className="w-full max-w-[1920px] mx-auto space-y-3 p-2 sm:p-3 text-slate-900 dark:text-slate-100"
    >
      {/* 1. Top bar (owner design 18-Dec-2026): title, view level, search, one Filter button, actions */}
      <RegisterHero
        lang={lang}
        view={viewLevel}
        title={isLocalSalesPage ? tr("Local Sales") : tr("Sales Booking")}
        scopeLabel={scopeLabel}
        crumbs={[tr("Dashboard"), tr("Purchase & Trade"), isLocalSalesPage ? tr("Local Sales") : tr("Sales Booking")]}
        icon={isLocalSalesPage ? <Store className="h-5 w-5" aria-hidden="true" /> : <ShoppingBag className="h-5 w-5" aria-hidden="true" />}
        search={searchQuery}
        onSearch={setSearchQuery}
        filterCount={activeFilterCount}
        onFilter={() => setFilterPopOpen((v) => !v)}
        onBack={() => router.back()}
        testId="sales-reg-hero"
      >
          {/* Reports Dropdown */}
          <div className="relative" ref={reportsRef}>
            <button
              type="button"
              onClick={() => setReportsOpen((v) => !v)}
              className={regGhostBtn}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{tr("Reports")}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>
            {reportsOpen && (
              <div className="absolute end-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    setReportsOpen(false);
                    router.push("/dashboard/sales/sales-booking-journal-report" as any);
                  }}
                  className="w-full text-start rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr("Sales Booking Journal")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportsOpen(false);
                    router.push("/dashboard/sales/sales-confirm" as any);
                  }}
                  className="w-full text-start rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr("Confirmed Sales Orders")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportsOpen(false);
                    router.push("/dashboard/sales/sales-payments" as any);
                  }}
                  className="w-full text-start rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr("Payment Report")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportsOpen(false);
                    router.push("/dashboard/sales/finalized-sales-orders" as any);
                  }}
                  className="w-full text-start rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr("Finalized Sales Orders")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportsOpen(false);
                    handleExportCsv();
                  }}
                  disabled={!reportCoverage || loading}
                  title={!reportCoverage ? tr("Register limit reached; displayed results and totals are incomplete.") : undefined}
                  className="w-full text-start rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {tr("Export CSV")}
                </button>
              </div>
            )}
          </div>

          {isLocalSalesPage && canVerifyLocalTransfer && (
            <a href="/dashboard/sales/sales-order?transfer=1&source=local"
              className={regGhostBtn}>
              <ArrowRightLeft className="h-3.5 w-3.5" />{tr("Local Sales Transfer Payment")}
            </a>
          )}

          {/* Refresh */}
          <button
            type="button"
            onClick={() => void loadReports()}
            className={cn(regGhostBtn, "w-9 justify-center px-0")}
            title={tr("Refresh")}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>

          {/* Export: Print · PDF · Excel · Download (all filtered records) */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              data-testid="register-export-btn"
              onClick={() => setExportOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              disabled={loading}
              className={cn(regGhostBtn, "disabled:opacity-50")}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tr("Export")}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>
            {exportOpen && (
              <div role="menu" className="absolute end-0 top-full mt-1.5 z-40 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                {[
                  { id: "print", label: tr("Print (Full Page)"), icon: <Printer className="h-4 w-4 text-slate-500" />, run: printRegisterReport },
                  { id: "pdf", label: tr("Export PDF"), icon: <FileText className="h-4 w-4 text-red-500" />, run: printRegisterReport },
                  { id: "excel", label: tr("Export Excel"), icon: <FileSpreadsheet className="h-4 w-4 text-emerald-600" />, run: exportExcel },
                  { id: "csv", label: tr("Download CSV"), icon: <Download className="h-4 w-4 text-slate-500" />, run: downloadCsv },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    data-testid={`register-export-${item.id}`}
                    disabled={item.id === "excel" && exporting}
                    onClick={() => { setExportOpen(false); void item.run(); }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* + New Button (Triggers Entry Method Gateway) */}
          <button
            type="button"
            onClick={openNewEntry}
            data-testid="new-sales-booking-btn"
            className={regNewBtn}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isLocalSalesPage ? tr("New Local Sale") : tr("New Booking")}</span>
          </button>
      </RegisterHero>
      {/* Scanned documents waiting to be completed (owner 31-Dec-2026): Open & complete opens the booking form filled from the draft */}
      {!isLocalSalesPage && <ScannedDraftsStrip targetModule="sales_orders" lang={lang} onOpen={() => { setFromScanDraft(true); setIsFormMode(true); }} />}
          {!isLocalSalesPage && (
            <AdvancedRegisterSearch open={advancedOpen} onClose={() => setAdvancedOpen(false)} onApply={setAdvancedFilters}
              value={advancedFilters} fields={searchFields} lang={lang} />
          )}

      {/* Filter: country · branch · status (· advanced search on Sales Booking) — opened by the top bar's Filter button */}
      <SearchFiltersModal
        isOpen={filterPopOpen}
        onClose={() => setFilterPopOpen(false)}
        level={baseLevel === "super" ? "super" : baseLevel === "country" ? "country" : "branch"}
        country={filterCountry === "all" ? "" : filterCountry}
        onCountryChange={(v) => { setFilterCountry(v || "all"); setFilterBranch("all"); }}
        countryOptions={availableCountries.map((c) => ({ label: c, value: c }))}
        branch={filterBranch === "all" ? "" : filterBranch}
        onBranchChange={(v) => setFilterBranch(v || "all")}
        branchOptions={availableBranches.map((b) => ({ label: b, value: b }))}
        status={filterStatus === "all" ? "" : filterStatus}
        onStatusChange={(v) => setFilterStatus(v || "all")}
        statuses={[
          { value: "", label: tr("All Status"), tone: "slate" },
          { value: "pending", label: tr("Awaiting Transfer"), tone: "rose" },
          { value: "transferred", label: tr("Transferred"), tone: "emerald" },
        ]}
        dateRange={{ from: filterDateFrom, to: filterDateTo }}
        onDateRangeChange={(a, b) => { setFilterDateFrom(a); setFilterDateTo(b); }}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onReset={() => { setFilterCountry("all"); setFilterBranch("all"); setFilterStatus("all"); setFilterDateFrom(""); setFilterDateTo(""); setAdvancedFilters({}); }}
        saveKey={isLocalSalesPage ? "erp_filter_preset:local-sales-register" : "erp_filter_preset:sales-booking-register"}
        preset={{ filterCountry, filterBranch, filterStatus, filterDateFrom, filterDateTo }}
      >
        {!isLocalSalesPage && (
          <SearchFilterField label={tr("Advanced Search & Filter")} wide>
            <button type="button" data-testid="sales-reg-filter" onClick={() => { setFilterPopOpen(false); setAdvancedOpen(true); }} aria-haspopup="dialog"
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
              <Search className="h-4 w-4" aria-hidden="true" />{tr("Advanced Search & Filter")}
              {Object.keys(advancedFilters).length > 0 && <span>({Object.keys(advancedFilters).length})</span>}
            </button>
          </SearchFilterField>
        )}
      </SearchFiltersModal>

      {/* 2. Summary · Booking status (bills) · Country / Branch / Payment-type wise */}
      <RegisterCards>
        <RegisterSummaryCard
          lang={lang}
          view={viewLevel}
          title={isLocalSalesPage ? regT("reg.ls_summary", "Local Sales Summary") : tr("SALES BOOKING SUMMARY")}
          amountLabel={tr("Total Sales")}
          lines={summaryLines.lines}
          missing={summaryLines.missing}
          testId="sales-reg-summary"
        />
        <RegisterStatusCard lang={lang} view={viewLevel} {...billStatus} testId="sales-reg-status" />
        <RegisterBreakdownCard
          lang={lang}
          view={viewLevel}
          title={breakdownTitle}
          rows={breakdownRows}
          labelOf={(k) => (viewLevel === "super" ? (/united arab emirates/i.test(k) ? "UAE" : k) : viewLevel === "branch" ? tr(k) : k)}
          onPick={viewLevel === "super" ? (k) => setFilterCountry(k) : viewLevel === "country" ? (k) => setFilterBranch(k) : undefined}
          onBack={drillBack?.run}
          backLabel={drillBack?.label}
          testId="sales-reg-breakdown"
        />
      </RegisterCards>

      {!reportCoverage && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">{tr("Register limit reached; displayed results and totals are incomplete.")}</p>}
      {/* 3. Main Register Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* List title in the coloured bar right above the table */}
        <RegisterListBar lang={lang} view={viewLevel} title={`${isLocalSalesPage ? tr("Local Sales") : tr("Sales Booking")} ${t(normalizeSupportedLanguage(lang), "reg.list", "List")}`} suffix={scopeLabel} count={sortedRows.length} testId="sales-reg-list-bar">
          {(["all", "pending", "transferred"] as const).map((k) => (
            <RegisterChip key={k} on={filterStatus === k} onClick={() => setFilterStatus(k)} testId={`sales-chip-${k}`}>
              {tr(k === "all" ? "All" : k === "pending" ? "Awaiting Transfer" : "Transferred")}
            </RegisterChip>
          ))}
            <label className="flex items-center gap-1.5 text-[11px] font-bold">
              <span className="opacity-80">{tr("Rows per page")}:</span>
              <select data-testid="sales-register-page-size-top" value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="h-6 rounded-md border border-white/30 bg-white/15 px-1.5 text-[11px] font-bold text-white [&>option]:text-slate-900">
                {[20, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            {isLocalSalesPage ? <ColumnsButton prefs={localCols} testId="local-sales-columns" /> : <ColumnsButton prefs={salesCols} testId="sales-columns" />}
        </RegisterListBar>

        {error && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className={cn("text-xs", isLocalSalesPage ? "w-full min-w-[1320px] table-fixed" : "w-full")} data-sales-global-table={isLocalSalesPage ? undefined : ""}>
            {isLocalSalesPage && (
              // Fixed lanes so every column lines up row after row (accounts, goods, amounts, status).
              <colgroup>
                {LOCAL_SALES_COL_WIDTHS.map((w, i) => lcOn(i) && <col key={i} style={{ width: w }} />)}
              </colgroup>
            )}
            <thead className="bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-700 border-b border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
              {isLocalSalesPage ? (
              <tr>
                {lcOn(0) && <th className="px-2.5 py-2.5 text-center w-10">#</th>}
                {lcOn(1) && <th className="px-3 py-2.5 text-start">{tr("BILL NO. / DATE")}</th>}
                {lcOn(2) && <th className="px-3 py-2.5 text-start">{tr("LOCATION")}</th>}
                {lcOn(3) && <th className="px-3 py-2.5 text-start">{tr("ACCOUNTS")}</th>}
                {lcOn(4) && <th className="px-3 py-2.5 text-start">{tr("GOODS NAME (BRAND / SIZE)")}</th>}
                {lcOn(5) && <th className="px-2.5 py-2.5 text-center">{tr("QTY (UNIT)")}</th>}
                {lcOn(6) && <th className="px-3 py-2.5 text-end">{tr("WEIGHT (KG)")}</th>}
                {lcOn(7) && <th className="px-3 py-2.5 text-end">{tr("SALES AMOUNT")}</th>}
                {lcOn(8) && <th className="px-3 py-2.5 text-center">{tr("PAYMENT / STATUS")}</th>}
                {lcOn(9) && <th className="px-2.5 py-2.5 text-center">{tr("ACTIONS")}</th>}
              </tr>
              ) : (
                <tr>
                  {SALES_GLOBAL_COLUMNS.map((label, index) => colOn(index) && (
                    <th key={label} scope="col" className={cn("min-w-14 px-2 py-2 text-start leading-tight", index === 13 && "bg-sky-100 text-sky-950", index === 14 && "bg-emerald-100 text-emerald-950", index === 15 && "bg-violet-100 text-violet-950")}>{tr(label)}</th>
                  ))}
                </tr>
              )}

            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={isLocalSalesPage ? localCols.shownCount : salesCols.shownCount} className="px-4 py-12 text-center text-slate-400 font-semibold">
                    {tr("Loading sales register...")}
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={isLocalSalesPage ? localCols.shownCount : salesCols.shownCount} className="px-4 py-12 text-center">
                    <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                      {isLocalSalesPage ? tr("No local sales bills found yet.") : tr("No sales booking bills found yet.")}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {tr("Click the + New button above to create a new bill (Manual, Scan, Draft, or Voice).")}
                    </p>
                    <button
                      type="button"
                      onClick={openNewEntry}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white px-4 py-2 text-xs font-black shadow-sm transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {isLocalSalesPage ? tr("New Local Sale") : tr("New Booking")}
                    </button>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r, idx) => {
                  const rowNum = (currentPage - 1) * pageSize + idx + 1;
                  const rowKey = String(r.id || rowNum);
                  const transferred = isRowTransferred(r);
                  // A bill that is not transferred yet is shown in red.
                  const rowColorCls = transferred
                    ? "text-slate-900 dark:text-slate-100"
                    : "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 shadow-[inset_4px_0_0_0_#e11d48]";
                  const salesAmt = Number(r.totalSalesAmount || r.salesAmount || 0);
                  const finalAmt = Number(r.finalAmount || salesAmt);
                  const isLocal = isRowLocalSale(r);
                  const billNo = r.salesBookingOrderNumber || r.sales_order_no || "—";
                  const superSerialNo = r.superAdminSerialNo || `GBL-${billNo}`;
                  const countrySerialNo = r.countrySerialNo || `CTY-${billNo}`;
                  const branchSerialNo = r.branchSerialNo || `${r.branchCode && r.branchCode !== "-" ? r.branchCode : "BR"}-${billNo}`;
                  const goods0 = r.form_data?.goodsEntries?.[0] || r.form_data?.form || {};
                  const brand = goods0.brand || "";
                  const size = goods0.size || "";

                  if (!isLocalSalesPage) {
                    const form = r.form_data?.form || {};
                    const goods = Array.isArray(r.form_data?.goodsEntries) ? r.form_data.goodsEntries : [];
                    const lots = [...new Set(goods.map((item: any) => item.stockLotNo || item.lotNo).filter(Boolean))];
                    const payment = String(form.paymentType || r.paymentType || "");
                    const advance = /advance/i.test(payment);
                    const paymentLabel = advance && Number(form.advancePercent) > 0
                      ? `${tr("Advance")} (${Number(form.advancePercent)}%)` : tr(advance ? "Advance" : payment || "—");
                    const cell = "border-e border-slate-100 px-2 py-1.5 align-middle dark:border-slate-800";
                    const stacked = (top: React.ReactNode, bottom: React.ReactNode) => <>
                      <div className="font-bold">{top || "—"}</div><div className="text-[11px] text-slate-600 dark:text-slate-300">{bottom || "—"}</div>
                    </>;
                    return (
                      <tr key={rowKey} className={cn("text-[12px] leading-snug hover:bg-blue-50/50 dark:hover:bg-slate-800/50", rowColorCls)}>
                        {colOn(0) && <td className={cn(cell, "text-center")} data-label={tr(SALES_GLOBAL_COLUMNS[0])}>{rowNum}</td>}
                        {colOn(1) && <td className={cn(cell, "whitespace-nowrap font-mono")} data-label={tr(SALES_GLOBAL_COLUMNS[1])}>
                          {stacked(<span className="inline-flex items-center gap-1"><button type="button" className="text-blue-700 hover:underline dark:text-blue-400" onClick={() => openEditOrder(r.id)}>{billNo}</button>{Number(r.editCount) > 0 && <span data-testid="sbr-edit-count" title={t(lang, "sbr.edited_times", "Edited (times)")} className="rounded bg-violet-100 px-1 text-[9px] font-black text-violet-800 dark:bg-violet-950 dark:text-violet-200">✎ +{r.editCount}</span>}</span>, formatDashDate(r.salesDate || r.bookingDate || r.createdAt))}
                        </td>}
                        {colOn(2) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[2])}>{stacked(form.mainBranchName || r.countryName, r.branchName || form.branchName)}</td>}
                        {colOn(3) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[3])}>{form.transferAudit?.userName || r.postedByName || r.createdByName || form.createdByName || "—"}</td>}
                        {colOn(4) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[4])}>{stacked(form.customerAccountNo, r.customerName || form.customerAccountName)}</td>}
                        {colOn(5) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[5])}>{stacked(form.salesAccountNo || r.salesAccountNumber, r.salesAccountName || form.salesAccountName)}</td>}
                        {colOn(6) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[6])}>{stacked(r.productName || goods0.goodsName, [brand, size, goods0.hsCode].filter(Boolean).join(" · "))}</td>}
                        {colOn(7) && <td className={cn(cell, "font-mono")} data-label={tr(SALES_GLOBAL_COLUMNS[7])}>{lots.join(", ") || goods0.stockLotNo || goods0.lotNo || "—"}</td>}
                        {colOn(8) && <td className={cn(cell, "whitespace-nowrap text-end tabular-nums")} data-label={tr(SALES_GLOBAL_COLUMNS[8])}><b>{Number(r.quantity || 0).toLocaleString(lang)}</b> {r.unit}</td>}
                        {colOn(9) && <td className={cn(cell, "whitespace-nowrap text-end tabular-nums")} data-label={tr(SALES_GLOBAL_COLUMNS[9])}>G {fmt(Number(r.totalGrossWeight ?? r.totalWeight ?? 0))} <span className="text-slate-300">·</span> N {fmt(Number(r.totalNetWeight ?? r.totalWeight ?? 0))}</td>}
                        {colOn(10) && <td className={cn(cell, "whitespace-nowrap font-mono")} data-label={tr(SALES_GLOBAL_COLUMNS[10])}><bdi>{form.exchangeRate || r.exchange_rate ? `${form.operator === "/" ? "÷ " : ""}${form.exchangeRate || r.exchange_rate}` : "—"}</bdi></td>}
                        {colOn(11) && <td className={cn(cell, "whitespace-nowrap text-end tabular-nums")} data-label={tr(SALES_GLOBAL_COLUMNS[11])}>{stacked(`${r.currency || form.salesCurrency || "—"} ${fmt(salesAmt)}`, `${r.finalCurrency || form.secondaryCurrency || r.currency || "—"} ${fmt(r.finalAmount == null ? finalAmt : Number(r.finalAmount))}`)}</td>}
                        {colOn(12) && <td className={cell} data-label={tr(SALES_GLOBAL_COLUMNS[12])}><span className={cn("inline-block rounded-md px-1.5 py-1 text-center font-bold", advance ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900")}>{paymentLabel}</span></td>}
                        {colOn(13) && <td className={cn(cell, "bg-sky-50 dark:bg-sky-950/40")} data-label={tr(SALES_GLOBAL_COLUMNS[13])}>{stacked(form.loadingCountry, form.loadingPort)}</td>}
                        {colOn(14) && <td className={cn(cell, "bg-emerald-50 dark:bg-emerald-950/40")} data-label={tr(SALES_GLOBAL_COLUMNS[14])}>{stacked(form.receivedCountry || form.receivingCountry, form.receivedPort || form.receivingPort)}</td>}
                        {colOn(15) && <td className={cn(cell, "whitespace-nowrap bg-violet-50 dark:bg-violet-950/40")} data-label={tr(SALES_GLOBAL_COLUMNS[15])}>{stacked(formatDashDate(form.loadingDate), formatDashDate(form.receivedDate || form.receivingDate))}</td>}
                        {colOn(16) && <td className={cn(cell, "text-center")} data-label={tr(SALES_GLOBAL_COLUMNS[16])}>
                          <ViewportActionMenu
                            ariaLabel={`${tr("Actions")} ${billNo}`}
                            align={isRtl ? "left" : "right"}
                            buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-full border hover:bg-slate-100 dark:hover:bg-slate-700"
                            menuClassName="w-40 text-xs"
                            trigger={<MoreVertical className="h-4 w-4" />}
                          >
                            {(close) => (
                              <>
                                <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-400 dark:hover:bg-slate-800"
                                  disabled={!canPostReviewedTransfer || Boolean(form.transferAudit) || r.form_data?.workflow?.transferStatus === "transferred" || !r.id}
                                  onClick={() => { close(); openReview(r.id, true); }}>
                                  <ArrowRightLeft className="h-4 w-4" />{tr("Transfer / Post")}
                                </button>
                                <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start font-bold hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                                  disabled={!r.id} onClick={() => { close(); openReview(r.id, !transferred && canPostReviewedTransfer, false, true); }}>
                                  <Eye className="h-4 w-4" />{tr("View")}
                                </button>
                                <button type="button" data-testid={`sales-row-print-view-${r.id}`} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start font-bold hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                                  disabled={!r.id} onClick={() => { close(); setInvoiceRow(r); }}>
                                  <FileText className="h-4 w-4" />{t(lang as any, "jbc.print_view" as any, "Print view")}
                                </button>
                                {/* Edit opens the booking wizard on this order. A transferred (posted) booking can be corrected by an admin only. */}
                                <button type="button" data-testid={`sales-row-edit-${r.id}`}
                                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-400 dark:hover:bg-slate-800"
                                  disabled={!r.id || ((Boolean(form.transferAudit) || r.form_data?.workflow?.transferStatus === "transferred") && !canEditPosted)}
                                  title={(form.transferAudit || r.form_data?.workflow?.transferStatus === "transferred") ? (canEditPosted ? t(lang as any, "ls.posted_edit_hint" as any, "Posted bill: a changed amount is posted to the ledger as a correction.") : t(lang as any, "sreg.edit_locked" as any, "Transferred bookings are locked")) : undefined}
                                  onClick={() => { close(); openEditOrder(r.id); }}>
                                  <Pencil className="h-4 w-4" />{t(lang as any, "sreg.edit" as any, "Edit")}
                                </button>
                                {/* Edit straight into one step of the 5-step booking */}
                                {(canEditPosted || !(form.transferAudit || r.form_data?.workflow?.transferStatus === "transferred")) && (
                                  <div className="grid grid-cols-5 gap-1 px-2 pb-1" data-testid={`sales-row-edit-steps-${r.id}`}>
                                    {([[1, "sbk.step_booking", "Booking"], [2, "sbk.step_goods", "Goods"], [3, "sbk.step_shipping", "Shipping & Payment"], [4, "sbk.step_reports", "Reports"], [5, "sbk.step_verify", "Verify"]] as const).map(([n, key, fb]) => (
                                      <button key={n} type="button" data-testid={`sales-row-edit-step-${n}`} title={t(lang as any, key as any, fb)}
                                        className="rounded border border-amber-200 bg-amber-50 py-1 text-[11px] font-black text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                                        onClick={() => { close(); openEditOrder(r.id, n); }}>{n}</button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </ViewportActionMenu>
                        </td>}
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={rowKey}
                      className={cn(
                        "hover:bg-blue-50/40 dark:hover:bg-slate-800/60 transition-colors",
                        rowColorCls
                      )}
                    >
                      {/* 1. # */}
                      {lcOn(0) && <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-100 dark:border-slate-800">
                        {rowNum}
                      </td>}

                      {/* 2. Bill No. (with 4-Serial Popover) & Bold Date */}
                      {lcOn(1) && <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="relative group inline-block">
                          <button
                            type="button"
                            onClick={() => openEditOrder(r.id)}
                            className="font-mono text-xs font-black text-blue-700 hover:underline dark:text-blue-400 cursor-pointer inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
                          >
                            <span>{billNo}</span>
                            {isLocal && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[9px] font-black text-amber-800">
                                LOCAL
                              </span>
                            )}
                            {Number(r.editCount) > 0 && (
                              <span data-testid="sbr-edit-count" title={t(lang, "sbr.edited_times", "Edited (times)")} className="rounded bg-violet-100 px-1.5 text-[9px] font-black text-violet-800 dark:bg-violet-950 dark:text-violet-200">✎ +{r.editCount}</span>
                            )}
                          </button>

                          {/* 4-Serial Speech Bubble Popover */}
                          <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-150 absolute start-0 bottom-full mb-1.5 z-50 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start">
                            <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400 border-b border-slate-100 dark:border-slate-800 pb-1">
                              {tr("Serial Information")}
                            </div>
                            <div className="space-y-1 text-[11px]">
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500">{tr("Super Admin")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{superSerialNo}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500">{tr("Country")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{countrySerialNo}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500">{tr("Branch")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{branchSerialNo}</span>
                              </div>
                              <div className="flex justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
                                <span className="text-slate-500 font-semibold">{tr("Entry/Bill")}:</span>
                                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{billNo}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-mono mt-0.5">
                          {formatDashDate(r.salesDate || r.bookingDate || r.createdAt)}
                        </div>
                      </td>}

                      {/* 3. Location: Country, Branch, City stacked */}
                      {lcOn(2) && <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1 leading-tight">
                          <span>{getCountryFlag(r.countryName)}</span>
                          <span>{shortenCountry(r.countryName)}</span>
                        </div>
                        <div className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 leading-tight mt-0.5">
                          {r.branchName || "—"}
                        </div>
                        {r.cityName && r.cityName !== "-" && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                            {r.cityName}
                          </div>
                        )}
                      </td>}

                      {/* 4. Accounts: Customer (DR) + Sales Account (CR) with message-style popup */}
                      {lcOn(3) && <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap relative group" data-sales-account-popup="true">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveAccountPopupId((curr) => (curr === rowKey ? null : rowKey));
                          }}
                          className="text-start w-full cursor-pointer focus:outline-none"
                        >
                          <div className="font-bold text-slate-900 dark:text-slate-100 leading-tight whitespace-normal break-words" title={r.customerName}>
                            {r.customerName || "—"}
                          </div>
                          <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 leading-tight whitespace-normal break-words" title={r.salesAccountName}>
                            {r.salesAccountName && r.salesAccountName !== "-" ? r.salesAccountName : "—"}
                          </div>
                        </button>

                        <div
                          className={cn(
                            "absolute start-1/2 -translate-x-1/2 bottom-full mb-2 z-40 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start text-xs transition-all duration-150 pointer-events-none",
                            activeAccountPopupId === rowKey
                              ? "opacity-100 pointer-events-auto block"
                              : "opacity-0 group-hover:opacity-100 group-hover:pointer-events-auto hidden sm:block"
                          )}
                        >
                          <div className="space-y-1 pb-2 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                👥 {tr("Customer")} (DR)
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {r.form_data?.form?.customerAccountNo || "—"}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100">{r.customerName || "—"}</div>
                          </div>
                          <div className="space-y-1 pt-2">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                🏢 {tr("Sales Account")} (CR)
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {r.salesAccountNumber && r.salesAccountNumber !== "-" ? r.salesAccountNumber : "—"}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {r.salesAccountName && r.salesAccountName !== "-" ? r.salesAccountName : "—"}
                            </div>
                          </div>
                        </div>
                      </td>}

                      {/* 5. Goods Name (Brand / Size stacked underneath) */}
                      {lcOn(4) && <td className="px-3 py-2 border-r border-slate-100 dark:border-slate-800 whitespace-normal">
                        <div className="font-bold text-slate-900 dark:text-slate-100 break-words" title={r.productName || r.goodsDescription}>
                          {r.productName || "—"}
                        </div>
                        {(brand || size) ? (
                          <div className="text-[11px] text-slate-500 break-words">
                            {brand ? `Brand: ${brand}` : ""}{brand && size ? " | " : ""}{size ? `Size: ${size}` : ""}
                          </div>
                        ) : r.goodsDescription && r.goodsDescription !== r.productName ? (
                          <div className="text-[11px] text-slate-500 break-words" title={r.goodsDescription}>
                            {r.goodsDescription}
                          </div>
                        ) : null}
                      </td>}

                      {/* 6. Qty stacked on top, Unit underneath */}
                      {lcOn(5) && <td className="px-2.5 py-2 text-center border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs">
                          {Number(r.quantity || 0).toLocaleString()}
                        </div>
                        <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                          {r.unit || "—"}
                        </div>
                      </td>}

                      {/* 7. Gross Wt on top, Net Wt underneath */}
                      {lcOn(6) && <td className="px-3 py-2 text-end font-mono border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {fmt(Number(r.totalGrossWeight || r.totalWeight || 0))}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {fmt(Number(r.totalNetWeight || r.totalWeight || 0))}
                        </div>
                      </td>}

                      {/* 8. Sales Amount (Sales Currency + Final Currency) */}
                      {lcOn(7) && <td className="px-3 py-2 text-end font-mono border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="font-black text-slate-900 dark:text-slate-100">
                          <span className="text-[10px] opacity-70 me-1">{r.currency || "AED"}</span>
                          {fmt(salesAmt)}
                        </div>
                        {r.finalCurrency && r.finalCurrency !== r.currency && (
                          <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400">
                            <span className="text-[9px] opacity-70 me-1">{r.finalCurrency}</span>
                            {fmt(finalAmt)}
                          </div>
                        )}
                      </td>}

                      {/* 9. Consolidated Payment & Transfer Status */}
                      {lcOn(8) && <td className="px-3 py-2 text-center border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 capitalize">
                          {/^(completed|paid|fully_paid)$/i.test(String(r.paymentStatus)) ? t(lang as never, "paytrack.status_fully_paid", "Fully Paid") : /partial/i.test(String(r.paymentStatus)) ? t(lang as never, "paytrack.status_partially_paid", "Partially Paid") : t(lang as never, "lpr.st_unpaid", "Not paid yet")}
                        </div>
                        <div className="mt-1">
                          {transferred ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white dark:bg-emerald-700">
                              <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
                              {tr("TRANSFERRED")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-700">
                              <Clock className="h-2.5 w-2.5" />
                              {tr("AWAITING TRANSFER")}
                            </span>
                          )}
                        </div>
                      </td>}

                      {/* 10. Actions (Three-dot menu with View Invoice, Edit Order) */}
                      {lcOn(9) && <td className="px-2.5 py-2 text-center whitespace-nowrap" data-sales-row-menu="true">
                        <div className="relative inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => (r.id && canVerifyLocalTransfer ? openReview(r.id, !transferred && canPostReviewedTransfer, true, true) : setInvoiceRow(r))}
                            title={tr(r.id && canVerifyLocalTransfer ? "View" : "View Invoice")}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {/* The menu opens in a layer above the page, so the table's scroll box never clips it. */}
                          <ViewportActionMenu
                            ariaLabel={`${tr("Actions")} ${billNo}`}
                            align={isRtl ? "left" : "right"}
                            buttonClassName="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                            menuClassName="w-52 text-xs"
                            trigger={<MoreVertical className="h-3.5 w-3.5" />}
                          >
                            {(close) => (
                              <>
                              {r.id && canVerifyLocalTransfer && (transferred || canPostReviewedTransfer) && (
                                <button type="button"
                                  onClick={() => { close(); openReview(r.id, !transferred && canPostReviewedTransfer, true); }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800">
                                  <ArrowRightLeft className="h-3.5 w-3.5" />{tr(transferred ? "Local Sales Transfer Verification Report" : "Transfer")}
                                </button>
                              )}
                              {r.id && canVerifyLocalTransfer && (
                                <button type="button" data-testid={`sales-row-view-${r.id}`}
                                  onClick={() => { close(); openReview(r.id, !transferred && canPostReviewedTransfer, true, true); }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                                  <Eye className="h-3.5 w-3.5" />{tr("View")}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => { close(); setInvoiceRow(r); }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5 text-blue-600" />
                                <span>{tr("View Invoice")}</span>
                              </button>
                              <button type="button" onClick={() => { close(); setInvoiceRow(r); }} className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-pointer">
                                <FileText className="h-3.5 w-3.5 text-emerald-600" />
                                <span>{t(lang as any, "jbc.print_view" as any, "Print view")}</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`sales-row-edit-${r.id}`}
                                disabled={!r.id || (transferred && !canEditPosted)}
                                title={transferred ? (canEditPosted ? t(lang as any, "ls.posted_edit_hint" as any, "Posted bill: a changed amount is posted to the ledger as a correction.") : t(lang as any, "sreg.edit_locked" as any, "Transferred bookings are locked")) : undefined}
                                onClick={() => { close(); openEditOrder(r.id); }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-amber-50 disabled:opacity-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5 text-amber-500" />
                                <span>{tr("Open / Edit")}</span>
                              </button>
                              </>
                            )}
                          </ViewportActionMenu>
                        </div>
                      </td>}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Pagination Footer (20 / 25 / 50 / 100 per page — no yellow total bar) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div>
            {tr("Showing")}{" "}
            <strong className="text-slate-700 dark:text-slate-200">
              {sortedRows.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–
              {Math.min(sortedRows.length, currentPage * pageSize)}
            </strong>{" "}
            {tr("of")} <strong className="text-slate-700 dark:text-slate-200">{sortedRows.length}</strong>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span>{tr("Rows per page")}:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value={20}>20</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 dark:border-slate-700 dark:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{tr("Previous")}</span>
              </button>
              <span className="h-7 min-w-7 px-2 rounded-lg bg-blue-600 text-white font-bold inline-flex items-center justify-center text-xs">
                {currentPage}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 dark:border-slate-700 dark:bg-slate-800 cursor-pointer"
              >
                <span>{tr("Next")}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Full A4 Sales Invoice View Modal */}
      {review && !review.doc && <SalesBookingTransferReport
        open onClose={() => { setReview(null); leaveList(); }} lang={lang} order={reviewOrder ?? undefined}
        form={reviewOrder?.form_data?.form} goods={Array.isArray(reviewOrder?.form_data?.goodsEntries) ? reviewOrder.form_data.goodsEntries : []}
        confirmation={reviewConfirmation} busy={reviewBusy} error={reviewError} localSale={review.local} viewing={review.viewing}
        onPost={reviewOrder && review.allowPost && !reviewConfirmation && ((reviewOrder.sales_status && !["draft", "cancelled", "canceled", "void"].includes(String(reviewOrder.sales_status).toLowerCase()))
          || (review.local && isDraftSale(reviewOrder) && localTransferReadiness(reviewOrder).ready)) ? postReviewedOrder : undefined}
        postBlockedReason={reviewOrder && review.allowPost && !reviewConfirmation
          && (!reviewOrder.sales_status || String(reviewOrder.sales_status).toLowerCase() === "draft")
          && !(review.local && localTransferReadiness(reviewOrder).ready)
          ? t(lang as any, "sreg.transfer_needs_complete" as any, "This booking is still a draft. Open it, finish the last step (Confirm) and save — then Transfer is enabled.")
          : ""}
        canEdit={canEditPosted}
        onEdit={reviewOrder?.id ? () => { const id = reviewOrder.id; setReview(null); openEditOrder(id); } : undefined}
        onDocument={!review.local && reviewOrder ? () => {
          setReview({ ...review, allowPost: false, doc: true });
        } : undefined}
      />}
      {review?.doc && <SalesBookingDocumentView
        open onClose={() => { setReview(null); leaveList(); }} lang={lang} order={reviewOrder ?? undefined} busy={reviewBusy} error={reviewError}
        onInvoice={reviewOrder ? () => { setInvoiceRow(reviewOrder); setReview(null); } : undefined}
      />}
      {invoiceRow && (
        <InvoiceDocumentView
          isOpen={Boolean(invoiceRow)}
          onClose={() => { setInvoiceRow(null); }}
          title={`${tr("Sales Booking Invoice")} — ${invoiceRow.salesBookingOrderNumber || invoiceRow.sales_order_no || ""}`}
          source="sales_order"
          record={selectedInvoiceRecord}
          scope={selectedInvoiceScope}
          companyId={invoiceRow.form_data?.form?.salesCompanyId || null}
        />
      )}
    </div>
  );
}
