"use client";

import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { ViewModeToggle } from "@/components/layout/view-mode-toggle";
import { loadingRouteOf, dmy } from "@/lib/purchases/loading-route";
import { buildLoadingDashboardRow } from "@/lib/purchases/loading-dashboard-model";
import {
  LsAccounts, LsBranch, LsCard, LsCards, LsChip, LsHead, LsKpis, LsMoney, LsPanel, LsPlace, LsQty, LsRows, LsStatus, LsSub, LsTableTitle, LsTopBar, LsWeight,
  fmtN, lsBtn, lsG1, lsGroupTh, lsIconBtn, lsTable, lsTd, pctOf, type LsLevel,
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
  onEditRecord?: (record: any) => void;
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
      const realRecords = group.realRecords || [];
      const primaryRecord = realRecords[0] || group.records?.[0] || {};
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

      const purchaseTotal = Number(group.totalContractAmount || poRow.order_total || form.totalAmount || 0);
      const purchasePaid = Number(poRow.advance_paid || form.advanceAmount || 0) + Number(poRow.remaining_paid || 0);
      const purchaseRemaining = Math.max(0, purchaseTotal - purchasePaid);

      const financeTotal = purchaseTotal * exRate;
      const financePaid = purchasePaid * exRate;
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

      const billDate = String(form.orderDate || poRow.order_date || poRow.created_at || "—").slice(0, 10);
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

  const handlePrint = () => {
    printScreen();
  };

  // ── Owner-approved demo (26 Dec): role-wise columns, grouped TOTAL / ROUTE / LOADED / BALANCE ──
  const level: LsLevel = isSuperAdmin ? "super" : isCountryAdmin ? "country" : "branch";
  const showBranch = level !== "branch";
  const colDefs: ColumnDef[] = [
    { key: "sr", label: tt("lsx.col_sr", "SR#") },
    { key: "booking", label: tt("lsx.col_booking_no", "Booking no.") },
    ...(showBranch ? [{ key: "branch", label: tt("lsx.col_branch", "Branch") }] : []),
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
  const cols = useColumnPrefs("purchase-loading-statement-v2", colDefs);
  const on = (k: string) => cols.isOn(k) && (k !== "branch" || showBranch);
  const leadCount = ["sr", "booking", "branch", "accounts", "goods"].filter(on).length;
  const routeCount = ["loadingRoute", "receivedRoute"].filter(on).length;
  const tailCount = ["status", "actions"].filter(on).length;
  const colCount = leadCount + (on("total") ? 2 : 0) + routeCount + (on("loaded") ? 3 : 0) + (on("balance") ? 3 : 0) + tailCount;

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
    const k = !none && dash.loadedQty > 0 ? Math.max(0, dash.totalQty - dash.loadedQty) / dash.loadedQty : 0;
    const money = {
      purchaseCurrency: dash.purchaseCurrency,
      finalCurrency: dash.finalCurrency,
      loaded: none ? zero : dash.amounts,
      balance: none
        ? { purchase: dash.amounts.purchase, final: dash.amounts.final }
        : { purchase: dash.amounts.purchase * k, final: dash.amounts.final * k },
    };
    const sizeParts = [r.brand, r.size].filter((x: string) => x && x !== "Not Recorded");
    return {
      branch: { code, name: city || main, path: [country, main, city].filter(Boolean).join(" › ") },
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
        <div className="overflow-x-auto">
          <table className={lsTable}>
            <thead>
              <tr>
                {leadCount > 0 && <th colSpan={leadCount} className={cn(lsGroupTh, "bg-[#e0e7ff] dark:bg-slate-800")} />}
                {on("total") && <th colSpan={2} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_total", "Total")}</th>}
                {routeCount > 0 && <th colSpan={routeCount} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_route", "Route")}</th>}
                {on("loaded") && <th colSpan={3} className={cn(lsGroupTh, lsG1, "bg-[#dbeafe] text-[#1d4ed8]")}>{tt("lsx.g_loaded", "Loaded")}</th>}
                {on("balance") && <th colSpan={3} className={cn(lsGroupTh, lsG1, "bg-[#fee2e2] text-[#b91c1c]")}>{tt("lsx.g_balance", "Balance")}</th>}
                {tailCount > 0 && <th colSpan={tailCount} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] dark:bg-slate-800")} />}
              </tr>
              <tr>
                {on("sr") && <LsHead label={tt("lsx.col_sr", "SR#")} />}
                {on("booking") && <LsHead label={tt("lsx.col_booking_no", "Booking no.")} sub={tt("lsx.col_date", "Date")} />}
                {on("branch") && <LsHead label={tt("lsx.col_branch", "Branch")} />}
                {on("accounts") && <LsHead label={tt("lsx.col_accounts", "Accounts")} sub={tt("lsx.col_accounts_sub", "P: Purchase · S: Sales")} />}
                {on("goods") && <LsHead label={tt("lsx.col_goods", "Goods")} sub={tt("lsx.col_goods_sub", "Brand · Size")} />}
                {on("total") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /></>}
                {on("loadingRoute") && <LsHead className={lsG1} label={tt("lsx.col_loading_country", "Loading country")} sub={tt("lsx.col_loading_port_date", "Loading port · Loading date")} />}
                {on("receivedRoute") && <LsHead className={on("loadingRoute") ? undefined : lsG1} label={tt("lsx.col_received_country", "Received country")} sub={tt("lsx.col_received_port_date", "Received port · Received date")} />}
                {on("loaded") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsHead numeric label={tt("lsx.col_amounts", "Amounts")} sub={tt("lsx.col_amounts_sub", "Purchase · Final")} /></>}
                {on("balance") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /><LsHead numeric label={tt("lsx.col_amounts", "Amounts")} sub={tt("lsx.col_amounts_sub", "Purchase · Final")} /></>}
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
                      {on("sr") && <td className={lsTd}><b>{String(r.sr).padStart(2, "0")}</b></td>}
                      {on("booking") && <td className={cn(lsTd, "whitespace-nowrap")}><b className="font-mono text-[#1d4ed8] dark:text-blue-400">{r.poNo}</b><LsSub>{r.billDate && r.billDate !== "—" ? dmy(r.billDate) : "—"}</LsSub></td>}
                      {on("branch") && <LsBranch level={level} code={v.branch.code} name={v.branch.name} path={v.branch.path} />}
                      {on("accounts") && <LsAccounts p={v.p} s={v.s} />}
                      {on("goods") && <td className={cn(lsTd, "min-w-[110px]")}><b>{v.goods}</b>{v.goodsSub ? <LsSub>{v.goodsSub}</LsSub> : null}</td>}
                      {on("total") && <><LsQty className={lsG1} qty={r.contractQty} unit={r.unit} /><LsWeight gross={r.grossWeight} net={r.netWeight} /></>}
                      {on("loadingRoute") && <LsPlace className={lsG1} country={v.route.loadingCountry} port={v.route.loadingPort} date={dmy(v.route.loadingDate)} />}
                      {on("receivedRoute") && <LsPlace className={on("loadingRoute") ? undefined : lsG1} country={v.route.receivedCountry} port={v.route.receivedPort} date={dmy(v.route.receivedDate)} />}
                      {on("loaded") && <><LsQty className={lsG1} tone="blue" qty={r.loadedQty} unit={r.unit} /><LsWeight tone="blue" gross={r.loadedGrossWeight} net={r.loadedNetWeight} /><LsMoney purchaseCur={v.money.purchaseCurrency} finalCur={v.money.finalCurrency} lines={[{ label: tt("lsx.amt_purchase", "Purchase amount"), p: v.money.loaded.purchase, f: v.money.loaded.final, tone: "blue", bold: true }, { label: tt("lsx.amt_advance", "Advance paid"), p: v.money.loaded.advance, f: v.money.loaded.advanceFinal, tone: "green" }, { label: tt("lsx.amt_remaining", "Remaining"), p: v.money.loaded.remaining, f: v.money.loaded.remainingFinal, tone: "red" }]} /></>}
                      {on("balance") && <><LsQty className={lsG1} tone={done ? "green" : "red"} qty={r.remainingQty} unit={r.unit} /><LsWeight tone={done ? "green" : "red"} gross={r.remainingGrossWeight} net={r.remainingNetWeight} /><LsMoney purchaseCur={v.money.purchaseCurrency} finalCur={v.money.finalCurrency} lines={[{ label: tt("lsx.amt_balance", "Balance amount"), p: v.money.balance.purchase, f: v.money.balance.final, tone: done ? "green" : "red", bold: true }]} /></>}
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
                                  onClick={() => { printScreen(); close(); }}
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
                                    window.open(`/dashboard/journal/purchase-order-payment/remaining`, "_blank");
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
        </div>
      </LsPanel>

      {/* ── Separate Full-Detail Modal (Requirement 9) ── */}
      {viewModalRecord && (
        // Owner 09-Dec-2026: the details open on the full screen, not in a small box
        <div className="fixed inset-0 z-50 flex bg-black/60 animate-in fade-in" data-testid="loading-record-details-full">
          <div className="flex h-full w-full flex-col overflow-hidden bg-white dark:bg-slate-900">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                  <Ship className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Loading Record Details — {viewModalRecord.poNo}
                    </h3>
                    <span className={cn(
                      "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase shadow-xs",
                      viewModalRecord.loadingStatus === "Fully Loaded"
                        ? "bg-slate-900 text-white dark:bg-black"
                        : viewModalRecord.loadingStatus === "Partially Loaded"
                          ? "bg-amber-400 text-amber-950"
                          : "bg-rose-600 text-white"
                    )}>
                      {viewModalRecord.loadingStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">
                    Loading Ref: <b className="font-mono text-slate-800 dark:text-slate-200">{viewModalRecord.loadingRef}</b> | Date: <b className="font-mono">{viewModalRecord.billDate}</b> | Branch: {viewModalRecord.mainBranch} ({viewModalRecord.cityBranch})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    // A4 print of exactly this record (owner design: 3 + 2 cards, statement, summary, signatures)
                    const body = detailsBodyRef.current;
                    if (!body || !printLoadingRecord({
                      body,
                      title: `Loading Record Details — ${viewModalRecord.poNo}`,
                      subtitle: `Loading Ref: ${viewModalRecord.loadingRef} | Date: ${viewModalRecord.billDate} | Branch: ${viewModalRecord.mainBranch} (${viewModalRecord.cityBranch})`,
                      status: String(viewModalRecord.loadingStatus || ""),
                      brand: String(viewModalRecord.mainBranch || ""),
                      lang: activeLang,
                      dir: isRtl ? "rtl" : "ltr",
                      labels: {
                        preparedBy: tt("acct.apv_prepared_by", "Prepared By"),
                        checkedBy: tt("lp.checked_by", "Checked By"),
                        approvedBy: tt("acctprof.approved", "Approved By"),
                        printedOn: tt("common.printed", "Printed"),
                        page: tt("acct.page", "Page"),
                      },
                    })) printScreen();
                  }}
                  data-testid="loading-record-print"
                  className="h-8 gap-1.5 text-xs font-bold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {label("PRINT")}
                </Button>
                {onEditRecord && viewModalRecord.primaryRecord && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onEditRecord(viewModalRecord.primaryRecord);
                      setViewModalRecord(null);
                    }}
                    className="h-8 gap-1.5 text-xs font-bold text-amber-600 border-amber-200 hover:bg-amber-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {label("EDIT")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setViewModalRecord(null)}
                  className="h-8 w-8 p-0 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div ref={detailsBodyRef} className="flex-1 p-6 space-y-6 overflow-y-auto text-[13px] [&_.text-\[10px\]]:text-[12px] [&_.text-\[11px\]]:text-[13px] [&_.text-xs]:text-[13.5px]">
              {/* 5 Detail Sections */}
              <div data-loading-record-cards className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
                {/* 01 — Purchase Booking / Contract */}
                <div className="rounded-xl border border-blue-200 bg-white p-3.5 shadow-xs dark:border-blue-900 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between border-b border-blue-100 pb-1.5 dark:border-blue-900">
                    <span className="font-mono font-black text-blue-600">01</span>
                    <span className="text-[11px] font-black uppercase text-slate-800 dark:text-slate-200">
                      Contract Details
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-400">Bill No:</span><span className="font-bold text-blue-700">{viewModalRecord.poNo}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Contract No:</span><span className="font-mono">{viewModalRecord.form.contractNo || viewModalRecord.poNo}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Loading Ref:</span><span className="font-mono">{viewModalRecord.loadingRef}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">BL No:</span><span className="font-mono">{notRecorded(viewModalRecord.primaryRecord?.bl_number || viewModalRecord.form.blNo)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Bill Date:</span><span>{viewModalRecord.billDate}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Location:</span><span>{viewModalRecord.countryDisplay}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Contract Qty:</span><span className="font-bold">{fmtQty(viewModalRecord.contractQty)} {viewModalRecord.unit}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Loaded Qty:</span><span className="font-bold text-emerald-600">{fmtQty(viewModalRecord.loadedQty)} {viewModalRecord.unit}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Remaining:</span><span className="font-bold text-rose-600">{fmtQty(viewModalRecord.remainingQty)} {viewModalRecord.unit}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Gross / Net:</span><span>{fmt(viewModalRecord.grossWeight, 0)} / {fmt(viewModalRecord.netWeight, 0)} kg</span></div>
                  </div>
                </div>

                {/* 02 — Purchase and Payment Summary */}
                <div className="rounded-xl border border-emerald-200 bg-white p-3.5 shadow-xs dark:border-emerald-900 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between border-b border-emerald-100 pb-1.5 dark:border-emerald-900">
                    <span className="font-mono font-black text-emerald-600">02</span>
                    <span className="text-[11px] font-black uppercase text-slate-800 dark:text-slate-200">
                      Payment Summary
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-400">Purchase Total:</span><span className="font-bold">{fmt(viewModalRecord.purchaseTotal)} <CurrencyName code={viewModalRecord.purchaseCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Purchase Paid:</span><span className="font-bold text-emerald-600">{fmt(viewModalRecord.purchasePaid)} <CurrencyName code={viewModalRecord.purchaseCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Purchase Rem.:</span><span className="font-bold text-rose-600">{fmt(viewModalRecord.purchaseRemaining)} <CurrencyName code={viewModalRecord.purchaseCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Ex. Rate:</span><span className="font-mono">{viewModalRecord.exRate}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Finance Total:</span><span className="font-semibold">{fmt(viewModalRecord.financeTotal)} <CurrencyName code={viewModalRecord.financeCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Finance Paid:</span><span className="font-semibold text-emerald-600">{fmt(viewModalRecord.financePaid)} <CurrencyName code={viewModalRecord.financeCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Finance Rem.:</span><span className="font-bold text-rose-600">{fmt(viewModalRecord.financeRemaining)} <CurrencyName code={viewModalRecord.financeCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Pay Status:</span><span className="font-bold uppercase text-blue-600">{viewModalRecord.purchaseRemaining <= 0.05 ? "Fully Paid" : viewModalRecord.purchasePaid > 0 ? "Partially Paid" : "Unpaid"}</span></div>
                  </div>
                </div>

                {/* 03 — Goods Details */}
                <div className="rounded-xl border border-indigo-200 bg-white p-3.5 shadow-xs dark:border-indigo-900 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between border-b border-indigo-100 pb-1.5 dark:border-indigo-900">
                    <span className="font-mono font-black text-indigo-600">03</span>
                    <span className="text-[11px] font-black uppercase text-slate-800 dark:text-slate-200">
                      Goods Details
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-400">Goods:</span><span className="font-bold">{notRecorded(viewModalRecord.goodsName)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Category:</span><span>{notRecorded(viewModalRecord.form.category || viewModalRecord.goods[0]?.category)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Brand:</span><span>{notRecorded(viewModalRecord.brand)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Size:</span><span>{notRecorded(viewModalRecord.size)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Pack Unit:</span><span>{viewModalRecord.unit}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Contract Qty:</span><span>{fmtQty(viewModalRecord.contractQty)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Loaded Qty:</span><span>{fmtQty(viewModalRecord.loadedQty)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Tare Weight:</span><span>{fmt(viewModalRecord.tareWeight, 0)} kg</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Quality / Lab:</span><span className="text-emerald-600 font-semibold">{notRecorded(viewModalRecord.primaryRecord?.report_payload?.qualityReportRef || viewModalRecord.form.qualityReportRef)}</span></div>
                  </div>
                </div>

                {/* 04 — Purchase Account / Exporter */}
                <div className="rounded-xl border border-amber-200 bg-white p-3.5 shadow-xs dark:border-amber-900 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between border-b border-amber-100 pb-1.5 dark:border-amber-900">
                    <span className="font-mono font-black text-amber-600">04</span>
                    <span className="text-[11px] font-black uppercase text-slate-800 dark:text-slate-200">
                      Purchase Account / Exporter
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-400">Account ID:</span><span className="font-mono">{notRecorded(viewModalRecord.form.purchaseAccountNumber || viewModalRecord.form.purchaseAccountId)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Supplier:</span><span className="font-bold">{notRecorded(viewModalRecord.supplierName)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Country:</span><span>{viewModalRecord.countryName}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Branch:</span><span>{viewModalRecord.mainBranch}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Address:</span><span className="truncate max-w-[140px]">{notRecorded(viewModalRecord.form.supplierAddress || viewModalRecord.form.companyAddress)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Contact:</span><span>{notRecorded(viewModalRecord.form.supplierPhone || viewModalRecord.form.contactPhone)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Currency:</span><span className="font-bold"><CurrencyName code={viewModalRecord.purchaseCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Bill Total:</span><span>{fmt(viewModalRecord.purchaseTotal)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Outstanding:</span><span className="font-bold text-rose-600">{fmt(viewModalRecord.purchaseRemaining)}</span></div>
                  </div>
                </div>

                {/* 05 — Sales Account / Importer */}
                <div className="rounded-xl border border-purple-200 bg-white p-3.5 shadow-xs dark:border-purple-900 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between border-b border-purple-100 pb-1.5 dark:border-purple-900">
                    <span className="font-mono font-black text-purple-600">05</span>
                    <span className="text-[11px] font-black uppercase text-slate-800 dark:text-slate-200">
                      Sales Account / Importer
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-400">Account ID:</span><span className="font-mono">{notRecorded(viewModalRecord.form.salesAccountNumber || viewModalRecord.form.salesAccountId)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Buyer Name:</span><span className="font-bold">{notRecorded(viewModalRecord.buyerName)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Country:</span><span>{viewModalRecord.countryName}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Branch:</span><span>{viewModalRecord.cityBranch}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Address:</span><span className="truncate max-w-[140px]">{notRecorded(viewModalRecord.form.buyerAddress)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Contact:</span><span>{notRecorded(viewModalRecord.form.buyerPhone)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Currency:</span><span className="font-bold"><CurrencyName code={viewModalRecord.financeCurrency} /></span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Finance Total:</span><span>{fmt(viewModalRecord.financeTotal)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">Outstanding:</span><span className="font-bold text-rose-600">{fmt(viewModalRecord.financeRemaining)}</span></div>
                  </div>
                </div>
              </div>

              {/* Goods and Container Statement Table */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="bg-slate-100/80 px-4 py-2.5 font-black uppercase tracking-wider text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200 flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Ship className="h-4 w-4 text-blue-600" />
                    Goods & Container Statement ({viewModalRecord.realRecords.length} Saved Entries)
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    Bill: {viewModalRecord.poNo}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:bg-slate-800/60 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3">SR#</th>
                        <th className="py-2.5 px-3">Container No</th>
                        <th className="py-2.5 px-3">Seal No</th>
                        <th className="py-2.5 px-3">Goods Name</th>
                        <th className="py-2.5 px-3">Brand</th>
                        <th className="py-2.5 px-3">Size</th>
                        <th className="py-2.5 px-2 text-center">Unit</th>
                        <th className="py-2.5 px-3 text-right">Loaded Qty</th>
                        <th className="py-2.5 px-3 text-right">Gross Wt (KG)</th>
                        <th className="py-2.5 px-3 text-right">Tare Wt (KG)</th>
                        <th className="py-2.5 px-3 text-right">Net Wt (KG)</th>
                        <th className="py-2.5 px-2 text-center">Purch Curr</th>
                        <th className="py-2.5 px-2 text-center">Fin Curr</th>
                        <th className="py-2.5 px-3">Loading Date</th>
                        <th className="py-2.5 px-3">Warehouse</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {viewModalRecord.realRecords.length === 0 ? (
                        <tr>
                          <td colSpan={16} className="py-6 text-center text-slate-400">
                            No container loading entries recorded yet. Pending initial dispatch.
                          </td>
                        </tr>
                      ) : (
                        viewModalRecord.realRecords.map((rec: any, recIdx: number) => {
                          const recPayload = rec.report_payload || {};
                          const recLoadedQty = Number(recPayload.loadedQuantity || rec.loaded_quantity || 0);
                          const recGross = Number(rec.gross_weight || recPayload.grossWeight || 0);
                          const recTare = Number(rec.tare_weight || recPayload.tareWeight || 0);
                          const recNet = Number(rec.net_weight || recPayload.netWeight || (recGross - recTare));
                          const recLoadDate = String(rec.loaded_at ? String(rec.loaded_at).slice(0, 10) : rec.created_at ? String(rec.created_at).slice(0, 10) : "—");

                          return (
                            <tr key={rec.id || recIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2.5 px-3 font-bold text-slate-400">{recIdx + 1}</td>
                              <td className="py-2.5 px-3 font-mono font-bold text-blue-700 dark:text-blue-400">{notRecorded(rec.container_number || recPayload.containerNumber)}</td>
                              <td className="py-2.5 px-3 font-mono">{notRecorded(rec.seal_number || recPayload.sealNumber)}</td>
                              <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-100">{notRecorded(recPayload.goodsName || rec.goods_name || viewModalRecord.goodsName)}</td>
                              <td className="py-2.5 px-3 text-slate-600">{notRecorded(recPayload.brand || viewModalRecord.brand)}</td>
                              <td className="py-2.5 px-3 text-slate-600">{notRecorded(recPayload.size || viewModalRecord.size)}</td>
                              <td className="py-2.5 px-2 text-center text-slate-500">{viewModalRecord.unit}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">{fmtQty(recLoadedQty)}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{fmt(recGross, 0)}</td>
                              <td className="py-2.5 px-3 text-right font-mono">{fmt(recTare, 0)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold">{fmt(recNet, 0)}</td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-indigo-600"><CurrencyName code={viewModalRecord.purchaseCurrency} /></td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-indigo-600"><CurrencyName code={viewModalRecord.financeCurrency} /></td>
                              <td className="py-2.5 px-3 font-mono">{recLoadDate}</td>
                              <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{notRecorded(rec.receiving_location || recPayload.warehouse || "Transit Yard")}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                                  {rec.loading_status ? String(rec.loading_status).toUpperCase() : "CONFIRMED"}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Record Summary Strip */}
              <div className="rounded-xl border border-blue-300 bg-gradient-to-r from-blue-50 to-indigo-50 p-4 shadow-xs dark:border-blue-900 dark:from-blue-950/40 dark:to-indigo-950/40">
                <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <div className="flex items-center gap-4">
                    <span className="font-black text-blue-900 dark:text-blue-100">SUMMARY:</span>
                    <span>Contract: <b className="font-mono">{fmtQty(viewModalRecord.contractQty)}</b> {viewModalRecord.unit}</span>
                    <span>Loaded: <b className="font-mono text-emerald-600">{fmtQty(viewModalRecord.loadedQty)}</b> {viewModalRecord.unit}</span>
                    <span>Remaining: <b className="font-mono text-rose-600">{fmtQty(viewModalRecord.remainingQty)}</b> {viewModalRecord.unit}</span>
                  </div>

                  <div className="flex items-center gap-4">
                    <span>Purchase: <b className="font-mono">{fmt(viewModalRecord.purchaseTotal)}</b> | Paid: <b className="font-mono text-emerald-600">{fmt(viewModalRecord.purchasePaid)}</b> | Bal: <b className="font-mono text-rose-600">{fmt(viewModalRecord.purchaseRemaining)} <CurrencyName code={viewModalRecord.purchaseCurrency} /></b></span>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="rounded bg-white px-2.5 py-1 text-xs font-black shadow-xs dark:bg-slate-900">
                      Status: <span className="text-blue-600">{viewModalRecord.loadingStatus}</span>
                    </span>
                    <span className="rounded bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-xs dark:bg-slate-900 dark:text-slate-300">
                      Next: {viewModalRecord.nextStep}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="border-t border-slate-200 px-6 py-3 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 flex justify-end shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setViewModalRecord(null)}
                className="font-bold"
              >
                {label("CLOSE")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

