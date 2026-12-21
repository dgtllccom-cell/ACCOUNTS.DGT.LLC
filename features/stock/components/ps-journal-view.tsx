"use client";

/**
 * P/S Journal — Purchase & Sales (Issue #263: /dashboard/stock/ps-journal)
 *
 * Inside the existing Stock menu:
 *   - Single "Search & Filter" dropdown button in header opening the reusable Advanced Search popup modal
 *   - Three upper summary cards: Purchase (P) [Green], Sales (S) [Red], Balance / Remaining Stock [Blue]
 *   - Country / Branch Summary table (with Country Wise / Branch Wise toggle)
 *   - Lot Wise Stock Register (every Lot Name clickable to open its Purchased Items & Sold Items report)
 *   - Enforces role-based permissions server-side on both register and lot detail views
 */

import { Fragment, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Building2,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe2,
  Loader2,
  MoreVertical,
  Package,
  Printer,
  Search,
  Ship,
  ShoppingCart,
  Warehouse,
  X,
} from "lucide-react";
import { DateRangePresetPicker, defaultAugToToday } from "@/components/stock/date-range-preset-picker";
import { WarehouseDetailWindowModal } from "@/features/stock/components/warehouse-register-modals";
import { apiFetch, apiGet } from "@/lib/api/client";
import type { SaleInvoiceTypeRow } from "@/lib/services/sale-invoice-types";
import { SavedText } from "@/components/i18n/saved-text";
import { LoadingSlipViewer, type LoadingSlipData } from "@/components/reports/loading-slip-viewer";
import { StockSummaryCard, UnitQtyChips } from "@/components/reports/stock-summary-card";
import { translateHeader } from "@/lib/i18n/table-headers";
import { translateValue } from "@/lib/i18n/table-values";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { UniversalPrintActionButton } from "@/components/reports/universal-print-action-button";
import type { BrandingScope } from "@/lib/reports/resolve-document-branding";
import type { TradeDocType, TradeTxnKind } from "@/lib/reports/trade-documents";
import type { LotStockStatementPayload } from "@/lib/services/lot-stock-statement-service";
import { printStore } from "@/lib/store/print-store";
import { renderLotStockStatementHtml } from "@/lib/stock/lot-stock-statement-html";
import { TradeDocumentCenter } from "@/features/reports/components/trade-document-center";
import {
  PsContainersSubTable,
  PsPurchaseEntryDetailModal,
  PsSalesEntryDetailModal,
  type LotDocActionKind,
} from "@/features/stock/components/ps-lot-stock-report-modals";
import {
  StockAdvancedSearchModal,
  countActivePsFilters,
  defaultPsFilters,
} from "@/features/stock/components/stock-advanced-search-modal";
import type { PsFilterOptionSet } from "@/lib/services/ps-stock-journal-service";
import {
  addUnitQty,
  formatUnitQty,
  hasNegativeUnit,
  type PsAdvancedFilters,
  type PsCardSummary,
  type PsLotDetailView,
  type PsLotRow,
  type PsPlaceSummaryRow,
  type PsPurchasedDetailItem,
  type PsSaleItem,
  type UnitQty,
  type StockRoleTier,
} from "@/lib/stock/ps-journal-model";

interface PsJournalListResponse {
  mode: "ps_journal";
  role: StockRoleTier;
  cards: {
    purchase: PsCardSummary;
    sales: PsCardSummary;
    balance: PsCardSummary;
  };
  countrySummary: PsPlaceSummaryRow[];
  branchSummary: PsPlaceSummaryRow[];
  lots: PsLotRow[];
  pagination: {
    page: number;
    limit: number;
    totalRecords: number;
    totalPages: number;
  };
  filterOptions: PsFilterOptionSet;
}

interface PsLotDetailResponse {
  mode: "lot_detail";
  role: StockRoleTier;
  detail: PsLotDetailView;
  invoiceTypes?: SaleInvoiceTypeRow[];
  canEditInvoiceType?: boolean;
  canViewFinancials?: boolean;
  filterOptions: PsFilterOptionSet;
}

interface LotEntryDocumentResponse {
  mode: "entry_document";
  entryKind: "purchase_booking" | "local_purchase" | "sales_order";
  txnKind: TradeTxnKind;
  source: "purchase_order" | "local_purchase" | "sales_order";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  record: Record<string, any>;
  scope: BrandingScope;
  loadingSlip: LoadingSlipData;
}

const fmtNum = (v: number, digits = 2) =>
  v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const fmtQtyPlain = (qty: number, unit: string, minus = false) => {
  const formatted = Math.abs(qty).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const prefix = minus && qty !== 0 ? "− " : "";
  return !unit || unit === "UNIT" ? `${prefix}${formatted}` : `${prefix}${formatted} ${unit}`;
};

const isZeroQtyMap = (qtyByUnit?: Record<string, number> | null) => {
  if (!qtyByUnit) return true;
  const vals = Object.values(qtyByUnit);
  return vals.length === 0 || vals.every((v) => Math.abs(v) < 1e-6);
};

