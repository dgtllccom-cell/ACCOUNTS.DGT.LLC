"use client";

import { FixedRows } from "@/components/design/fixed-rows";
import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { ViewModeToggle } from "@/components/layout/view-mode-toggle";
import { loadingRouteOf, dmy } from "@/lib/purchases/loading-route";
import { buildLoadingDashboardRow } from "@/lib/purchases/loading-dashboard-model";
import { billDetailMoney, groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import { LoadingDocumentsDialog, type LoadingDocRequest } from "@/components/invoices/loading-documents";
import { LoadingRecordDetailsModal } from "./loading-record-details-modal";
import {
  LsAccounts, LsBranch, LsCard, LsCards, LsChip, LsHead, LsKpis, LsLoadingNos, LsMoney3, LsMoney3Head, LsPanel, LsPlace, LsQty, LsRows, LsStatus, LsSub, LsTableTitle, LsTopBar, LsUser, LsWeight,
  fmtN, lsBtn, lsG1, lsGroupTh, lsIconBtn, lsStickyEdge, lsStickyTd, lsStickyTh, lsTableSticky, lsTd, pctOf, useLsSticky, type LsLevel,
} from "./loading-statement-chrome";
import { SearchFiltersButton, SearchFiltersModal, SearchFilterField, sfControl } from "@/components/filters/search-filters-modal";
import { printScreen } from "@/lib/reports/print-dom-fragment";
import { CurrencyName } from "@/components/i18n/currency-name";
import React, { useMemo, useRef, useState } from "react";
import { printLoadingRecord } from "@/lib/reports/print-loading-record";
import {
  Search,
  Filter,
  Printer,
  FileSpreadsheet,
  Download,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Ship,
  FileText,
  DollarSign,
  Package,
  Building2,
  Calendar,
  Layers,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowRight,
  Pencil,
  Eye,
  RotateCcw,
  Boxes,
  Truck,
  X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { cn } from "@/lib/utils";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { normalizeCanonicalCountryName } from "@/lib/purchase-ui/country-name";
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";

export interface PurchaseLoadingPaymentStatementProps {
  records: any[];
  poGroups: [string, any][];
  loadingSummaryRows: any[];
  isSuperAdmin: boolean;
  isCountryAdmin: boolean;
  isBranchUser: boolean;
  apiSession: any;
  apiScope: any;
  activeLang: string;
  loading: boolean;
  /** editEntry: open the bill's loading page with this loading's own Edit Entry form */
  onEditRecord?: (record: any, editEntry?: boolean) => void;
  onReceiveRecord?: (record: any) => void;
  onRefresh?: () => void;
  /** The page's role + country/branch dropdown, shown as the role chip in the top bar. */
  scopeSlot?: React.ReactNode;
  /** Messages / selected-booking card shown between the cards and the table. */
  notices?: React.ReactNode;
  onBack?: () => void;
  onClose?: () => void;
}

const fmt = (v: unknown, digits = 2) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const fmtQty = (v: unknown, digits = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const notRecorded = (v: unknown) => {
  if (v === null || v === undefined) return "Not Recorded";
  const s = String(v).trim();
  return s === "" || s === "-" || s === "—" ? "Not Recorded" : s;
};

export function PurchaseLoadingPaymentStatement({
  records,
  poGroups,
  loadingSummaryRows,
  isSuperAdmin,
  isCountryAdmin,
  isBranchUser,
  apiSession,
  apiScope,
  activeLang,
  loading,
  onEditRecord,
  onReceiveRecord,
  onRefresh,
  scopeSlot,
  notices,
  onBack,
  onClose
}: PurchaseLoadingPaymentStatementProps) {
  const tt = (key: string, fb: string) => t((activeLang || "en") as any, key as any, fb);
  const label = (head: string) => translateHeader(activeLang, head);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(activeLang);
  const detailsBodyRef = useRef<HTMLDivElement>(null);

  // ── Search & Filter State ──
  const [searchTerm, setSearchTerm] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [viewModalRecord, setViewModalRecord] = useState<any | null>(null);

  // Draft filter state (changes only applied on "Apply Filters")
  const [draftCountry, setDraftCountry] = useState("all");
  const [draftBranch, setDraftBranch] = useState("all");
  const [draftSupplier, setDraftSupplier] = useState("all");
  const [draftCurrency, setDraftCurrency] = useState("all");
  const [draftLoadingStatus, setDraftLoadingStatus] = useState("all");
  const [draftPaymentStatus, setDraftPaymentStatus] = useState("all");
  const [draftDateFrom, setDraftDateFrom] = useState("");
  const [draftDateTo, setDraftDateTo] = useState("");

  // Applied filter state
  const [appliedFilters, setAppliedFilters] = useState({
    country: "all",
    branch: "all",
    supplier: "all",
    currency: "all",
    loadingStatus: "all",
    paymentStatus: "all",
    dateFrom: "",
    dateTo: ""
  });

  const handleApplyFilters = () => {
    setAppliedFilters({
      country: draftCountry,
      branch: draftBranch,
      supplier: draftSupplier,
      currency: draftCurrency,
      loadingStatus: draftLoadingStatus,
      paymentStatus: draftPaymentStatus,
      dateFrom: draftDateFrom,
      dateTo: draftDateTo
    });
  };

  const handleResetFilters = () => {
    setDraftCountry("all");
    setDraftBranch("all");
    setDraftSupplier("all");
    setDraftCurrency("all");
    setDraftLoadingStatus("all");
    setDraftPaymentStatus("all");
    setDraftDateFrom("");
    setDraftDateTo("");
    setAppliedFilters({
      country: "all",
      branch: "all",
      supplier: "all",
      currency: "all",
      loadingStatus: "all",
      paymentStatus: "all",
      dateFrom: "",
      dateTo: ""
    });
  };

  const toggleRow = (poNo: string) => {
    setExpandedRows(prev => ({ ...prev, [poNo]: !prev[poNo] }));
  };

  const collapseAll = () => setExpandedRows({});
  const expandAll = () => {
    const all: Record<string, boolean> = {};
    poGroups.forEach(([poNo]) => { all[poNo] = true; });
    setExpandedRows(all);
  };

  // ── Flattened statement rows computed from poGroups ──
  const statementRows = useMemo(() => {
    return poGroups.map(([poNo, group], idx) => {
      const poRow = group.poRow || {};
      const form = group.form || poRow.form_data?.form || {};
      const poData = poRow.form_data || {};
      const goods = Array.isArray(poData.goodsEntries) ? poData.goodsEntries : [];
      const firstGood = goods[0] || {};
      // The empty record saved when a bill reaches Loading (no container, nothing loaded) is not a loading
      const savedRecords = group.realRecords || [];
      const realRecords = savedRecords.filter((rec: any) => Number(rec.report_payload?.loadedQuantity || rec.loaded_quantity || 0) > 0 || Boolean(rec.container_number || rec.report_payload?.containerNumber));
      const primaryRecord = realRecords[0] || savedRecords[0] || group.records?.[0] || {};
      const payload = primaryRecord.report_payload || {};

      // Quantities & Weights
      const contractQty = Number(group.totalContractQty || form.quantity || 0);
      const loadedQty = Number(group.totalLoadedQty || 0);
      const remainingQty = Math.max(0, contractQty - loadedQty);

      const grossWeight = Number(group.totalContractGrossWeight || form.grossWeight || primaryRecord.gross_weight || (goods.reduce((sum: number, g: any) => sum + Number(g.grossWeight || g.gross_weight || g.grossWt || 0), 0)) || 0);
      const tareWeight = Number(primaryRecord.tare_weight || form.tareWeight || (goods.reduce((sum: number, g: any) => sum + Number(g.tareWeight || g.tare_weight || g.tareWt || 0), 0)) || 0);
      const netWeight = Math.max(0, Number(group.totalContractNetWeight || form.netWeight || primaryRecord.net_weight || (goods.reduce((sum: number, g: any) => sum + Number(g.netWeight || g.net_weight || g.netWt || 0), 0)) || (grossWeight - tareWeight)));

      // Loaded weights calculated from real loading records
      const loadedGrossWeightFromRecords = realRecords.reduce((sum: number, rec: any) => {
        const p = rec.report_payload || {};
        return sum + Number(rec.gross_weight || p.grossWeight || 0);
      }, 0);

      const loadedTareWeightFromRecords = realRecords.reduce((sum: number, rec: any) => {
        const p = rec.report_payload || {};
        return sum + Number(rec.tare_weight || p.tareWeight || 0);
      }, 0);

      const loadedNetWeightFromRecords = realRecords.reduce((sum: number, rec: any) => {
        const p = rec.report_payload || {};
        const g = Number(rec.gross_weight || p.grossWeight || 0);
        const t = Number(rec.tare_weight || p.tareWeight || 0);
        const n = Number(rec.net_weight || p.netWeight || (g > 0 ? Math.max(0, g - t) : 0));
        return sum + n;
      }, 0);

      // Effective loaded and balance weights (with proportional fallback if container weight entries were omitted)
      const loadedGrossWeight = loadedGrossWeightFromRecords > 0
        ? loadedGrossWeightFromRecords
        : (contractQty > 0 && grossWeight > 0 ? (grossWeight * loadedQty) / contractQty : 0);

      const loadedNetWeight = loadedNetWeightFromRecords > 0
        ? loadedNetWeightFromRecords
        : (contractQty > 0 && netWeight > 0 ? (netWeight * loadedQty) / contractQty : 0);

      const remainingGrossWeight = Math.max(0, grossWeight - loadedGrossWeight);
      const remainingNetWeight = Math.max(0, netWeight - loadedNetWeight);

      // Currency & Amounts
      const purchaseCurrency = String(form.currency || group.currency || poRow.currency_code || "USD").toUpperCase();
      const exRate = Number(form.exchangeRate || poRow.exchange_rate || payload.exchangeRatePKR || 1) || 1;
      const countryKey = String(primaryRecord.countries?.name || form.branchCountry || "").toLowerCase();
      const financeCurrency = String(
        form.branchCurrency ||
        primaryRecord.countries?.currency ||
        poRow.countries?.currency ||
        (countryKey.includes("emirate") || countryKey.includes("uae") ? "AED" : countryKey.includes("afghanistan") ? "AFN" : countryKey.includes("iran") ? "IRR" : "PKR")
      ).toUpperCase();

      // The bill's own money (purchase currency) and its converted total, with the bill's own × / ÷ rate. order_total and the
      // goods lines' finalAmount are already converted: showing them as USD and multiplying again made 2,760,000 USD read 10,143,000.
      const bill = billDetailMoney(poRow, { purchaseCurrencyFallback: purchaseCurrency, finalCurrencyFallback: financeCurrency });
      const purchaseTotal = bill.total ?? 0;
      const purchasePaid = Number(poRow.advance_paid || 0) + Number(poRow.remaining_paid || 0) + Number(poRow.credit_amount || 0);
      const purchaseRemaining = Math.max(0, purchaseTotal - purchasePaid);
      const toFinal = purchaseTotal > 0 && bill.final != null ? bill.final / purchaseTotal : bill.rate;
      const financeTotal = purchaseTotal * toFinal;
      const financePaid = purchasePaid * toFinal;
      const financeRemaining = Math.max(0, financeTotal - financePaid);

      // Loading Stage & Status
      const isFullyLoaded = contractQty > 0 && loadedQty >= contractQty;
      const isPartiallyLoaded = loadedQty > 0 && loadedQty < contractQty;
      const loadingStatus = isFullyLoaded ? "Fully Loaded" : isPartiallyLoaded ? "Partially Loaded" : "Pending Loading";

      const currentStage = primaryRecord.loading_status
        ? String(primaryRecord.loading_status).replace(/_/g, " ").toUpperCase()
        : loadedQty > 0 ? "IN TRANSIT" : "PENDING";

      const nextStep = isFullyLoaded
        ? (financeRemaining > 0.05 ? "Final Payment Settlement" : "Completed")
        : isPartiallyLoaded
          ? "Next Container Loading"
          : "Loading Gate Entry";

      // the day of the booking, as the booking itself shows it
      const billDate = String(form.purchaseDate || form.bookingDate || form.orderDate || poRow.order_date || poRow.created_at || "—").slice(0, 10);
      const gate = primaryRecord.loading_location || form.loadingPort || payload.loadingPort || payload.loadingLocation || "Main Port Gate";

      const countryName = normalizeCanonicalCountryName(primaryRecord.countries?.name || form.branchCountry, "—");
      const countryCode = primaryRecord.countries?.iso2 || form.countryCode || "—";
      const countryDisplay = countryCode !== "—" ? `${countryCode} - ${countryName}` : countryName;

      const mainBranch = primaryRecord.country_branches?.name || form.branchName || "Main Branch";
      const cityBranch = primaryRecord.city_branches?.name || primaryRecord.city_branches?.city_name || form.cityBranchName || "City Branch";

      const purchaseAccount = form.purchaseAccountNumber || form.purchaseAccountNo
        ? `${form.purchaseAccountNumber || form.purchaseAccountNo} — ${form.purchaseAccountName || "Purchase Account"}`
        : form.purchaseAccountName || "Not Recorded";

      const salesAccount = form.salesAccountNumber || form.salesAccountNo
        ? `${form.salesAccountNumber || form.salesAccountNo} — ${form.salesAccountName || "Sales Account"}`
        : form.salesAccountName || "Not Recorded";

      const supplierName = form.supplierName || form.purchaseAccountName || "Not Recorded";
      const buyerName = form.customerName || form.buyerName || form.salesAccountName || "Not Recorded";

      const goodsName = goods.map((g: any) => g.itemName || g.goodsName).filter(Boolean).join(", ") || form.goodsName || form.itemName || "Not Recorded";
      const brand = goods.map((g: any) => g.brand).filter(Boolean).join(", ") || form.brand || "Not Recorded";
      const size = goods.map((g: any) => g.size || g.sizeSpec).filter(Boolean).join(", ") || form.size || "Not Recorded";
      const unit = form.quantityUnit || form.qtyName || firstGood.qtyUnit || "Bags";

      const loadingRef = primaryRecord.loading_record_no || (realRecords.length > 0 ? `PLR-${realRecords.length} Loadings` : "PLR-PENDING");
      const containerNumber = primaryRecord.container_number || payload.containerNumber || payload.containerNo || "—";

      return {
        id: poNo,
        sr: idx + 1,
        poNo,
        loadingRef,
        billDate,
        gate,
        countryName,
        countryCode,
        countryDisplay,
        mainBranch,
        cityBranch,
        purchaseAccount,
        salesAccount,
        supplierName,
        buyerName,
        goodsName,
        brand,
        size,
        unit,
        contractQty,
        loadedQty,
        remainingQty,
        grossWeight,
        tareWeight,
        netWeight,
        loadedGrossWeight,
        loadedNetWeight,
        remainingGrossWeight,
        remainingNetWeight,
        purchaseTotal,
        purchaseCurrency,
        purchasePaid,
        purchaseRemaining,
        financeTotal,
        financeCurrency,
        financePaid,
        financeRemaining,
        currentStage,
        nextStep,
        loadingStatus,
        exRate,
        rateLabel: bill.rateLabel,
        containerNumber,
        poRow,
        form,
        goods,
        realRecords,
        primaryRecord
      };
    });
  }, [poGroups]);

  // ── Filtered statement rows ──
  const filteredRows = useMemo(() => {
    return statementRows.filter(r => {
      // 1. Text Search across 9 dimensions
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const match =
          r.poNo.toLowerCase().includes(q) ||
          r.loadingRef.toLowerCase().includes(q) ||
          r.countryDisplay.toLowerCase().includes(q) ||
          r.mainBranch.toLowerCase().includes(q) ||
          r.cityBranch.toLowerCase().includes(q) ||
          r.purchaseAccount.toLowerCase().includes(q) ||
          r.salesAccount.toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q) ||
          r.buyerName.toLowerCase().includes(q) ||
          r.goodsName.toLowerCase().includes(q) ||
          r.containerNumber.toLowerCase().includes(q);
        if (!match) return false;
      }

      // 2. Country Filter
      if (appliedFilters.country !== "all" && !r.countryName.toLowerCase().includes(appliedFilters.country.toLowerCase())) {
        return false;
      }

      // 3. Branch Filter
      if (appliedFilters.branch !== "all" && !r.mainBranch.toLowerCase().includes(appliedFilters.branch.toLowerCase()) && !r.cityBranch.toLowerCase().includes(appliedFilters.branch.toLowerCase())) {
        return false;
      }

      // 4. Supplier Filter
      if (appliedFilters.supplier !== "all" && !r.supplierName.toLowerCase().includes(appliedFilters.supplier.toLowerCase())) {
        return false;
      }

      // 5. Currency Filter
      if (appliedFilters.currency !== "all" && r.purchaseCurrency !== appliedFilters.currency && r.financeCurrency !== appliedFilters.currency) {
        return false;
      }

      // 6. Loading Status Filter
      if (appliedFilters.loadingStatus !== "all" && r.loadingStatus.toLowerCase() !== appliedFilters.loadingStatus.toLowerCase()) {
        return false;
      }

      // 7. Payment Status Filter
      if (appliedFilters.paymentStatus !== "all") {
        if (appliedFilters.paymentStatus === "fully_paid" && r.purchaseRemaining > 0.05) return false;
        if (appliedFilters.paymentStatus === "partially_paid" && (r.purchasePaid <= 0.05 || r.purchaseRemaining <= 0.05)) return false;
        if (appliedFilters.paymentStatus === "unpaid" && r.purchasePaid > 0.05) return false;
      }

      // 8. Date Range Filter
      if (appliedFilters.dateFrom && r.billDate !== "—" && r.billDate < appliedFilters.dateFrom) return false;
      if (appliedFilters.dateTo && r.billDate !== "—" && r.billDate > appliedFilters.dateTo) return false;

      return true;
    });
  }, [statementRows, searchTerm, appliedFilters]);

  // ── Distinct options for filters (scoped to user data) ──
  const filterOptions = useMemo(() => {
    const countries = new Set<string>();
    const branches = new Set<string>();
    const suppliers = new Set<string>();
    const currencies = new Set<string>();

    statementRows.forEach(r => {
      if (r.countryName && r.countryName !== "—") countries.add(r.countryName);
      if (r.mainBranch && r.mainBranch !== "—") branches.add(r.mainBranch);
      if (r.cityBranch && r.cityBranch !== "—") branches.add(r.cityBranch);
      if (r.supplierName && r.supplierName !== "Not Recorded") suppliers.add(r.supplierName);
      if (r.purchaseCurrency) currencies.add(r.purchaseCurrency);
      if (r.financeCurrency) currencies.add(r.financeCurrency);
    });

    return {
      countries: Array.from(countries).sort(),
      branches: Array.from(branches).sort(),
      suppliers: Array.from(suppliers).sort(),
      currencies: Array.from(currencies).sort()
    };
  }, [statementRows]);

  // ── 5 Summary Cards Computation (Multi-Currency Compliant) ──
  const summaryFigures = useMemo(() => {
    let totalBookings = filteredRows.length;
    let totalContractQty = 0;
    let totalLoadedQty = 0;
    let totalRemainingQty = 0;

    // Multi-currency buckets: currency -> { total, paid, remaining }
    const currencyTotals: Record<string, { total: number; paid: number; remaining: number }> = {};

    filteredRows.forEach(r => {
      totalContractQty += r.contractQty;
      totalLoadedQty += r.loadedQty;
      totalRemainingQty += r.remainingQty;

      // Purchase currency breakdown
      if (!currencyTotals[r.purchaseCurrency]) {
        currencyTotals[r.purchaseCurrency] = { total: 0, paid: 0, remaining: 0 };
      }
      currencyTotals[r.purchaseCurrency].total += r.purchaseTotal;
      currencyTotals[r.purchaseCurrency].paid += r.purchasePaid;
      currencyTotals[r.purchaseCurrency].remaining += r.purchaseRemaining;
    });

    const loadingPercentage = totalContractQty > 0 ? (totalLoadedQty / totalContractQty) * 100 : 0;

    return {
      totalBookings,
      totalContractQty,
      totalLoadedQty,
      totalRemainingQty,
      loadingPercentage,
      currencyTotals
    };
  }, [filteredRows]);

  // ── Export to Excel (CSV) ──
  const handleExportCsv = () => {
    const headers = [
      "SR#", "Loading Ref", "Purchase Bill No", "Bill Date", "Gate", "Country", "Main Branch", "City Branch",
      "Purchase Account", "Sales Account", "Supplier", "Buyer", "Goods Name", "Brand", "Size", "Unit",
      "Contract Qty", "Loaded Qty", "Remaining Qty", "Gross Weight (KG)", "Tare Weight (KG)", "Net Weight (KG)",
      "Purchase Currency", "Purchase Total", "Purchase Paid", "Purchase Remaining",
      "Finance Currency", "Finance Total", "Finance Paid", "Finance Remaining",
      "Current Stage", "Next Step", "Loading Status"
    ];

    const rows = filteredRows.map(r => [
      r.sr, r.loadingRef, r.poNo, r.billDate, r.gate, r.countryDisplay, r.mainBranch, r.cityBranch,
      `"${r.purchaseAccount.replace(/"/g, '""')}"`, `"${r.salesAccount.replace(/"/g, '""')}"`,
      `"${r.supplierName.replace(/"/g, '""')}"`, `"${r.buyerName.replace(/"/g, '""')}"`,
      `"${r.goodsName.replace(/"/g, '""')}"`, `"${r.brand.replace(/"/g, '""')}"`, `"${r.size.replace(/"/g, '""')}"`, r.unit,
      r.contractQty, r.loadedQty, r.remainingQty, r.grossWeight, r.tareWeight, r.netWeight,
      r.purchaseCurrency, r.purchaseTotal.toFixed(2), r.purchasePaid.toFixed(2), r.purchaseRemaining.toFixed(2),
      r.financeCurrency, r.financeTotal.toFixed(2), r.financePaid.toFixed(2), r.financeRemaining.toFixed(2),
      r.currentStage, `"${r.nextStep.replace(/"/g, '""')}"`, r.loadingStatus
    ]);

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Loading_Statement_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  /** Print Record: the invoice template of that one bill (the page print stays on the top bar) */
  const [docReq, setDocReq] = useState<LoadingDocRequest | null>(null);

  const handlePrint = () => {
    printScreen();
  };

  // ── Owner-approved demo (26 Dec): role-wise columns, grouped TOTAL / ROUTE / LOADED / BALANCE ──
  const level: LsLevel = isSuperAdmin ? "super" : isCountryAdmin ? "country" : "branch";
  const showBranch = level !== "branch";
  const colDefs: ColumnDef[] = [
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
  const cols = useColumnPrefs("purchase-loading-statement-v3", colDefs);
  const on = (k: string) => cols.isOn(k);
  // SR# · Booking no. · Loading no. stay in place while the rest of the table scrolls (owner 26-Dec).
  const stickyKeys = ["sr", "booking", "loadingNo"].filter(on);
  const lastSticky = stickyKeys[stickyKeys.length - 1];
  const edge = (k: string) => (k === lastSticky ? lsStickyEdge : undefined);
  const restLead = ["branch", "accounts", "goods"].filter(on).length;
  const routeCount = ["loadingRoute", "receivedRoute"].filter(on).length;
  const tailCount = ["status", "actions"].filter(on).length;
  const colCount = stickyKeys.length + restLead + (on("total") ? 5 : 0) + routeCount + (on("loaded") ? 5 : 0) + (on("balance") ? 5 : 0) + tailCount;
  const tableRef = useLsSticky([filteredRows, stickyKeys.join(","), activeLang]);

  const realStatusTone = (s: string) => (s === "Fully Loaded" ? "full" : s === "Partially Loaded" ? "partial" : "pending") as "full" | "partial" | "pending";
  const statusText = (s: string) =>
    s === "Fully Loaded" ? tt("plrf.st_loaded", "Fully loaded") : s === "Partially Loaded" ? tt("plrf.st_partial", "Partly loaded") : tt("lsx.st_pending_loading", "Pending loading");
  const loadingDateOf = (rec: any) => String(rec?.report_payload?.loadingDate || rec?.loaded_at || "").slice(0, 10);

  /** Display parts of a statement row that the table needs beyond the computed figures (all read from the row's own data). */
  const view = (r: (typeof statementRows)[number]) => {
    const pr = r.primaryRecord || {};
    const f = r.form || {};
    const country = String(pr.countries?.name || f.branchCountry || "").trim();
    const main = String(pr.country_branches?.name || f.branchName || "").trim();
    const city = String(pr.city_branches?.name || pr.city_branches?.city_name || f.cityBranchName || "").trim();
    const code = String(pr.city_branches?.code || pr.country_branches?.code || "").trim();
    const dates = (r.realRecords || []).map(loadingDateOf).filter(Boolean).sort();
    const route = loadingRouteOf(f, r.realRecords || []);
    const dash = buildLoadingDashboardRow({ ...(r.poRow || {}), purchase_order_no: r.poNo }, (r.realRecords || []).map((x: any) => ({ ...x, purchase_order_no: x.purchase_order_no || r.poNo })), 0);
    // nothing loaded yet: the row model then reports the whole bill, which is all "balance", and the loaded part is zero
    const none = dash.loadedQty <= 0;
    const zero = { qty: 0, purchase: 0, final: 0, advance: 0, advanceFinal: 0, remaining: 0, remainingFinal: 0 };
    // Whole bill = the row model's quantity slice at 100 % (it is linear in quantity); Balance = whole − loaded, per figure.
    const w = !none && dash.loadedQty > 0 ? dash.totalQty / dash.loadedQty : 1;
    const whole = none ? dash.amounts : {
      qty: dash.totalQty, purchase: dash.amounts.purchase * w, final: dash.amounts.final * w, advance: dash.amounts.advance * w,
      advanceFinal: dash.amounts.advanceFinal * w, remaining: dash.amounts.remaining * w, remainingFinal: dash.amounts.remainingFinal * w,
    };
    const loadedAmt = none ? zero : dash.amounts;
    const minus = (a: number, b: number) => Math.max(0, a - b);
    const three = (x: typeof zero) => ({ full: { p: x.purchase, f: x.final }, advance: { p: x.advance, f: x.advanceFinal }, remaining: { p: x.remaining, f: x.remainingFinal } });
    const money = {
      purchaseCurrency: dash.purchaseCurrency,
      finalCurrency: dash.finalCurrency,
      whole: three(whole),
      loaded: three(loadedAmt),
      balance: three({ qty: 0, purchase: minus(whole.purchase, loadedAmt.purchase), final: minus(whole.final, loadedAmt.final), advance: minus(whole.advance, loadedAmt.advance),
        advanceFinal: minus(whole.advanceFinal, loadedAmt.advanceFinal), remaining: minus(whole.remaining, loadedAmt.remaining), remainingFinal: minus(whole.remainingFinal, loadedAmt.remainingFinal) }),
    };
    // One line per loading entry (its containers share a B/L / loading no.), oldest first: number = branch serial, hover = four serials.
    const iso = String(pr.countries?.iso2 || "").toUpperCase();
    const groups = groupLoadingEntries(r.realRecords || []).map((g) => {
      const first = [...g.rows].sort((a: any, b: any) => String(a.created_at || "").localeCompare(String(b.created_at || "")))[0] || {};
      return { key: g.key, first, date: loadingDateOf(first) };
    }).sort((a, b) => String(a.first.created_at || "").localeCompare(String(b.first.created_at || "")));
    const entries = groups.map((g, i) => {
      const rec: any = g.first;
      const gs = Number(rec.global_seq || 0), cs = Number(rec.country_seq || 0);
      return {
        key: g.key, no: String(rec.loading_record_no || ""), date: g.date ? dmy(g.date) : "",
        serials: [
          `${tt("lsx.serial_global", "Global serial")}: ${gs ? `G-${String(gs).padStart(6, "0")}` : "—"}`,
          `${tt("lsx.serial_country", "Country serial")}: ${cs ? `${iso || "C"}-${String(cs).padStart(5, "0")}` : "—"}`,
          `${tt("lsx.serial_branch", "Branch serial")}: ${String(rec.loading_record_no || "—")}`,
          `${tt("lsx.serial_loading", "Loading serial (this bill)")}: L${i + 1} / ${groups.length}`,
        ],
      };
    });
    const sizeParts = [r.brand, r.size].filter((x: string) => x && x !== "Not Recorded");
    return {
      branch: { code, name: city || main, path: [country, main, city].filter(Boolean).join(" › ") },
      user: { code: String(f.userCode || f.userId || ""), name: String(f.userName || "") },
      entries,
      p: { no: String(f.purchaseAccountNumber || f.purchaseAccountNo || ""), name: String(f.purchaseAccountName || "") },
      s: { no: String(f.salesAccountNumber || f.salesAccountNo || ""), name: String(f.salesAccountName || "") },
      goods: r.goodsName !== "Not Recorded" ? r.goodsName : "—",
      goodsSub: sizeParts.join(" · "),
      route,
      money,
      loadings: (r.realRecords || []).length,
      last: dates.length ? dmy(dates[dates.length - 1]) : "",
      country,
      cityOrMain: city || main,
    };
  };

  // ── 3 cards (owner demo): loading summary · loading status · role card — figures from the statement rows in scope ──
  const cards = useMemo(() => {
    const booked = statementRows.reduce((a, r) => a + r.contractQty, 0);
    const loadedQ = statementRows.reduce((a, r) => a + Math.min(r.loadedQty, r.contractQty || r.loadedQty), 0);
    const left = statementRows.reduce((a, r) => a + r.remainingQty, 0);
    const units = Array.from(new Set(statementRows.map((r) => String(r.unit || "").trim()).filter(Boolean)));
    const count = (s: string) => statementRows.filter((r) => r.loadingStatus === s).length;
    const group = (pick: (r: (typeof statementRows)[number]) => string) => {
      const m = new Map<string, { qty: number; bills: number }>();
      statementRows.forEach((r) => { const k = pick(r) || "—"; const g = m.get(k) || { qty: 0, bills: 0 }; g.qty += r.contractQty; g.bills += 1; m.set(k, g); });
      return Array.from(m.entries()).sort((a, b) => b[1].qty - a[1].qty);
    };
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const loadingsThisMonth = statementRows.reduce((a, r) => a + (r.realRecords || []).filter((rec: any) => loadingDateOf(rec).startsWith(ym)).length, 0);
    return { booked, loaded: loadedQ, left, units, count, group, loadingsThisMonth };
  }, [statementRows]);
  const unitText = cards.units.length === 1 ? cards.units[0] : "";
  const countryRows = cards.group((r) => view(r).country);
  const branchRows = cards.group((r) => view(r).cityOrMain);
  const bills = tt("lsx.bills", "bills");

  return (
    <div className="space-y-3">
      <LsTopBar
        lang={activeLang}
        testId="plb-top"
        title={tt("plr.title", "Purchase Loading Booking")}
        icon={<Truck />}
        role={scopeSlot}
        search={searchTerm}
        onSearch={setSearchTerm}
        searchPlaceholder={tt("pb_register.search_placeholder", "Search Bill, Loading, Container, Goods...")}
        onBack={onBack}
        onClose={onClose}
        actions={[
          { key: "print", label: tt("plr.print_report", "Print Report"), icon: <Printer className="h-3.5 w-3.5" />, onClick: handlePrint },
          { key: "pdf", label: tt("plr.save_pdf", "Save as PDF"), icon: <Download className="h-3.5 w-3.5" />, onClick: handlePrint },
          { key: "xls", label: tt("plr.export_excel", "Export to Excel"), icon: <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />, onClick: handleExportCsv },
          { key: "dl", label: tt("common.download", "Download"), icon: <Download className="h-3.5 w-3.5" />, onClick: handleExportCsv },
        ]}
      >
        <SearchFiltersButton testId="plb-filters" onOpen={() => setShowFilters(true)} className={lsBtn}
          activeCount={Object.entries(appliedFilters).filter(([k, v]) => k !== "dateTo" && v !== "all" && v !== "").length} />
        <ColumnsButton prefs={cols} testId="plb-columns" buttonClassName={lsBtn} />
        {onRefresh && (
          <button type="button" onClick={onRefresh} className={lsBtn} title={tt("common.refresh", "Refresh")}>
            <RotateCcw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />{tt("common.refresh", "Refresh")}
          </button>
        )}
        <button type="button" onClick={handlePrint} className={lsBtn} data-testid="plb-print">
          <Printer className="h-3.5 w-3.5" />{tt("common.print", "Print")}
        </button>
        <ViewModeToggle className="border-white/30" />
      </LsTopBar>

      {/* ── Shared "Search & Filters" modal (role-wise: Super → Country + Branch · Country → Branch · Branch → none) ── */}
      <SearchFiltersModal
        isOpen={showFilters}
        onClose={() => setShowFilters(false)}
        level={isSuperAdmin ? "super" : isCountryAdmin ? "country" : "branch"}
        country={draftCountry === "all" ? "" : draftCountry} onCountryChange={(v) => setDraftCountry(v || "all")}
        countryOptions={filterOptions.countries.map((c) => ({ label: c, value: c }))}
        branch={draftBranch === "all" ? "" : draftBranch} onBranchChange={(v) => setDraftBranch(v || "all")}
        branchOptions={filterOptions.branches.map((b) => ({ label: b, value: b }))}
        status={draftLoadingStatus === "all" ? "" : draftLoadingStatus} onStatusChange={(v) => setDraftLoadingStatus(v || "all")}
        statuses={[
          { value: "", label: tt("common.all_statuses", "All Statuses"), tone: "slate" },
          { value: "fully loaded", label: tt("plr.fully_loaded_100", "Fully Loaded"), tone: "emerald" },
          { value: "partially loaded", label: tt("dintake.lp_partially_loaded", "Partially Loaded"), tone: "amber" },
          { value: "pending loading", label: tt("plr.pending", "Pending Loading"), tone: "rose" },
        ]}
        dateRange={{ from: draftDateFrom, to: draftDateTo }} onDateRangeChange={(from, to) => { setDraftDateFrom(from); setDraftDateTo(to); }}
        searchQuery={searchTerm} onSearchQueryChange={setSearchTerm} searchPlaceholder={tt("pb_register.search_placeholder", "Search Bill, Loading, Container, Goods...")}
        onReset={handleResetFilters}
        onApply={handleApplyFilters}
        saveKey="erp_filter_preset:purchase-loading-statement"
        preset={{ draftCountry, draftBranch, draftSupplier, draftCurrency, draftLoadingStatus, draftDateFrom, draftDateTo }}
      >
        <SearchFilterField label={tt("plb.f_supplier", "Supplier")}>
          <select value={draftSupplier} onChange={(e) => setDraftSupplier(e.target.value)} className={sfControl}>
            <option value="all">{tt("pbjr.all_suppliers", "All Suppliers")}</option>
            {filterOptions.suppliers.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </SearchFilterField>
        <SearchFilterField label={tt("plb.f_currency", "Currency")}>
          <select value={draftCurrency} onChange={(e) => setDraftCurrency(e.target.value)} className={sfControl}>
            <option value="all">{tt("sae.all_currencies", "All Currencies")}</option>
            {filterOptions.currencies.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </SearchFilterField>
      </SearchFiltersModal>

      {/* ── 3 cards ── */}
      <LsCards>
        <LsCard color="#2563eb" testId="plr-card-summary" title={tt("pap.loadingSummary", "Loading Summary")}
          sub={`${fmtN(statementRows.length)} ${tt("lsx.bookings", "bookings")}${cards.units.length ? ` · ${cards.units.join(" · ")}` : ""}`}>
          <LsKpis items={[
            { label: tt("lsx.booked", "Booked"), value: fmtN(cards.booked), note: `${fmtN(statementRows.length)} ${bills}`, color: "#0f172a" },
            { label: tt("pap.loaded", "Loaded"), value: fmtN(cards.loaded), note: `${pctOf(cards.loaded, cards.booked)}% ${tt("lsx.pct_loaded", "loaded")}`, color: "#1d4ed8" },
            { label: tt("pap.leftToLoad", "Left to Load"), value: fmtN(cards.left), note: `${pctOf(cards.left, cards.booked)}% ${tt("lsx.pct_pending", "pending")}`, color: "#b91c1c" },
          ]} />
        </LsCard>
        <LsCard color="#7c3aed" testId="plr-card-status" title={tt("pap.loadingStatus", "Loading Status")} sub={tt("pap.currentPeriod", "Current period")}>
          <LsRows rows={[
            { key: "p", dot: "#dc2626", label: statusText("Pending Loading"), value: `${cards.count("Pending Loading")} ${bills}` },
            { key: "h", dot: "#d97706", label: statusText("Partially Loaded"), value: `${cards.count("Partially Loaded")} ${bills}` },
            { key: "f", dot: "#059669", label: statusText("Fully Loaded"), value: `${cards.count("Fully Loaded")} ${bills}` },
          ]} />
        </LsCard>
        {level === "super" ? (
          <LsCard color="#0d9488" testId="plr-card-role" title={`${tt("pap.countries", "Countries")} (${countryRows.length})`} sub={tt("tb.country_wise", "Country-wise")}>
            <LsRows rows={(countryRows.length ? countryRows : [["—", { qty: 0, bills: 0 }] as const]).map(([k, g]) => ({ key: k, label: k, value: <>{fmtN(g.qty)}{unitText ? ` ${unitText}` : ""} <small className="font-extrabold text-emerald-600">· {g.bills}</small></> }))} />
          </LsCard>
        ) : level === "country" ? (
          <LsCard color="#0d9488" testId="plr-card-role" title={`${tt("lsx.branches", "Branches")} (${branchRows.length})`} sub={countryRows.map(([k]) => k).filter((k) => k !== "—").join(" · ") || tt("tb.branch_wise", "Branch-wise")}>
            <LsRows rows={(branchRows.length ? branchRows : [["—", { qty: 0, bills: 0 }] as const]).map(([k, g]) => ({ key: k, label: k, value: <>{fmtN(g.qty)}{unitText ? ` ${unitText}` : ""} <small className="font-extrabold text-emerald-600">· {g.bills}</small></> }))} />
          </LsCard>
        ) : (
          <LsCard color="#0d9488" testId="plr-card-role" title={branchRows[0]?.[0] || "—"} sub={tt("lsx.your_branch", "Your branch")}>
            <LsRows rows={[
              { key: "b", label: tt("lsx.bookings_cap", "Bookings"), value: <>{fmtN(cards.booked)}{unitText ? ` ${unitText}` : ""} <small className="font-extrabold text-emerald-600">· {statementRows.length}</small></> },
              { key: "m", label: tt("lsx.loadings_month", "Loadings this month"), value: fmtN(cards.loadingsThisMonth) },
            ]} />
          </LsCard>
        )}
      </LsCards>

      {notices}

      {/* ── Main statement table (full grid lines, grouped headers) ── */}
      <LsPanel>
        <LsTableTitle testId="plb-list-bar" title={tt("plr.statement_title", "Loading & Payment Statement")} count={`${filteredRows.length} ${bills}`}
          chips={Object.entries(summaryFigures.currencyTotals).map(([ccy, val]) => (
            <LsChip key={ccy}><CurrencyName code={ccy} /> {tt("plr.balance_short", "Bal")}: <b className="font-mono" dir="ltr">{fmt(val.remaining, 0)}</b></LsChip>
          ))} />
        <FixedRows>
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
                {on("sr") && <th data-ls-sticky className={cn(lsStickyTh, edge("sr"), "px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_sr", "SR#")}</th>}
                {on("booking") && <th data-ls-sticky className={cn(lsStickyTh, edge("booking"), "whitespace-nowrap px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_booking_no", "Booking no.")}<small className="block text-[10.5px] font-bold text-slate-500">{tt("lsx.col_date", "Date")}</small></th>}
                {on("loadingNo") && <th data-ls-sticky className={cn(lsStickyTh, edge("loadingNo"), "whitespace-nowrap px-[9px] py-2 text-start align-bottom text-[11.5px] font-extrabold text-slate-800 dark:text-slate-100")}>{tt("lsx.col_loading_no", "Loading no.")}<small className="block text-[10.5px] font-bold text-slate-500">{tt("lsx.col_loading_date", "Loading date")}</small></th>}
                {on("branch") && (showBranch ? <LsHead label={tt("lsx.col_branch", "Branch")} /> : <LsHead label={tt("lsx.col_user", "User")} sub={tt("lsx.col_user_sub", "Code · Name")} />)}
                {on("accounts") && <LsHead label={tt("lsx.col_accounts", "Accounts")} sub={tt("lsx.col_accounts_sub", "P: Purchase · S: Sales")} />}
                {on("goods") && <LsHead label={tt("lsx.col_goods", "Goods")} sub={tt("lsx.col_goods_sub", "Brand · Size")} />}
                {on("total") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={activeLang} sub={tt("lsx.col_amt3_sub", "Purchase · Final")} /></>}
                {on("loadingRoute") && <LsHead className={lsG1} label={tt("lsx.col_loading_country", "Loading country")} sub={tt("lsx.col_loading_port_date", "Loading port · Loading date")} />}
                {on("receivedRoute") && <LsHead className={on("loadingRoute") ? undefined : lsG1} label={tt("lsx.col_received_country", "Received country")} sub={tt("lsx.col_received_port_date", "Received port · Received date")} />}
                {on("loaded") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={activeLang} sub={tt("lsx.col_amt3_sub", "Purchase · Final")} /></>}
                {on("balance") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsMoney3Head lang={activeLang} sub={tt("lsx.col_amt3_sub", "Purchase · Final")} /></>}
                {on("status") && <LsHead className={lsG1} label={tt("common.status", "Status")} sub={tt("lsx.col_status_sub", "Progress · loadings")} />}
                {on("actions") && <LsHead className={on("status") ? undefined : lsG1} label={tt("common.actions", "Actions")} />}
              </tr>
            </thead>
            <tbody className="font-medium">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={colCount} className="py-12 text-center text-slate-400">
                    {loading ? tt("common.loading", "Loading...") : tt("plb.no_rows", "No matching purchase loading and statement records found.")}
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const v = view(r);
                  const pct = pctOf(r.loadedQty, r.contractQty);
                  const done = r.contractQty > 0 && r.remainingQty <= 0;
                  return (
                    <tr key={r.poNo} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {on("sr") && <td data-ls-sticky className={cn(lsTd, lsStickyTd, edge("sr"))}><b>{String(r.sr).padStart(2, "0")}</b></td>}
                      {on("booking") && <td data-ls-sticky className={cn(lsTd, lsStickyTd, edge("booking"), "whitespace-nowrap")}><b className="font-mono text-[#1d4ed8] dark:text-blue-400">{r.poNo}</b><LsSub>{r.billDate && r.billDate !== "—" ? dmy(r.billDate) : "—"}</LsSub></td>}
                      {on("loadingNo") && <LsLoadingNos className={edge("loadingNo")} entries={v.entries} emptyText={tt("lsx.no_loading_yet", "No loading yet")} />}
                      {on("branch") && (showBranch ? <LsBranch level={level} code={v.branch.code} name={v.branch.name} path={v.branch.path} /> : <LsUser code={v.user.code} name={v.user.name} />)}
                      {on("accounts") && <LsAccounts p={v.p} s={v.s} />}
                      {on("goods") && <td className={cn(lsTd, "min-w-[110px]")}><b>{v.goods}</b>{v.goodsSub ? <LsSub>{v.goodsSub}</LsSub> : null}</td>}
                      {on("total") && <><LsQty className={lsG1} qty={r.contractQty} unit={r.unit} /><LsWeight gross={r.grossWeight} net={r.netWeight} /><LsMoney3 {...v.money.whole} purchaseCur={v.money.purchaseCurrency} finalCur={v.money.finalCurrency} /></>}
                      {on("loadingRoute") && <LsPlace className={lsG1} country={v.route.loadingCountry} port={v.route.loadingPort} date={dmy(v.route.loadingDate)} />}
                      {on("receivedRoute") && <LsPlace className={on("loadingRoute") ? undefined : lsG1} country={v.route.receivedCountry} port={v.route.receivedPort} date={dmy(v.route.receivedDate)} />}
                      {on("loaded") && <><LsQty className={lsG1} tone="blue" qty={r.loadedQty} unit={r.unit} /><LsWeight tone="blue" gross={r.loadedGrossWeight} net={r.loadedNetWeight} /><LsMoney3 {...v.money.loaded} fullTone="blue" purchaseCur={v.money.purchaseCurrency} finalCur={v.money.finalCurrency} /></>}
                      {on("balance") && <><LsQty className={lsG1} tone={done ? "green" : "red"} qty={r.remainingQty} unit={r.unit} /><LsWeight tone={done ? "green" : "red"} gross={r.remainingGrossWeight} net={r.remainingNetWeight} /><LsMoney3 {...v.money.balance} fullTone={done ? "green" : "red"} purchaseCur={v.money.purchaseCurrency} finalCur={v.money.finalCurrency} /></>}
                      {on("status") && <LsStatus className={lsG1} tone={realStatusTone(r.loadingStatus)} label={statusText(r.loadingStatus)} pct={pct}
                        lines={[`${pct}% · ${v.loadings} ${tt("lsx.loadings", "loadings")}`, ...(v.last ? [`${tt("lsx.last", "Last")} ${v.last}`] : [])]} />}
                      {on("actions") && <td className={cn(lsTd, "whitespace-nowrap", on("status") ? undefined : lsG1)}>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewModalRecord(r)}
                            className={lsIconBtn}
                            title={label("VIEW FULL DETAILS")}
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <ViewportActionMenu
                            ariaLabel={label("MORE ACTIONS")}
                            buttonTitle={label("MORE ACTIONS")}
                            align={isRtl ? "left" : "right"}
                            buttonClassName={lsIconBtn}
                            menuClassName="w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                            trigger={<MoreVertical className="h-4 w-4" />}
                          >
                            {(close) => (
                              <>
                                <button
                                  type="button"
                                  onClick={() => { setViewModalRecord(r); close(); }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5 text-blue-600" />
                                  {label("VIEW DETAILS")}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onEditRecord && r.primaryRecord) onEditRecord(r.primaryRecord);
                                    close();
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5 text-amber-600" />
                                  {label("EDIT LOADING")}
                                </button>

                                <button
                                  type="button"
                                  data-testid="plb-print-record"
                                  onClick={() => { setDocReq({ source: "purchase_order", docType: "commercial_invoice", billId: r.poRow?.id || r.primaryRecord?.purchase_order_id || null, billNo: r.poNo, loading: null }); close(); }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5 text-slate-600" />
                                  {label("PRINT RECORD")}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { handleExportCsv(); close(); }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                                  {label("DOWNLOAD STATEMENT")}
                                </button>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                                <button
                                  type="button"
                                  onClick={() => {
                                    window.open(`/dashboard/journal/purchase-order-payment/remaining?source=booking`, "_blank");
                                    close();
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                                  {label("VIEW PAYMENT HISTORY")}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    window.open(`/dashboard/purchase/purchase-transit-lane`, "_blank");
                                    close();
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Truck className="h-3.5 w-3.5 text-blue-600" />
                                  {label("VIEW LOADING HISTORY")}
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
        </FixedRows>
      </LsPanel>

      {/* ── Loading Record Details (owner demo 26-Dec): 5 cards · bill goods total/loaded/balance · container statement · ⚙ columns · print ── */}
      {viewModalRecord && (
        <LoadingRecordDetailsModal
          lang={activeLang}
          row={viewModalRecord}
          money={view(viewModalRecord).money}
          onClose={() => setViewModalRecord(null)}
          onEdit={onEditRecord && viewModalRecord.primaryRecord ? () => { const rec = viewModalRecord.primaryRecord; setViewModalRecord(null); onEditRecord(rec); } : undefined}
          onOpenEntry={onEditRecord ? (rec, edit) => { setViewModalRecord(null); onEditRecord(rec, edit); } : undefined}
        />
      )}
      <LoadingDocumentsDialog request={docReq} onClose={() => setDocReq(null)} />
    </div>
  );
}