export function PsJournalPurchaseSalesView({ lang: langProp }: { lang?: string }) {
  const s = useErpScreen("psj", langProp);
  const th = (label: string) => translateHeader(s.lang, label);
  // unit codes (BAG, BOX, CARTON …) in the selected language when the dictionary knows them
  const unitLabel = (unit: string) => translateHeader(s.lang, unit);
  const [data, setData] = useState<PsJournalListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<PsAdvancedFilters>({});
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Lot Detail Drilldown state
  const [activeLotKey, setActiveLotKey] = useState<string | null>(null);
  const [lotDetail, setLotDetail] = useState<PsLotDetailView | null>(null);
  const [invoiceTypes, setInvoiceTypes] = useState<SaleInvoiceTypeRow[]>([]);
  const [canEditInvoiceType, setCanEditInvoiceType] = useState(false);
  const [lotLoading, setLotLoading] = useState(false);
  const [lotError, setLotError] = useState<string | null>(null);
  const [lotSearch, setLotSearch] = useState("");
  const defaultRange = defaultAugToToday();
  const [lotDateFrom, setLotDateFrom] = useState(defaultRange.from);
  const [lotDateTo, setLotDateTo] = useState(defaultRange.to);
  const [expandedPurchaseIds, setExpandedPurchaseIds] = useState<Record<string, boolean>>({});
  const [expandedArrivalIds, setExpandedArrivalIds] = useState<Record<string, boolean>>({});
  const [expandedSaleIds, setExpandedSaleIds] = useState<Record<string, boolean>>({});
  const [expandedSaleLoadingIds, setExpandedSaleLoadingIds] = useState<Record<string, boolean>>({});
  const [lotMenuOpen, setLotMenuOpen] = useState(false);
  const [openDocMenuKey, setOpenDocMenuKey] = useState<string | null>(null);
  const [warehouseModal, setWarehouseModal] = useState<{ warehouseId: string; highlightOutgoing?: boolean } | null>(null);
  const [selectedPurchaseModal, setSelectedPurchaseModal] = useState<PsPurchasedDetailItem | null>(null);
  const [selectedSaleModal, setSelectedSaleModal] = useState<PsSaleItem | null>(null);
  const [savingInvoiceSaleId, setSavingInvoiceSaleId] = useState<string | null>(null);
  const [printingStatement, setPrintingStatement] = useState(false);
  const [docBusyKey, setDocBusyKey] = useState<string | null>(null);
  const [tradeDocModal, setTradeDocModal] = useState<{
    txnKind: TradeTxnKind;
    source: "purchase_order" | "local_purchase" | "sales_order";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    record: Record<string, any>;
    scope: BrandingScope;
    initialDocType: TradeDocType;
  } | null>(null);
  const [loadingSlipModal, setLoadingSlipModal] = useState<LoadingSlipData | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        mode: "ps_journal",
        page: String(page),
        limit: String(pageSize),
        lang: s.lang,
      });
      if (filters.countryId) qs.set("countryId", filters.countryId);
      if (filters.branchId) qs.set("branchId", filters.branchId);
      if (filters.warehouseId) qs.set("warehouseId", filters.warehouseId);
      if (filters.goods) qs.set("goods", filters.goods);
      if (filters.origin) qs.set("origin", filters.origin);
      if (filters.lot) qs.set("lot", filters.lot);
      if (filters.purchaseBill) qs.set("purchaseBill", filters.purchaseBill);
      if (filters.salesBill) qs.set("salesBill", filters.salesBill);
      if (filters.blNo) qs.set("blNo", filters.blNo);
      if (filters.containerNo) qs.set("containerNo", filters.containerNo);
      if (filters.stockStatus) qs.set("stockStatus", filters.stockStatus);
      if (filters.dateFrom) qs.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) qs.set("dateTo", filters.dateTo);

      const res = await apiGet<PsJournalListResponse>(`/api/erp/stock/ps-journal?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, s.lang]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadDetail = useCallback(async () => {
    if (!activeLotKey) return;
    setLotLoading(true);
    setLotError(null);
    try {
      const qs = new URLSearchParams({
        lotKey: activeLotKey,
        lang: s.lang,
      });
      if (filters.countryId) qs.set("countryId", filters.countryId);
      if (filters.branchId) qs.set("branchId", filters.branchId);
      if (lotSearch.trim()) qs.set("lotSearch", lotSearch.trim());
      if (lotDateFrom) qs.set("lotDateFrom", lotDateFrom);
      if (lotDateTo) qs.set("lotDateTo", lotDateTo);

      const res = await apiGet<PsLotDetailResponse>(`/api/erp/stock/ps-journal?${qs.toString()}`);
      setLotDetail(res.detail);
      setInvoiceTypes(res.invoiceTypes ?? []);
      setCanEditInvoiceType(Boolean(res.canEditInvoiceType));
    } catch (e) {
      setLotError(e instanceof Error ? e.message : String(e));
    } finally {
      setLotLoading(false);
    }
  }, [activeLotKey, filters.countryId, filters.branchId, lotSearch, lotDateFrom, lotDateTo, s.lang]);

  useEffect(() => {
    if (activeLotKey) {
      void loadDetail();
    }
  }, [activeLotKey, loadDetail]);

  const handlePrintLotStatement = useCallback(async () => {
    if (!activeLotKey || printingStatement) return;
    setPrintingStatement(true);
    setLotError(null);
    try {
      const qs = new URLSearchParams({
        lotKey: activeLotKey,
        lang: s.lang,
      });
      if (filters.countryId) qs.set("countryId", filters.countryId);
      if (filters.branchId) qs.set("branchId", filters.branchId);
      const res = await apiGet<{ mode: "lot_statement"; statement: LotStockStatementPayload }>(
        `/api/erp/stock/ps-journal/statement?${qs.toString()}`,
      );
      const st = res.statement;
      const html = renderLotStockStatementHtml(st, { lang: s.lang, orientation: "portrait" });
      const title = `${s.t("lss_title", "Lot Stock Statement")} — ${st.lot.lotNo}`;
      printStore.openPrint(html, title, {
        lang: s.lang,
        rebuild: ({ lang, orientation }) => renderLotStockStatementHtml(st, { lang, orientation }),
      });
    } catch (e) {
      setLotError(e instanceof Error ? e.message : String(e));
    } finally {
      setPrintingStatement(false);
    }
  }, [activeLotKey, filters.branchId, filters.countryId, printingStatement, s]);

  const handleInvoiceTypeChange = useCallback(
    async (sale: PsSaleItem, nextCode: string) => {
      if (!sale.salesOrderId || !nextCode) return;
      setSavingInvoiceSaleId(sale.id);
      setLotError(null);
      try {
        const res = await apiFetch<{
          invoiceTypeCode: string;
          invoiceTypeName: string;
          invoiceDocType: string;
        }>(`/api/erp/stock/ps-journal?lang=${encodeURIComponent(s.lang)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            salesOrderId: sale.salesOrderId,
            invoiceTypeCode: nextCode,
          }),
        });
        setLotDetail((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            soldItems: prev.soldItems.map((si) =>
              si.salesOrderId === sale.salesOrderId
                ? {
                    ...si,
                    invoiceTypeCode: res.invoiceTypeCode,
                    invoiceTypeName: res.invoiceTypeName,
                    invoiceDocType: res.invoiceDocType,
                  }
                : si,
            ),
          };
        });
      } catch (e) {
        setLotError(e instanceof Error ? e.message : String(e));
      } finally {
        setSavingInvoiceSaleId(null);
      }
    },
    [s.lang],
  );

  const openPurchaseEntryDocument = useCallback(
    async (item: PsPurchasedDetailItem, action: LotDocActionKind, docTypeOverride?: TradeDocType) => {
      if (!item.purchaseBillId || item.sourceKind === "opening_stock") return;
      const entryKind = item.sourceKind === "local_purchase" ? "local_purchase" : "purchase_booking";
      const busyId = `p:${item.chunkId}:${action}`;
      setDocBusyKey(busyId);
      setLotError(null);
      try {
        const qs = new URLSearchParams({
          entryKind,
          entryId: item.purchaseBillId,
          lang: s.lang,
        });
        if (item.loadingId) qs.set("loadingId", item.loadingId);
        const payload = await apiGet<LotEntryDocumentResponse>(
          `/api/erp/stock/ps-journal/statement?${qs.toString()}`,
        );
        if (action === "bill_of_loading") {
          setLoadingSlipModal(payload.loadingSlip);
        } else {
          setTradeDocModal({
            txnKind: payload.txnKind,
            source: payload.source,
            record: payload.record,
            scope: payload.scope,
            initialDocType:
              docTypeOverride ??
              (action === "packing_list"
                ? "packing_list"
                : entryKind === "local_purchase"
                  ? "purchase_invoice"
                  : "purchase_order"),
          });
        }
      } catch (e) {
        setLotError(e instanceof Error ? e.message : String(e));
      } finally {
        setDocBusyKey(null);
      }
    },
    [s.lang],
  );

  const openSaleEntryDocument = useCallback(
    async (sale: PsSaleItem, action: LotDocActionKind) => {
      if (!sale.salesOrderId) return;
      const busyId = `s:${sale.id}:${action}`;
      setDocBusyKey(busyId);
      setLotError(null);
      try {
        const qs = new URLSearchParams({
          entryKind: "sales_order",
          entryId: sale.salesOrderId,
          lang: s.lang,
        });
        const payload = await apiGet<LotEntryDocumentResponse>(
          `/api/erp/stock/ps-journal/statement?${qs.toString()}`,
        );
        if (action === "bill_of_loading") {
          setLoadingSlipModal(payload.loadingSlip);
        } else {
          const docType = (
            action === "packing_list"
              ? "packing_list"
              : sale.invoiceDocType || "sales_invoice"
          ) as TradeDocType;
          setTradeDocModal({
            txnKind: payload.txnKind,
            source: payload.source,
            record: payload.record,
            scope: payload.scope,
            initialDocType: docType,
          });
        }
      } catch (e) {
        setLotError(e instanceof Error ? e.message : String(e));
      } finally {
        setDocBusyKey(null);
      }
    },
    [s.lang],
  );

  const cards = data?.cards;
  const roleTier = data?.role ?? "super_admin";
  const showPlaceCard = roleTier === "super_admin" || roleTier === "country_admin";
  const isCountryCard = roleTier === "super_admin";
  const placeCardRows = isCountryCard ? (data?.countrySummary ?? []) : (data?.branchSummary ?? []);
  const lots = data?.lots ?? [];
  const activeCount = countActivePsFilters(filters, data?.filterOptions);

  const registerPrintConfig = () => ({
    moduleType: "register" as const,
    reportType: "register" as const,
    title: s.t("psj_title", "P/S Journal — Purchase & Sales"),
    subtitle: s.t("psj_lot_table_title", "Lot Wise Stock Register"),
    lang: s.lang,
    orientation: "landscape" as const,
    kpis: cards
      ? [
          {
            label: `${s.t("card_purchase_bills", "Total Purchase Bills")}: ${cards.purchase.bills}`,
            value: `${formatUnitQty(cards.purchase.qtyByUnit)} · ${fmtNum(cards.purchase.netKg)} kg`,
            color: "emerald" as const,
          },
          {
            label: `${s.t("card_sales_bills", "Total Sales Bills")}: ${cards.sales.bills}`,
            value: `${formatUnitQty(cards.sales.qtyByUnit)} · ${fmtNum(cards.sales.netKg)} kg`,
            color: "red" as const,
          },
          {
            label: `${s.t("card_remaining_stock", "Remaining Stock")} (${s.t("lbl_lots", "Lots")}: ${cards.balance.lots})`,
            value: `${formatUnitQty(cards.balance.qtyByUnit)} · ${fmtNum(cards.balance.netKg)} kg`,
            color: "blue" as const,
          },
        ]
      : [],
    columns: [
      { key: "billNo", label: th("BILL NO.") },
      { key: "date", label: th("DATE") },
      { key: "entry", label: th("ENTRY") },
      { key: "lotName", label: s.t("col_lot_name", "Lot Name") },
      { key: "branchCode", label: th("BRANCH CODE") },
      { key: "goodsName", label: s.t("col_goods_name", "Goods Name") },
      { key: "brandSize", label: `${s.t("col_brand", "Brand")} / ${s.t("col_size", "Size")}` },
      { key: "origin", label: s.t("col_origin", "Origin") },
      { key: "pQty", label: s.t("col_p_qty", "P Qty"), align: "right" as const },
      { key: "pGross", label: s.t("col_p_gross", "P Gross (Kg)"), align: "right" as const },
      { key: "pNet", label: s.t("col_p_net", "P Net (Kg)"), align: "right" as const },
      { key: "sQty", label: s.t("col_s_qty", "S Qty"), align: "right" as const },
      { key: "sGross", label: s.t("col_s_gross", "S Gross (Kg)"), align: "right" as const },
      { key: "sNet", label: s.t("col_s_net", "S Net (Kg)"), align: "right" as const },
      { key: "balQty", label: s.t("col_bal_qty", "Bal Qty"), align: "right" as const },
      { key: "balGross", label: s.t("col_bal_gross", "Bal Gross (Kg)"), align: "right" as const },
      { key: "balNet", label: s.t("col_bal_net", "Bal Net (Kg)"), align: "right" as const },
    ],
    rows: lots.map((l) => ({
      billNo: l.purchaseBills.join(", ") || "—",
      date: l.purchaseDate || "—",
      entry: String(l.entryCount || 1),
      lotName: l.lotDisplayName || l.lotName,
      branchCode: l.branchCode,
      goodsName: l.goodsName,
      brandSize: [l.brand, l.size].filter(Boolean).join(" · ") || "—",
      origin: l.origin,
      pQty: formatUnitQty(l.pQtyByUnit),
      pGross: fmtNum(l.pGrossKg),
      pNet: fmtNum(l.pNetKg),
      sQty: formatUnitQty(l.sQtyByUnit),
      sGross: fmtNum(l.sGrossKg),
      sNet: fmtNum(l.sNetKg),
      balQty: formatUnitQty(l.balQtyByUnit),
      balGross: fmtNum(l.balGrossKg),
      balNet: fmtNum(l.balNetKg),
    })),
  });

  const lotDetailPrintConfig = () => {
    const d = lotDetail;
    return {
      moduleType: "register" as const,
      reportType: "register" as const,
      title: `${s.t("lot_detail_title", "Lot Stock Report")} — ${d?.lot.lotName ?? ""}`,
      subtitle: [d?.lot.goodsName, d?.lot.countryName, d?.lot.branchName].filter(Boolean).join(" · "),
      lang: s.lang,
      orientation: "landscape" as const,
      kpis: d
        ? [
            { label: s.t("band_purchase", "Purchase (P)"), value: `${formatUnitQty(d.lot.pQtyByUnit)} · ${fmtNum(d.lot.pNetKg)} kg`, color: "emerald" as const },
            { label: s.t("band_sales", "Sales (S)"), value: `${formatUnitQty(d.lot.sQtyByUnit)} · ${fmtNum(d.lot.sNetKg)} kg`, color: "red" as const },
            { label: s.t("band_balance", "Balance"), value: `${formatUnitQty(d.lot.balQtyByUnit)} · ${fmtNum(d.lot.balNetKg)} kg`, color: "blue" as const },
          ]
        : [],
      columns: [
        { key: "side", label: s.t("col_entry_type", "Type") },
        { key: "ref", label: s.t("col_entry_ref", "Entry Reference") },
        { key: "date", label: s.t("col_date", "Date") },
        { key: "account", label: s.t("col_account", "Account No. / Name") },
        { key: "goods", label: s.t("col_goods_name", "Goods Name") },
        { key: "size", label: s.t("col_size", "Size") },
        { key: "brand", label: s.t("col_brand", "Brand") },
        { key: "origin", label: s.t("col_origin", "Origin") },
        { key: "qty", label: s.t("lbl_qty", "Qty"), align: "right" as const },
        { key: "gross", label: s.t("lbl_gross_wt_kg", "Gross Wt (Kg)"), align: "right" as const },
        { key: "net", label: s.t("lbl_net_wt_kg", "Net Wt (Kg)"), align: "right" as const },
      ],
      rows: [
        ...(d?.purchasedItems ?? []).map((p) => ({
          side: `[P] ${p.entryType}`,
          ref: p.entryRef,
          date: p.date ?? "—",
          account: [p.accountNo, p.accountName].filter((x) => x && x !== "—").join(" · ") || "—",
          goods: p.goodsName,
          size: p.size,
          brand: p.brand,
          origin: p.origin,
          qty: fmtQtyPlain(p.qty, p.unit),
          gross: fmtNum(p.grossKg),
          net: fmtNum(p.netKg),
        })),
        ...(d?.soldItems ?? []).map((si) => ({
          side: `[S] ${si.saleType}`,
          ref: si.salesBillNo,
          date: si.date ?? "—",
          account: [si.accountNo, si.accountName].filter((x) => x && x !== "—").join(" · ") || "—",
          goods: si.goodsName,
          size: si.size || "—",
          brand: si.brand || "—",
          origin: si.origin || "—",
          qty: fmtQtyPlain(si.qty, si.unit),
          gross: fmtNum(si.grossKg),
          net: fmtNum(si.netKg),
        })),
      ],
    };
  };

  // ── LOT DETAIL DRILLDOWN VIEW (Summary on Left, Compare Strip + Purchased Items + Sold Items on Right) ──
  if (activeLotKey) {
    const lot = lotDetail?.lot;
    const hasSalesQty = lot ? Object.values(lot.sQtyByUnit).some((q) => Math.abs(q) > 0) : false;
    const purchasedList = lotDetail?.purchasedItems ?? [];
    const soldList = lotDetail?.soldItems ?? [];
    const lotBalZero = lot ? isZeroQtyMap(lot.balQtyByUnit) && Math.abs(lot.balNetKg) < 0.01 : true;
    const mainUnit = purchasedList[0]?.unit || Object.keys(lot?.pQtyByUnit ?? {})[0] || "BOX";

    // Compare Strip aggregates from real purchased entries
    const bookedQty = purchasedList.reduce((sum, p) => sum + p.qty, 0);
    const bookedGross = purchasedList.reduce((sum, p) => sum + p.grossKg, 0);
    const bookedNet = purchasedList.reduce((sum, p) => sum + p.netKg, 0);
    const inTransitQty = purchasedList.reduce((sum, p) => sum + (p.inTransitQty ?? 0), 0);
    const inTransitGross = bookedQty > 0 ? (inTransitQty / bookedQty) * bookedGross : 0;
    const inTransitNet = bookedQty > 0 ? (inTransitQty / bookedQty) * bookedNet : 0;
    const receivedQty = Math.max(0, bookedQty - inTransitQty);
    const receivedGross = Math.max(0, bookedGross - inTransitGross);
    const receivedNet = Math.max(0, bookedNet - inTransitNet);

    // Where is the goods now summary figures
    const soldDeliveredQty = soldList
      .filter((si) => !String(si.loadingNo || "").toLowerCase().includes("pending"))
      .reduce((sum, si) => sum + si.qty, 0);
    const soldOnWayQty = Math.max(
      0,
      soldList.reduce((sum, si) => sum + si.qty, 0) - soldDeliveredQty,
    );
    const warehouseBalanceQty = Math.max(0, receivedQty - (soldDeliveredQty + soldOnWayQty));
    const ourStockQty = warehouseBalanceQty + inTransitQty;
    const currentPositions = lot?.managedPositions;
    const atWarehouse = new Map<string, { name: string; quantities: UnitQty }>();
    const transitUnits: UnitQty = {};
    const ourStockUnits: UnitQty = {};
    for (const position of currentPositions ?? []) {
      if (position.state === "in_transit" || position.state === "loading") {
        addUnitQty(transitUnits, position.unit, position.qty);
        addUnitQty(ourStockUnits, position.unit, position.qty);
      } else if (position.warehouseId) {
        const group = atWarehouse.get(position.warehouseId) ?? { name: position.warehouseName, quantities: {} };
        addUnitQty(group.quantities, position.unit, position.qty);
        addUnitQty(ourStockUnits, position.unit, position.qty);
        atWarehouse.set(position.warehouseId, group);
      }
    }

    const exportLotCsv = () => {
      if (!lot) return;
      const lines = [
        ["Section", "Entry", "Date", "Account", "Goods", "Qty", "Unit", "Gross (Kg)", "Net (Kg)", "Status/Warehouse"].join(","),
        ...purchasedList.map((p) =>
          [
            "Purchase",
            `"${p.entryRef}"`,
            p.date ?? "",
            `"${p.purchaseAccountNo} ${p.purchaseAccountName}"`,
            `"${p.goodsName}"`,
            p.qty,
            p.unit,
            p.grossKg,
            p.netKg,
            `"${p.warehouseName || lot.warehouseName || ""}"`,
          ].join(","),
        ),
        ...soldList.map((si) =>
          [
            "Sale",
            `"${si.salesBillNo}"`,
            si.date ?? "",
            `"${si.accountNo} ${si.accountName}"`,
            `"${si.goodsName}"`,
            -si.qty,
            si.unit,
            si.grossKg,
            si.netKg,
            `"${si.warehouseName || ""}"`,
          ].join(","),
        ),
      ];
      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lot-stock-${lot.lotDisplayName || lot.lotName}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    };

    return (
      <div
        dir={s.dir}
        data-page-chrome="true"
        data-testid="psj-lot-detail"
        className="w-full max-w-none space-y-4 overflow-x-hidden p-2.5 text-slate-800 sm:p-4 dark:text-slate-100"
      >
        {/* Header: Back + Lot Name + ONE Date Range Picker + 3-dot Menu */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="psj-lot-back"
              onClick={() => {
                setActiveLotKey(null);
                setLotDetail(null);
                setLotSearch("");
                const dr = defaultAugToToday();
                setLotDateFrom(dr.from);
                setLotDateTo(dr.to);
                setExpandedPurchaseIds({});
                setExpandedArrivalIds({});
                setExpandedSaleIds({});
                setExpandedSaleLoadingIds({});
                setSelectedPurchaseModal(null);
                setSelectedSaleModal(null);
                setLotMenuOpen(false);
                setOpenDocMenuKey(null);
              }}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-black text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <ArrowLeft className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden />
              <span>{s.t("btn_back", "Back")}</span>
            </button>
            <div>
              <div className="text-[11px] font-semibold text-slate-500">
                {s.t("psj_title", "P/S Journal — Purchase & Sales")} › {s.t("lot_detail_title", "Lot Stock Report")}
              </div>
              <h1 className="font-mono text-lg font-black text-blue-800 dark:text-blue-300" dir="ltr">
                {lot?.lotDisplayName || lot?.lotName || activeLotKey}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Keep search accessible inside both quick bar & 3-dot menu so direct test automation & desktop users reach it cleanly */}
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="text"
                data-testid="psj-lot-search"
                value={lotSearch}
                onChange={(e) => setLotSearch(e.target.value)}
                placeholder={s.t("ph_lot_detail_search", "Search bill, account, B/L, container...")}
                className="h-9 w-52 rounded-xl border border-slate-300 bg-white pe-2.5 ps-8 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <DateRangePresetPicker
              dateFrom={lotDateFrom}
              dateTo={lotDateTo}
              onChange={(from, to) => {
                setLotDateFrom(from);
                setLotDateTo(to);
              }}
              tr={(k, fb) => s.t(k, fb)}
            />

            <button
              type="button"
              data-testid="psj-print-lot-btn"
              disabled={printingStatement || !lot}
              onClick={() => void handlePrintLotStatement()}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl bg-blue-900 px-3.5 text-xs font-black text-white shadow-xs hover:bg-blue-950 disabled:opacity-50 dark:bg-blue-700 dark:hover:bg-blue-600"
            >
              {printingStatement ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Printer className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{s.t("btn_print_lot", "Print lot")}</span>
            </button>

            {/* 3-dot menu: Search + Date range presets + Print lot + Export to Excel */}
            <div className="relative">
              <button
                type="button"
                data-testid="psj-lot-3dot"
                aria-label={s.t("col_actions", "Actions")}
                onClick={() => setLotMenuOpen((v) => !v)}
                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <MoreVertical className="h-4 w-4" aria-hidden />
              </button>
              {lotMenuOpen && (
                <div className="fixed inset-x-3 top-20 z-50 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-1.5 sm:w-[370px] dark:border-slate-700 dark:bg-slate-900">
                  <div>
                    <div className="mb-1 text-[10px] font-black uppercase text-slate-400">
                      {s.t("lbl_search", "SEARCH")}
                    </div>
                    <input
                      type="text"
                      value={lotSearch}
                      onChange={(e) => setLotSearch(e.target.value)}
                      placeholder={s.t("ph_lot_detail_search", "Bill, account, B/L, container, truck...")}
                      className="min-h-[44px] sm:min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
                    <DateRangePresetPicker
                      dateFrom={lotDateFrom}
                      dateTo={lotDateTo}
                      onChange={(from, to) => {
                        setLotDateFrom(from);
                        setLotDateTo(to);
                        setLotMenuOpen(false);
                      }}
                      tr={(k, fb) => s.t(k, fb)}
                      inlinePanel
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setLotMenuOpen(false);
                        void handlePrintLotStatement();
                      }}
                      className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden />
                      <span>{s.t("btn_print_lot", "Print lot")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLotMenuOpen(false);
                        exportLotCsv();
                      }}
                      className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                      <span>{s.t("btn_export_excel", "Export to Excel")}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {lotError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {lotError}
          </div>
        ) : null}

        {lotLoading && !lotDetail ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : lot ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
            {/* LEFT: Lot Summary + Where Is The Goods Now + Balance By Purchase Entry */}
            <aside className="space-y-3">
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {s.t("lot_summary_heading", "LOT SUMMARY")}
                  </span>
                  <div className="mt-0.5 font-mono text-base font-black text-slate-950 dark:text-white" dir="ltr">
                    {lot.lotDisplayName || lot.lotName}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{lot.goodsName}</div>
                </div>

                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{s.t("f_country", "Country")}</dt>
                    <dd className="font-bold">{translateValue(s.lang, lot.countryName)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{s.t("f_branch", "Branch")}</dt>
                    <dd className="font-bold">{lot.branchName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{s.t("f_warehouse", "Warehouse")}</dt>
                    <dd className="font-bold">
                      {lot.warehouseId ? (
                        <button
                          type="button"
                          onClick={() => setWarehouseModal({ warehouseId: lot.warehouseId! })}
                          className="cursor-pointer font-bold text-blue-700 underline decoration-dotted hover:text-blue-900 dark:text-blue-300"
                        >
                          {lot.warehouseName || "—"}
                        </button>
                      ) : (
                        <span>{lot.warehouseName || "—"}</span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">{s.t("col_origin", "Origin")}</dt>
                    <dd className="font-bold">{translateValue(s.lang, lot.origin)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">
                      {s.t("col_brand", "Brand")} / {s.t("col_size", "Size")}
                    </dt>
                    <dd className="font-bold">
                      {[lot.brand !== "—" ? lot.brand : "", lot.size !== "—" ? translateValue(s.lang, lot.size) : ""]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </dd>
                  </div>
                </dl>

                {/* Green Purchase Summary */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between text-xs font-black text-emerald-800 dark:text-emerald-300">
                    <span>{s.t("band_purchase", "Purchase (P)")}</span>
                    <span>
                      {purchasedList.length} {s.t("lbl_entries", "entries")}
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-black text-emerald-700 dark:text-emerald-200" dir="ltr">
                    {formatUnitQty(lot.pQtyByUnit)}
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-300/80" dir="ltr">
                    <span>G: {fmtNum(lot.pGrossKg)} kg</span>
                    <span>N: {fmtNum(lot.pNetKg)} kg</span>
                  </div>
                </div>

                {/* Red Sales Summary (minus) */}
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/60 dark:bg-rose-950/30">
                  <div className="flex items-center justify-between text-xs font-black text-rose-800 dark:text-rose-300">
                    <span>{s.t("band_sales_minus", "Sales (S) — minus")}</span>
                    <span>
                      {soldList.length} {s.t("lbl_entries", "entries")}
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-black text-rose-700 dark:text-rose-200" dir="ltr">
                    {hasSalesQty ? `− ${formatUnitQty(lot.sQtyByUnit)}` : formatUnitQty(lot.sQtyByUnit)}
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] font-semibold text-rose-800/80 dark:text-rose-300/80" dir="ltr">
                    <span>G: {fmtNum(lot.sGrossKg)} kg</span>
                    <span>N: {fmtNum(lot.sNetKg)} kg</span>
                  </div>
                </div>

                {/* Transfers / Adjustments if non-zero */}
                {(Object.keys(lot.transferredQtyByUnit).length > 0 || Object.keys(lot.adjustedQtyByUnit).length > 0) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                    <div className="font-black text-amber-800 dark:text-amber-300">
                      {s.t("lbl_transfers_adjustments", "Transfers & Adjustments")}
                    </div>
                    {Object.keys(lot.transferredQtyByUnit).length > 0 && (
                      <div className="mt-1 flex justify-between">
                        <span>{s.t("lbl_transferred_out", "Branch Transfer Out")}</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {formatUnitQty(lot.transferredQtyByUnit)}
                        </span>
                      </div>
                    )}
                    {Object.keys(lot.adjustedQtyByUnit).length > 0 && (
                      <div className="mt-1 flex justify-between">
                        <span>{s.t("lbl_damage_loss", "Damage / Loss")}</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {formatUnitQty(lot.adjustedQtyByUnit)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Blue Balance Summary (shows NIL when empty) */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30">
                  <div className="text-xs font-black text-blue-800 dark:text-blue-300">
                    {s.t("band_balance", "Balance")} ({s.t("card_remaining_stock", "remaining stock")})
                  </div>
                  <div
                    data-testid="psj-lot-balance-value"
                    className={`mt-1.5 font-mono text-sm font-black ${
                      lot.hasNegativeBalance ? "text-rose-600 dark:text-rose-400" : "text-blue-800 dark:text-blue-200"
                    }`}
                    dir="ltr"
                  >
                    {lotBalZero ? "NIL" : formatUnitQty(lot.balQtyByUnit)}
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-blue-700/80 dark:text-blue-300/80">
                    = {s.t("lss_purchase_minus_sales", "Purchase − Sales")}
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] font-semibold text-blue-800/80 dark:text-blue-300/80" dir="ltr">
                    <span>G: {fmtNum(lot.balGrossKg)} kg</span>
                    <span>N: {fmtNum(lot.balNetKg)} kg</span>
                  </div>
                </div>

                {lot.hasNegativeBalance && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
                    <span>
                      {s.t(
                        "neg_balance_explain",
                        "Negative balance preserved: recorded sales or issues exceed the recorded purchased/loaded quantity on this lot.",
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* WHERE IS THE GOODS NOW Card */}
              <div
                data-testid="psj-where-is-goods"
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {s.t("psj_where_is_goods", "WHERE IS THE GOODS NOW")}
                </div>
                <dl className="space-y-1.5">
                  {currentPositions ? (
                    atWarehouse.size ? [...atWarehouse].map(([warehouseId, position]) => (
                      <div key={warehouseId} className="flex items-center justify-between gap-2" data-testid="psj-managed-warehouse-position">
                        <dt>
                          <button
                            type="button"
                            onClick={() => setWarehouseModal({ warehouseId })}
                            className="font-bold text-blue-700 underline decoration-dotted dark:text-blue-300"
                          >
                            {position.name || s.t("lbl_in_warehouse", "In warehouse")}
                          </button>
                        </dt>
                        <dd className="font-mono font-bold" dir="ltr">{formatUnitQty(position.quantities)}</dd>
                      </div>
                    )) : (
                      <div className="flex items-center justify-between gap-2">
                        <dt>{s.t("lbl_in_warehouse", "In warehouse")}</dt>
                        <dd className="font-mono font-bold" dir="ltr">0</dd>
                      </div>
                    )
                  ) : (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5">
                      <Warehouse className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
                      {lot.warehouseId ? (
                        <button
                          type="button"
                          onClick={() => setWarehouseModal({ warehouseId: lot.warehouseId! })}
                          className="cursor-pointer font-bold text-blue-700 underline decoration-dotted hover:text-blue-900 dark:text-blue-300"
                        >
                          {s.t("lbl_in_prefix", "In")} {lot.warehouseName || "Warehouse"}
                        </button>
                      ) : (
                        <span className="font-semibold">{s.t("lbl_in_warehouse", "In warehouse")}</span>
                      )}
                    </dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {warehouseBalanceQty <= 0 ? "NIL" : fmtQtyPlain(warehouseBalanceQty, mainUnit)}
                    </dd>
                  </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">
                      {s.t("psj_coming_to_us", "Coming to us (on the way)")}
                    </dt>
                    <dd className="font-mono font-bold text-amber-700" dir="ltr">
                      {currentPositions ? formatUnitQty(transitUnits) : inTransitQty <= 0 ? "0" : fmtQtyPlain(inTransitQty, mainUnit)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">
                      {s.t("psj_on_way_customer", "On the way to customer")}
                    </dt>
                    <dd className="font-mono font-bold text-blue-700" dir="ltr">
                      {fmtQtyPlain(soldOnWayQty, mainUnit)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">
                      {s.t("psj_delivered_customers", "Delivered to customers")}
                    </dt>
                    <dd className="font-mono font-bold text-rose-700" dir="ltr">
                      {fmtQtyPlain(soldDeliveredQty, mainUnit)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1.5 font-black dark:border-slate-700">
                    <dt>{s.t("psj_our_stock", "Our stock (warehouse + coming)")}</dt>
                    <dd className="font-mono text-slate-950 dark:text-white" dir="ltr">
                      {currentPositions ? formatUnitQty(ourStockUnits) : ourStockQty <= 0 ? "NIL" : fmtQtyPlain(ourStockQty, mainUnit)}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* BALANCE BY PURCHASE ENTRY Table */}
              <div
                data-testid="psj-balance-by-entry"
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                  {s.t("psj_balance_by_entry", "BALANCE BY PURCHASE ENTRY")}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="border-b border-slate-200 bg-slate-100/70 text-[10px] font-black uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800">
                      <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                        <th className="px-2.5 py-1.5 text-start">{s.t("col_entry", "ENTRY")}</th>
                        <th className="px-2.5 py-1.5 text-end">{s.t("wh_in", "IN")}</th>
                        <th className="px-2.5 py-1.5 text-end">{s.t("psj_sold", "SOLD")}</th>
                        <th className="px-2.5 py-1.5 text-end">{s.t("psj_left", "LEFT")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {purchasedList.flatMap((p) => {
                        const rows = p.arrivals && p.arrivals.length > 0 ? p.arrivals : [{
                          chunkId: p.chunkId,
                          entryRef: p.entryRef,
                          qty: p.qty,
                          soldAllocations: p.soldAllocations,
                          remainingQty: p.remainingQty,
                          inTransitQty: p.inTransitQty ?? 0,
                        }];
                        return rows.map((entry, idx) => {
                          const soldQty = entry.soldAllocations.reduce((sm, a) => sm + a.qty, 0);
                          const leftQty = Math.max(0, entry.remainingQty);
                          return (
                            <tr key={entry.chunkId} className="divide-x divide-slate-200 dark:divide-slate-800">
                              <td className="px-2.5 py-1.5 font-semibold">
                                <span dir="ltr">{rows.length > 1 ? `Entry ${idx + 1}` : entry.entryRef}</span>
                                {entry.inTransitQty > 0 && (
                                  <span className="ms-1 text-[10px] text-amber-700">(coming)</span>
                                )}
                              </td>
                              <td className="px-2.5 py-1.5 text-end font-mono" dir="ltr">
                                {entry.qty.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </td>
                              <td className="px-2.5 py-1.5 text-end font-mono text-rose-700" dir="ltr">
                                {soldQty.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </td>
                              <td className="px-2.5 py-1.5 text-end font-mono font-black text-blue-800 dark:text-blue-300" dir="ltr">
                                {leftQty <= 0 ? "NIL" : leftQty.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </aside>

            {/* RIGHT: Compare Strip + Purchased Items (3 levels) + Sold Items (3 levels) */}
            <div className="min-w-0 space-y-4">
              {/* 1. Purchased Items Container + Compare Strip */}
              <section className="overflow-hidden rounded-2xl border border-emerald-300 bg-white shadow-xs dark:border-emerald-900/60 dark:bg-slate-900">
                <div className="flex items-center justify-between bg-emerald-700 px-4 py-2.5 text-white">
                  <h2 className="text-xs font-black uppercase tracking-wider">
                    {s.t("sec_purchased_items", "PURCHASED ITEMS")}
                  </h2>
                  <span className="text-[11px] font-bold">
                    {purchasedList.length} {s.t("lbl_purchases", "purchases")} · {purchasedList.reduce((n, p) => n + (p.arrivals?.length || 1), 0)} {s.t("lbl_entries", "entries")}
                  </span>
                </div>

                {/* 4-Box Compare Strip */}
                <div
                  data-testid="psj-compare-strip"
                  className="grid grid-cols-1 gap-2 border-b border-emerald-200 bg-emerald-50/40 p-3 sm:grid-cols-2 xl:grid-cols-4 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                >
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="text-[10px] font-black uppercase text-slate-400">
                      {s.t("cmp_booked", "BOOKED (PURCHASE)")}
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-black text-slate-950 dark:text-white" dir="ltr">
                      {fmtQtyPlain(bookedQty, mainUnit)}
                    </div>
                    <div className="text-[10px] text-slate-500" dir="ltr">
                      G {fmtNum(bookedGross)} · N {fmtNum(bookedNet)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="text-[10px] font-black uppercase text-slate-400">
                      {s.t("cmp_loaded_sent", "LOADED / SENT (ALL ENTRIES)")}
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-black text-slate-950 dark:text-white" dir="ltr">
                      {fmtQtyPlain(bookedQty, mainUnit)}
                    </div>
                    <div className="text-[10px] text-slate-500" dir="ltr">
                      G {fmtNum(bookedGross)} · N {fmtNum(bookedNet)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-white p-2.5 dark:border-emerald-900/50 dark:bg-slate-900">
                    <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">
                      {s.t("cmp_received_wh", "RECEIVED IN WAREHOUSE")}
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-black text-emerald-800 dark:text-emerald-300" dir="ltr">
                      {fmtQtyPlain(receivedQty, mainUnit)}
                    </div>
                    <div className="text-[10px] text-slate-500" dir="ltr">
                      G {fmtNum(receivedGross)} · N {fmtNum(receivedNet)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-white p-2.5 dark:border-amber-900/50 dark:bg-slate-900">
                    <div className="text-[10px] font-black uppercase text-rose-700 dark:text-rose-400">
                      {s.t("cmp_still_coming", "STILL ON THE WAY / TO COME")}
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-sm font-black ${
                        inTransitQty > 0 ? "text-rose-700 dark:text-rose-400" : "text-slate-700 dark:text-slate-300"
                      }`}
                      dir="ltr"
                    >
                      {fmtQtyPlain(inTransitQty, mainUnit)}
                    </div>
                    <div className="text-[10px] text-slate-500" dir="ltr">
                      G {fmtNum(inTransitGross)} · N {fmtNum(inTransitNet)}
                    </div>
                  </div>
                </div>

                {/* Purchased Items Table */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1140px] border-collapse text-xs" data-testid="psj-lot-purchased-table">
                    <thead className="border-b border-emerald-200 bg-emerald-50/80 text-[10.5px] font-black uppercase text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <tr className="divide-x divide-emerald-200 dark:divide-emerald-900/50">
                        <th className="px-2.5 py-2 text-start">{s.t("col_purchase_entry", "PURCHASE ENTRY")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_date", "DATE")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_purchase_account", "PURCHASE ACCOUNT NO. / NAME")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_supplier_shipper", "SUPPLIER (SHIPPER)")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_bl_containers", "B/L NO. · CONTAINERS")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_goods_name", "GOODS")}</th>
                        <th className="px-2.5 py-2 text-end">{s.t("col_booked_qty", "BOOKED QTY")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_received_coming", "RECEIVED / COMING")}</th>
                        <th className="px-2.5 py-2 text-center">{s.t("col_status", "STATUS")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_documents", "DOCUMENTS")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {purchasedList.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-6 text-center text-slate-400">
                            {s.t("no_purchased_items", "No purchased item entries recorded on this lot.")}
                          </td>
                        </tr>
                      ) : (
                        purchasedList.map((p) => {
                          const isExpanded = Boolean(expandedPurchaseIds[p.chunkId]);
                          const cntCount = p.containers?.length ?? 0;
                          const canOpenDoc = Boolean(p.purchaseBillId && p.sourceKind !== "opening_stock");
                          const arrivals = p.arrivals && p.arrivals.length > 0 ? p.arrivals : [];
                          const pInTransit = p.inTransitQty ?? 0;
                          const pReceived = Math.max(0, p.qty - pInTransit);
                          const pPct = p.qty > 0 ? Math.min(100, Math.round((pReceived / p.qty) * 100)) : 100;
                          const pStatus =
                            pInTransit <= 0 ? "RECEIVED" : pReceived <= 0 ? "ON THE WAY" : "MIXED";
                          const docMenuKey = `p:${p.chunkId}`;

                          return (
                            <Fragment key={p.chunkId}>
                              <tr className="divide-x divide-slate-200 hover:bg-emerald-50/30 dark:divide-slate-800 dark:hover:bg-slate-800/40">
                                <td className="whitespace-nowrap px-2.5 py-2">
                                  <div className="flex items-start gap-1.5">
                                    <button
                                      type="button"
                                      aria-label={s.t("btn_toggle_containers", "Toggle containers")}
                                      onClick={() =>
                                        setExpandedPurchaseIds((prev) => ({
                                          ...prev,
                                          [p.chunkId]: !prev[p.chunkId],
                                        }))
                                      }
                                      className="mt-0.5 cursor-pointer rounded p-0.5 text-slate-500 hover:bg-emerald-100 hover:text-emerald-800 dark:hover:bg-slate-800"
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronRight className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} />
                                      )}
                                    </button>
                                    <div>
                                      <button
                                        type="button"
                                        data-testid={`psj-open-purchase-${p.entryRef}`}
                                        onClick={() => setSelectedPurchaseModal(p)}
                                        className="cursor-pointer font-mono font-black text-emerald-800 underline decoration-dotted hover:text-emerald-950 dark:text-emerald-300"
                                        dir="ltr"
                                      >
                                        {p.entryRef}
                                      </button>
                                      <div className="text-[10px] font-semibold text-slate-500">{p.entryType}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px]" dir="ltr">
                                  {p.date ?? "—"}
                                </td>
                                <td className="px-2.5 py-2">
                                  {p.purchaseAccountNo && p.purchaseAccountNo !== "—" ? (
                                    <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200" dir="ltr">
                                      {p.purchaseAccountNo}
                                    </div>
                                  ) : null}
                                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                                    <SavedText value={p.purchaseAccountName} lang={s.lang} kind="name" fallback="—" />
                                  </div>
                                </td>
                                <td className="px-2.5 py-2">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    <SavedText value={p.supplierName} lang={s.lang} kind="name" fallback="—" />
                                  </div>
                                  {p.supplierAccountNo && p.supplierAccountNo !== "—" ? (
                                    <div className="font-mono text-[10px] text-slate-500" dir="ltr">
                                      {p.supplierAccountNo}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-[11px]" dir="ltr">
                                  {p.blNo && p.blNo !== "—" ? (
                                    <div className="font-mono font-bold text-slate-800 dark:text-slate-200">{p.blNo}</div>
                                  ) : p.loadingNo ? (
                                    <div className="font-mono font-bold text-slate-800 dark:text-slate-200">{p.loadingNo}</div>
                                  ) : null}
                                  {cntCount > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedPurchaseIds((prev) => ({
                                          ...prev,
                                          [p.chunkId]: !prev[p.chunkId],
                                        }))
                                      }
                                      className="mt-0.5 inline-flex cursor-pointer items-center rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    >
                                      {cntCount} {s.t("lss_containers", "containers")}
                                    </button>
                                  ) : null}
                                </td>
                                <td className="px-2.5 py-2">
                                  <div className="font-bold text-slate-900 dark:text-slate-100">{p.goodsName}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {[
                                      p.size && p.size !== "—" ? p.size : "",
                                      p.brand && p.brand !== "—" ? p.brand : "",
                                      p.origin && p.origin !== "—" ? p.origin : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ") || "—"}
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-end font-mono" dir="ltr">
                                  <div className="font-black text-emerald-700 dark:text-emerald-300">
                                    {fmtQtyPlain(p.qty, p.unit, false)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    G: {fmtNum(p.grossKg)} · N: {fmtNum(p.netKg)}
                                  </div>
                                </td>
                                <td className="min-w-[140px] px-2.5 py-2">
                                  <div className="flex justify-between gap-2 font-mono text-[10.5px]" dir="ltr">
                                    <span className="font-bold text-emerald-700">✓ {pReceived.toLocaleString("en-US")}</span>
                                    <span className="font-bold text-rose-600">{pInTransit > 0 ? pInTransit.toLocaleString("en-US") : "0"}</span>
                                  </div>
                                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-rose-200">
                                    <div className="h-full bg-emerald-600" style={{ width: `${pPct}%` }} />
                                  </div>
                                </td>
                                <td className="px-2.5 py-2 text-center">
                                  <span
                                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                      pStatus === "RECEIVED"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : pStatus === "ON THE WAY"
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-rose-100 text-rose-800"
                                    }`}
                                  >
                                    {pStatus}
                                  </span>
                                </td>
                                <td className="relative px-2.5 py-2">
                                  <button
                                    type="button"
                                    disabled={!canOpenDoc || Boolean(docBusyKey)}
                                    onClick={() =>
                                      setOpenDocMenuKey((prev) => (prev === docMenuKey ? null : docMenuKey))
                                    }
                                    className="inline-flex min-h-[36px] sm:min-h-[28px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                  >
                                    <span>{s.t("col_documents", "Documents")}</span>
                                    <ChevronDown className="h-3 w-3" aria-hidden />
                                  </button>
                                  {openDocMenuKey === docMenuKey && (
                                    <div className="absolute end-2 top-full z-30 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openPurchaseEntryDocument(p, "primary_doc", "purchase_order");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-slate-800"
                                      >
                                        <FileText className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
                                        <span>{s.t("doc_purchase_booking", "Purchase Booking")}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openPurchaseEntryDocument(p, "packing_list", "packing_list");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <Package className="h-3.5 w-3.5 text-slate-700" aria-hidden />
                                        <span>{s.t("doc_packing_list", "Packing list")}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openPurchaseEntryDocument(p, "bill_of_loading");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-blue-50 dark:hover:bg-slate-800"
                                      >
                                        <Ship className="h-3.5 w-3.5 text-blue-700" aria-hidden />
                                        <span>{s.t("doc_bill_of_loading", "Bill of Loading")}</span>
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>

                              {/* LEVEL 2: Entries (Arrivals) + LEVEL 3: Containers / Trucks */}
                              {isExpanded && (
                                <tr>
                                  <td colSpan={10} className="bg-slate-50/90 p-3 dark:bg-slate-950/50">
                                    {arrivals.length > 0 ? (
                                      <div className="overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                                        <div className="border-b border-slate-200 bg-slate-100 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:border-slate-700 dark:bg-slate-800">
                                          {s.t("psj_entries_arrivals", "ENTRIES (ARRIVALS)")} — {p.entryRef}
                                        </div>
                                        <table className="w-full border-collapse text-[11px]">
                                          <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-black uppercase text-slate-500 dark:border-slate-700 dark:bg-slate-800/50">
                                            <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                                              <th className="px-2.5 py-1.5 text-start">{s.t("col_entry", "ENTRY")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("col_date", "DATE")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("psj_came_in", "CAME IN")}</th>
                                              <th className="px-2.5 py-1.5 text-end">{s.t("lbl_qty", "QUANTITY")}</th>
                                              <th className="px-2.5 py-1.5 text-end">{s.t("col_gross_net_kg", "GROSS / NET (KG)")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("psj_where_now", "WHERE THE GOODS ARE NOW")}</th>
                                              <th className="px-2.5 py-1.5 text-center">{s.t("col_status", "STATUS")}</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                            {arrivals.map((arr, aIdx) => {
                                              const arrOpen = Boolean(expandedArrivalIds[arr.chunkId] ?? arrivals.length === 1);
                                              const arrStatus = arr.inTransitQty > 0 ? "ON THE WAY" : "RECEIVED";
                                              return (
                                                <Fragment key={arr.chunkId}>
                                                  <tr
                                                    onClick={() =>
                                                      setExpandedArrivalIds((prev) => ({
                                                        ...prev,
                                                        [arr.chunkId]: !arrOpen,
                                                      }))
                                                    }
                                                    className="cursor-pointer divide-x divide-slate-200 hover:bg-blue-50/40 dark:divide-slate-800 dark:hover:bg-slate-800/50"
                                                  >
                                                    <td className="px-2.5 py-1.5 font-mono font-bold text-blue-700">
                                                      {arrOpen ? "▾" : "▸"} Entry {aIdx + 1}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 font-mono" dir="ltr">{arr.date || p.date || "—"}</td>
                                                    <td className="px-2.5 py-1.5" dir="ltr">
                                                      {arr.containers.length > 0
                                                        ? `${arr.containers.length} ${s.t("lss_containers", "containers")}`
                                                        : arr.containerNo || "—"}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-end font-mono font-black" dir="ltr">
                                                      {fmtQtyPlain(arr.qty, p.unit)}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-end font-mono" dir="ltr">
                                                      G: {fmtNum(arr.grossKg)} · N: {fmtNum(arr.netKg)}
                                                    </td>
                                                    <td className="px-2.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                                                      {arr.warehouseId ? (
                                                        <button
                                                          type="button"
                                                          onClick={() => setWarehouseModal({ warehouseId: arr.warehouseId! })}
                                                          className="cursor-pointer font-bold text-blue-700 underline decoration-dotted hover:text-blue-900"
                                                        >
                                                          {arr.warehouseName || "Warehouse"}
                                                        </button>
                                                      ) : (
                                                        <span>{arr.warehouseName || "—"}</span>
                                                      )}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-center">
                                                      <span
                                                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                                                          arrStatus === "RECEIVED"
                                                            ? "bg-emerald-100 text-emerald-800"
                                                            : "bg-amber-100 text-amber-800"
                                                        }`}
                                                      >
                                                        {arrStatus}
                                                      </span>
                                                    </td>
                                                  </tr>
                                                  {arrOpen && (
                                                    <tr>
                                                      <td colSpan={7} className="bg-slate-50/70 p-2.5 dark:bg-slate-950/60">
                                                        <PsContainersSubTable
                                                          containers={arr.containers}
                                                          isMinus={false}
                                                          tr={(k, fb) => s.t(k, fb)}
                                                        />
                                                      </td>
                                                    </tr>
                                                  )}
                                                </Fragment>
                                              );
                                            })}
                                            <tr className="bg-slate-100 font-black dark:bg-slate-800/80">
                                              <td colSpan={3} className="px-2.5 py-1.5 text-end uppercase">
                                                {s.t("psj_total_all_entries", "TOTAL OF ALL ENTRIES")}
                                              </td>
                                              <td className="px-2.5 py-1.5 text-end font-mono" dir="ltr">
                                                {fmtQtyPlain(p.qty, p.unit)}
                                              </td>
                                              <td className="px-2.5 py-1.5 text-end font-mono" dir="ltr">
                                                G: {fmtNum(p.grossKg)} · N: {fmtNum(p.netKg)}
                                              </td>
                                              <td colSpan={2}></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </div>
                                    ) : (
                                      <PsContainersSubTable
                                        containers={p.containers}
                                        isMinus={false}
                                        tr={(k, fb) => s.t(k, fb)}
                                      />
                                    )}
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 2. Sold Items Table (Red — minus, 3 levels) */}
              <section className="overflow-hidden rounded-2xl border border-rose-300 bg-white shadow-xs dark:border-rose-900/60 dark:bg-slate-900">
                <div className="flex items-center justify-between bg-rose-700 px-4 py-2.5 text-white">
                  <h2 className="text-xs font-black uppercase tracking-wider">
                    {s.t("sec_sold_items_minus", "SOLD ITEMS (GOODS OUT · MINUS)")}
                  </h2>
                  <span className="text-[11px] font-bold">
                    {soldList.length} {s.t("lbl_sales", "sales")} · {formatUnitQty(lot.sQtyByUnit)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1220px] border-collapse text-xs" data-testid="psj-lot-sold-table">
                    <thead className="border-b border-rose-200 bg-rose-50/80 text-[10.5px] font-black uppercase text-rose-950 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
                      <tr className="divide-x divide-rose-200 dark:divide-rose-900/50">
                        <th className="px-2.5 py-2 text-start">{s.t("col_sales_entry", "SALES ENTRY")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_date", "DATE")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_customer", "CUSTOMER ACCOUNT NO. / NAME")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_notify_party", "NOTIFY PARTY")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_linked_purchase", "LINKED PURCHASE")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_loading_bl", "B/L")}</th>
                        <th className="px-2.5 py-2 text-end">{s.t("col_qty_out", "QTY OUT")}</th>
                        <th className="px-2.5 py-2 text-end">{s.t("col_gross_net_kg", "GROSS / NET (KG)")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_invoice_type", "INVOICE")}</th>
                        <th className="px-2.5 py-2 text-center">{s.t("col_status", "STATUS")}</th>
                        <th className="px-2.5 py-2 text-start">{s.t("col_documents", "DOCUMENTS")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {soldList.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="p-6 text-center text-slate-400">
                            {s.t("no_sold_items", "No sales recorded against this lot yet.")}
                          </td>
                        </tr>
                      ) : (
                        soldList.map((si) => {
                          const isExpanded = Boolean(expandedSaleIds[si.id]);
                          const canOpenDoc = Boolean(si.salesOrderId);
                          const selectedCode =
                            si.invoiceTypeCode ||
                            invoiceTypes.find((t) => t.name === si.invoiceTypeName)?.code ||
                            invoiceTypes[0]?.code ||
                            "";
                          const loadings = si.loadings && si.loadings.length > 0 ? si.loadings : [];
                          const docMenuKey = `s:${si.id}`;

                          return (
                            <Fragment key={si.id}>
                              <tr className="divide-x divide-slate-200 hover:bg-rose-50/30 dark:divide-slate-800 dark:hover:bg-slate-800/40">
                                <td className="whitespace-nowrap px-2.5 py-2">
                                  <div className="flex items-start gap-1.5">
                                    <button
                                      type="button"
                                      aria-label={s.t("btn_toggle_containers", "Toggle containers")}
                                      onClick={() =>
                                        setExpandedSaleIds((prev) => ({
                                          ...prev,
                                          [si.id]: !prev[si.id],
                                        }))
                                      }
                                      className="mt-0.5 cursor-pointer rounded p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-800 dark:hover:bg-slate-800"
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronRight className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} />
                                      )}
                                    </button>
                                    <div>
                                      <button
                                        type="button"
                                        data-testid={`psj-open-sale-${si.salesBillNo}`}
                                        onClick={() => setSelectedSaleModal(si)}
                                        className="cursor-pointer font-mono font-black text-rose-700 underline decoration-dotted hover:text-rose-950 dark:text-rose-300"
                                        dir="ltr"
                                      >
                                        {si.salesBillNo}
                                      </button>
                                      <div className="text-[10px] font-semibold text-slate-500">{si.saleType}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px]" dir="ltr">
                                  {si.date ?? "—"}
                                </td>
                                <td className="px-2.5 py-2">
                                  {si.accountNo && si.accountNo !== "—" ? (
                                    <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200" dir="ltr">
                                      {si.accountNo}
                                    </div>
                                  ) : null}
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    <SavedText value={si.accountName} lang={s.lang} kind="name" fallback="—" />
                                  </div>
                                  {si.customerAddress ? (
                                    <div className="text-[10px] text-slate-500">{si.customerAddress}</div>
                                  ) : null}
                                </td>
                                <td className="px-2.5 py-2">
                                  <SavedText value={si.notifyParty || "—"} lang={s.lang} kind="name" fallback="—" />
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2">
                                  {si.linkedPurchaseNo ? (
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const target = purchasedList.find(
                                            (p) =>
                                              (si.linkedPurchaseBillId && p.purchaseBillId === si.linkedPurchaseBillId) ||
                                              p.entryRef === si.linkedPurchaseNo ||
                                              p.purchaseBillNo === si.linkedPurchaseNo,
                                          );
                                          if (target) setSelectedPurchaseModal(target);
                                        }}
                                        className="cursor-pointer font-mono font-bold text-emerald-700 underline decoration-dotted hover:text-emerald-950 dark:text-emerald-300"
                                        dir="ltr"
                                      >
                                        {si.linkedPurchaseNo}
                                      </button>
                                    </div>
                                  ) : (
                                    <span>—</span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px]" dir="ltr">
                                  {si.blNo && si.blNo !== "—" ? si.blNo : si.loadingNo || "—"}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-end font-mono font-black text-rose-700 dark:text-rose-300" dir="ltr">
                                  {fmtQtyPlain(si.qty, si.unit, true)}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2 text-end font-mono text-[11px]" dir="ltr">
                                  <div>G: {fmtNum(si.grossKg)}</div>
                                  <div className="text-slate-500">N: {fmtNum(si.netKg)}</div>
                                </td>
                                <td className="px-2.5 py-2">
                                  {invoiceTypes.length > 0 && si.salesOrderId && canEditInvoiceType ? (
                                    <select
                                      aria-label={s.t("col_invoice_type", "Invoice Type")}
                                      data-testid={`psj-invoice-type-${si.salesBillNo}`}
                                      disabled={savingInvoiceSaleId === si.id}
                                      value={selectedCode}
                                      onChange={(e) => void handleInvoiceTypeChange(si, e.target.value)}
                                      className="h-7 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                    >
                                      {invoiceTypes.map((opt) => (
                                        <option key={opt.id} value={opt.code}>
                                          {opt.name}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                      {si.invoiceTypeName || invoiceTypes[0]?.name || s.t("doc_invoice", "Invoice")}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 text-center">
                                  <span className="inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-black uppercase text-blue-800">
                                    {si.loadingNo
                                      ? s.t("st_with_customer", "WITH CUSTOMER")
                                      : s.t("st_on_way_customer", "ON THE WAY TO CUSTOMER")}
                                  </span>
                                </td>
                                <td className="relative px-2.5 py-2">
                                  <button
                                    type="button"
                                    disabled={!canOpenDoc || Boolean(docBusyKey)}
                                    onClick={() =>
                                      setOpenDocMenuKey((prev) => (prev === docMenuKey ? null : docMenuKey))
                                    }
                                    className="inline-flex min-h-[36px] sm:min-h-[28px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                  >
                                    <span>{s.t("col_documents", "Documents")}</span>
                                    <ChevronDown className="h-3 w-3" aria-hidden />
                                  </button>
                                  {openDocMenuKey === docMenuKey && (
                                    <div className="absolute end-2 top-full z-30 mt-1 w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openSaleEntryDocument(si, "primary_doc");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-rose-50 dark:hover:bg-slate-800"
                                      >
                                        <FileText className="h-3.5 w-3.5 text-rose-700" aria-hidden />
                                        <span>{s.t("doc_invoice", "Invoice")}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openSaleEntryDocument(si, "packing_list");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <Package className="h-3.5 w-3.5 text-slate-700" aria-hidden />
                                        <span>{s.t("doc_packing_list", "Packing list")}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDocMenuKey(null);
                                          void openSaleEntryDocument(si, "bill_of_loading");
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-blue-50 dark:hover:bg-slate-800"
                                      >
                                        <Ship className="h-3.5 w-3.5 text-blue-700" aria-hidden />
                                        <span>{s.t("doc_bill_of_loading", "Delivery note")}</span>
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>

                              {/* LEVEL 2: Loadings of Sale -> LEVEL 3: Trucks / Containers */}
                              {isExpanded && (
                                <tr>
                                  <td colSpan={11} className="bg-slate-50/90 p-3 dark:bg-slate-950/50">
                                    {loadings.length > 0 ? (
                                      <div className="overflow-hidden rounded-xl border border-rose-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                                        <div className="border-b border-rose-100 bg-rose-50/60 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-rose-800 dark:border-slate-700 dark:bg-slate-800">
                                          LOADINGS OF {si.salesBillNo} — sold to {si.accountName} ({si.accountNo})
                                        </div>
                                        <table className="w-full border-collapse text-[11px]">
                                          <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-black uppercase text-slate-500 dark:border-slate-700 dark:bg-slate-800/50">
                                            <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                                              <th className="px-2.5 py-1.5 text-start">{s.t("col_loading", "LOADING")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("col_date", "DATE")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("psj_taken_from", "TAKEN FROM PURCHASE ENTRY")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("wh_went_out_in", "WENT OUT IN")}</th>
                                              <th className="px-2.5 py-1.5 text-end">{s.t("lbl_qty", "QUANTITY")}</th>
                                              <th className="px-2.5 py-1.5 text-end">{s.t("col_gross_net_kg", "GROSS / NET (KG)")}</th>
                                              <th className="px-2.5 py-1.5 text-start">{s.t("psj_loaded_from_wh", "LOADED FROM WAREHOUSE")}</th>
                                              <th className="px-2.5 py-1.5 text-center">{s.t("col_status", "STATUS")}</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                            {loadings.map((ld, lIdx) => {
                                              const ldKey = `${si.id}:${ld.loadingId}:${lIdx}`;
                                              const ldOpen = Boolean(expandedSaleLoadingIds[ldKey] ?? loadings.length === 1);
                                              return (
                                                <Fragment key={ldKey}>
                                                  <tr
                                                    onClick={() =>
                                                      setExpandedSaleLoadingIds((prev) => ({
                                                        ...prev,
                                                        [ldKey]: !ldOpen,
                                                      }))
                                                    }
                                                    className="cursor-pointer divide-x divide-slate-200 hover:bg-rose-50/30 dark:divide-slate-800 dark:hover:bg-slate-800/50"
                                                  >
                                                    <td className="px-2.5 py-1.5 font-mono font-bold text-rose-700">
                                                      {ldOpen ? "▾" : "▸"} Loading {lIdx + 1}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 font-mono" dir="ltr">{ld.date || si.date || "—"}</td>
                                                    <td className="px-2.5 py-1.5 font-mono" dir="ltr">{ld.takenFromPurchaseRef}</td>
                                                    <td className="px-2.5 py-1.5 font-mono" dir="ltr">
                                                      {ld.containers.length > 0
                                                        ? `${ld.containers.length} ${s.t("lss_containers", "containers")}`
                                                        : ld.containerNo || "—"}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-end font-mono font-black text-rose-700" dir="ltr">
                                                      {fmtQtyPlain(ld.qty, si.unit)}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-end font-mono" dir="ltr">
                                                      G: {fmtNum(ld.grossKg)} · N: {fmtNum(ld.netKg)}
                                                    </td>
                                                    <td className="px-2.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                                                      {ld.warehouseId ? (
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            setWarehouseModal({
                                                              warehouseId: ld.warehouseId!,
                                                              highlightOutgoing: true,
                                                            })
                                                          }
                                                          className="cursor-pointer font-bold text-blue-700 underline decoration-dotted hover:text-blue-900"
                                                        >
                                                          {ld.warehouseName || "Warehouse"}
                                                        </button>
                                                      ) : (
                                                        <span>{ld.warehouseName || "—"}</span>
                                                      )}
                                                    </td>
                                                    <td className="px-2.5 py-1.5 text-center">
                                                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-black text-blue-800">
                                                        {s.t("st_with_customer", "WITH CUSTOMER")}
                                                      </span>
                                                    </td>
                                                  </tr>
                                                  {ldOpen && (
                                                    <tr>
                                                      <td colSpan={8} className="bg-slate-50/70 p-2.5 dark:bg-slate-950/60">
                                                        <PsContainersSubTable
                                                          containers={ld.containers}
                                                          isMinus={true}
                                                          tr={(k, fb) => s.t(k, fb)}
                                                        />
                                                      </td>
                                                    </tr>
                                                  )}
                                                </Fragment>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    ) : (
                                      <PsContainersSubTable
                                        containers={si.containers ?? []}
                                        isMinus={true}
                                        tr={(k, fb) => s.t(k, fb)}
                                      />
                                    )}
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        ) : null}

        {/* Shared Warehouse Detail Window Modal (linked from Summary, Entries, and Sold Loadings) */}
        {warehouseModal && (
          <WarehouseDetailWindowModal
            open={true}
            warehouseId={warehouseModal.warehouseId}
            lotKey={activeLotKey}
            dateFrom={lotDateFrom}
            dateTo={lotDateTo}
            highlightOutgoing={warehouseModal.highlightOutgoing}
            dir={s.dir}
            lang={s.lang}
            tr={(k, fb) => s.t(k, fb)}
            onClose={() => setWarehouseModal(null)}
          />
        )}

        {/* Purchase Entry Detail Modal */}
        <PsPurchaseEntryDetailModal
          item={selectedPurchaseModal}
          lang={s.lang}
          tr={(k, fb) => s.t(k, fb)}
          onClose={() => setSelectedPurchaseModal(null)}
          onOpenSale={(salesBillNo, salesOrderId) => {
            const found = (lotDetail?.soldItems ?? []).find(
              (si) => (salesOrderId && si.salesOrderId === salesOrderId) || si.salesBillNo === salesBillNo,
            );
            if (found) {
              setSelectedPurchaseModal(null);
              setSelectedSaleModal(found);
            }
          }}
          onOpenDocument={(pItem, action, dt) => void openPurchaseEntryDocument(pItem, action, dt)}
          docBusyKey={docBusyKey}
        />

        {/* Sales Entry Detail Modal */}
        <PsSalesEntryDetailModal
          item={selectedSaleModal}
          lang={s.lang}
          tr={(k, fb) => s.t(k, fb)}
          onClose={() => setSelectedSaleModal(null)}
          onOpenPurchase={(purchaseBillId, purchaseNo) => {
            const found = (lotDetail?.purchasedItems ?? []).find(
              (p) =>
                (purchaseBillId && p.purchaseBillId === purchaseBillId) ||
                p.entryRef === purchaseNo ||
                p.purchaseBillNo === purchaseNo,
            );
            if (found) {
              setSelectedSaleModal(null);
              setSelectedPurchaseModal(found);
            }
          }}
          onOpenDocument={(sItem, action) => void openSaleEntryDocument(sItem, action)}
          docBusyKey={docBusyKey}
        />

        {/* Shared Commercial Document Center (Purchase Booking / Sales Invoice / Packing List / Proforma) */}
        {tradeDocModal && (
          <TradeDocumentCenter
            open={true}
            onClose={() => setTradeDocModal(null)}
            txnKind={tradeDocModal.txnKind}
            source={tradeDocModal.source}
            record={tradeDocModal.record}
            scope={tradeDocModal.scope}
            initialDocType={tradeDocModal.initialDocType}
          />
        )}

        {/* Shared Bill of Loading / Loading Slip Viewer (with Containers Table + Customer Update Toggle) */}
        {loadingSlipModal && (
          <LoadingSlipViewer
            data={loadingSlipModal}
            onClose={() => setLoadingSlipModal(null)}
          />
        )}
      </div>
    );
  }

  const pagination = data?.pagination;
  const startIdx = pagination && pagination.totalRecords > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endIdx = pagination ? Math.min(pagination.totalRecords, pagination.page * pagination.limit) : 0;

  return (
    <div
      dir={s.dir}
      data-page-chrome="true"
      data-testid="psj-dashboard"
      className="w-full max-w-none space-y-3.5 p-2.5 text-slate-800 sm:p-4 dark:text-slate-100"
    >
      {/* Header — Single Search & Filter Dropdown Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>{s.t("crumb_stock", "Stock / Warehouse")}</span>
            <span>›</span>
            <span>{s.t("crumb_stock_reports", "Stock Reports")}</span>
            <span>›</span>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {s.t("psj_title", "P/S Journal — Purchase & Sales")}
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-black tracking-tight text-slate-950 sm:text-xl dark:text-white">
              {s.t("psj_title", "P/S Journal — Purchase & Sales")}
            </h1>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFilters(defaultPsFilters(data?.filterOptions));
                  setPage(1);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <span>
                  {activeCount} {s.t("active_filters", "active filters")}
                </span>
                <X className="h-3 w-3" aria-hidden />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="psj-search-filter-btn"
            onClick={() => setSearchModalOpen(true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#164e9e] px-4 py-2 text-xs font-black text-white shadow-sm transition hover:bg-[#123f80]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden />
            <span>{s.t("btn_search_filter", "Search & Filter")}</span>
            {activeCount > 0 ? (
              <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] font-black">{activeCount}</span>
            ) : null}
            <ChevronDown className="h-3.5 w-3.5 opacity-85" aria-hidden />
          </button>
          <UniversalPrintActionButton variant="menu" reportConfig={registerPrintConfig} />
        </div>
      </div>

      {/* Compact Upper Summary Cards: Green Purchase | Red Sales | Blue Balance | Clickable Country/Branch Stock Card */}
      <div
        className={`grid grid-cols-1 gap-3 ${showPlaceCard ? "md:grid-cols-3" : "md:grid-cols-2"}`}
        data-testid="psj-summary-cards"
      >
        {/* Card 1 (owner-approved design): Purchase and Sales bills side by side in ONE flat card — same figures as before */}
        <section className="flex min-w-0 flex-col rounded-2xl border border-t-[3px] border-slate-200 border-t-emerald-500 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900" data-testid="psj-card-purchase-sales">
          <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">{s.t("card_purchase_bills", "Total Purchase Bills")} · {s.t("card_sales_bills", "Total Sales Bills")}</h2>
          <div className="mt-2 grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-800 rtl:divide-x-reverse">
            {([
              ["purchase", "emerald", s.t("card_purchase_bills", "Total Purchase Bills"), cards?.purchase, "psj-card-purchase", "text-emerald-700 dark:text-emerald-300"],
              ["sales", "rose", s.t("card_sales_bills", "Total Sales Bills"), cards?.sales, "psj-card-sales", "text-rose-700 dark:text-rose-300"],
            ] as const).map(([key, tone, label, c, testId, color], i) => (
              <div key={key} data-testid={testId} className={i === 0 ? "pe-3" : "ps-3"}>
                <span className={`block text-[10.5px] font-black uppercase ${color}`}>{label}</span>
                <span className="block font-mono text-lg font-black text-slate-900 dark:text-slate-100">{s.t("lbl_bills", "Bills")}: {c?.bills ?? 0}</span>
                <span className="mt-1 block text-[10px] font-bold uppercase text-slate-500">{s.t("lbl_qty", "Qty")}</span>
                <UnitQtyChips tone={tone} qtyByUnit={c?.qtyByUnit} unitLabel={unitLabel} />
                <span className="mt-1.5 block text-[10.5px] text-slate-500">{s.t("lbl_gross_wt_kg", "Gross Wt (Kg)")}: <b className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{fmtNum(c?.grossKg ?? 0)}</b></span>
                <span className="block text-[10.5px] text-slate-500">{s.t("lbl_net_wt_kg", "Net Wt (Kg)")}: <b className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{fmtNum(c?.netKg ?? 0)}</b></span>
              </div>
            ))}
          </div>
        </section>
        <StockSummaryCard
          tone="blue"
          icon={Boxes}
          title={s.t("card_remaining_stock", "Remaining Stock")}
          badge={`${s.t("lbl_lots", "Lots")}: ${cards?.balance.lots ?? 0}`}
          qtyLabel={s.t("lbl_qty", "Qty")}
          qty={<UnitQtyChips tone="blue" qtyByUnit={cards?.balance.qtyByUnit} unitLabel={unitLabel} />}
          lines={[
            { label: s.t("lbl_gross_wt_kg", "Gross Wt (Kg)"), value: fmtNum(cards?.balance.grossKg ?? 0), negative: (cards?.balance.grossKg ?? 0) < 0 },
            { label: s.t("lbl_net_wt_kg", "Net Wt (Kg)"), value: fmtNum(cards?.balance.netKg ?? 0), negative: (cards?.balance.netKg ?? 0) < 0 },
          ]}
          testId="psj-card-balance"
        />

        {/* Card 4: Clickable Country Stock Report (Super Admin) / Branch Stock Report (Country Admin) */}
        {showPlaceCard && (
          <section
            className="flex flex-col rounded-2xl border border-t-[3px] border-slate-200 border-t-indigo-600 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
            data-testid="psj-country-stock-card"
          >
            <div className="flex items-center justify-between gap-1.5 border-b border-indigo-200/70 pb-1.5 dark:border-indigo-900/50">
              <div className="flex items-center gap-1.5 text-indigo-900 dark:text-indigo-300">
                {isCountryCard ? (
                  <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : (
                  <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {isCountryCard
                    ? s.t("btn_country_wise", "Country Wise")
                    : s.t("btn_branch_wise", "Branch Wise")}
                </h2>
              </div>
              <button
                type="button"
                data-testid="psj-country-reset"
                onClick={() => {
                  setFilters((prev) =>
                    isCountryCard
                      ? { ...prev, countryId: undefined, branchId: undefined }
                      : { ...prev, branchId: undefined },
                  );
                  setPage(1);
                }}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-black transition ${
                  (isCountryCard ? !filters.countryId : !filters.branchId)
                    ? "bg-indigo-700 text-white"
                    : "bg-indigo-100 text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-900/60 dark:text-indigo-200"
                }`}
              >
                {isCountryCard
                  ? s.t("all_countries", "All Countries")
                  : s.t("all_branches", "All Branches")}
              </button>
            </div>

            {/* No sideways scroll: each country / branch is one clickable item whose quantities wrap inside the card */}
            <ul className="mt-2 max-h-[150px] min-w-0 space-y-1.5 overflow-y-auto overflow-x-hidden pe-0.5" role="list">
              {placeCardRows.map((r) => {
                const selected = isCountryCard
                  ? Boolean(r.countryId && filters.countryId === r.countryId)
                  : Boolean(r.branchId && filters.branchId?.replace(/^(city:|main:)/, "") === r.branchId);
                const place = isCountryCard ? r.countryName : r.branchName;
                return (
                  <li key={r.key}>
                    <button
                      type="button"
                      data-testid="psj-country-card-row"
                      aria-pressed={selected}
                      onClick={() => {
                        if (isCountryCard) {
                          if (!r.countryId) return;
                          setFilters((prev) => ({
                            ...prev,
                            countryId: prev.countryId === r.countryId ? undefined : (r.countryId ?? undefined),
                            branchId: undefined,
                          }));
                        } else {
                          if (!r.branchId) return;
                          const nextVal = `city:${r.branchId}`;
                          setFilters((prev) => ({
                            ...prev,
                            branchId:
                              prev.branchId?.replace(/^(city:|main:)/, "") === r.branchId ? undefined : nextVal,
                          }));
                        }
                        setPage(1);
                      }}
                      className={`w-full min-w-0 rounded-lg border px-2 py-1.5 text-start transition ${
                        selected
                          ? "border-indigo-400 bg-indigo-50 ring-2 ring-indigo-400/25 dark:border-indigo-600 dark:bg-indigo-950/50"
                          : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span className="block text-[11px] font-black text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">
                        <SavedText value={place} lang={s.lang} kind="name" fallback="—" />
                      </span>
                      <span className="mt-1 flex flex-col gap-1 text-[10px]">
                        {([
                          ["col_p_qty", "P Qty", r.pQtyByUnit, "emerald", "text-emerald-700 dark:text-emerald-300"],
                          ["col_s_qty", "S Qty", r.sQtyByUnit, "rose", "text-rose-700 dark:text-rose-300"],
                          ["col_bal_qty", "Bal Qty", r.balQtyByUnit, "blue", "text-blue-700 dark:text-blue-300"],
                        ] as const).map(([key, fallback, qty, tone, color]) => (
                          <span key={key} className="flex min-w-0 items-start gap-1.5">
                            <span className={`w-14 shrink-0 pt-0.5 font-bold ${color}`}>{s.t(key, fallback)}:</span>
                            <UnitQtyChips tone={tone} qtyByUnit={qty} unitLabel={unitLabel} />
                          </span>
                        ))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {/* Single Main Register: Lot Wise Stock Register (Every Lot Name Clickable) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-blue-50/40 px-4 py-2.5 dark:border-slate-800 dark:from-slate-900 dark:to-slate-900">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-blue-700 dark:text-blue-400" aria-hidden />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              {s.t("psj_lot_table_title", "Lot Wise Stock Register")}
            </h2>
          </div>
          <span className="text-xs font-bold text-slate-500">
            {pagination?.totalRecords ?? 0} {s.t("lbl_lots", "Lots")}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1380px] border-collapse text-[11px]" data-testid="psj-lot-table">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100 text-[10.5px] font-black uppercase tracking-tight text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                <th rowSpan={2} className="w-8 border-e border-slate-300 px-1.5 py-2 text-center dark:border-slate-700">
                  #
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {th("BILL NO.")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-center dark:border-slate-700">
                  {th("DATE")}
                </th>
                <th rowSpan={2} className="w-12 border-e border-slate-300 px-1.5 py-2 text-center dark:border-slate-700">
                  {th("ENTRY")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {s.t("col_lot_name", "Lot Name")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {th("BRANCH CODE")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {s.t("col_goods_name", "Goods Name")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {s.t("col_brand", "Brand")} / {s.t("col_size", "Size")}
                </th>
                <th rowSpan={2} className="border-e border-slate-300 px-2 py-2 text-start dark:border-slate-700">
                  {s.t("col_origin", "Origin")}
                </th>
                <th
                  colSpan={3}
                  className="border-e border-emerald-200 bg-emerald-100/90 px-2 py-1.5 text-center text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  {s.t("band_purchase", "Purchase (P)")}
                </th>
                <th
                  colSpan={3}
                  className="border-e border-rose-200 bg-rose-100/80 px-2 py-1.5 text-center text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                >
                  {s.t("band_sales", "Sales (S)")}
                </th>
                <th
                  colSpan={3}
                  className="bg-blue-100/90 px-2 py-1.5 text-center text-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  {s.t("band_balance", "Balance")}
                </th>
              </tr>
              <tr className="border-b border-slate-300 bg-slate-50 text-[9.5px] font-black uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <th className="border-e border-emerald-200/80 bg-emerald-50/70 px-2 py-1 text-end text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {s.t("lbl_qty", "Qty")}
                </th>
                <th className="border-e border-emerald-200/80 bg-emerald-50/70 px-2 py-1 text-end text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {s.t("col_gross_kg_short", "Gross (Kg)")}
                </th>
                <th className="border-e border-emerald-200 bg-emerald-50/70 px-2 py-1 text-end text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {s.t("col_net_kg_short", "Net (Kg)")}
                </th>
                <th className="border-e border-rose-200/80 bg-rose-50/70 px-2 py-1 text-end text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                  {s.t("lbl_qty", "Qty")}
                </th>
                <th className="border-e border-rose-200/80 bg-rose-50/70 px-2 py-1 text-end text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                  {s.t("col_gross_kg_short", "Gross (Kg)")}
                </th>
                <th className="border-e border-rose-200 bg-rose-50/70 px-2 py-1 text-end text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                  {s.t("col_net_kg_short", "Net (Kg)")}
                </th>
                <th className="border-e border-blue-200/80 bg-blue-50/70 px-2 py-1 text-end text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-300">
                  {s.t("lbl_qty", "Qty")}
                </th>
                <th className="border-e border-blue-200/80 bg-blue-50/70 px-2 py-1 text-end text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-300">
                  {s.t("col_gross_kg_short", "Gross (Kg)")}
                </th>
                <th className="bg-blue-50/70 px-2 py-1 text-end text-blue-800 dark:bg-blue-950/30 dark:text-blue-300">
                  {s.t("col_net_kg_short", "Net (Kg)")}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && lots.length === 0 ? (
                <tr>
                  <td colSpan={18} className="p-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : lots.length === 0 ? (
                <tr>
                  <td colSpan={18} className="p-10 text-center font-medium text-slate-400" data-testid="psj-empty">
                    {s.t("empty_records", "No stock records match the selected filters in your authorized scope.")}
                  </td>
                </tr>
              ) : (
                lots.map((l, idx) => (
                  <tr key={l.lotKey} className="divide-x divide-slate-200 hover:bg-slate-50/80 dark:divide-slate-800 dark:hover:bg-slate-800/40">
                    <td className="px-1.5 py-1.5 text-center font-mono text-[10.5px] text-slate-500">{startIdx + idx}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                      <button
                        type="button"
                        onClick={() => setActiveLotKey(l.lotKey)}
                        className="cursor-pointer underline decoration-dotted underline-offset-2 hover:text-blue-700 dark:hover:text-blue-300"
                      >
                        {l.purchaseBills.join(", ") || "—"}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-center font-mono text-[10.5px] text-slate-600 dark:text-slate-300" dir="ltr">
                      {l.purchaseDate || "—"}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-1.5 text-center font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-300">
                      {l.entryCount || 1}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">
                      <button
                        type="button"
                        data-testid="psj-lot-link"
                        onClick={() => setActiveLotKey(l.lotKey)}
                        className="cursor-pointer font-mono font-black text-blue-700 underline decoration-blue-400 underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
                        dir="ltr"
                      >
                        {l.lotDisplayName || l.lotName}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 leading-tight">
                      <div className="font-mono text-[10px] font-black text-slate-800 dark:text-slate-200" dir="ltr">
                        {l.branchCode}
                      </div>
                      <div className="text-[9px] text-slate-400">
                        {translateValue(s.lang, l.countryName)} · {l.branchName}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 font-bold text-slate-900 dark:text-slate-100">
                      {l.goodsName}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                      {[l.brand, l.size ? translateValue(s.lang, l.size) : ""].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-[10.5px] text-slate-600 dark:text-slate-300">
                      {translateValue(s.lang, l.origin)}
                    </td>
                    <td className="whitespace-nowrap bg-emerald-50/35 px-2 py-1.5 text-end font-mono font-black text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300" dir="ltr">
                      {formatUnitQty(l.pQtyByUnit)}
                    </td>
                    <td className="whitespace-nowrap bg-emerald-50/35 px-2 py-1.5 text-end font-mono tabular-nums dark:bg-emerald-950/20" dir="ltr">
                      {fmtNum(l.pGrossKg)}
                    </td>
                    <td className="whitespace-nowrap bg-emerald-50/35 px-2 py-1.5 text-end font-mono tabular-nums dark:bg-emerald-950/20" dir="ltr">
                      {fmtNum(l.pNetKg)}
                    </td>
                    <td className="whitespace-nowrap bg-rose-50/35 px-2 py-1.5 text-end font-mono font-black text-rose-700 dark:bg-rose-950/20 dark:text-rose-300" dir="ltr">
                      {formatUnitQty(l.sQtyByUnit)}
                    </td>
                    <td className="whitespace-nowrap bg-rose-50/35 px-2 py-1.5 text-end font-mono tabular-nums dark:bg-rose-950/20" dir="ltr">
                      {fmtNum(l.sGrossKg)}
                    </td>
                    <td className="whitespace-nowrap bg-rose-50/35 px-2 py-1.5 text-end font-mono tabular-nums dark:bg-rose-950/20" dir="ltr">
                      {fmtNum(l.sNetKg)}
                    </td>
                    <td
                      className={`whitespace-nowrap bg-blue-50/35 px-2 py-1.5 text-end font-mono font-black dark:bg-blue-950/20 ${
                        l.hasNegativeBalance ? "text-rose-600 dark:text-rose-400" : "text-blue-700 dark:text-blue-300"
                      }`}
                      dir="ltr"
                    >
                      {formatUnitQty(l.balQtyByUnit)}
                    </td>
                    <td
                      className={`whitespace-nowrap bg-blue-50/35 px-2 py-1.5 text-end font-mono font-bold tabular-nums dark:bg-blue-950/20 ${
                        l.balGrossKg < 0 ? "text-rose-600 dark:text-rose-400" : "text-blue-800 dark:text-blue-200"
                      }`}
                      dir="ltr"
                    >
                      {fmtNum(l.balGrossKg)}
                    </td>
                    <td
                      className={`whitespace-nowrap bg-blue-50/35 px-2 py-1.5 text-end font-mono font-bold tabular-nums dark:bg-blue-950/20 ${
                        l.balNetKg < 0 ? "text-rose-600 dark:text-rose-400" : "text-blue-800 dark:text-blue-200"
                      }`}
                      dir="ltr"
                    >
                      {fmtNum(l.balNetKg)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <div>
            {s.t("lbl_showing", "Showing")} <strong>{startIdx}</strong> {s.t("lbl_to", "to")} <strong>{endIdx}</strong>{" "}
            {s.t("lbl_of", "of")} <strong>{pagination?.totalRecords ?? 0}</strong> {s.t("lbl_records", "records")}
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span>{s.t("lbl_rows_per_page", "Rows per page:")}</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
              >
                {[25, 50, 100].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700"
              >
                ‹
              </button>
              <span className="rounded-md bg-blue-600 px-2.5 py-1 font-mono font-black text-white">{page}</span>
              <button
                type="button"
                disabled={!pagination || page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700"
              >
                ›
              </button>
            </div>
          </div>
        </div>
      </section>

      <StockAdvancedSearchModal
        open={searchModalOpen}
        lang={s.lang}
        value={filters}
        options={data?.filterOptions ?? null}
        onApply={(next) => {
          setFilters(next);
          setPage(1);
        }}
        onReset={(cleared) => {
          setFilters(cleared);
          setPage(1);
        }}
        onClose={() => setSearchModalOpen(false)}
      />
    </div>
  );
}
