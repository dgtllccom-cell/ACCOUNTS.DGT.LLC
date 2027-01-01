"use client";
 
import { keepRows, lastRows } from "@/lib/api/last-rows";
import { DemoCard, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsGrid } from "@/components/design/sl-demo-extras";
import { BillPaymentScreen } from "@/features/journal/components/bill-payment/bill-payment-screen";
import { PaymentWindow } from "./bill-payment/payment-window";
import { PaymentEntryDialog, type PaymentEntryValues, type PickAccount } from "@/features/journal/components/bill-payment/payment-entry-dialog";
import { billPlaces, billGoodsLine, categoryOfSaved, localToday, factorOf, withBalances, type BillAccount, type BillPaymentBill, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
import { findPartyLedger, savedPartyLedger } from "@/lib/payments/bill-party-ledger";
import { roznamchaCategoryOf, type PaymentCategory } from "@/lib/payments/entry-details";
import { CurrencyName } from "@/components/i18n/currency-name";
import { TableCellLabeler } from "@/components/layout/table-cell-labeler";
import { PaymentSummaryStrip } from "@/features/journal/components/payment-summary-strip";
import { LoadingPayableBanner } from "@/features/sales/components/loading-payable-banner";
import { buildPaymentEntryModel, orderPaymentPercent, paymentAmountsOf, paymentSummaryFigures } from "@/lib/journal/purchase-payment-entry-model";
import { pl } from "@/lib/reports/print-label";
import { DownloadActionIcon, PdfActionIcon } from "@/components/ui/download-action-icon";
import { printSalesPaymentReceipt, printSalesReceiptCopies } from "@/lib/reports/sales-payment-receipt";
import type { SalesPaymentReceipt } from "@/lib/sales/payment-receipt";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { printPaymentJournal } from "@/lib/reports/payment-journal-print";
import { createPortal } from "react-dom";
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Banknote,
  BarChart3,
  Building,
  Building2,
  Calculator,
  Calendar,
  CalendarDays,
  CheckCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Coins,
  CornerDownRight,
  DollarSign,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Fingerprint,
  Globe,
  Home,
  Info,
  Landmark,
  Lock,
  Minus,
  MoreVertical,
  Paperclip,
  Plus,
  Printer,
  Receipt,
  SlidersHorizontal,
  RefreshCw,
  Save,
  Scale,
  Search,
  Shield,
  Ship,
  ShoppingCart,
  Truck,
  User,
  Users,
  Wallet,
  WalletCards,
  X,
  XCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RgBranchOrUser, RgHead, RgMoney, RgSub, rgGroupTh, rgNum, rgTd } from "@/components/design/register-cells";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { usePostedPaymentRegister } from "@/lib/journal/use-posted-payment-register";
import { postedBillIndex, postedBillKey, postedBillFigures, verifiedBillStatus } from "@/lib/journal/posted-payment-summary";
import { salesSourceFilter, type PaymentSource } from "@/lib/journal/payment-options";
import { convertReviewedSalesReceipt, reviewedSalesReceiptCurrencies, linkedSalesAdvanceReceipt, linkedSalesBalanceReceipt, matchesSalesReceiptQueue, reviewedSalesPayableAmount, reviewedSalesSettlement, withEffectiveSalesSettlement, salesInvoiceReceiptHref, salesReceiptPaymentKind, salesWorkflowDestination, type SalesReceiptQueue } from "@/lib/sales/payment-workflow";
import { useRouter } from "next/navigation";
import { newUuid } from "@/lib/client/new-uuid";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SimpleModal } from "@/components/ui/simple-modal";
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";
import { GoodsPopoverCell } from "@/components/ui/goods-popover-cell";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { localBillPlaces } from "@/lib/journal/local-payment-row";
import { LocalPaymentRegister } from "./local-payment-register";
import { JourneyLoadingCell, JourneyPhoneNote, JourneyReceivingCell } from "@/components/design/journey-cells";
import { localLoaded, salesJourney } from "@/lib/journal/bill-journey";
import { withPaymentSource } from "@/lib/journal/payment-options";
import { useSalesLoadings } from "@/lib/sales/use-sales-loadings";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { openPurchaseA4ReportWindow, type PurchaseReportData } from "@/lib/reports/open-purchase-a4-report-window";
import { VoiceDictateButton } from "@/components/voice-dictate-button";
import { BankPicker } from "@/features/banks/components/bank-picker";
import { getBankById } from "@/features/banks/bank-api";

import type { GenericReportColumn } from "@/lib/reports/open-generic-erp-report";
import { Th } from "@/components/ui/translated-th";
import { t, tData, type LanguageCode } from "@/features/i18n/purchase-journal-translations";
import { t as tGlobal } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { PaymentModuleHeader, useModulePayments, type ModuleRow } from "./payment-module-approved-header";
import { PapMenu, PapRefresh, PapSearch } from "@/components/purchase-ui/purchase-approved-header";
import { useUsdRates } from "@/lib/purchase-ui/use-usd-rates";
import "@/components/purchase-ui/purchase-table-skin.css";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { translateValue } from "@/lib/i18n/table-values";
import { formatErpDate } from "@/lib/datetime/erp-date";
import { localizeUom } from "@/lib/i18n/uom";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { CurrencyTotalsGrid } from "@/components/payment-report/currency-totals-grid";
import { PaymentJournalV2Header } from "./payment-journal-v2-header";
import { AdvancedRegisterSearch } from "@/components/purchase-ui/advanced-register-search";
import { bookingSearchFields, bookingSearchRow } from "@/lib/sales/booking-register-search";
import { loadScopedRegister, registerPageParams, type RegisterCursor } from "@/lib/sales/register-pagination";
import { matchesRegisterSearch, registerSearchOptions } from "@/lib/sales/register-search";
import { StandardizedDailyPaymentForm } from "@/components/daily-payments/standardized-daily-payment-form";
import { Badge } from "@/components/ui/badge";
import { calculatePaymentDueTracking, resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";
function isUuid(value: any): boolean {
  if (!value || typeof value !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

type PaymentMode = "advance" | "advance_completed" | "remaining" | "credit" | "charges" | "history" | "final";

type PurchaseOrderRow = {
  id: string;
  sales_order_no: string;
  sales_contract_no: string | null;
  country_id?: string | null;
  country_branch_id?: string | null;
  city_branch_id?: string | null;
  currency_code: string | null;
  payment_currency?: string | null;
  currency?: string | null;
  exchange_rate: number | null;
  order_total: number | null;
  // Real sales_orders columns: running totals across every payment kind combined.
  paid_amount?: number | null;
  remaining_amount?: number | null;
  // The four fields below are NOT real sales_orders columns (they only exist on
  // purchase_orders) — kept here only because older code in this file still reads them via
  // fallback chains; every live call site now reads paid_amount/remaining_amount instead.
  advance_paid: number | null;
  remaining_paid: number | null;
  credit_amount: number | null;
  remaining_due: number | null;
  super_admin_serial_number?: string | null;
  country_transaction_serial_number?: string | null;
  branch_transaction_serial_number?: string | null;
  superAdminSerialNo?: string | null;
  countrySerialNo?: string | null;
  branchSerialNo?: string | null;
  branchName?: string | null;
  countryName?: string | null;
  sales_account_no?: string | null;
  sales_account_name?: string | null;
  purchase_account_no?: string | null;
  purchase_account_name?: string | null;
  status?: string | null;
  quantity?: number | string | null;
  createdByName?: string | null;
  audit?: { branchCode?: string | null; userName?: string | null; userId?: string | null } | null;
  payment_status: string | null;
  ledger_posting_status: string | null;
  created_at: string | null;
  form_data?: any;
};

type OrdersPayload = {
  orders?: PurchaseOrderRow[];
  salesOrders?: PurchaseOrderRow[];
  limit?: number;
};

type KpiCard = {
  label: string;
  value: string;
  sublabel: string;
  icon: React.ReactNode;
  tone: "blue" | "green" | "amber" | "red" | "slate";
};

const modeLabels: Record<PaymentMode, string> = {
  advance: "Advance Payment",
  remaining: "Remaining Payment",
  credit: "Credit Payment",
  charges: "Credit Payment",
  history: "Payment History",
  advance_completed: "Advance Completed",
  final: "Final / Remaining Balance Payment"
};

function money(value: unknown, currency = "") {
  const amount = Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${amount} ${currency}` : amount;
}

function numeric(value: unknown) {
  return Number(value || 0);
}

const COUNTRY_CURRENCY: Record<string, string> = {
  "united arab emirates": "AED",
  "uae": "AED",
  "pakistan": "PKR",
  "afghanistan": "AFN",
  "india": "INR",
  "iran": "IRR"
};

const COUNTRY_BANKS: Record<string, string[]> = {
  "united arab emirates": [
    "Emirates NBD",
    "Dubai Islamic Bank (DIB)",
    "Abu Dhabi Commercial Bank (ADCB)",
    "First Abu Dhabi Bank (FAB)",
    "Mashreq Bank",
    "Commercial Bank of Dubai (CBD)",
    "RAKBANK",
    "Ajman Bank",
    "Sharjah Islamic Bank",
    "MCB UAE Branch",
    "Habib Bank AG Zurich"
  ],
  "pakistan": [
    "HBL",
    "MCB",
    "UBL",
    "Meezan",
    "Bank Alfalah",
    "Allied Bank",
    "Bank AL Habib",
    "Faysal Bank",
    "Askari Bank",
    "National Bank of Pakistan"
  ],
  "afghanistan": [
    "Da Afghanistan Bank",
    "Afghanistan International Bank (AIB)",
    "Azizi Bank",
    "New Kabul Bank",
    "Pashtany Bank",
    "Ghazanfar Bank",
    "First MicroFinanceBank"
  ],
  "india": [
    "State Bank of India (SBI)",
    "HDFC Bank",
    "ICICI Bank",
    "Axis Bank",
    "Punjab National Bank",
    "Kotak Mahindra Bank"
  ]
};

function getCountryBankList(countryName: string): string[] {
  const c = String(countryName || "").toLowerCase().trim();
  if (c.includes("emirates") || c.includes("uae") || c.includes("dubai") || c.includes("abu dhabi") || c.includes("sharjah")) {
    return COUNTRY_BANKS["united arab emirates"];
  }
  if (c.includes("pakistan") || c.includes("quetta") || c.includes("karachi") || c.includes("chaman") || c.includes("lahore") || c.includes("islamabad")) {
    return COUNTRY_BANKS["pakistan"];
  }
  if (c.includes("afghanistan") || c.includes("kabul")) {
    return COUNTRY_BANKS["afghanistan"];
  }
  if (c.includes("india") || c.includes("mumbai") || c.includes("delhi")) {
    return COUNTRY_BANKS["india"];
  }
  return COUNTRY_BANKS["united arab emirates"];
}


function normalizeCurrency(value: unknown, fallback = "USD") {
  const raw = String(value || "").trim().toUpperCase();
  return raw || fallback;
}

function rowForm(row: PurchaseOrderRow) {
  return row.form_data?.form || {};
}

function rowCountryName(row: PurchaseOrderRow) {
  const form = rowForm(row);
  const rawCountry = String(row.countryName || form.branchCountry || form.countryName || form.loadingCountry || form.destinationCountry || form.originCountry || "Unknown Country").trim();
  const c = rawCountry.toUpperCase();
  if (c.includes("PAKISTAN") || c === "QUETTA" || c === "CHAMAN" || c === "KARACHI" || c === "ISLAMABAD" || c === "PESHAWAR" || c === "MULTAN" || c === "LAHORE") {
    return "Pakistan";
  }
  if (c.includes("UAE") || c.includes("EMIRATES") || c === "DUBAI" || c === "ABU DHABI" || c === "SHARJAH") {
    return "United Arab Emirates";
  }
  return rawCountry;
}

function rowBranchName(row: PurchaseOrderRow) {
  const form = rowForm(row);
  return String(row.branchName || form.branchName || form.purchaseAccountBranch || form.salesAccountBranch || "—");
}

function rowCurrency(row: PurchaseOrderRow) {
  const form = rowForm(row);
  const explicit = normalizeCurrency(
    form.salesCurrency ||
    form.currencyType || 
    form.purchaseCurrency || 
    (row as any).currency || 
    form.currency || 
    row.currency_code || 
    form.baseCurrency || 
    form.purchaseAccountCurrency, 
    ""
  );
  if (explicit) return explicit;
  const country = rowCountryName(row).toLowerCase();
  return COUNTRY_CURRENCY[country] || "USD";
}

function rowOfficeCurrency(row: PurchaseOrderRow): string {
  const country = rowCountryName(row).toUpperCase();
  if (country.includes("PAKISTAN")) return "PKR";
  if (country.includes("EMIRATES") || country.includes("UAE") || country.includes("DUBAI")) return "AED";
  if (country.includes("CHINA")) return "CNY";
  if (country.includes("INDIA")) return "INR";
  if (country.includes("AFGHANISTAN")) return "AFN";
  return "USD";
}

function getUsdExchangeRate(cur: string, row: any, liveRates: any[] = []) {
  if (cur === "USD") return 1.0;
  const match = liveRates.find((r) => r.currency_code === cur);
  if (match && Number(match.exchange_rate || 0) > 0) return Number(match.exchange_rate);

  // No live rate: fall back only to the transaction's own frozen exchange rate.
  const form = row?.form_data?.form || {};
  const rowRate = row?.exchange_rate || form.exchangeRate || 1;
  if (rowRate > 1) {
    return 1 / rowRate;
  }
  return 1.0;
}

function getConversionRate(row: any, bookCur: string, officeCur: string, liveRates: any[] = []) {
  const bCur = bookCur.toUpperCase();
  const oCur = officeCur.toUpperCase();
  if (bCur === oCur) return 1.0;
  
  const form = row?.form_data?.form || {};
  const rowRate = Number(row?.exchange_rate || form.exchangeRate || 0);
  
  if (rowRate > 0) {
    if (bCur === "USD" && oCur === "PKR") return rowRate;
    if (bCur === "USD" && oCur === "AED") return rowRate;
    if (bCur === "PKR" && oCur === "AED") return 1 / rowRate;
    if (bCur === "AED" && oCur === "PKR") return rowRate;
  }
  
  const usdRateForBook = getUsdExchangeRate(bCur, row, liveRates);
  const usdRateForOffice = getUsdExchangeRate(oCur, row, liveRates);
  
  if (usdRateForOffice > 0) {
    return usdRateForBook / usdRateForOffice;
  }
  return 1.0;
}

function orderTotal(row: PurchaseOrderRow) {
  const form = rowForm(row);
  const goods = row.form_data?.goodsEntries || [];
  const totals = row.form_data?.totals || {};
  if (Number(row.order_total || 0) > 0) return Number(row.order_total || 0);
  if (Number(totals.grandFinal || 0) > 0) return Number(totals.grandFinal || 0);
  if (Array.isArray(goods) && goods.length) return goods.reduce((sum: number, g: any) => sum + Number(g.finalAmount || g.localAmount || g.totalAmount || 0), 0);
  return Number(form.totalAmount || form.grandFinal || 0);
}

function requiredAdvanceAmount(row: PurchaseOrderRow) {
  const form = rowForm(row);
  const pct = Number(form.advancePercent || 0);
  return pct > 0 ? (orderTotal(row) * pct) / 100 : Number(row.paid_amount || 0);
}

function resolvePurchaseCalculations(row: PurchaseOrderRow, liveRates: any[] = []) {
  const form = rowForm(row);
  const purchCurr = rowCurrency(row) || "USD";
  const finalCurr = rowOfficeCurrency(row) || "PKR";
  
  // Resolve exchange rate
  const exRate = Number(row.exchange_rate || form.exchangeRate || 1) || 1;

  // Resolve base purchase amount in purchase currency
  const goods = row.form_data?.goodsEntries || [];
  let totalPurchaseFC = 0;
  if (Array.isArray(goods) && goods.length > 0) {
    totalPurchaseFC = goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || g.amount || 0), 0);
  } else {
    totalPurchaseFC = Number(row.form_data?.totals?.grandPrimaryFinal || form.subTotal || form.totalAmount || 0);
  }

  if (totalPurchaseFC <= 0) {
    const rawTotal = orderTotal(row);
    if (exRate > 1 && rawTotal > 1000000) {
      totalPurchaseFC = rawTotal / exRate;
    } else {
      totalPurchaseFC = rawTotal;
    }
  }

  // Advance Percentage
  const advancePercent = Number(form.advancePercent || 0);

  // Advance Amount in purchase currency
  let advanceAmountFC = 0;
  if (advancePercent > 0) {
    advanceAmountFC = (totalPurchaseFC * advancePercent) / 100;
  } else {
    const rawAdv = Number(row.paid_amount || form.advanceAmount || 0);
    if (exRate > 1 && rawAdv > totalPurchaseFC * 1.05) {
      advanceAmountFC = rawAdv / exRate;
    } else {
      advanceAmountFC = rawAdv;
    }
  }

  // Remaining Purchase in purchase currency
  const remainingPurchaseFC = Math.max(0, totalPurchaseFC - advanceAmountFC);

  // Converted Local Currency Amount
  const totalPurchaseLC = totalPurchaseFC * exRate;

  // Local Currency Advance
  const advanceAmountLC = advanceAmountFC * exRate;

  // Remaining Local Currency Balance
  const remainingPurchaseLC = remainingPurchaseFC * exRate;

  return {
    purchCurr,
    finalCurr,
    exRate,
    totalPurchaseFC,
    advancePercent,
    advanceAmountFC,
    remainingPurchaseFC,
    totalPurchaseLC,
    advanceAmountLC,
    remainingPurchaseLC
  };
}

export type PurchaseCurrencySummaryFC = {
  currency: string;
  totalPurchase: number;
  advancePaid: number;
  remainingBalance: number;
};

export type DashboardSummaryData = {
  country: string;
  branchName: string;
  userName: string;
  userId: string;
  role: string;
  
  totalTransactions: number;
  localCurrency: string;
  
  // Left side (Foreign Currencies)
  foreignCurrencies: Record<string, PurchaseCurrencySummaryFC>;
  totalAllFC: {
    totalPurchase: number;
    advancePaid: number;
    remainingBalance: number;
  };
  
  // Right side (Local Currency)
  totalPurchaseLC: number;
  advancePaidLC: number;
  remainingBalanceLC: number;
};

function getDashboardSummaryData(rows: PurchaseOrderRow[], session: any, mode: string): DashboardSummaryData | null {
  if (!rows || rows.length === 0) return null;

  const firstRow = rows[0];
  const country = rowCountryName(firstRow) || session?.countryName || "Unknown";
  const branchName = rowBranchName(firstRow) || session?.branchName || "Main Branch";
  
  const localCur = (country.toUpperCase().includes("PAKISTAN")) ? "PKR" : 
                   (country.toUpperCase().includes("EMIRATES") || country.toUpperCase().includes("UAE") || country.toUpperCase().includes("DUBAI")) ? "AED" : 
                   (country.toUpperCase().includes("CHINA")) ? "CNY" : 
                   (country.toUpperCase().includes("INDIA")) ? "INR" : 
                   (country.toUpperCase().includes("AFGHANISTAN")) ? "AFN" : 
                   (firstRow?.form_data?.form?.secondaryCurrency?.split(" ")[0] || firstRow?.payment_currency || "PKR");

  const summary: DashboardSummaryData = {
    country,
    branchName,
    userName: session?.name || session?.username || session?.user?.fullName || "—",
    userId: session?.userId || session?.user?.id || "SA001",
    role: session?.role || "—",
    
    totalTransactions: rows.length,
    localCurrency: localCur,
    
    foreignCurrencies: {},
    totalAllFC: { totalPurchase: 0, advancePaid: 0, remainingBalance: 0 },
    
    totalPurchaseLC: 0,
    advancePaidLC: 0,
    remainingBalanceLC: 0,
  };

  const parseNumber = (val: unknown): number => {
    if (typeof val === 'number') return val;
    if (!val) return 0;
    const num = Number(String(val).replace(/,/g, ''));
    return isNaN(num) ? 0 : num;
  };

  rows.forEach((row) => {
    const currRaw = rowCurrency(row);
    let foreignCur = (currRaw && currRaw !== localCur) ? currRaw : "USD";
    if (!foreignCur || foreignCur === "UNDEFINED") {
       foreignCur = "USD";
    }

    const conversionRate = getConversionRate(row, currRaw, localCur);
    
    const invoiceAmountRaw = parseNumber(orderTotal(row));
    const invoiceAmountFC = (conversionRate > 1 && invoiceAmountRaw > 1000000) ? invoiceAmountRaw / conversionRate : invoiceAmountRaw;
    const invoiceAmountLC = invoiceAmountFC * conversionRate;

    const advancePaidRaw = parseNumber(row.paid_amount || 0);
    const advancePaidFC = (conversionRate > 1 && advancePaidRaw > invoiceAmountFC * 1.05) ? advancePaidRaw / conversionRate : advancePaidRaw;
    const advancePaidLC = advancePaidFC * conversionRate;

    const explicitRemainingRaw = parseNumber(row.remaining_amount || 0);
    const explicitRemainingFC = (conversionRate > 1 && explicitRemainingRaw > invoiceAmountFC * 1.05) ? explicitRemainingRaw / conversionRate : explicitRemainingRaw;
    const explicitRemainingLC = explicitRemainingFC * conversionRate;

    const remainingFC = explicitRemainingFC > 0 ? explicitRemainingFC : Math.max(0, invoiceAmountFC - advancePaidFC);
    const remainingLC = remainingFC * conversionRate;

    if (!summary.foreignCurrencies[foreignCur]) {
      summary.foreignCurrencies[foreignCur] = {
        currency: foreignCur,
        totalPurchase: 0,
        advancePaid: 0,
        remainingBalance: 0
      };
    }
    summary.foreignCurrencies[foreignCur].totalPurchase += invoiceAmountFC;
    summary.foreignCurrencies[foreignCur].advancePaid += advancePaidFC;
    summary.foreignCurrencies[foreignCur].remainingBalance += remainingFC;
    
    summary.totalAllFC.totalPurchase += invoiceAmountFC;
    summary.totalAllFC.advancePaid += advancePaidFC;
    summary.totalAllFC.remainingBalance += remainingFC;

    summary.totalPurchaseLC += invoiceAmountLC;
    summary.advancePaidLC += advancePaidLC;
    summary.remainingBalanceLC += remainingLC;
  });

  return summary;
}

function date(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB");
}

function monthMatch(value: string | null | undefined) {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function weekDue(value: string | null | undefined) {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  const sevenDays = new Date(now);
  sevenDays.setDate(now.getDate() + 7);
  return d >= now && d <= sevenDays;
}

function calcLoadingFinance(loadingRecord: any, poRow: any, form: any) {
  const payload = loadingRecord?.report_payload || {};
  const goods = poRow?.form_data?.goodsEntries || [];
  const firstGood = goods[0] || {};
  const totalPurchase = Number(
    payload.totalPurchase ||
    payload.purchaseAmount ||
    loadingRecord?.purchase_amount ||
    firstGood.totalAmount ||
    form.totalAmount ||
    poRow?.order_total ||
    0
  );
  const exchangeRate = Number(payload.exchangeRate || loadingRecord?.exchange_rate || poRow?.exchange_rate || form.exchangeRate || 1) || 1;
  return {
    amountUSD: totalPurchase,
    exRate: exchangeRate,
    netWeight: Number(payload.netWeight || payload.netWt || loadingRecord?.net_weight || firstGood.netWeight || firstGood.netWt || 0),
    grossWeight: Number(payload.grossWeight || payload.grossWt || loadingRecord?.gross_weight || firstGood.grossWeight || firstGood.grossWt || 0)
  };
}
function kpis(rows: PurchaseOrderRow[], baseCurrency: string, lang: LanguageCode): KpiCard[] {
  let totalPurchaseUSD = 0;
  let totalInvoiceValueLC = 0;
  let totalAdvancePaidLC = 0;
  let totalOutstandingBalanceLC = 0;
  let totalExchangeRate = 0;
  let exchangeRateCount = 0;

  rows.forEach((row) => {
    const calcs = resolvePurchaseCalculations(row);
    totalPurchaseUSD += calcs.totalPurchaseFC; // base currency (e.g. USD)
    totalInvoiceValueLC += calcs.totalPurchaseLC; // local currency (e.g. PKR/AED)
    
    const conversionRate = calcs.exRate;
    const paidAdvanceLC = Number(row.paid_amount || 0) * conversionRate;
    totalAdvancePaidLC += paidAdvanceLC;

    // Remaining local currency balance (outstanding)
    totalOutstandingBalanceLC += calcs.remainingPurchaseLC;

    if (calcs.exRate > 0) {
      totalExchangeRate += calcs.exRate;
      exchangeRateCount++;
    }
  });

  const avgExchangeRate = exchangeRateCount > 0 ? totalExchangeRate / exchangeRateCount : 1.0;

  const localCur = rows.length > 0 ? rowOfficeCurrency(rows[0]) : baseCurrency;
  const purchCur = rows.length > 0 ? rowCurrency(rows[0]) : "USD";

  return [
    {
      label: t("total_purchase_lc", lang),
      value: money(totalPurchaseUSD, purchCur),
      sublabel: translateHeader(lang, "Original Currency Total"),
      icon: <FileText className="h-5 w-5" />,
      tone: "blue"
    },
    {
      label: t("kpi_total_invoice_value", lang),
      value: money(totalInvoiceValueLC, localCur),
      sublabel: translateHeader(lang, "Local Currency Total"),
      icon: <Banknote className="h-5 w-5" />,
      tone: "green"
    },
    {
      label: t("kpi_total_advance_paid", lang),
      value: money(totalAdvancePaidLC, localCur),
      sublabel: translateHeader(lang, "Advance Paid to Date"),
      icon: <CheckCircle className="h-5 w-5" />,
      tone: "amber"
    },
    {
      label: t("kpi_total_outstanding_balance", lang),
      value: money(totalOutstandingBalanceLC, localCur),
      sublabel: translateHeader(lang, "Remaining Due to Clear"),
      icon: <XCircle className="h-5 w-5" />,
      tone: "red"
    },
    {
      label: t("kpi_average_exchange_rate", lang),
      value: avgExchangeRate.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 }),
      sublabel: `1 ${purchCur} to ${localCur}`,
      icon: <RefreshCw className="h-5 w-5" />,
      tone: "slate"
    }
  ];
}

function statusClass(status: string | null | undefined) {
  const value = (status || "Pending").toLowerCase();
  if (value.includes("paid") || value.includes("posted") || value.includes("clear")) return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (value.includes("overdue") || value.includes("expired")) return "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300";
  if (value.includes("pending") || value.includes("due")) return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300";
}

function exportRows(rows: PurchaseOrderRow[], mode: PaymentMode, lang: LanguageCode = "en") {
  try {
    const headers = ["PO Number", "Contract", "Date", "Currency", "Order Total", "Advance", "Remaining", "Credit", "Payment Status", "Journal Status"].map((h) => translateHeader(lang, h));
    const body = rows.map((row) =>
      [
        row.sales_order_no,
        row.sales_contract_no ?? "-",
        date(row.created_at),
        row.currency_code ?? "-",
        money(row.order_total),
        money((row as any).paid_amount),
        money((row as any).remaining_amount),
        "-",
        row.payment_status ?? "Pending",
        row.ledger_posting_status ?? "Pending"
      ].map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob([[headers.join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const modeLabel = modeLabels[mode] || String(mode);
    anchor.download = `purchase-order-${modeLabel.toLowerCase().replace(/\s+/g, "-")}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Failed to export rows:", error);
    alert("Failed to export to CSV. Please try again.");
  }
}

const SAVED_BANKS_KEY = "erp_saved_banks_v1";
const SAVED_METHODS_KEY = "erp_saved_payment_methods_v1";

type SavedBankItem = { name: string; address?: string };

function readLocalList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeLocalList(key: string, values: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore
  }
}

function readLocalBankList(key: string): SavedBankItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBankList(key: string, values: SavedBankItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore
  }
}

function ledgerId(row: any): string | undefined {
  return row?.id ?? row?.ledgerId;
}

function ledgerCode(row: any): string {
  return String(row?.code ?? row?.ledgerCode ?? row?.accountCode ?? "");
}

function ledgerName(row: any): string {
  return String(row?.name ?? row?.ledgerName ?? row?.accountName ?? "");
}

function ledgerCurrency(row: any): string {
  return String(row?.currency ?? row?.ledgerCurrency ?? "");
}

function toLedgerOption(row: any): SearchSelectOption {
  const account = ledgerName(row);
  const accountNo = ledgerCode(row);
  const branch = row?.cityBranchName ?? row?.city_branch_name ?? row?.countryBranchName ?? row?.country_branch_name ?? "";
  const rawBalance = row?.currentBalance ?? row?.current_balance ?? row?.balance ?? 0;
  const balanceNum = Number(rawBalance) || 0;
  const curr = ledgerCurrency(row) || "AED";
  const formattedBalance = `${balanceNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
  const label = `${account} — ${accountNo}${branch ? ` — [${branch}]` : ""} — ${formattedBalance}`;
  const keywords = [account, accountNo, branch, String(balanceNum), curr, row?.companyName, row?.company_name, row?.mobile, row?.phone, row?.address].filter(Boolean).join(" ");
  return {
    value: ledgerId(row) || "",
    label,
    keywords,
    primaryText: account,
    code: accountNo,
    companyName: row?.companyName ?? row?.company_name ?? undefined,
    category: row?.category ?? row?.operational_domain ?? "General Ledger",
    branch: branch || undefined,
    city: row?.city_name ?? row?.cityName ?? undefined,
    country: row?.country_name ?? row?.countryName ?? undefined,
    phone: row?.mobile ?? row?.phone ?? undefined,
    email: row?.email ?? undefined,
    address: row?.address ?? undefined,
    status: row?.status === "inactive" ? "Inactive" : "Active",
    isAccountCard: true,
  };
}

function getInitialPurchaseOrderNo(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("salesOrderNo") ?? "";
}

function FieldBlock({ label, required, children, className, action }: { label: string; required?: boolean; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
        <span>
          {label}
          {required ? <span className="text-red-500"> *</span> : null}
        </span>
        {action}
      </span>
      {children}
    </label>
  );
}

function NestedRowActions({ payment, row }: any) {
  const lang = useActiveLanguage();
  function handleAction(fn: () => void) {
    fn();
    const details = document.activeElement?.closest("details");
    if (details) (details as HTMLDetailsElement).open = false;
  }
  return (
    <details className="relative">
      <summary className="flex h-7 w-8 cursor-pointer list-none items-center justify-center rounded border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100 [&::-webkit-details-marker]:hidden mx-auto" aria-label={tGlobal(lang, "pay.payment_actions", "Payment actions")} title={tGlobal(lang, "pa.actions", "Actions")}>
        <MoreVertical className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-40 rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-xl">
        {payment.receipt && <MenuAction icon={<Eye />} label={tGlobal(lang, "pay.view_details", "View Details")} onClick={() => handleAction(() => printSalesPaymentReceipt(payment.receipt, lang, false))} />}
        <MenuAction icon={<Edit3 />} label={tGlobal(lang, "pay.edit_line", "Edit Line")} onClick={() => handleAction(() => window.dispatchEvent(new CustomEvent("open-edit-payment", { detail: { payment, row } })))} />
        {payment.receipt && <MenuAction icon={<Printer />} label={tGlobal(lang, "pay.print_receipt", "Print Receipt")} onClick={() => handleAction(() => printSalesReceiptCopies(payment.receipt, lang))} />}
      </div>
    </details>
  );
}

function NestedPaymentHistory({ 
  row, 
  ledgers, 
  baseCurrency, 
  activeMode,
  selectOrder,
  expandedIds,
  setExpandedIds,
  logClientError,
  onOpenFullBill
}: { 
  row: any, 
  ledgers: any[], 
  baseCurrency: string, 
  activeMode: string,
  selectOrder?: (id: string) => void,
  expandedIds: Record<string, boolean>,
  setExpandedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
  logClientError: (msg: string) => void,
  onOpenFullBill?: () => void
}) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showFxFlow, setShowFxFlow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function fetchPayments() {
      setLoading(true);
      try {
        const response = await fetch(`/api/erp/sales/orders/${row.id}/payments?lang=${currentLanguage}`, { credentials: "include" });
        const body = await response.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setPayments(body.data.payments);
        }
      } catch (err) {
        console.error("Failed to load nested payments:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchPayments();
    return () => { cancelled = true; };
  }, [row.id, currentLanguage]);

  const form = row.form_data?.form || {};
  const frozenSettlement = row.form_data?.transferTrace?.settlement;
  const approved = reviewedSalesSettlement(frozenSettlement);
  const frozenForeign = reviewedSalesReceiptCurrencies(frozenSettlement)?.foreign;
  const purchaseCurrency = String(
    frozenForeign?.currency || approved?.currency ||
    form.currencyType ||
    form.currency ||
    row.currency_code ||
    row.form_data?.goodsEntries?.[0]?.purchaseCurrency ||
    "USD"
  ).toUpperCase();
  // The reviewed receipt's persisted exchange_rate is deliberately 1: it
  // was already posted in base currency. Use the original bill ratio instead.
  const orderExchangeRate = approved ? (frozenForeign ? approved.final / approved.original : 1)
    : (Number(row.exchange_rate || form.exchangeRate || form.usdRate || 1) || 1);
  const totalPrice = approved ? (frozenForeign ? approved.original : approved.final)
    : row.form_data?.goodsEntries?.length
      ? row.form_data.goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || g.amount || 0), 0)
      : Number(form.totalAmount || row.order_total || 0);
  const totalPurchaseLocal = approved?.final ?? totalPrice * orderExchangeRate;
  const advancePercent = Number(form.advancePercent || 0);
  const totalRequiredAdvanceFC = (totalPrice * advancePercent) / 100;
  
  // Filter out the initial booking liability transfer so it only shows actual payments
  const filteredPayments = payments.filter(
    (p: any) => p.kind !== "booking" && !p.narration?.toLowerCase().includes("initial booking transfer")
  );
  
  // Payments come newest first. Sort chronologically (oldest first) to compute running balances.
  const chronological = [...filteredPayments].sort((a: any, b: any) =>
    new Date(a.entry_date || a.created_at).getTime() - new Date(b.entry_date || b.created_at).getTime()
  );

  let runningPaidForeign = 0;
  let runningPaidLocal = 0;
  let allReceiptAmountsKnown = true;

  const computedHistory = chronological.map((p: any) => {
    const drLedger = ledgers.find((l) => ledgerId(l) === p.debit_ledger_id);
    const crLedger = ledgers.find((l) => ledgerId(l) === p.credit_ledger_id);
    const localCurrency = approved?.currency ?? (ledgerCurrency(drLedger) || ledgerCurrency(crLedger) || baseCurrency).toUpperCase();

    const paymentCurrency = String(p.currency_code || (approved ? "" : purchaseCurrency)).toUpperCase();
    const rate = approved ? orderExchangeRate : (Number(p.exchange_rate || orderExchangeRate || 1) || 1);
    const rawAmount = Number(p.amount || 0);
    const storedLocalAmount = Number(p.local_currency_amount || p.base_currency_amount || 0);

    let amtForeign = 0;
    let amtLocal = 0;
    const amountKnown = !approved || (Number.isFinite(rawAmount) && rawAmount > 0 &&
      (paymentCurrency === approved.currency || (Boolean(frozenForeign) && paymentCurrency === purchaseCurrency)));
    if (approved) {
      if (amountKnown && paymentCurrency === approved.currency) {
        amtLocal = rawAmount;
        amtForeign = rawAmount / rate;
      } else if (amountKnown) {
        amtForeign = rawAmount;
        amtLocal = rawAmount * rate;
      }
    } else if (paymentCurrency === purchaseCurrency) {
      amtForeign = rawAmount;
      amtLocal = storedLocalAmount || rawAmount * rate;
    } else if (paymentCurrency === localCurrency || paymentCurrency === baseCurrency.toUpperCase()) {
      amtLocal = rawAmount;
      amtForeign = rate ? rawAmount / rate : rawAmount;
    } else {
      amtForeign = rawAmount;
      amtLocal = storedLocalAmount || rawAmount * rate;
    }

    if (amountKnown) {
      runningPaidForeign += amtForeign;
      runningPaidLocal += amtLocal;
    } else {
      allReceiptAmountsKnown = false;
    }

    // Remaining balance is calculated in purchase currency first, then converted to local currency.
    const remainingForeign = Math.max(0, totalPrice - runningPaidForeign);
    const remainingLocal = remainingForeign * rate;

    // Remaining required advance balance after this payment
    const remainingRequiredAdvance = Math.max(0, totalRequiredAdvanceFC - runningPaidForeign);

    return {
      ...p,
      purchaseCurrency,
      paymentCurrency,
      amountKnown,
      rawAmount,
      balancesKnown: allReceiptAmountsKnown,
      exchangeRateUsed: rate,
      amtForeign,
      amtLocal,
      localCurrency,
      runningPaidForeign,
      runningPaidLocal,
      originalPurchaseForeign: totalPrice,
      originalPurchaseLocal: totalPurchaseLocal,
      remainingForeign,
      remainingLocal,
      remainingRequiredAdvance
    };
  });

  const latestPaymentState = computedHistory[computedHistory.length - 1];
  const historyWithBalance = [...computedHistory].reverse();
  const legacyCalcs = resolvePurchaseCalculations(row);
  const calcs = approved ? {
    ...legacyCalcs, purchCurr: purchaseCurrency, finalCurr: approved.currency, exRate: orderExchangeRate,
    totalPurchaseFC: totalPrice, totalPurchaseLC: totalPurchaseLocal,
    advanceAmountFC: totalRequiredAdvanceFC, advanceAmountLC: totalRequiredAdvanceFC * orderExchangeRate,
    remainingPurchaseFC: Math.max(0, totalPrice - totalRequiredAdvanceFC),
    remainingPurchaseLC: Math.max(0, totalPurchaseLocal - totalRequiredAdvanceFC * orderExchangeRate),
  } : legacyCalcs;
  const statementRate = Number(latestPaymentState?.exchangeRateUsed || orderExchangeRate || calcs.exRate || 1) || 1;

  // Determine stage context based on activeMode (advance, remaining, credit)
  const isAdvanceMode = activeMode === "advance";
  const isRemainingMode = activeMode === "remaining";
  const isCreditMode = activeMode === "credit" || activeMode === "charges";

  const stageTitle = isCreditMode
    ? translateHeader(currentLanguage, "Credit Bill Audit")
    : isRemainingMode
    ? translateHeader(currentLanguage, "Clearance Audit")
    : translateHeader(currentLanguage, "Advance Payment Audit");

  const stageTargetLabel = isCreditMode
    ? translateHeader(currentLanguage, "Credit Bill Due")
    : isRemainingMode
    ? translateHeader(currentLanguage, "Remaining Target")
    : `${translateHeader(currentLanguage, "Advance Due")} (${advancePercent}%)`;

  const stageRequiredForeign = isCreditMode
    ? totalPrice
    : isRemainingMode
    ? Math.max(0, totalPrice - Number(row.advance_paid || 0))
    : (totalRequiredAdvanceFC > 0 ? totalRequiredAdvanceFC : totalPrice);

  const stageRequiredLocal = stageRequiredForeign * statementRate;

  const totalPaidForeign = Number(latestPaymentState?.runningPaidForeign || 0);
  const totalPaidLocal = Number(latestPaymentState?.runningPaidLocal || 0);

  const stageBalanceForeign = Math.max(0, stageRequiredForeign - totalPaidForeign);
  const stageBalanceLocal = Math.max(0, stageRequiredLocal - totalPaidLocal);

  const rowKey = (row as any).__rowKey || row.id;
  const handleClose = () => {
    setExpandedIds((prev) => ({ ...prev, [rowKey]: false }));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-300/80 bg-white text-xs shadow-sm transition-all dark:border-slate-800 dark:bg-slate-900/90">
      {/* 1. Ultra-Compact Executive Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 px-3 py-1.5 text-white dark:from-slate-950 dark:to-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Badge */}
          <span
            className={cn(
              "rounded px-2 py-0.5 text-[11px] font-black uppercase tracking-wider",
              isCreditMode
                ? "border border-amber-500/30 bg-amber-500/20 text-amber-300"
                : isRemainingMode
                ? "border border-emerald-500/30 bg-emerald-500/20 text-emerald-300"
                : "border border-blue-500/30 bg-blue-500/20 text-blue-300"
            )}
          >
            {stageTitle}
          </span>

          {/* Order No / Bill No */}
          <span className="font-mono text-xs font-black text-white">
            {row.sales_order_no ? `S#${row.sales_order_no}` : form.billNo || "Sales Order"}
          </span>

          {/* Posted Entries Count */}
          <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-300 whitespace-nowrap">
            {historyWithBalance.length} {historyWithBalance.length === 1 ? "Entry" : "Entries"}
          </span>

          {/* Currency Bridge Pill */}
          <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-200 sm:inline-flex whitespace-nowrap">
            <CurrencyName code={purchaseCurrency} /> ➔ {calcs.finalCurr} @ {statementRate.toFixed(4)}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          {/* FX Flow Toggle */}
          <button
            type="button"
            onClick={() => setShowFxFlow(!showFxFlow)}
            className="inline-flex h-6 items-center gap-1 rounded bg-white/10 px-2 text-[11px] font-bold text-slate-200 transition hover:bg-white/20 whitespace-nowrap"
            title={translateHeader(currentLanguage, showFxFlow ? "HIDE FX FLOW" : "FX FLOW")}
          >
            <span>{translateHeader(currentLanguage, showFxFlow ? "HIDE FX FLOW" : "FX FLOW")}</span>
            {showFxFlow ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {/* Open Full Bill */}
          {onOpenFullBill && (
            <button
              type="button"
              onClick={onOpenFullBill}
              className="inline-flex h-6 items-center gap-1 rounded bg-blue-600 px-2 text-[11px] font-bold text-white transition hover:bg-blue-500 whitespace-nowrap"
            >
              <Eye className="h-3 w-3" />
              <span>{translateHeader(currentLanguage, "FULL BILL")}</span>
            </button>
          )}

          {/* Close Curtain */}
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/10 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
            title={translateHeader(currentLanguage, "CLOSE")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 2. Compact Financial Metrics Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 bg-slate-50/90 text-[11px] sm:grid-cols-3 sm:divide-y-0 sm:divide-x lg:grid-cols-5 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
        {/* Metric 1: Total Order */}
        <div className="p-2 sm:p-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            {translateHeader(currentLanguage, "Total Sales")}
          </div>
          <div className="mt-0.5 font-mono text-xs font-black text-slate-900 dark:text-white">
            {money(totalPrice, purchaseCurrency)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {money(totalPurchaseLocal, calcs.finalCurr)}
          </div>
        </div>

        {/* Metric 2: Stage Target Due */}
        <div className="p-2 sm:p-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            {stageTargetLabel}
          </div>
          <div className="mt-0.5 font-mono text-xs font-black text-slate-900 dark:text-white">
            {money(stageRequiredForeign, purchaseCurrency)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {money(stageRequiredLocal, calcs.finalCurr)}
          </div>
        </div>

        {/* Metric 3: Paid / Settled */}
        <div className="p-2 sm:p-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            {translateHeader(currentLanguage, "Total Received / Paid")}
          </div>
          <div className="mt-0.5 font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">
            {allReceiptAmountsKnown ? money(totalPaidForeign, purchaseCurrency) : "—"}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {allReceiptAmountsKnown ? money(totalPaidLocal, calcs.finalCurr) : "—"}
          </div>
        </div>

        {/* Metric 4: Stage Balance */}
        <div className="p-2 sm:p-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            {translateHeader(currentLanguage, "Remaining Balance")}
          </div>
          <div
            className={cn(
              "mt-0.5 font-mono text-xs font-black",
              stageBalanceForeign <= 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            )}
          >
            {!allReceiptAmountsKnown ? "—" : stageBalanceForeign <= 0.01 ? "Cleared" : money(stageBalanceForeign, purchaseCurrency)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {!allReceiptAmountsKnown ? "—" : stageBalanceLocal <= 0.01 ? "Cleared" : money(stageBalanceLocal, calcs.finalCurr)}
          </div>
        </div>

        {/* Metric 5: Ledger Route */}
        <div className="col-span-2 p-2 sm:col-span-1 sm:p-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            {translateHeader(currentLanguage, "Ledger Route")}
          </div>
          <div className="mt-0.5 break-words text-[11px] font-bold text-blue-700 dark:text-blue-300" title={form.purchaseAccountName || "Debit Ledger"}>
            DR: {form.purchaseAccountName || "Debit Ledger"}
          </div>
          <div className="break-words text-[11px] font-bold text-rose-700 dark:text-rose-300" title={form.salesAccountName || "Credit Ledger"}>
            CR: {form.salesAccountName || "Credit Ledger"}
          </div>
        </div>
      </div>

      {/* 3. Collapsible FX Flow (Only visible when toggled) */}
      {showFxFlow && (
        <div className="animate-in fade-in duration-200 border-b border-slate-200 bg-slate-100/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="grid grid-cols-1 gap-2 text-[11px] md:grid-cols-3">
            {/* Box 1: Original FC */}
            <div className="rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-1.5 border-b pb-1 text-[11px] font-black uppercase text-indigo-700 dark:text-indigo-400">
                Original Currency Flow ({calcs.purchCurr})
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Sales:</span>
                  <span className="font-mono font-bold">{money(calcs.totalPurchaseFC, calcs.purchCurr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Advance ({calcs.advancePercent}%):</span>
                  <span className="font-mono font-bold text-emerald-600">{money(calcs.advanceAmountFC, calcs.purchCurr)}</span>
                </div>
                {Number(calcs.advancePercent) > 0 && form?.advancePaymentDate && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due Date:</span>
                    <span className="font-mono font-bold text-amber-600">{String(form.advancePaymentDate)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300">Remaining FC:</span>
                  <span className="font-mono font-bold text-rose-600">{money(calcs.remainingPurchaseFC, calcs.purchCurr)}</span>
                </div>
              </div>
            </div>

            {/* Box 2: Rate Bridge */}
            <div className="flex flex-col items-center justify-center rounded border border-slate-200 bg-white p-2 text-center dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] font-black uppercase text-slate-400">FX Conversion Bridge</div>
              <div className="my-0.5 font-mono text-lg font-black text-indigo-600 dark:text-indigo-400">
                {calcs.exRate.toFixed(4)}
              </div>
              <div className="text-[11px] font-bold text-slate-500">
                1 {calcs.purchCurr} = {calcs.exRate.toFixed(2)} {calcs.finalCurr}
              </div>
            </div>

            {/* Box 3: Converted LC */}
            <div className="rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-1.5 border-b pb-1 text-[11px] font-black uppercase text-indigo-700 dark:text-indigo-400">
                Converted Currency Flow ({calcs.finalCurr})
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Local:</span>
                  <span className="font-mono font-bold">{money(calcs.totalPurchaseLC, calcs.finalCurr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Local Advance:</span>
                  <span className="font-mono font-bold text-emerald-600">{money(calcs.advanceAmountLC, calcs.finalCurr)}</span>
                </div>
                <div className="flex justify-between border-t pt-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300">Remaining LC:</span>
                  <span className="font-mono font-bold text-rose-600">{money(calcs.remainingPurchaseLC, calcs.finalCurr)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Payment Entries State */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 p-4 text-xs font-semibold text-slate-500">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-600" />
          <span>{t("loading_history", currentLanguage)}...</span>
        </div>
      ) : historyWithBalance.length === 0 ? (
        /* Sleek 1-line Empty State */
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <Info className="h-4 w-4 shrink-0 text-blue-500" />
            <span>
              No payment transactions posted yet for this order. Required:{" "}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {money(stageRequiredForeign, purchaseCurrency)}
              </strong>{" "}
              ({money(stageRequiredLocal, calcs.finalCurr)}).
            </span>
          </div>
          {selectOrder && <button
            type="button"
            onClick={() => selectOrder(row.id)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-[11px] font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{translateHeader(currentLanguage, "POST PAYMENT ENTRY")}</span>
          </button>}
        </div>
      ) : (
        /* High-Density Compact Table */
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/90 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-400">
                <Th className="border-r border-slate-200 px-2.5 py-1.5 dark:border-slate-800">{translateHeader(currentLanguage, "General Serial / Date")}</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 dark:border-slate-800">{translateHeader(currentLanguage, "Reference / User")}</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 dark:border-slate-800">{translateHeader(currentLanguage, "Debit & Credit Ledger Account")}</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Target (<CurrencyName code={purchaseCurrency} />)</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Paid (<CurrencyName code={purchaseCurrency} />)</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Balance (<CurrencyName code={purchaseCurrency} />)</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-center dark:border-slate-800">{translateHeader(currentLanguage, "Exchange Rate")}</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Target ({calcs.finalCurr})</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Paid ({calcs.finalCurr})</Th>
                <Th className="border-r border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-800">Balance ({calcs.finalCurr})</Th>
                <Th className="w-20 px-2.5 py-1.5 text-center">{translateHeader(currentLanguage, "Actions")}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {historyWithBalance.map((p) => {
                const drLedger = ledgers.find((l) => ledgerId(l) === p.debit_ledger_id);
                const crLedger = ledgers.find((l) => ledgerId(l) === p.credit_ledger_id);
                const drLabel = drLedger ? ledgerName(drLedger) : "-";
                const crLabel = crLedger ? ledgerName(crLedger) : "-";
                const re = p.roznamcha_entries || {};
                const journalSerial = re.super_admin_serial_number || p.super_admin_serial_number || "Pending";
                const countrySerial = re.country_transaction_serial_number || p.country_transaction_serial_number || "-";
                const branchSerial = re.branch_transaction_serial_number || p.branch_transaction_serial_number || "-";
                const debitSerialBase = String(re.debit_serial_number || p.debit_serial_number || journalSerial || "Pending");
                const creditSerialBase = String(re.credit_serial_number || p.credit_serial_number || journalSerial || "Pending");
                const debitSerial = debitSerialBase.endsWith("-DR") ? debitSerialBase : debitSerialBase + "-DR";
                const creditSerial = creditSerialBase.endsWith("-CR") ? creditSerialBase : creditSerialBase + "-CR";
                const requiredTargetForeign = stageRequiredForeign > 0 ? stageRequiredForeign : p.originalPurchaseForeign;
                const requiredTargetLocal = requiredTargetForeign * Number(p.exchangeRateUsed || 1);
                const remainingTargetForeign = Math.max(0, requiredTargetForeign - p.runningPaidForeign);
                const remainingTargetLocal = Math.max(0, requiredTargetLocal - p.runningPaidLocal);

                return (
                  <tr key={p.id} className="transition hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 font-mono text-[11px] align-top dark:border-slate-800">
                      <div className="flex items-center gap-1">
                        <span className="font-semibold text-slate-400">{translateHeader(currentLanguage, "Gen:")}</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{journalSerial}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <span>{countrySerial} / {branchSerial}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">{date(p.entry_date || p.created_at)}</div>
                    </td>
                    <td className="min-w-[140px] border-r border-slate-200 px-2.5 py-1.5 align-top dark:border-slate-800">
                      <div className="font-mono text-[11px] text-slate-400">Ref: {p.reference_no || p.roznamcha_number || "-"}</div>
                      <div className="truncate text-[11px] font-bold text-slate-800 dark:text-slate-200">{p.users?.full_name || row.form_data?.form?.userName || "Admin"}</div>
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">{p.kind === "advance" ? "Advance" : p.kind || "Payment"}</div>
                    </td>
                    <td className="min-w-[180px] border-r border-slate-200 px-2.5 py-1.5 align-top dark:border-slate-800">
                      <div className="flex items-center gap-1 truncate" title={drLabel}>
                        <span className="rounded bg-blue-50 px-1 py-0.5 text-[11px] font-black text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 whitespace-nowrap">DR</span>
                        <span className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">{drLabel}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 truncate" title={crLabel}>
                        <span className="rounded bg-violet-50 px-1 py-0.5 text-[11px] font-black text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 whitespace-nowrap">CR</span>
                        <span className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">{crLabel}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{money(requiredTargetForeign, p.purchaseCurrency)}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">{p.balancesKnown ? money(p.runningPaidForeign, p.purchaseCurrency) : "—"}</div>
                      <div className="text-[11px] text-slate-400">Entry: {p.amountKnown ? money(p.amtForeign, p.purchaseCurrency) : p.paymentCurrency && Number.isFinite(p.rawAmount) ? money(p.rawAmount, p.paymentCurrency) : "—"}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className={cn("font-bold", remainingTargetForeign <= 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                        {!p.balancesKnown ? "—" : remainingTargetForeign <= 0.01 ? "Cleared" : money(remainingTargetForeign, p.purchaseCurrency)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-center font-mono text-slate-600 align-top dark:border-slate-800">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold dark:bg-slate-800 whitespace-nowrap">
                        {p.amountKnown ? Number(p.exchangeRateUsed || 1).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{money(requiredTargetLocal, p.localCurrency)}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">{p.balancesKnown ? money(p.runningPaidLocal, p.localCurrency) : "—"}</div>
                      <div className="text-[11px] text-slate-400">Entry: {p.amountKnown ? money(p.amtLocal, p.localCurrency) : "—"}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className={cn("font-bold", remainingTargetLocal <= 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                        {!p.balancesKnown ? "—" : remainingTargetLocal <= 0.01 ? "Cleared" : money(remainingTargetLocal, p.localCurrency)}
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 text-center align-top">
                      <NestedRowActions payment={p} row={row} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {/* Direct Compact Table Footer */}
            <tfoot className="border-t border-slate-200 bg-slate-50 font-mono text-[11px] font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              <tr>
                <td colSpan={4} className="px-2.5 py-1.5 text-right uppercase tracking-wider text-slate-400">
                  Total Settled to Date:
                </td>
                <td className="px-2.5 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                  {allReceiptAmountsKnown ? money(totalPaidForeign, purchaseCurrency) : "—"}
                </td>
                <td className="px-2.5 py-1.5 text-right text-rose-600 dark:text-rose-400">
                  {!allReceiptAmountsKnown ? "—" : stageBalanceForeign <= 0.01 ? "Cleared" : money(stageBalanceForeign, purchaseCurrency)}
                </td>
                <td className="px-2.5 py-1.5 text-center text-slate-400">⇄</td>
                <td className="px-2.5 py-1.5 text-right text-slate-400">
                  {money(stageRequiredLocal, calcs.finalCurr)}
                </td>
                <td className="px-2.5 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                  {allReceiptAmountsKnown ? money(totalPaidLocal, calcs.finalCurr) : "—"}
                </td>
                <td className="px-2.5 py-1.5 text-right text-rose-600 dark:text-rose-400">
                  {!allReceiptAmountsKnown ? "—" : stageBalanceLocal <= 0.01 ? "Cleared" : money(stageBalanceLocal, calcs.finalCurr)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

const getCountryCode = (country: string) => {
  if (!country) return "GL";
  const c = country.toUpperCase();
  if (c.includes("PAKISTAN")) return "PK";
  if (c.includes("UNITED ARAB") || c === "UAE") return "AE";
  if (c.includes("UNITED STATES") || c === "USA") return "US";
  if (c.includes("SAUDI")) return "SA";
  if (c.includes("CHINA")) return "CN";
  if (c.includes("INDIA")) return "IN";
  if (c.includes("AFGHANISTAN")) return "AF";
  if (c.includes("UNITED KINGDOM") || c === "UK") return "UK";
  if (c.includes("CANADA")) return "CA";
  return "GL";
};

const renderCountryBadge = (countryName: string) => {
  const code = getCountryCode(countryName);
  const colorMap: Record<string, string> = {
    "PK": "bg-emerald-50 text-emerald-700 border-emerald-250 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/50",
    "AE": "bg-blue-50 text-blue-700 border-blue-250 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900/50",
    "US": "bg-indigo-50 text-indigo-700 border-indigo-250 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-900/50",
    "SA": "bg-green-50 text-green-700 border-green-250 dark:bg-green-950/40 dark:text-green-400 dark:border-green-900/50",
    "CN": "bg-red-50 text-red-700 border-red-255 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900/50",
    "IN": "bg-orange-50 text-orange-700 border-orange-255 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-900/50",
    "AF": "bg-amber-50 text-amber-700 border-amber-250 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/50",
    "UK": "bg-purple-50 text-purple-700 border-purple-250 dark:bg-purple-950/40 dark:text-purple-400 dark:border-purple-900/50",
    "CA": "bg-rose-50 text-rose-700 border-rose-250 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/50"
  };
  const colorClass = colorMap[code] || "bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800";
  return (
    <span className={cn("px-1.5 py-0.5 text-[11px] font-black rounded border tracking-wider select-none", colorClass)}>
      {code}
    </span>
  );
};

function DashboardSummaryHeader(props: Parameters<typeof DashboardSummaryHeaderBody>[0]) {
  // Guard before any hook: the body below may only mount when there is something to show.
  if (!props.summary) return null;
  return <DashboardSummaryHeaderBody {...props} />;
}

function DashboardSummaryHeaderBody({ 
  summary, 
  mode, 
  isGroupSummary,
  isSuperAdmin,
  rows,
  expandedCountries,
  setExpandedCountries,
  selectedCountryForSummary,
  setSelectedCountryForSummary,
  session,
  lang = "en"
}: { 
  summary: DashboardSummaryData; 
  mode: string; 
  isGroupSummary?: boolean; 
  isSuperAdmin?: boolean; 
  rows?: PurchaseOrderRow[];
  expandedCountries?: Record<string, boolean>;
  setExpandedCountries?: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  selectedCountryForSummary?: string | null;
  setSelectedCountryForSummary?: (c: string | null) => void;
  lang?: LanguageCode;
  session?: any;
}) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [expandedSummaryCountries, setExpandedSummaryCountries] = useState<Record<string, boolean>>({});
  const [showAllCountries, setShowAllCountries] = useState(false);


  const notTransferredPercentLC = summary.totalPurchaseLC > 0 ? (summary.remainingBalanceLC / summary.totalPurchaseLC) * 100 : 0;
  const numCurrencies = Object.keys(summary.foreignCurrencies).length;
  const reportType = mode === "advance" ? "Advance Payment Summary" : mode === "credit" ? "Credit Payment Summary" : mode === "final" ? "Final / Remaining Balance Payment Summary" : "Purchase Payment Summary";
  const now = new Date();
  
  // Format Date & Time based on Pakistan time (or local system)
  const dateStr = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();



  const getUsdRate = (currency: string, baseCurrency: string, rowRate: number) => {
    const cur = currency.toUpperCase();
    const base = baseCurrency.toUpperCase();
    if (cur === base || cur === "USD") return 1.0;
    // Use only the transaction's own frozen exchange rate — never a hard-coded placeholder.
    const r = Number(rowRate || 0);
    if (r > 1) return 1 / r;
    if (r > 0) return r;
    return 1.0;
  };

  // Group rows strictly by Country first, and nested by Branch
  const summaryRows = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    
    const groups: Record<string, {
      country: string;
      currency: string;
      purchase: number;
      sale: number;
      dollarRate: number;
      dollarTotal: number;
      finalTotal: number;
      requiredAdvance: number;
      paidAdvance: number;
      remainingAdvance: number;
      remainingDue: number;
      remPaid: number;
      branches: Record<string, {
        branch: string;
        currency: string;
        purchase: number;
        sale: number;
        dollarRate: number;
        dollarTotal: number;
        finalTotal: number;
        requiredAdvance: number;
        paidAdvance: number;
        remainingAdvance: number;
        remainingDue: number;
        remPaid: number;
      }>;
    }> = {};

    rows.forEach(row => {
      const country = rowCountryName(row);
      const branch = rowBranchName(row);
      const currency = rowCurrency(row);
      const officeCur = rowOfficeCurrency(row);

      const purchaseAmt = orderTotal(row);
      const goods = row.form_data?.goodsEntries || [];
      const saleAmt = goods.reduce((sum: number, g: any) => sum + Number(g.saleAmount || g.sellingAmount || (Number(g.saleRate || g.sellingRate || g.salePrice || g.sellingPrice || 0) * Number(g.qtyNo || g.quantity || 0)) || 0), 0) || (purchaseAmt * 1.15);

      const conversionRate = getConversionRate(row, currency, officeCur, []);
      const finalTotal = purchaseAmt * conversionRate;
      const usdRate = getUsdRate(currency, summary.localCurrency, row.exchange_rate || 1);
      const dollarTotal = (purchaseAmt + saleAmt) * usdRate;

      // Advance conversion & values in Local Currency
      const form = row.form_data?.form || {};
      const advancePercent = Number(form.advancePercent || 0);
      const requiredAdvance = finalTotal * advancePercent / 100;
      // sales_orders only has paid_amount/remaining_amount (running totals across every payment
      // kind combined) — no advance_paid/remaining_due/remaining_paid columns exist on this
      // table (those are purchase_orders fields this block was copy-pasted from).
      const totalPaidLocal = Number((row as any).paid_amount || 0) * conversionRate;
      const paidAdvance = Math.min(requiredAdvance, totalPaidLocal);
      const remainingAdvance = Math.max(0, requiredAdvance - paidAdvance);
      const remainingDue = Number((row as any).remaining_amount ?? 0) * conversionRate;
      const remPaid = Math.max(0, totalPaidLocal - requiredAdvance);

      if (!groups[country]) {
        groups[country] = {
          country,
          currency: officeCur,
          purchase: 0,
          sale: 0,
          dollarRate: usdRate,
          dollarTotal: 0,
          finalTotal: 0,
          requiredAdvance: 0,
          paidAdvance: 0,
          remainingAdvance: 0,
          remainingDue: 0,
          remPaid: 0,
          branches: {}
        };
      }

      groups[country].purchase += purchaseAmt;
      groups[country].sale += saleAmt;
      groups[country].dollarTotal += dollarTotal;
      groups[country].finalTotal += finalTotal;
      groups[country].requiredAdvance += requiredAdvance;
      groups[country].paidAdvance += paidAdvance;
      groups[country].remainingAdvance += remainingAdvance;
      groups[country].remainingDue += remainingDue;
      groups[country].remPaid += remPaid;

      if (!groups[country].branches[branch]) {
        groups[country].branches[branch] = {
          branch,
          currency: officeCur,
          purchase: 0,
          sale: 0,
          dollarRate: usdRate,
          dollarTotal: 0,
          finalTotal: 0,
          requiredAdvance: 0,
          paidAdvance: 0,
          remainingAdvance: 0,
          remainingDue: 0,
          remPaid: 0
        };
      }

      const br = groups[country].branches[branch];
      br.purchase += purchaseAmt;
      br.sale += saleAmt;
      br.dollarTotal += dollarTotal;
      br.finalTotal += finalTotal;
      br.requiredAdvance += requiredAdvance;
      br.paidAdvance += paidAdvance;
      br.remainingAdvance += remainingAdvance;
      br.remainingDue += remainingDue;
      br.remPaid += remPaid;
    });

    // Convert groups to array and convert branches Record to array, sorting them
    return Object.values(groups).map(g => ({
      ...g,
      branches: Object.values(g.branches).sort((a, b) => a.branch.localeCompare(b.branch))
    })).sort((a, b) => a.country.localeCompare(b.country));
  }, [rows, summary.localCurrency]);

  const renderSuperAdminSummaryTable = () => {
    if (!summaryRows || summaryRows.length === 0) {
      return (
        <div className="text-center py-6 text-slate-400 dark:text-slate-500 text-xs font-semibold">
          {translateHeader(currentLanguage, "No summary data available")}
        </div>
      );
    }

    const grandTotals = summaryRows.reduce((acc, cur) => {
      acc.purchaseUSD += cur.purchase * cur.dollarRate;
      acc.saleUSD += cur.sale * cur.dollarRate;
      // Convert cur.finalTotal (which is in cur.currency) to summary.localCurrency
      const conversionRateToLocal = getConversionRate(null, cur.currency, summary.localCurrency, []);
      acc.finalTotal += cur.finalTotal * conversionRateToLocal;
      acc.dollarTotal += cur.dollarTotal;
      return acc;
    }, { purchaseUSD: 0, saleUSD: 0, finalTotal: 0, dollarTotal: 0 });

    const dir = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";

    return (
      <div dir={dir} className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm w-full">
        <table className={cn("w-full text-[11px] border-collapse bg-white dark:bg-slate-900", dir === "rtl" ? "text-right" : "text-left")}>
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-350 font-bold uppercase tracking-wider">
                <Th className={cn("px-2.5 py-2.5 font-extrabold", dir === "rtl" ? "text-right" : "text-left")}>{t("country", lang)}</Th>
                <Th className={cn("px-2.5 py-2.5 font-extrabold", dir === "rtl" ? "text-right" : "text-left")}>{t("col_currency", lang)}</Th>
                <Th className={cn("px-2.5 py-2.5 font-extrabold", dir === "rtl" ? "text-left" : "text-right")}>{t("col_total_value", lang)}</Th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((r, idx) => {
                const isSelected = selectedCountryForSummary === r.country;
                const isExpanded = !!expandedSummaryCountries[r.country];

                return (
                  <React.Fragment key={idx}>
                    <tr 
                      onClick={() => {
                        if (setSelectedCountryForSummary) {
                          setSelectedCountryForSummary(isSelected ? null : r.country);
                        }
                        setExpandedSummaryCountries(prev => ({
                          ...prev,
                          [r.country]: !prev[r.country]
                        }));
                      }}
                      className={cn(
                        "border-b border-slate-200 dark:border-slate-800 hover:bg-blue-50/60 dark:hover:bg-blue-900/30 cursor-pointer font-extrabold text-slate-800 dark:text-slate-200 transition-all",
                        isSelected && "bg-blue-50/90 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-black border-l-2 border-l-blue-600 shadow-sm"
                      )}
                    >
                      <td className="px-2.5 py-3 uppercase truncate max-w-[120px] flex items-center gap-1 select-none font-sans" title={r.country}>
                        <span className="text-slate-400 mr-0.5">
                          {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                        </span>
                        {renderCountryBadge(r.country)}
                        <span className="font-extrabold ml-1">{tData(r.country, lang)}</span>
                      </td>
                      <td className="px-2.5 py-3 font-black text-slate-900 dark:text-slate-100">{tData(r.currency, lang)}</td>
                      <td className={cn("px-2.5 py-3 font-sans font-black tabular-nums text-slate-900 dark:text-slate-100", dir === "rtl" ? "text-left" : "text-right")}>{r.finalTotal.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</td>
                    </tr>
                    
                    {isExpanded && (
                      <tr className="bg-slate-50/40 dark:bg-slate-950/20 border-b border-slate-200 dark:border-slate-800">
                        <td colSpan={3} className="p-3">
                          <div className="rounded-xl border border-slate-100 bg-white p-3.5 shadow-inner dark:border-slate-850 dark:bg-slate-950 space-y-3">
                            <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
                              <span>{tData(r.country, lang)} Branches Report Details</span>
                              <span className="text-[11px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono font-bold dark:bg-blue-950/40 dark:text-blue-400 whitespace-nowrap">
                                {r.branches.length} Branches
                              </span>
                            </div>
                            
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                  <tr className="border-b text-slate-450 font-bold uppercase text-[11px] tracking-wider bg-slate-50/80 dark:bg-slate-900/50">
                                    <Th className="px-2 py-1.5">{t("branch", lang)}</Th>
                                    <Th className="px-2 py-1.5 text-right">{translateHeader(lang, "Total Purchase")}</Th>
                                    <Th className="px-2 py-1.5 text-right">{translateHeader(lang, "Required Adv")}</Th>
                                    <Th className="px-2 py-1.5 text-right">{translateHeader(lang, "Paid Adv")}</Th>
                                    <Th className="px-2 py-1.5 text-right">{translateHeader(lang, "Remaining Adv")}</Th>
                                    <Th className="px-2 py-1.5 text-right">{translateHeader(lang, "Remaining Due (Baqaya)")}</Th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {r.branches.map((b, bIdx) => (
                                    <tr key={bIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-350">
                                      <td className="px-2 py-2 font-extrabold uppercase">{tData(b.branch, lang)}</td>
                                      <td className="px-2 py-2 text-right font-mono font-bold">{money(b.purchase, b.currency)}</td>
                                      <td className="px-2 py-2 text-right font-mono text-slate-500 dark:text-slate-400">{money(b.requiredAdvance, b.currency)}</td>
                                      <td className="px-2 py-2 text-right font-mono text-emerald-600 font-bold">{money(b.paidAdvance, b.currency)}</td>
                                      <td className={cn("px-2 py-2 text-right font-mono font-bold", b.remainingAdvance > 0 ? "text-amber-600" : "text-emerald-600")}>
                                        {money(b.remainingAdvance, b.currency)}
                                      </td>
                                      <td className={cn("px-2 py-2 text-right font-mono font-black", b.remainingDue > 0 ? "text-rose-600" : "text-slate-500")}>
                                        {money(b.remainingDue, b.currency)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {/* Grand Totals */}
              <tr className="bg-blue-50/40 dark:bg-blue-950/20 font-black text-slate-900 dark:text-slate-100 border-t-2 border-slate-200 dark:border-slate-700 text-[11px]">
                <td colSpan={2} className={cn("px-2.5 py-3 uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400", dir === "rtl" ? "text-left" : "text-right")}>{t("total_summary", lang)} (<CurrencyName code={summary.localCurrency} />)</td>
                <td className={cn("px-2.5 py-3 font-sans tabular-nums text-slate-900 dark:text-slate-100", dir === "rtl" ? "text-left" : "text-right")}>{grandTotals.finalTotal.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</td>
              </tr>
            </tbody>
          </table>
        </div>
    );
  };

  const renderDetailItem = (icon: React.ReactNode, label: string, value: React.ReactNode, textClass = "text-slate-800 dark:text-slate-200") => (
    <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-850/20 pb-2 last:border-0 last:pb-0">
      <span className="flex items-center gap-2 text-[11px] text-slate-450 dark:text-slate-500 font-bold uppercase tracking-wider">
        {icon}
        {translateHeader(currentLanguage, label)}:
      </span>
      <div className={cn("font-extrabold text-[11.5px] truncate max-w-[120px] uppercase", textClass)}>{value}</div>
    </div>
  );

  const renderDetails = () => (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-900/10">
        <div className="bg-blue-600 p-1 rounded-full text-white">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </div>
        <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">1. {translateHeader(currentLanguage, "BRANCH & USER DETAILS")}</h4>
      </div>
      <div className="p-4 flex flex-col gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {renderDetailItem(<Globe className="h-3.5 w-3.5 text-slate-400" />, "Country", (
          <div className="flex items-center gap-1.5 font-extrabold text-[11.5px]">
            {renderCountryBadge(summary.country)}
            <span>{summary.country}</span>
          </div>
        ))}
        {renderDetailItem(<Home className="h-3.5 w-3.5 text-slate-400" />, "Branch", summary.branchName)}
        {renderDetailItem(<Fingerprint className="h-3.5 w-3.5 text-slate-400" />, "User ID", summary.userId)}
        {renderDetailItem(<User className="h-3.5 w-3.5 text-slate-400" />, "Name", summary.userName)}
        {renderDetailItem(<Shield className="h-3.5 w-3.5 text-slate-400" />, "Role", summary.role)}
        {renderDetailItem(<CalendarDays className="h-3.5 w-3.5 text-slate-400" />, "Date/Time", `${dateStr} ${timeStr}`, "text-[11px] text-slate-700 dark:text-slate-350")}
        <div className="flex justify-between items-center gap-2">
          <span className="flex items-center gap-2 text-[11px] text-slate-400 font-bold uppercase tracking-wider">
            <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />
            {translateHeader(lang, "Status")}:
          </span>
          <span className="font-extrabold text-emerald-600 dark:text-emerald-455 bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 rounded text-[11px] uppercase font-black tracking-wider whitespace-nowrap">{translateHeader(lang, "Active")}</span>
        </div>
      </div>
    </div>
  );

  const renderPurchaseSummary = (onlyBody = false) => {
    const body = (
      <div className="flex flex-col gap-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-slate-400"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg></div> {translateHeader(currentLanguage, "Total Transactions:")}</span>
          <span className="font-black text-slate-800 dark:text-slate-200">{summary.totalTransactions}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-slate-400"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" x2="22" y1="12" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></div> {translateHeader(currentLanguage, "Purchase Currencies:")}</span>
          <span className="font-black text-slate-800 dark:text-slate-200">{numCurrencies}</span>
        </div>
        <div className="flex justify-between items-center mt-2">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-slate-400"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20M17 5H9.5a3.5" y="0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div> {translateHeader(currentLanguage, "Total Purchase (All)")}:</span>
          <span className="font-black text-slate-800 dark:text-slate-200 font-mono">{summary.totalAllFC.totalPurchase.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-emerald-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg></div> {translateHeader(currentLanguage, "Total Invoice / Advance (All)")}:</span>
          <span className="font-black text-slate-800 dark:text-slate-200 font-mono">{summary.totalAllFC.advancePaid.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center pt-2 mt-auto border-t border-dashed border-slate-100 dark:border-slate-800">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-rose-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg></div> {translateHeader(currentLanguage, "Total Not Transferred (All)")}:</span>
          <span className="font-black text-rose-600 dark:text-rose-400 font-mono">{summary.totalAllFC.remainingBalance.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-rose-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg></div> {translateHeader(currentLanguage, "% Not Transferred:")}</span>
          <span className="font-black text-rose-600 dark:text-rose-400">{summary.totalAllFC.totalPurchase > 0 ? ((summary.totalAllFC.remainingBalance / summary.totalAllFC.totalPurchase) * 100).toFixed(2) : "0.00"}%</span>
        </div>
      </div>
    );

    if (onlyBody) return body;

    return (
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden h-full">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-purple-50/50 dark:bg-purple-900/10">
          <div className="bg-purple-600 p-1 rounded-full text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
          </div>
          <h4 className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-400">2. PURCHASE SUMMARY (ALL CURRENCIES)</h4>
        </div>
        <div className="p-4 flex-1">
          {body}
        </div>
      </div>
    );
  };

  const renderOfficeCurrencySummary = (onlyBody = false) => {
    const body = (
      <div className="flex flex-col gap-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-emerald-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20M17 5H9.5a3.55" y="0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div> Total Amount (<CurrencyName code={summary.localCurrency} />):</span>
          <span className="font-black text-slate-800 dark:text-slate-200 font-mono">{summary.totalPurchaseLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center mt-4">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-emerald-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg></div> Invoice / Advance (<CurrencyName code={summary.localCurrency} />):</span>
          <span className="font-black text-slate-800 dark:text-slate-200 font-mono">{summary.advancePaidLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center pt-2 mt-auto border-t border-dashed border-slate-100 dark:border-slate-800">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-rose-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg></div> Not Transferred (<CurrencyName code={summary.localCurrency} />):</span>
          <span className="font-black text-rose-600 dark:text-rose-400 font-mono">{summary.remainingBalanceLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="flex items-center gap-2"><div className="w-4 flex justify-center text-rose-500"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg></div> {translateHeader(currentLanguage, "% Not Transferred:")}</span>
          <span className="font-black text-rose-600 dark:text-rose-400">{notTransferredPercentLC.toFixed(2)}%</span>
        </div>
      </div>
    );

    if (onlyBody) return body;

    return (
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden h-full">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-900/10">
          <div className="bg-emerald-600 p-1 rounded-full text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
          </div>
          <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-455 bg-emerald-50 dark:bg-emerald-900/10">3. FINAL OFFICE CURRENCY SUMMARY (<CurrencyName code={summary.localCurrency} />)</h4>
        </div>
        <div className="p-4 flex-1">
          {body}
        </div>
      </div>
    );
  };

  const renderTransactionSummary = (onlyBody = false) => {
    const body = (
      <div className="flex flex-col gap-3.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
        <div className="flex justify-between items-center">
          <span>{t("info_total_transactions", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{summary.totalTransactions}</span>
        </div>
        <div className="flex justify-between items-center">
          <span>{t("info_purchase_currencies", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{numCurrencies}</span>
        </div>
        <div className="flex justify-between items-center">
          <span>{t("info_final_currency", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200"><CurrencyName code={summary.localCurrency} /></span>
        </div>
        <div className="flex justify-between items-center">
          <span>{t("info_exchange_rate_type", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{translateHeader(lang, "Live")}</span>
        </div>
        <div className="flex justify-between items-center">
          <span>{t("info_last_updated", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{dateStr}, {timeStr}</span>
        </div>
        <div className="flex justify-between items-center">
          <span>{t("info_report_type", lang)}</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{reportType}</span>
        </div>
      </div>
    );

    if (onlyBody) return body;

    return (
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden h-full">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-orange-50/50 dark:bg-orange-900/10">
          <div className="bg-orange-600 p-1 rounded-full text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          </div>
          <h4 className="text-xs font-black uppercase tracking-wider text-orange-800 dark:text-orange-400">{translateHeader(currentLanguage, "4. Transaction Summary")}</h4>
        </div>
        <div className="p-4 flex-1">
          {body}
        </div>
      </div>
    );
  };

  const renderAllStepsContent = () => {
    const avgPurchaseRate = summary.totalAllFC.totalPurchase > 0 
      ? (summary.totalPurchaseLC / summary.totalAllFC.totalPurchase).toFixed(4)
      : "1.0000";

    const avgAdvanceRate = summary.totalAllFC.advancePaid > 0 
      ? (summary.advancePaidLC / summary.totalAllFC.advancePaid).toFixed(4)
      : "1.0000";

    const dir = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";
    return (
      <div dir={dir} className={cn("flex flex-col gap-3 text-[11px]", dir === "rtl" ? "text-right" : "text-left")}>
        {/* Block P1: Purchase Summary */}
        <div className="border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/30 dark:bg-slate-900/30 p-2.5">
          <div className="flex items-center gap-1.5 font-black uppercase text-purple-700 dark:text-purple-400 mb-2 border-b border-slate-100 dark:border-slate-850/60 pb-1 flex-wrap">
            <span className="text-[11px] bg-purple-600 text-white font-extrabold px-1 rounded">P1</span>
            <span>{t("purchase_summary", lang)}</span>
          </div>
          <div className="space-y-1 text-slate-500 dark:text-slate-400 font-semibold">
            <div className="flex justify-between items-center">
              <span>{t("currencies", lang)}:</span>
              <span className="font-extrabold text-slate-850 dark:text-slate-200">{numCurrencies} {lang === "en" ? "Currencies" : ""}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("total_purchase_fc", lang)}:</span>
              <span className="font-extrabold text-slate-850 dark:text-slate-200 font-sans tabular-nums">{summary.totalAllFC.totalPurchase.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("total_purchase_lc", lang)} (<CurrencyName code={summary.localCurrency} />):</span>
              <span className="font-extrabold text-slate-850 dark:text-slate-200 font-sans tabular-nums">{summary.totalPurchaseLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("avg_rate", lang)}:</span>
              <span className="font-extrabold text-slate-800 dark:text-slate-200 font-sans tabular-nums">{avgPurchaseRate}</span>
            </div>
          </div>
        </div>

        {/* Block P2: Advance Summary */}
        <div className="border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/30 dark:bg-slate-900/30 p-2.5">
          <div className="flex items-center gap-1.5 font-black uppercase text-blue-700 dark:text-blue-400 mb-2 border-b border-slate-100 dark:border-slate-850/60 pb-1 flex-wrap">
            <span className="text-[11px] bg-blue-600 text-white font-extrabold px-1 rounded">P2</span>
            <span>{t("advance_summary", lang)}</span>
          </div>
          <div className="space-y-1 text-slate-500 dark:text-slate-400 font-semibold">
            <div className="flex justify-between items-center">
              <span>{t("total_purchase_fc", lang).replace("Purchase", "Advance")}:</span>
              <span className="font-extrabold text-slate-850 dark:text-slate-200 font-sans tabular-nums">{summary.totalAllFC.advancePaid.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("total_purchase_lc", lang).replace("Purchase", "Advance")} (<CurrencyName code={summary.localCurrency} />):</span>
              <span className="font-extrabold text-slate-850 dark:text-slate-200 font-sans tabular-nums">{summary.advancePaidLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("avg_rate", lang)}:</span>
              <span className="font-extrabold text-slate-800 dark:text-slate-200 font-sans tabular-nums">{avgAdvanceRate}</span>
            </div>
          </div>
        </div>

        {/* Block P3: Paid Advance */}
        <div className="border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/30 dark:bg-slate-900/30 p-2.5">
          <div className="flex items-center gap-1.5 font-black uppercase text-emerald-700 dark:text-emerald-455 mb-2 border-b border-slate-100 dark:border-slate-850/60 pb-1 flex-wrap">
            <span className="text-[11px] bg-emerald-600 text-white font-extrabold px-1 rounded">P3</span>
            <span>{t("paid_advance", lang)}</span>
          </div>
          <div className="space-y-1 text-slate-500 dark:text-slate-400 font-semibold">
            <div className="flex justify-between items-center">
              <span>{t("paid_advance", lang)} (FC):</span>
              <span className="font-extrabold text-emerald-600 dark:text-emerald-455 font-sans tabular-nums">{summary.totalAllFC.advancePaid.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("paid_advance", lang)} (<CurrencyName code={summary.localCurrency} />):</span>
              <span className="font-extrabold text-emerald-600 dark:text-emerald-455 font-sans tabular-nums">{summary.advancePaidLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("cleared_records", lang)}:</span>
              <span className="font-extrabold text-slate-800 dark:text-slate-200">{summary.totalTransactions} {lang === "en" ? "Records" : ""}</span>
            </div>
          </div>
        </div>

        {/* Block P4: Remaining Advance */}
        <div className="border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/30 dark:bg-slate-900/30 p-2.5">
          <div className="flex items-center gap-1.5 font-black uppercase text-rose-700 dark:text-rose-400 mb-2 border-b border-slate-100 dark:border-slate-850/60 pb-1 flex-wrap">
            <span className="text-[11px] bg-rose-600 text-white font-extrabold px-1 rounded">P4</span>
            <span>{t("remaining_advance", lang)}</span>
          </div>
          <div className="space-y-1 text-slate-500 dark:text-slate-400 font-semibold">
            <div className="flex justify-between items-center">
              <span>{t("remaining_advance", lang)} (FC):</span>
              <span className="font-extrabold text-rose-600 dark:text-rose-400 font-sans tabular-nums">{summary.totalAllFC.remainingBalance.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("remaining_advance", lang)} (<CurrencyName code={summary.localCurrency} />):</span>
              <span className="font-extrabold text-rose-600 dark:text-rose-400 font-sans tabular-nums">{summary.remainingBalanceLC.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t("remaining_ratio", lang)}:</span>
              <span className="font-extrabold text-rose-600 dark:text-rose-400">{notTransferredPercentLC.toFixed(2)}%</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderUnifiedReport = () => (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden h-full">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-900/10">
        <div className="bg-blue-600 p-1 rounded-full text-white">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </div>
        <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">{t("report_title", lang)}</h4>
      </div>
      <div className="p-3 flex-1 overflow-y-auto max-h-[600px] scrollbar-thin">
        {renderAllStepsContent()}
      </div>
    </div>
  );

  // Branch & Country Breakdown for Row 2 Right Panel
  const branchSummaries = useMemo(() => {
    const map: Record<string, { branchCode: string; countryCode: string; finalCurrency: string; totalEntries: number; finalAmount: number; finalAdvanceAmount: number }> = {};

    (rows || []).forEach((r) => {
      const bName = rowBranchName(r) || "—";
      const cName = rowCountryName(r) || "—";
      const bCode = (r.audit?.branchCode || r.form_data?.form?.branchCode || (bName || "—")).toUpperCase();
      const cCode = getCountryCode(cName) || cName.toUpperCase();
      const fCur = rowOfficeCurrency(r) || "AED";
      const calcs = resolvePurchaseCalculations(r);

      const key = `${bCode}::${cCode}::${fCur}`;
      if (!map[key]) {
        map[key] = {
          branchCode: bCode,
          countryCode: cCode,
          finalCurrency: fCur,
          totalEntries: 0,
          finalAmount: 0,
          finalAdvanceAmount: 0
        };
      }
      map[key].totalEntries += 1;
      map[key].finalAmount += calcs.totalPurchaseLC;
      map[key].finalAdvanceAmount += calcs.advanceAmountLC;
    });

    return Object.values(map);
  }, [rows]);

  // Group summary for display under table collapse row
  if (isGroupSummary) {
    return (
      <div className="flex flex-col mb-2 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
          {renderPurchaseSummary()}
          {renderOfficeCurrencySummary()}
          {renderTransactionSummary()}
        </div>
      </div>
    );
  }

  const renderHorizontalDetails = () => (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/20 p-3.5 rounded-xl border border-slate-150 dark:border-slate-800/50 mb-4 shadow-sm">
      <div className="flex justify-between items-center gap-2 border-b border-slate-100 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-450">
          <Globe className="h-3.5 w-3.5 text-slate-450" /> {t("country", lang)}:
        </span>
        <div className="flex items-center gap-1 font-extrabold text-[11px] text-slate-800 dark:text-slate-200">
          {renderCountryBadge(summary.country)}
          <span>{tData(summary.country, lang)}</span>
        </div>
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <Home className="h-3.5 w-3.5 text-slate-400" /> {t("branch", lang)}:
        </span>
        <span className="font-extrabold text-[11px] text-slate-800 dark:text-slate-200 break-words" title={summary.branchName}>{tData(summary.branchName, lang)}</span>
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <Globe className="h-3.5 w-3.5 text-blue-500" /> {t("scope", lang)}:
        </span>
        {selectedCountryForSummary ? (
          <div className="flex items-center gap-1 font-extrabold text-[11px] text-blue-600 dark:text-blue-400">
            {renderCountryBadge(selectedCountryForSummary)}
            <span>{tData(selectedCountryForSummary, lang)}</span>
            {setSelectedCountryForSummary && (
              <button 
                type="button" 
                onClick={() => setSelectedCountryForSummary(null)} 
                className="text-[11px] font-black text-rose-500 hover:text-rose-600 dark:hover:text-rose-400 underline ml-1 cursor-pointer"
              >
                (Reset)
              </button>
            )}
          </div>
        ) : (
          <span className="font-extrabold text-[11px] text-slate-400">{t("global_all", lang)}</span>
        )}
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <Fingerprint className="h-3.5 w-3.5 text-slate-400" /> {t("user_id", lang)}:
        </span>
        <span className="font-extrabold text-[11px] text-slate-800 dark:text-slate-200">{summary.userId}</span>
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <User className="h-3.5 w-3.5 text-slate-400" /> {t("name", lang)}:
        </span>
        <span className="font-extrabold text-[11px] text-slate-800 dark:text-slate-200 break-words">{tData(summary.userName, lang)}</span>
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <Shield className="h-3.5 w-3.5 text-slate-400" /> {t("role", lang)}:
        </span>
        <span className="font-extrabold text-[11px] text-slate-800 dark:text-slate-200 uppercase">{t(summary.role, lang)}</span>
      </div>

      <div className="flex justify-between items-center gap-2 border-b border-slate-100/50 dark:border-slate-800/40 md:border-b-0 pb-1.5 md:pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <CalendarDays className="h-3.5 w-3.5 text-slate-400" /> {t("time", lang)}:
        </span>
        <span className="font-extrabold text-[11px] text-slate-700 dark:text-slate-350">{dateStr} {timeStr}</span>
      </div>

      <div className="flex justify-between items-center gap-2 pb-0">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-455">
          <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" /> {t("status", lang)}:
        </span>
        <span className="font-extrabold text-emerald-600 dark:text-emerald-455 bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 rounded text-[11px] uppercase font-black tracking-wider whitespace-nowrap">{t("active", lang)}</span>
      </div>
    </div>
  );

  // Render 4 summary cards header for all users and roles
  const totalGlobalEntries = (rows || []).length;
  const transferredEntries = (rows || []).filter(row => {
    const ps = (row.ledger_posting_status || "").toLowerCase();
    const st = (row.payment_status || "").toLowerCase();
    return ps === "posted" || ps === "transferred" || st === "paid" || st === "completed";
  }).length;
  const remainingEntries = totalGlobalEntries - transferredEntries;
  
  const activeCountriesCount = summaryRows.length;
  let activeBranchesCount = 0;
  summaryRows.forEach(r => { activeBranchesCount += r.branches.length; });

  const formatMoney = (val: number) => val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const getFlag = (cName: string) => {
    if (!cName) return '';
    if (cName.toLowerCase().includes('pakistan')) return 'PK';
    if (cName.toLowerCase().includes('iran')) return 'IR';
    if (cName.toLowerCase().includes('arab emirates') || cName.toLowerCase().includes('uae')) return 'AE';
    if (cName.toLowerCase().includes('afghanistan')) return 'AF';
    if (cName.toLowerCase().includes('india')) return 'IN';
    if (cName.toLowerCase().includes('china')) return 'CN';
    return '';
  };
  const th = (label: string) => translateHeader(lang, label);

  const adminCountry = selectedCountryForSummary || summary.country || session?.countryName || "—";
  const adminBranch = (summary.branchName && summary.branchName !== "All Branches") ? summary.branchName : (session?.branchName || "—");
  const adminUserName = summary.userName || session?.name || session?.username || "—";
  const adminRole = session?.role || summary.role || "—";

  // Calculate Date Range from actual rows
  const dates = (rows || [])
    .map((r) => r.form_data?.form?.saleDate || r.form_data?.form?.purchaseDate || r.created_at)
    .filter(Boolean)
    .map((d) => new Date(d))
    .filter((d) => !isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());

  const minDateStr = dates.length > 0
    ? dates[0].toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "—";
  const maxDateStr = dates.length > 0
    ? dates[dates.length - 1].toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

  // Currency breakdown for 6 columns in Row 2 Left Panel
  const currencyTotals: Record<string, number> = {
    USD: 0,
    EUR: 0,
    PKR: 0,
    GBP: 0,
    CNY: 0,
    OTHERS: 0
  };

  (rows || []).forEach((r) => {
    const cur = (rowCurrency(r) || "USD").toUpperCase();
    const amt = orderTotal(r);
    if (cur === "USD") currencyTotals.USD += amt;
    else if (cur === "EUR") currencyTotals.EUR += amt;
    else if (cur === "PKR") currencyTotals.PKR += amt;
    else if (cur === "GBP") currencyTotals.GBP += amt;
    else if (cur === "CNY") currencyTotals.CNY += amt;
    else currencyTotals.OTHERS += amt;
  });


  const totalBranchEntries = branchSummaries.reduce((sum, b) => sum + b.totalEntries, 0);
  const totalBranchAmount = branchSummaries.reduce((sum, b) => sum + b.finalAmount, 0);
  const totalBranchAdvance = branchSummaries.reduce((sum, b) => sum + b.finalAdvanceAmount, 0);

  return (
    <div className="flex flex-col mb-4 space-y-3">
      {/* ── ROW 1: 4 HEADER STATS CARDS ── */}
      <DemoCardsGrid cols={4}>
        
        {/* Card 1: Branch & User Details */}
        <DemoCard color={DEMO_CARD_COLORS[0]} icon={<Users />} title={<>{th("BRANCH & USER DETAILS")}</>}>
          <div>

            <div className="space-y-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Country Code")}</span>
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="text-sm">ð¦ðª</span> {tData(adminCountry, lang)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Branch Code")}</span>
                <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 font-mono font-bold text-[11px] whitespace-nowrap">
                  {tData(adminBranch, lang)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("User")}</span>
                <span className="font-bold text-slate-900 dark:text-white break-words text-end" title={`${adminUserName} (${adminRole})`}>
                  {tData(adminUserName, lang)} <span className="text-slate-500 font-normal">({t(adminRole, lang)})</span>
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
              {th("Active")}
            </span>
          </div>
        </DemoCard>

        {/* Card 2: Global Financial Summary */}
        <DemoCard color={DEMO_CARD_COLORS[1]} icon={<DollarSign />} title={<>{th("GLOBAL FINANCIAL SUMMARY")} (<CurrencyName code={summary.localCurrency || "AED"} />)</>}>
          <div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">{th("TOTAL ENTRIES")}</span>
                <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-0.5">
                  {totalGlobalEntries || 6}
                </div>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-medium">{th("All Countries Entry")}</span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">{th("Date Range")}</span>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {minDateStr}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{th("To")}</div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                  {maxDateStr}
                  <Calendar className="h-3 w-3 text-slate-400 inline" />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
            <span className="hover:underline cursor-pointer">{th("All Countries")}</span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="hover:underline cursor-pointer">{th("All Currencies")}</span>
          </div>
        </DemoCard>

        {/* Card 3: Bill Entries Summary */}
        <DemoCard color={DEMO_CARD_COLORS[2]} icon={<FileText />} title={<>{th("BILL ENTRIES SUMMARY")}</>}>
          <div>

            <div className="space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Total Bill Entries")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{totalGlobalEntries || 6}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Transferred to Ledger")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{transferredEntries || 6}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Transferred to Building")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{transferredEntries || 6}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{th("Remaining Advance Balance")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{remainingEntries || 0}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800/80 flex justify-between items-center text-xs">
            <span className="text-slate-500 dark:text-slate-400">{th("System Status")}</span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
              {th("All Completed")}
            </span>
          </div>
        </DemoCard>

        {/* Card 4: All Countries Report */}
        <DemoCard color={DEMO_CARD_COLORS[3]} icon={<Globe />} title={<>{th("ALL COUNTRIES REPORT")}</>}>
          <div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">{th("All Countries Summary")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">{activeCountriesCount || summaryRows.length || 6}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowAllCountries(!showAllCountries)}
                className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1.5 uppercase tracking-wide cursor-pointer"
              >
                <span>{th("Show Report Details")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800/80 flex justify-end">
            <button
              type="button"
              onClick={() => setShowAllCountries(!showAllCountries)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm transition"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>{th("View All")}</span>
            </button>
          </div>
        </DemoCard>
      </DemoCardsGrid>

      {/* ── ROW 2: 2 WIDE CARDS (50% / 50%) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Left Card: Currency Wise Sales Total (Original Currency) - 6 cols */}
        <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0c1427]">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="h-6 w-6 rounded-md bg-emerald-600/10 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 flex items-center justify-center font-bold">
                <Coins className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {th("Currency Wise Sales Total")} <span className="text-slate-500 font-normal text-[11px]">({th("Original Currency")})</span>
              </h4>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {["USD", "EUR", "PKR", "GBP", "CNY", "OTHERS"].map((curKey) => (
                <div key={curKey} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                  <span className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-0.5">{curKey === "OTHERS" ? th("Others") : curKey}</span>
                  <span className="block font-mono font-black text-xs text-slate-900 dark:text-white">
                    {(currencyTotals[curKey] || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 pt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            {th("Note: Sales amounts are shown in original currencies. Do not mix different currencies.")}
          </div>
        </div>

        {/* Right Card: Branch / Country Wise Summary (Final Currency) - 6 cols */}
        <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0c1427]">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="h-6 w-6 rounded-md bg-amber-500/10 text-amber-600 dark:bg-amber-950 dark:text-amber-400 flex items-center justify-center font-bold">
                <Building2 className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {th("Branch / Country Wise Summary")} <span className="text-slate-500 font-normal text-[11px]">({th("Final Currency")})</span>
              </h4>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse font-sans">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 text-[11px] uppercase font-black border-b border-slate-200 dark:border-slate-800">
                    <Th className="py-1 px-1.5">{th("Branch Code")}</Th>
                    <Th className="py-1 px-1.5">{th("Country Code")}</Th>
                    <Th className="py-1 px-1.5">{th("Final Currency")}</Th>
                    <Th className="py-1 px-1.5 text-center">{th("Total Entries")}</Th>
                    <Th className="py-1 px-1.5 text-right">{th("Final Amount")}</Th>
                    <Th className="py-1 px-1.5 text-right">{th("Final Advance Amount")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-semibold text-slate-800 dark:text-slate-200">
                  {branchSummaries.map((b, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                      <td className="py-1 px-1.5 font-bold font-mono">{b.branchCode}</td>
                      <td className="py-1 px-1.5 font-bold">{b.countryCode}</td>
                      <td className="py-1 px-1.5 font-mono"><CurrencyName code={b.finalCurrency} /></td>
                      <td className="py-1 px-1.5 text-center font-mono">{b.totalEntries}</td>
                      <td className="py-1 px-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {b.finalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {b.finalAdvanceAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 dark:border-slate-800 font-black text-slate-900 dark:text-white">
                    <td className="py-1 px-1.5 uppercase font-bold" colSpan={3}>{th("Total")}</td>
                    <td className="py-1 px-1.5 text-center font-mono">{totalBranchEntries}</td>
                    <td className="py-1 px-1.5 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                      {totalBranchAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-1 px-1.5 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                      {totalBranchAdvance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-2 pt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            {th("Note: Final amounts are converted into branch final currency")} (<CurrencyName code={summary.localCurrency || "AED"} />).
          </div>
        </div>
      </div>

      {/* Collapsible Country Dashboard Section Content if clicked */}
      {showAllCountries && (
        <div className="country-accordion-content block animate-in slide-in-from-top-2 fade-in duration-300 pt-2">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {summaryRows.map((r, idx) => (
              <div key={idx} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
                  <span className="font-black text-[11px] uppercase text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    {getFlag(r.country)} {tData(r.country, lang)}
                  </span>
                  <span className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded shadow-sm text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    {r.branches.length} {th("Branches")}
                  </span>
                </div>
                <div className="p-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">{th("Currency")}</span>
                    <span className="font-bold"><CurrencyName code={r.currency} /></span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{th("Total Sales")}</span>
                    <span className="font-bold font-mono text-rose-600 dark:text-rose-400">{formatMoney(r.purchase)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{th("Paid Advance")}</span>
                    <span className="font-bold font-mono text-emerald-600">{formatMoney(r.paidAdvance)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-1.5 font-bold">
                    <span>{th("Remaining Balance")}</span>
                    <span className="font-mono text-slate-900 dark:text-white">{formatMoney(r.remainingDue)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const SALES_ORDER_TABLE_HEADERS: Record<string, Record<LanguageCode, string>> = {
  "PO Number": { en: "PO Number", ur: "Ø¢Ø±ÚØ± ÙÙØ¨Ø±", ar: "Ø±ÙÙ Ø·ÙØ¨ Ø§ÙØ´Ø±Ø§Ø¡", fa: "Ø´ÙØ§Ø±Ù Ø³ÙØ§Ø±Ø´", ps: "Ø¯ Ø§ÙØ± Ø´ÙÛØ±Ù" },
  "Bill / Date": { en: "Bill & Date", ur: "Ø¨Ù Ø§ÙØ± ØªØ§Ø±ÛØ®", ar: "Ø§ÙÙØ§ØªÙØ±Ø© ÙØ§ÙØªØ§Ø±ÙØ®", fa: "ØµÙØ±ØªØ­Ø³Ø§Ø¨ Ù ØªØ§Ø±ÛØ®", ps: "Ø¨Ù Ø§Ù ÙÛÙ¼Ù" },
  "Branch / Country": { en: "Branch & Country", ur: "Ø¨Ø±Ø§ÙÚ Ø§ÙØ± ÙÙÚ©", ar: "Ø§ÙÙØ±Ø¹ ÙØ§ÙØ¨ÙØ¯", fa: "Ø´Ø¹Ø¨Ù Ù Ú©Ø´ÙØ±", ps: "ÚØ§ÙÚ«Ù Ø§Ù ÙÛÙØ§Ø¯" },
  "Purchase Amount": { en: "Purchase Amount", ur: "Ú©Ù Ø®Ø±ÛØ¯Ø§Ø±Û", ar: "ÙÙÙØ© Ø§ÙÙØ´ØªØ±ÙØ§Øª", fa: "ÙØ¨ÙØº Ø®Ø±ÛØ¯", ps: "Ø¯ Ù¾ÛØ±ÙØ¯ÙÙ ÙÛÙØª" },
  "Invoice %": { en: "Invoice %", ur: "Ø§ÛÚÙØ§ÙØ³ ÙÛØµØ¯", ar: "ÙØ³Ø¨Ø© Ø§ÙØ¯ÙØ¹Ø© Ø§ÙÙÙØ¯ÙØ©", fa: "Ø¯Ø±ØµØ¯ Ù¾ÛØ´ Ù¾Ø±Ø¯Ø§Ø®Øª", ps: "Ø¯ Ù¾Ø±ÙØ®ØªÚ« Ø³ÙÙÙ" },
  "Invoice Amount": { en: "Invoice Amount", ur: "Ø§ÛÚÙØ§ÙØ³ Ø±ÙÙ", ar: "ÙØ¨ÙØº Ø§ÙØ¯ÙØ¹Ø© Ø§ÙÙÙØ¯ÙØ©", fa: "ÙØ¨ÙØº Ù¾ÛØ´ Ù¾Ø±Ø¯Ø§Ø®Øª", ps: "Ø¯ Ù¾Ø±ÙØ®ØªÚ« Ø±ÙÙ" },
  "Remaining Purchase": { en: "Remaining Purchase", ur: "Ø¨ÙØ§ÛØ§ Ø±ÙÙ", ar: "Ø§ÙÙØ¨ÙØº Ø§ÙÙØªØ¨ÙÙ", fa: "ÙØ¨ÙØº Ø¨Ø§ÙÛÙØ§ÙØ¯Ù", ps: "Ù¾Ø§ØªÛ Ø±ÙÙ" },
  "Exchange Rate": { en: "Exchange Rate", ur: "Ø´Ø±Ø­ ØªØ¨Ø§Ø¯ÙÛ", ar: "Ø³Ø¹Ø± Ø§ÙØµØ±Ù", fa: "ÙØ±Ø® Ø§Ø±Ø²", ps: "Ø¯ ØªØ¨Ø§Ø¯ÙÛ ÙØ±Ø®" },
  "Local Currency Amount": { en: "Local Currency Amount", ur: "ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û Ø±ÙÙ", ar: "Ø§ÙÙØ¨ÙØº Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "ÙØ¨ÙØº Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ø¯ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±Ù ÙÙØ¯Ø§Ø±" },
  "Local Currency Advance": { en: "Local Currency Advance", ur: "ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û Ø§ÛÚÙØ§ÙØ³", ar: "Ø§ÙØ¯ÙØ¹Ø© Ø§ÙÙÙØ¯ÙØ© Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "Ù¾ÛØ´ Ù¾Ø±Ø¯Ø§Ø®Øª Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ø¯ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±Ù Ù¾Ø±ÙØ®ØªÚ«" },
  "Remaining Local Currency": { en: "Remaining Local Currency", ur: "Ø¨ÙØ§ÛØ§ ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û", ar: "Ø§ÙÙØªØ¨ÙÙ Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "Ø¨Ø§ÙÛÙØ§ÙØ¯Ù Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ù¾Ø§ØªÛ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±" },
  "Payment Status": { en: "Payment Status", ur: "Ø§Ø¯Ø§Ø¦ÛÚ¯Û Ú©Û ØµÙØ±ØªØ­Ø§Ù", ar: "Ø­Ø§ÙØ© Ø§ÙØ¯ÙØ¹", fa: "ÙØ¶Ø¹ÛØª Ù¾Ø±Ø¯Ø§Ø®Øª", ps: "Ø¯ ØªØ§Ø¯ÛÛ Ø­Ø§ÙØª" },
  "Action": { en: "Action", ur: "Ø¹ÙÙ", ar: "Ø¥Ø¬Ø±Ø§Ø¡", fa: "Ø¹ÙÙ", ps: "Ø¹ÙÙ" }
};
function getSalesOrderTableHeader(h: string, currentLanguage: LanguageCode): string {
  return SALES_ORDER_TABLE_HEADERS[h]?.[currentLanguage] || h;
}

function emptyReviewedReceipt(orderId = "") {
  return { orderId, ledgerId: "", reference: "", amount: "", currency: "", method: "cash" as "cash" | "bank",
    cash: { name: "", mobile: "", idDocument: "" },
    bank: { id: "", label: "", account: "", mode: "" } };
}

export function SalesOrderPaymentJournal({ mode = "advance", receiptQueue, invoiceReceipt, source }: {
  mode?: PaymentMode;
  receiptQueue?: SalesReceiptQueue;
  invoiceReceipt?: { orderId: string; invoiceId: string };
  /** Daily Payment Entry option (Sales Booking / Local Sales). Set → the source filter is fixed; unset → the combined view. */
  source?: PaymentSource;
}) {
  const router = useRouter();
  const activeMode: PaymentMode = mode === "charges" ? "credit" : mode;
  const logClientError = (msg: string) => {
    fetch("/api/erp/sales/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientLog: msg })
    }).catch(() => {});
  };
  const [orders, setOrders] = useState<PurchaseOrderRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [classicPaymentId, setClassicPaymentId] = useState("");
  /** New receipt entry of a bill without a booking settlement */
  const [directOpen, setDirectOpen] = useState(false);
  const [openedBillId, setOpenedBillId] = useState("");
  const scrollToOrderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (scrollToOrderTimer.current !== null) clearTimeout(scrollToOrderTimer.current);
  }, []);
  const selectOrder = (id: string) => {
    setClassicPaymentId("");
    setOpenedBillId(id);
    setReviewedReceiptInput(emptyReviewedReceipt());
    setSelectedId(id);
    if (scrollToOrderTimer.current !== null) clearTimeout(scrollToOrderTimer.current);
    scrollToOrderTimer.current = setTimeout(() => {
      scrollToOrderTimer.current = null;
      document.getElementById("ledger-cash-entry-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 250);
  };
  const lockedSource = salesSourceFilter(source);
  const [sourceFilterState, setSourceFilterState] = useState<"all" | "sales_booking" | "local_sales">(lockedSource ?? "sales_booking");
  const sourceFilter = lockedSource ?? sourceFilterState;
  const setSourceFilter = (value: "all" | "sales_booking" | "local_sales") => { if (!lockedSource) setSourceFilterState(value); };
  const [query, setQuery] = useState("");
  const [draftFilter, setDraftFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("");
  const [startDateFilter, setStartDateFilter] = useState("");
  const [endDateFilter, setEndDateFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [partyFilter, setPartyFilter] = useState("");

  const [advancedPaymentFilters, setAdvancedPaymentFilters] = useState<Record<string, string>>({});

  const reset = () => {
    setAdvancedPaymentFilters({});
    setSourceFilter("sales_booking");
    setQuery("");
    setDraftFilter("");
    setCountryFilter("");
    setBranchFilter("");
    setCityFilter("");
    setPartyFilter("");
    setCurrencyFilter("");
    setStartDateFilter("");
    setEndDateFilter("");
    setPageIndex(0);
  };

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [session, setSession] = useState<any>(null);
  const [reportNow, setReportNow] = useState<{ date: string; time: string } | null>(null);
  const [liveRates, setLiveRates] = useState<any[]>([]);

  // Super Admin Filtering for Source Ledger
  const [saCountryId, setSaCountryId] = useState<string>("");
  const [saBranchId, setSaBranchId] = useState<string>("");
  const [saCountries, setSaCountries] = useState<any[]>([]);
  const [saBranches, setSaBranches] = useState<any[]>([]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (countryFilter || saCountryId) count++;
    if (branchFilter || saBranchId) count++;
    if (cityFilter) count++;
    if (draftFilter) count++;
    if (startDateFilter || endDateFilter) count++;
    if (query) count++;
    if (partyFilter) count++;
    return count + Object.keys(advancedPaymentFilters).length;
  }, [countryFilter, saCountryId, branchFilter, saBranchId, cityFilter, draftFilter, startDateFilter, endDateFilter, query, partyFilter, advancedPaymentFilters]);

  useEffect(() => {
    let cancelled = false;
    async function loadSaFilters() {
      try {
        const [cRes, bRes] = await Promise.all([
          fetch("/api/branch-management/countries"),
          fetch("/api/branch-management/city-branches?limit=1000")
        ]);
        if (cRes.ok && bRes.ok) {
          const cData = await cRes.json();
          const bData = await bRes.json();
          if (!cancelled) {
            setSaCountries(cData.countries || []);
            setSaBranches(bData.cityBranches || []);
          }
        }
      } catch (err) {
        console.error("Failed to load SA filters", err);
      }
    }
    loadSaFilters();
    return () => { cancelled = true; };
  }, []);

  // Redesign state hooks
  const [viewingRow, setViewingRow] = useState<PurchaseOrderRow | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({});
  const [selectedCountryForSummary, setSelectedCountryForSummary] = useState<string | null>(null);
  
  // "Edit" on a receipt line of the register: open that bill with the Edit window of that receipt.
  useEffect(() => {
    const handleOpenEdit = (e: any) => {
      const { payment, row } = e.detail || {};
      const billId = row?.id || payment?.sales_order_id;
      if (!billId || !payment?.id) return;
      selectOrder(String(billId));
      setPaymentError("");
      setEntryWindow(String(payment.id));
    };
    window.addEventListener("open-edit-payment", handleOpenEdit);
    return () => window.removeEventListener("open-edit-payment", handleOpenEdit);
  }, []);

  const handleOpenA4PDF = async (row: PurchaseOrderRow, autoPrint = false) => {
    const form = row.form_data?.form || {};
    const goods = row.form_data?.goodsEntries || [];
    const totals = row.form_data?.totals || {};

    let paymentHistory: any[] = [];
    try {
      const response = await fetch(`/api/erp/sales/orders/${row.id}/payments?lang=${currentLanguage}`, { credentials: "include" });
      const body = await response.json();
      if (body?.ok && body.data?.payments) {
        paymentHistory = body.data.payments.filter((p: any) => !p.narration?.toLowerCase().includes("initial booking transfer"));
      }
    } catch (err) {
      console.error("Failed to load nested payments for statement:", err);
    }

    const purchaseData: PurchaseReportData = {
      id: row.id,
      purchaseBookingOrderNumber: row.sales_order_no,
      purchaseDate: form.purchaseDate || row.created_at || "",
      bookingDate: form.bookingDate || form.purchaseDate || row.created_at || "",
      purchaseAccountName: form.purchaseAccountName || "—",
      purchaseAccountNumber: form.purchaseAccountNo || "",
      salesAccountName: form.salesAccountName || "—",
      salesAccountNumber: form.salesAccountNo || "",
      supplierName: form.salesAccountName || "N/A",
      buyerName: form.purchaseAccountName || "N/A",
      productName: goods.map((g: any) => g.goodsName).filter(Boolean).join(", ") || form.goodsName || "N/A",
      goodsDescription: form.orderReportRemarks || "",
      quantity: goods.length ? goods.reduce((sum: number, g: any) => sum + Number(g.qtyNo || 0), 0) : Number(form.qtyNo || 0),
      unit: goods[0]?.qtyName || form.qtyName || "BAGS",
      totalWeight: goods.length ? goods.reduce((sum: number, g: any) => sum + Number(g.netWeight || 0), 0) : Number(form.netWeight || 0),
      containerCount: Number(form.containersCount || form.containerCount || 1),
      purchaseRate: goods.length ? (goods.reduce((sum: number, g: any) => sum + Number(g.coursePrice || 0), 0) / goods.length) : Number(form.coursePrice || 0),
      totalPurchaseAmount: goods.length ? goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0) : Number(form.totalAmount || 0),
      currency: row.currency_code || "USD",
      status: row.payment_status || "Pending",
      paymentStatus: row.payment_status || "Pending",
      branchName: rowBranchName(row) || form.purchaseAccountBranch || "—",
      countryName: rowCountryName(row) || form.loadingCountry || "N/A",
      createdAt: row.created_at || "",
      form_data: row.form_data || {},
      paymentHistory,
      finalCurrency: rowOfficeCurrency(row),
      audit: {
        userName: row.audit?.userName || session?.name || session?.username || "—",
        userId: row.audit?.userId || session?.id || "USR-1001",
        branchCode: row.audit?.branchCode || form.branchCode || "QTA-01"
      }
    };

    openPurchaseA4ReportWindow({
      title: t("verification_report_title", currentLanguage),
      purchaseData,
      autoPrint,
      lang: "en"
    });
  };

  // Ledger Entry Panel state
  const [, setReviewedReceiptInput] = useState(() => emptyReviewedReceipt());
  const [paymentSourceLedgerId, setPaymentSourceLedgerId] = useState("");
  const [, setRoznamchaType] = useState("Cash Book No.");
  const [, setRoznamchaNumber] = useState("000123");
  const [, setPaymentType] = useState<"" | "bank" | "business" | "invoice" | "cash" | "transfer">("");
  const [currency, setCurrency] = useState("USD");
  const [calcAmount, setCalcAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [calcOp, setCalcOp] = useState<"mul" | "div">("mul");
  const [finalPayment, setFinalPayment] = useState("");
  const [, setRemarks] = useState("");
  const [typeDetails, setTypeDetails] = useState<Record<string, string>>({});
  const [] = useState<File | null>(null);
  const [pageSize, setPageSize] = useState(10);
  const [pageIndex, setPageIndex] = useState(0);
  // Container state moved below 'selected' declaration to prevent ReferenceError

  // Local cache for Bank/Method quick add
  const [savedBanks, setSavedBanks] = useState<SavedBankItem[]>([]);
  const [savedMethods, setSavedMethods] = useState<string[]>([]);
  const [addOptionOpen, setAddOptionOpen] = useState(false);
  const [addOptionType, setAddOptionType] = useState<"bank" | "method">("bank");
  const [activeTab, setActiveTab] = useState<"remaining" | "advance" | "history">("advance");
  const [isOrderDetailsExpanded, setIsOrderDetailsExpanded] = useState<boolean>(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

  const [titleSlot, setTitleSlot] = useState<Element | null>(null);
  const [actionsSlot, setActionsSlot] = useState<Element | null>(null);
  // Follows the single, app-wide active language (top toolbar selector) instead of its
  // own disconnected state — this page previously had its own separate, broken language
  // dropdown (corrupted-encoding option labels) that never reflected the real selection.
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const erpScope = useErpScope();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(currentLanguage);

  useEffect(() => {
    const titleEl = document.getElementById("erp-page-title-slot");
    const actionsEl = document.getElementById("erp-page-actions-slot");
    if (titleEl) setTitleSlot(titleEl);
    if (actionsEl) setActionsSlot(actionsEl);

    if (titleEl && actionsEl) return;

    const timer = setInterval(() => {
      const t = document.getElementById("erp-page-title-slot");
      const a = document.getElementById("erp-page-actions-slot");
      if (t) setTitleSlot(t);
      if (a) setActionsSlot(a);
      if (t && a) clearInterval(timer);
    }, 50);

    return () => clearInterval(timer);
  }, []);

  const [addOptionValue, setAddOptionValue] = useState("");
  const [addOptionAddress, setAddOptionAddress] = useState("");

  const [] = useState(() => new Date().toISOString().slice(0, 10));
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState("");
  const [paymentsTick, setPaymentsTick] = useState(0);
  const registerRefresh = useMemo(() => ({ orders, paymentsTick }), [orders, paymentsTick]);
  const shownSource = source ?? (sourceFilter === "sales_booking" ? "booking" as const : sourceFilter === "local_sales" ? "local" as const : undefined);
  const postedRegister = usePostedPaymentRegister("sales", shownSource, registerRefresh);
  // where the goods of a bill load and arrive, for the lists and for the opened bill (the local list reads its own)
  const salesLoadings = useSalesLoadings(sourceFilter !== "local_sales", "booking"), localLoadings = useSalesLoadings(sourceFilter !== "sales_booking", "local");
  const postedByKey = useMemo(() => postedBillIndex(postedRegister.data?.rows ?? []), [postedRegister.data]);
  /** "new", the id of the receipt being edited, or null */
  const [entryWindow, setEntryWindow] = useState<string | null>(null);
  const [loadingAmount, setLoadingAmount] = useState<number | null>(null);
  const [postedReceipt, setPostedReceipt] = useState<SalesPaymentReceipt | null>(null);
  const [paymentError, setPaymentError] = useState("");
  const [selectedOrderPayments, setSelectedOrderPayments] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [viewingRowPayments, setViewingRowPayments] = useState<any[]>([]);
  const [loadingViewingRowPayments, setLoadingViewingRowPayments] = useState(false);
  const [showModalHistory, setShowModalHistory] = useState(false);
  // Stable per-payment-attempt key so a genuine double submission (double-click, network retry)
  // replays against the same server-side idempotency lock instead of posting twice.
  const paymentIdempotencyKeyRef = React.useRef<string>("");

  useEffect(() => {
    paymentIdempotencyKeyRef.current = "";
    if (!selectedId) {
      setSelectedOrderPayments([]);
      setShowModalHistory(false);
      return;
    }
    let cancelled = false;
    async function fetchPayments() {
      setLoadingPayments(true);
      try {
        const response = await fetch(`/api/erp/sales/orders/${selectedId}/payments?lang=${currentLanguage}`, { credentials: "include" });
        const body = await response.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setSelectedOrderPayments(body.data.payments);
        }
      } catch (err) {
        console.error("Failed to load payments for selected order:", err);
      } finally {
        if (!cancelled) setLoadingPayments(false);
      }
    }
    void fetchPayments();
    return () => { cancelled = true; };
  }, [selectedId, currentLanguage, paymentsTick]);
  useEffect(() => {
    if (!viewingRow?.id) {
      setViewingRowPayments([]);
      return;
    }
    const viewingRowId = viewingRow.id;
    let cancelled = false;
    async function fetchViewingPayments() {
      setLoadingViewingRowPayments(true);
      try {
        const response = await fetch(`/api/erp/sales/orders/${viewingRowId}/payments?lang=${currentLanguage}`, { credentials: "include" });
        const body = await response.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setViewingRowPayments(body.data.payments.filter((p: any) => !p.narration?.toLowerCase().includes("initial booking transfer")));
        }
      } catch (err) {
        console.error("Failed to load full bill payment history:", err);
      } finally {
        if (!cancelled) setLoadingViewingRowPayments(false);
      }
    }
    void fetchViewingPayments();
    return () => { cancelled = true; };
  }, [viewingRow?.id, currentLanguage]);


  useEffect(() => {
    let cancelled = false;
    async function fetchSession() {
      try {
        const response = await fetch("/api/erp/auth/session", { credentials: "include" });
        const body = await response.json();
        if (body?.ok && !cancelled) setSession(body.data);
      } catch (err) { console.error("Session load error:", err); }
    }
    fetchSession();
    return () => { cancelled = true; };
  }, []);

  const [ledgers, setLedgers] = useState<any[]>([]);
  const isSuperAdmin = useMemo(() => session ? (session.scopes?.isSuperAdmin || session.roles?.includes("super_admin")) : true, [session]);
  const selectedOrderForLedger = useMemo(
    () => selectedId ? orders.find((row) => row.id === selectedId) ?? null : null,
    [orders, selectedId]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchLedgers() {
      try {
        const { listLedgerReportLedgers } = await import("@/features/reports/ledger-report/ledger-report-api");
        const scopedCountryId = selectedOrderForLedger?.country_id ?? (session?.scopes?.countryIds?.[0] || session?.countryId || null);
        const scopedCountryBranchId = selectedOrderForLedger?.country_branch_id ?? null;
        const scopedCityBranchId = selectedOrderForLedger?.city_branch_id ?? (session?.scopes?.cityBranchIds?.[0] || session?.cityBranchId || null);
        
        const res = await listLedgerReportLedgers({
          reportScope: scopedCityBranchId ? "branch" : scopedCountryId ? "country" : "super_admin",
          countryId: scopedCountryId,
          countryBranchId: scopedCountryBranchId,
          cityBranchId: scopedCityBranchId,
          limit: 1000
        });
        if (!cancelled) {
          setLedgers(Array.isArray(res.ledgers) ? res.ledgers : []);
        }
      } catch (err) {
        console.error("Ledger load error:", err);
      }
    }
    fetchLedgers();
    return () => { cancelled = true; };
  }, [session, selectedOrderForLedger?.country_id, selectedOrderForLedger?.country_branch_id, selectedOrderForLedger?.city_branch_id]);

  useEffect(() => {
    let cancelled = false;
    async function fetchRates() {
      try {
        const res = await fetch("/api/erp/currency/monitoring?limit=100");
        const body = await res.json();
        if (!cancelled && body?.countries) {
          setLiveRates(body.countries);
        }
      } catch (e) {
        console.error("Failed to load live currency rates", e);
      }
    }
    fetchRates();
    return () => { cancelled = true; };
  }, []);

  const getEffectiveRate = React.useCallback((row: any) => {
    const countryName = rowCountryName(row) || "";
    const countryId = row.country_id;
    const rateData = liveRates.find((c: any) => 
      c.countryId === countryId || 
      (c.countryName && countryName && c.countryName.toLowerCase() === countryName.toLowerCase())
    );
    if (rateData) {
       const live = rateData.latestSellRate || rateData.latestDebitRate || rateData.latestBuyRate || rateData.latestCreditRate;
       if (live && live > 0) return live;
    }
    const form = row.form_data?.form || {};
    return row.exchange_rate || form.exchangeRate || 1;
  }, [liveRates]);

  const orderRequests = useRef(0);
  const [orderCoverage, setOrderCoverage] = useState(true);
  const invoiceReceiptKey = invoiceReceipt ? `${invoiceReceipt.orderId}:${invoiceReceipt.invoiceId}` : "";
  const [verifiedInvoiceReceiptKey, setVerifiedInvoiceReceiptKey] = useState("");
  async function loadOrders() {
    const request = ++orderRequests.current;
    const current = () => orderRequests.current === request;
    setLoading(true);
    setError("");
    if (invoiceReceipt) setVerifiedInvoiceReceiptKey("");
    try {
      const loaded = invoiceReceipt ? await (async () => {
        const response = await fetch(`/api/erp/sales/orders/${encodeURIComponent(invoiceReceipt.orderId)}?transfer=1`, {
          credentials: "include", cache: "no-store",
        });
        const body = await response.json();
        const order = body?.data?.order;
        if (!response.ok || order?.id !== invoiceReceipt.orderId || salesReceiptPaymentKind(order) !== "invoice") {
          throw new Error(body?.error?.message || t("unable_to_load_records_sales", currentLanguage));
        }
        if (!(Number(reviewedSalesPayableAmount(order)) > 0) || linkedSalesBalanceReceipt(order)?.kind !== "remaining") {
          throw new Error(translateHeader(currentLanguage, "Receipt is not available for this sales bill and payment stage."));
        }
        const invoiceResponse = await fetch(`/api/erp/business-edit-invoices/${encodeURIComponent(invoiceReceipt.invoiceId)}`, {
          credentials: "include", cache: "no-store",
        });
        const invoiceBody = await invoiceResponse.json();
        const invoice = invoiceBody?.data?.invoice;
        const source = isLocalSalesFormData(order.form_data) ? "local_sales" : "sales_booking";
        if (!invoiceResponse.ok || !invoice || invoice.id !== invoiceReceipt.invoiceId || invoice.sourceId !== order.id
            || invoice.sourceModule !== source || !salesInvoiceReceiptHref(invoice)) {
          throw new Error(invoiceBody?.error?.message || translateHeader(currentLanguage, "A finalized invoice linked to the original sales bill is required."));
        }
        return { rows: [order as PurchaseOrderRow], complete: true };
      })() : await loadScopedRegister<PurchaseOrderRow>(async cursor => {
        const params = registerPageParams(cursor);
        params.set("limit", "200");
        params.set("lang", currentLanguage);
        const response = await fetch(`/api/erp/sales/orders?${params}`, { cache: "no-store", credentials: "include" });
        const body = await response.json();
        if (!response.ok || body?.ok === false) throw new Error(body?.error?.message ?? body?.message ?? "Unable to load sales orders.");
        const payload = (body?.data ?? body) as (OrdersPayload & { nextCursor?: RegisterCursor | null }) | PurchaseOrderRow[];
        return Array.isArray(payload) ? { rows: payload } : { rows: payload.salesOrders ?? payload.orders ?? [], nextCursor: payload.nextCursor };
      }, { current });
      if (!current()) return;
      setOrderCoverage(loaded.complete);
      const rawRows = loaded.rows;
      const rows: PurchaseOrderRow[] = rawRows.map((r: any) => {
        const isLocal = isLocalSalesFormData(r.form_data) || r.order_type === "local_sales" || r.sale_source === "local";
        // A posted single-currency Local Sales bill gets the equivalent settlement, so it uses the same payment screen as Purchase.
        return {
          ...withEffectiveSalesSettlement(r),
          order_type: isLocal ? "local_sales" : "sales_booking"
        };
      });
      setOrders(rows);
      if (!invoiceReceipt) keepRows(`sales-payments:${currentLanguage}`, rows);
      if (invoiceReceipt) setVerifiedInvoiceReceiptKey(invoiceReceiptKey);
      // The invoice entry point selects by immutable UUID, never by a repeated bill number.
      // Do not reopen the form after the operator saves and closes it.
      // The effect below selects on navigation, before the data arrives.
      if (invoiceReceipt) return;
      // Auto-select by URL param
      const urlOrderNo = getInitialPurchaseOrderNo();
      if (urlOrderNo) {
        const match = rows.find((r) => r.sales_order_no === urlOrderNo);
        if (match) { setSelectedId(match.id); setSourceFilter((match as any).order_type === "local_sales" ? "local_sales" : "sales_booking"); }
      }
    } catch (err) {
      if (!current()) return;
      setOrders([]);
      setError(err instanceof Error ? err.message : t("unable_to_load_records_sales", currentLanguage));
    } finally {
      if (current()) setLoading(false);
    }
  }

  useEffect(() => {
    const kept = invoiceReceipt ? null : lastRows<PurchaseOrderRow[]>(`sales-payments:${currentLanguage}`);
    if (kept) setOrders(kept);
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLanguage, invoiceReceipt?.orderId, invoiceReceipt?.invoiceId]);

  useEffect(() => {
    if (invoiceReceipt) setSelectedId(invoiceReceipt.orderId);
  }, [invoiceReceipt?.orderId, invoiceReceipt?.invoiceId]);

  useEffect(() => {
    const now = new Date();
    setReportNow({
      date: now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase(),
      time: now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }).toUpperCase()
    });
  }, []);
  
  useEffect(() => {
    setPageIndex(0);
  }, [activeMode]);

  const paymentSearchRows = useMemo(() => orders.map(row => ({
    ...bookingSearchRow(row, true),
    country: rowCountryName(row),
    cityBranch: rowBranchName(row),
    currency: rowCurrency(row),
    customer: String(row.form_data?.form?.customerName || row.form_data?.form?.buyerName || row.purchase_account_name || row.sales_account_name || ""),
    paymentStatus: String(row.payment_status || ""),
  })), [orders]);
  const paymentSearchFields = useMemo(() => {
    const label = (value: string) => translateHeader(currentLanguage, value);
    return [
      ...bookingSearchFields(paymentSearchRows, label).filter(field => field.key !== "transferStatus"),
      { key: "customer", label: label("Customer"), type: "select" as const, options: registerSearchOptions(paymentSearchRows, "customer"), wide: true },
      { key: "paymentStatus", label: label("Payment Status"), type: "select" as const, options: registerSearchOptions(paymentSearchRows, "paymentStatus"), wide: true },
    ];
  }, [paymentSearchRows, currentLanguage]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const draft = draftFilter.trim().toLowerCase();
    return orders.filter((row, index) => {
      if (!matchesRegisterSearch(paymentSearchRows[index], advancedPaymentFilters)) return false;
      if (receiptQueue && !matchesSalesReceiptQueue(row, receiptQueue)) return false;
      if (invoiceReceipt) {
        return invoiceReceiptKey === verifiedInvoiceReceiptKey && row.id === invoiceReceipt.orderId
          && Number(reviewedSalesPayableAmount(row)) > 0 && linkedSalesBalanceReceipt(row)?.kind === "remaining";
      }
      const postingStatus = row.ledger_posting_status?.toLowerCase();
      const workflowTransferStatus = row.form_data?.workflow?.transferStatus?.toLowerCase();
      const hasTransferAudit = Boolean(row.form_data?.form?.transferAudit);
      const isPosted = row.status === "Posted"
        || row.status?.toLowerCase() === "posted"
        || postingStatus === "posted"
        || postingStatus === "transferred"
        || workflowTransferStatus === "transferred"
        || hasTransferAudit
        || row.form_data?.workflow?.journalStatus === "Posted"
        || row.form_data?.workflow?.journalStatus?.toLowerCase() === "posted"
        || (row as any).journalStatus?.toLowerCase() === "posted";
      const isEligibleForPayment = isPosted;
      if (!isEligibleForPayment) return false;
      if (sourceFilter !== "all") {
        const rowSource = (row as any).order_type === "local_sales" ? "local_sales" : "sales_booking";
        if (rowSource !== sourceFilter) return false;
      }
      if (draft && !(row.payment_status ?? "").toLowerCase().includes(draft)) return false;
      if (countryFilter && rowCountryName(row) !== countryFilter) return false;
      if (branchFilter && rowBranchName(row) !== branchFilter) return false;
      if (cityFilter && cityFilter !== "All Cities") {
        const b = (rowBranchName(row) || "").toLowerCase();
        if (!b.includes(cityFilter.toLowerCase())) return false;
      }
      if (partyFilter) {
        const p = (row.form_data?.form?.customerName || row.form_data?.form?.buyerName || row.purchase_account_name || row.sales_account_name || "").toLowerCase();
        if (!p.includes(partyFilter.toLowerCase())) return false;
      }
      if (currencyFilter && rowCurrency(row) !== currencyFilter) return false;

      const form = row.form_data?.form || {};
      if (startDateFilter) {
        const rowDate = new Date(row.created_at || form.purchaseDate || form.bookingDate || "");
        const start = new Date(startDateFilter);
        start.setHours(0, 0, 0, 0);
        if (Number.isNaN(rowDate.getTime()) || rowDate < start) return false;
      }
      if (endDateFilter) {
        const rowDate = new Date(row.created_at || form.purchaseDate || form.bookingDate || "");
        const end = new Date(endDateFilter);
        end.setHours(23, 59, 59, 999);
        if (Number.isNaN(rowDate.getTime()) || rowDate > end) return false;
      }

      // Extract form values for clearance calculation.
      // sales_orders has no advance_paid/remaining_due/remaining_paid columns (those are
      // purchase_orders-only field names — this whole block was copy-pasted from the purchase
      // journal without adapting to the sales schema, so every eligibility check below always
      // read undefined/0 and treated every order as if nothing had ever been paid). The real,
      // always-populated columns are paid_amount (total across every payment kind) and
      // remaining_amount (kept in sync by recalc_sales_order_payment_totals on every posting).
      const approved = reviewedSalesSettlement(row.form_data?.transferTrace?.settlement);
      const finalAmount = approved?.original ?? orderTotal(row);
      const paymentType = String(form.paymentType || form.paymentCondition || "").trim().toLowerCase();
      const isCreditBill = salesReceiptPaymentKind(row) === "credit" || paymentType.includes("credit");
      const isCashBill = salesReceiptPaymentKind(row) === "cash" || paymentType.includes("cash");
      const advancePercent = isCreditBill ? 0 : Number(form.advancePercent || 0);
      const isAdvanceBill = paymentType.includes("advance") || paymentType.includes("endorsement") || (!isCreditBill && !isCashBill && advancePercent > 0);
      const requiredAdvance = (finalAmount * advancePercent) / 100;
      const totalPaid = Number((row as any).paid_amount || 0);
      const paidAdvance = Math.min(requiredAdvance, totalPaid);
      const remainingAdvance = requiredAdvance - paidAdvance;
      const remainingDue = Number((row as any).remaining_amount ?? (finalAmount - totalPaid));

      const payable = reviewedSalesPayableAmount(row);
      const reviewedBalanceStage = approved ? linkedSalesBalanceReceipt(row) : null;
      const reviewedAdvanceStage = approved ? linkedSalesAdvanceReceipt(row) : null;
      const isRemainingCleared = approved ? payable === 0 : remainingDue <= 0.01;
      const verifiedBill = postedByKey.get(postedBillKey(row.id, (row as any).order_type === "local_sales" ? "local" : "booking"));
      const isCreditPaid = verifiedBillStatus(verifiedBill) === "paid";
      const isAdvanceCleared = advancePercent > 0 ? (approved ? payable !== null && !reviewedAdvanceStage : remainingAdvance <= 0.01) : paidAdvance > 0;

      if (receiptQueue) {
        // This is an outstanding Cash/Account Transfer queue, not a percentage advance.
        if (approved ? !(Number(payable) > 0) || reviewedBalanceStage?.queue !== receiptQueue : isRemainingCleared) return false;
      } else if (activeMode === "advance") {
        // Business Rule: Show orders that need upfront payment before delivery
        // Advance/Endorsement → need advance % cleared
        // Cash → need cash payment posted before delivery
        if (isCreditBill) return false;

        const isFullyPaid = (row.payment_status || "").toLowerCase() === "paid" || (row.payment_status || "").toLowerCase() === "completed";
        if (isFullyPaid || (approved && !(Number(payable) > 0))) return false;

        if (isCashBill) {
          // Cash bills: show until cash payment posted
          if (totalPaid > 0.01) return false; // Cash posted → moves to delivery
          return true;
        }
        
        if (!isAdvanceBill && advancePercent <= 0) return false;
        if (approved ? !reviewedAdvanceStage : (advancePercent > 0 && isAdvanceCleared)) return false;

      } else if (activeMode === "advance_completed") {
        if (isCreditBill) return false;
        
        if (isCashBill) {
          // Cash bills: show here when cash payment has been posted
          if (totalPaid <= 0.01) return false;
          return true;
        }
        
        if (advancePercent === 0) return false;
        if (!isAdvanceCleared) return false; // Not yet cleared
        if (paidAdvance <= 0) return false; // Not paid anything
      } else if (activeMode === "remaining") {
        // Business Rule: Credit bills do NOT belong in Remaining Journal
        if (isCreditBill) return false;
        
        // Business Rule: Advance/Endorsement must be fully cleared first
        if (!isCashBill && advancePercent > 0 && !isAdvanceCleared) return false;
        
        // Business Rule: Cash bills must have cash payment posted first
        if (isCashBill && totalPaid <= (approved ? 0 : 0.01)) return false;

        if (approved ? !(Number(payable) > 0) || reviewedBalanceStage?.kind !== "remaining" : isRemainingCleared) return false;

        // NOTE: sales orders have no loading/container-transfer stage (that's a Country
        // Purchase concept — sales_loading_records doesn't exist in this schema), so unlike
        // the purchase side there is no "must be transferred to loading first" gate here. The
        // advance-cleared + remaining-due checks above are the correct, sufficient eligibility
        // rule for a domestic sales order's remaining payment.
      } else if (activeMode === "credit") {
        // Strict Business Rule: ONLY show Credit bills in Credit Payment Journal
        if (!isCreditBill) return false;
        // Keep inconsistent legacy credit receipts visible for reconciliation. Existing receipt/posting authorization is unchanged.
        if (isCreditPaid) return false;
      } else if (activeMode === "history") {
        // Show in history if fully cleared
        const isFullyCleared = isCreditBill ? isCreditPaid : ((advancePercent > 0 ? isAdvanceCleared : true) && isRemainingCleared);
        // A local sale is in the history from its first receipt on, as the History card counts it (owner, 1-Jan-2027).
        const hasReceipt = (row as any).order_type === "local_sales" && (totalPaid > 0.005 || Number(verifiedBill?.paid || 0) > 0);
        if (!isFullyCleared && !isCreditPaid && !hasReceipt) return false;
      } else if (activeMode === "final") {
        // Final / Remaining Balance report: a read-only reconciliation across every
        // sales order regardless of bill type or payment status — intentionally no
        // exclusion rules, so every order's final paid/remaining position is visible.
      }

      if (!needle) return true;
      const supplierName = form.salesAccountName || form.supplierName || "";
      const supplierCode = form.salesAccountNo || "";
      const customerName = form.customerName || form.buyerName || "";
      const goodsName = form.goodsName || form.productName || "";
      const containerNo = form.containerNo || form.containerNumber || "";
      return [
        row.sales_order_no,
        row.sales_contract_no,
        form.manualBillNo,
        form.manual_bill_no,
        form.manualBillNumber,
        form.billNo,
        form.invoiceNo,
        form.invoiceNumber,
        form.salesContractNo,
        row.payment_status,
        row.currency_code,
        row.currency,
        row.createdByName,
        form.userName,
        supplierName,
        supplierCode,
        customerName,
        goodsName,
        containerNo,
        rowCountryName(row),
        rowBranchName(row)
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [activeMode, branchFilter, countryFilter, currencyFilter, draftFilter, orders, query, startDateFilter, endDateFilter, cityFilter, partyFilter, sourceFilter, paymentSearchRows, advancedPaymentFilters, receiptQueue, invoiceReceipt?.orderId, invoiceReceiptKey, verifiedInvoiceReceiptKey, postedByKey]);

  // ── Approved header data: this page's RBAC-scoped orders (narrowed by the Country / Branch filters) + the real payment records ──
  const modulePayments = useModulePayments("sales");
  const dailyUsdRates = useUsdRates();
  const countryNameById = useMemo(() => new Map<string, string>((saCountries as any[]).map((c) => [String(c.id), String(c.name)])), [saCountries]);
  const moduleRows = useMemo<ModuleRow[]>(() => orders
    .filter((row) => (!countryFilter || countryFilter === "All Countries" || rowCountryName(row) === countryFilter) && (!branchFilter || branchFilter === "All Branches" || rowBranchName(row) === branchFilter))
    .map((row) => {
      const total = orderTotal(row);
      const r: any = row;
      const paid = Number(r.paid_amount || 0);
      const rawDue = r.remaining_amount;
      const due = rawDue === null || rawDue === undefined ? Math.max(0, total - paid) : Math.max(0, Number(rawDue) || 0);
      const status = String(r.payment_status || "").toLowerCase();
      const approved = reviewedSalesSettlement(row.form_data?.transferTrace?.settlement);
      const payable = reviewedSalesPayableAmount(row);
      const form = rowForm(row);
      return {
        id: String(row.id),
        // Reviewed totals and balances must share the same approved currency.
        country: countryNameById.get(String((row as any).country_id)) || rowCountryName(row),
        currency: approved && payable !== null ? approved.currency : String((row as any).currency_code || rowCurrency(row)).toUpperCase(),
        total: approved && payable !== null ? approved.final : total,
        paid: approved && payable !== null ? Math.round((approved.final - payable) * 100) / 100 : paid,
        due: payable ?? due,
        settled: approved ? payable === 0 : status === "paid" || status === "completed" || (total > 0 && due <= 0.01),
        endorsement: String(form.paymentType || form.paymentCondition || "").toLowerCase().includes("endorsement"),
      };
    }), [orders, countryFilter, branchFilter, countryNameById]);

  // A bill that was opened stays open after its last payment is saved, although it leaves this list: its entries can still be seen, printed, corrected.
  const selected = selectedId
    ? filtered.find((row) => row.id === selectedId && mayOpenPayment(row))
      ?? (openedBillId === selectedId ? orders.find((row) => row.id === selectedId) : null) ?? null
    : null;

  // Container Selection local state (moved here to allow access to 'selected' initialization)
  const [selectedLoadingRecord, setSelectedLoadingRecord] = useState<any>(null);
  const [loadingRecords, setLoadingRecords] = useState<any[]>([]);
  const [loadingLoadingRecords, setLoadingLoadingRecords] = useState(false);

  // Compute PO metrics at the component level to avoid ReferenceErrors in summary sidebar
  const orderDetails = useMemo(() => {
    if (!selected) {
      return {
        fromLoading: false,
        loadingPurchaseAmount: 0,
        loadingRequiredAdvance: 0,
        totalPaidSoFar: 0,
        outstandingBalance: 0,
        poCurrency: "USD",
        exRate: 1,
        isAdvComplete: false,
        isFullyPaid: false,
        loadingAdvancePaid: 0,
        loadingRemainingAdvance: 0,
        finalPurchaseAmount: 0,
        totalRemainingAmount: 0,
        paidPercent: 0,
        advancePaidPercent: 0
      };
    }

    const form = selected.form_data?.form || {};
    const goods = selected.form_data?.goodsEntries || [];
    const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const isUrlLoading = searchParams.get("fromLoading") === "true";
    const fromLoading = isUrlLoading || Boolean(selectedLoadingRecord);

    const cLoadedQty = selectedLoadingRecord
      ? Number(selectedLoadingRecord.report_payload?.loadedQuantity || selectedLoadingRecord.loadedQuantity || 0)
      : Number(searchParams.get("loadedQty") || 0);
    const cGrossWeight = selectedLoadingRecord
      ? Number(selectedLoadingRecord.report_payload?.grossWeight || 0)
      : Number(searchParams.get("grossWeight") || 0);
    const cNetWeight = selectedLoadingRecord
      ? Number(selectedLoadingRecord.report_payload?.netWeight || 0)
      : Number(searchParams.get("netWeight") || 0);
    const cPriceRate = selectedLoadingRecord
      ? Number(selectedLoadingRecord.report_payload?.priceRateC1 || 0)
      : Number(searchParams.get("priceRate") || 0);
    const cLoadingRecordId = selectedLoadingRecord
      ? selectedLoadingRecord.id
      : (searchParams.get("loadingRecordId") || "");

    const totalPrice = goods.length
      ? goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0)
      : Number(form.totalAmount || 0);
    const poOrderTotal = Number(selected.order_total || totalPrice || 0);
    const totalPOQuantity = Number(
      selected.form_data?.totals?.totalQuantity ||
      goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || 0), 0) ||
      form.quantity ||
      1
    );
    const advancePercent = Number(form.advancePercent || 0);

    // Resolve price type: is it weight-based?
    const firstGood = goods[0] || {};
    const isPerKg = firstGood.priceType === "P/KGs" || String(firstGood.priceType || "").toLowerCase().includes("kg");

    // Purchase Amount for this loading only
    const loadingPurchaseAmount = fromLoading
      ? (isPerKg ? cNetWeight * cPriceRate : cLoadedQty * cPriceRate)
      : poOrderTotal;

    // Required Advance allocated to this loading
    const loadingRequiredAdvance = (loadingPurchaseAmount * advancePercent) / 100;

    // Advance already paid for this loading: pro-rated share of actual advance paid on the PO
    const poAdvancePaid = Number(selected.paid_amount || 0);
    const loadingAdvancePaid = fromLoading
      ? (totalPOQuantity > 0 ? (cLoadedQty / totalPOQuantity) * poAdvancePaid : poAdvancePaid)
      : poAdvancePaid;

    // Remaining Advance for this loading
    const loadingRemainingAdvance = Math.max(0, loadingRequiredAdvance - loadingAdvancePaid);

    // Final Purchase Amount
    const finalPurchaseAmount = loadingPurchaseAmount;

    // Total Remaining Amount (which is Final Purchase Amount - Advance deducted/allocated)
    const totalRemainingAmount = Math.max(0, finalPurchaseAmount - loadingAdvancePaid);

    // Total Remaining Paid (specifically for this loading)
    const remainingPaymentsForThisLoading = selectedOrderPayments.filter((p: any) => {
      const payKind = p.kind || "";
      if (payKind !== "remaining") return false;
      if (!fromLoading) return true; // if not from loading, sum all remaining payments
      const payRecordId = p.typeDetails?.loadingRecordId || p.typeDetails?.loading_record_id || "";
      return payRecordId === cLoadingRecordId;
    });
    const totalRemainingPaid = remainingPaymentsForThisLoading.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

    // Outstanding Balance (Final Currency Balance remaining)
    const outstandingBalance = Math.max(0, finalPurchaseAmount - loadingAdvancePaid - totalRemainingPaid);

    const totalPaidSoFar = loadingAdvancePaid + totalRemainingPaid;
    const paidPercent = finalPurchaseAmount > 0 ? Math.min(100, (totalPaidSoFar / finalPurchaseAmount) * 100) : 0;
    const advancePaidPercent = loadingRequiredAdvance > 0 ? Math.min(100, (loadingAdvancePaid / loadingRequiredAdvance) * 100) : 0;

    const exRate = selected.exchange_rate || 1;
    const isAdvComplete = loadingRemainingAdvance <= 0.01;
    const isFullyPaid = outstandingBalance <= 0.01;

    return {
      fromLoading,
      loadingPurchaseAmount,
      loadingRequiredAdvance,
      totalPaidSoFar,
      outstandingBalance,
      exRate,
      isAdvComplete,
      isFullyPaid,
      loadingAdvancePaid,
      loadingRemainingAdvance,
      finalPurchaseAmount,
      totalRemainingAmount,
      paidPercent,
      advancePaidPercent
    };
  }, [selected, selectedLoadingRecord, selectedOrderPayments]);

  const {
    fromLoading,
    loadingPurchaseAmount,
    loadingRequiredAdvance,
    totalPaidSoFar,
    outstandingBalance,
    exRate,
    isAdvComplete,
    isFullyPaid,
    loadingAdvancePaid,
    loadingRemainingAdvance,
    finalPurchaseAmount,
    totalRemainingAmount,
    paidPercent,
    advancePaidPercent
  } = orderDetails;

  // Fetch loaded container records for Remaining Payment mode
  useEffect(() => {
    if (selected && activeMode === "remaining") {
      setLoadingLoadingRecords(true);
      fetch(`/api/erp/sales/loading-records?q=${selected.sales_order_no}`, { credentials: "include" })
        .then(res => res.json())
        .then(res => {
          if (res.ok && Array.isArray(res.data?.records)) {
            const loaded = res.data.records.filter((r: any) =>
              r.loading_status === "loaded" ||
              Number(r.report_payload?.loadedQuantity || r.loadedQuantity || 0) > 0
            );
            setLoadingRecords(loaded);
          }
        })
        .catch(err => console.error("Error loading container records:", err))
        .finally(() => setLoadingLoadingRecords(false));
    } else {
      setLoadingRecords([]);
      setSelectedLoadingRecord(null);
    }
  }, [selected, activeMode]);

  // Sync selected container if URL has fromLoading parameters
  useEffect(() => {
    if (selected && activeMode === "remaining") {
      const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
      const fromLoading = searchParams.get("fromLoading") === "true";
      if (fromLoading) {
        const cLoadingRecordId = searchParams.get("loadingRecordId") || "";
        const cLoadedQty = Number(searchParams.get("loadedQty") || 0);
        const cGrossWeight = Number(searchParams.get("grossWeight") || 0);
        const cNetWeight = Number(searchParams.get("netWeight") || 0);
        const cPriceRate = Number(searchParams.get("priceRate") || 0);
        
        setSelectedLoadingRecord({
          id: cLoadingRecordId,
          loading_record_no: searchParams.get("salesOrderNo") ? `Transferred Container (${searchParams.get("salesOrderNo")})` : "Transferred Container",
          report_payload: {
            loadedQuantity: cLoadedQty,
            grossWeight: cGrossWeight,
            netWeight: cNetWeight,
            priceRateC1: cPriceRate
          }
        });
      }
    }
  }, [selected, activeMode]);

  const handleSelectLoadingRecord = (lr: any) => {
    setSelectedLoadingRecord(lr);
    if (!selected) return;

    const poRow = selected || {};
    const finance = calcLoadingFinance(lr, poRow, poRow.form_data?.form || {});
    const loadedQty = lr.report_payload?.loadedQuantity || lr.loadedQuantity || 0;
    const poAdvanceAmt = Number(poRow.paid_amount || poRow.form_data?.form?.advanceAmount || 0);
    
    const goods = poRow.form_data?.goodsEntries || [];
    const totalPOQuantity = Number(
      poRow.form_data?.totals?.totalQuantity ||
      goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || 0), 0) ||
      poRow.form_data?.form?.quantity ||
      1
    );

    const loadedAdvanceUSD = totalPOQuantity > 0 ? (loadedQty / totalPOQuantity) * poAdvanceAmt : poAdvanceAmt;
    const loadedRemainingUSD = Math.max(0, finance.amountUSD - loadedAdvanceUSD);
    
    const exRateVal = Number(exchangeRate || finance.exRate || 1);
    setCalcAmount(loadedRemainingUSD.toFixed(4));
    setFinalPayment((loadedRemainingUSD * exRateVal).toFixed(2));
  };

  const pageRows = useMemo(() => {
    return filtered.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
  }, [filtered, pageIndex, pageSize]);

  const countryGroups = useMemo(() => {
    const groups: Array<{ country: string; rows: PurchaseOrderRow[] }> = [];
    for (const row of pageRows) {
      const c = rowCountryName(row) || "Unknown Country";
      let group = groups.find(g => g.country === c);
      if (!group) {
        group = { country: c, rows: [] };
        groups.push(group);
      }
      group.rows.push(row);
    }
    return groups;
  }, [pageRows]);

  // Derived account info from form_data
  const selectedForm = (selected as any)?.form_data?.form || {};
  const debitAccountCode = selectedForm.purchaseAccountNo || "-";
  const debitAccountName = selectedForm.purchaseAccountName || "Purchase Account";
  const debitAccountBranch = selectedForm.purchaseAccountBranch || "-";
  const creditAccountCode = selectedForm.salesAccountNo || "-";
  const creditAccountName = selectedForm.salesAccountName || "Sales Account";
  const creditAccountBranch = selectedForm.salesAccountBranch || "-";

  const cashLedger = useMemo(() => {
    return ledgers.find((l) => ledgerCode(l) === "CASH-001") ||
           ledgers.find((l) => ledgerCode(l).toLowerCase().includes("cash") || ledgerName(l).toLowerCase().includes("cash")) ||
           ledgers.find((l) => ledgerCode(l).toLowerCase().includes("bank") || ledgerName(l).toLowerCase().includes("bank")) ||
           ledgers[0];
  }, [ledgers]);

  // Set default paymentSourceLedgerId and sync Category & Type once cashLedger is loaded
  useEffect(() => {
    if (!receiptQueue && cashLedger && !paymentSourceLedgerId) {
      setPaymentSourceLedgerId(ledgerId(cashLedger) || "");
      const name = ledgerName(cashLedger).toLowerCase();
      const code = ledgerCode(cashLedger).toLowerCase();
      if (name.includes("cash") || code.includes("cash")) {
        setPaymentType("cash");
        setRoznamchaType("Cash Book No.");
      } else {
        setPaymentType("bank");
        setRoznamchaType("Roznamcha Book No.");
      }
    }
  }, [cashLedger, paymentSourceLedgerId, receiptQueue]);

  const selectedSourceLedger = useMemo(() => {
    return ledgers.find((l) => ledgerId(l) === paymentSourceLedgerId) || (!receiptQueue ? cashLedger : null) || null;
  }, [ledgers, paymentSourceLedgerId, cashLedger, receiptQueue]);

  const sourceBalanceText = useMemo(() => {
    if (!selectedSourceLedger) return "-";
    const bal = Number(selectedSourceLedger.current_balance ?? 0);
    return `${bal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${ledgerCurrency(selectedSourceLedger) || "PKR"}`;
  }, [selectedSourceLedger]);

  const baseCurrency = useMemo(() => {
    if (selectedSourceLedger) {
      const ledgerCurrency = selectedSourceLedger.currency || "";
      if (ledgerCurrency) {
        return ledgerCurrency.toUpperCase();
      }
    }

    // The bill's own country decides the payment currency (an AED bill in the UAE must not
    // fall back to the logged-in user's PKR). Only used once the bill's country is known.
    if (selected) {
      const billCountry = rowCountryName(selected);
      if (billCountry && billCountry !== "Unknown Country") {
        const billCurrency = rowOfficeCurrency(selected);
        if (billCurrency) return billCurrency.toUpperCase();
      }
    }

    // Auto-detect from user name or roles
    const userName = (session?.user?.fullName || "").toUpperCase();
    if (userName.includes("EMIRATES") || userName.includes("DUBAI") || userName.includes("AE")) return "AED";
    if (userName.includes("AFGHANISTAN") || userName.includes("KABUL")) return "AFN";
    if (userName.includes("INDIA") || userName.includes("MUMBAI")) return "INR";
    if (userName.includes("IRAN")) return "IRR";
    if (userName.includes("US") || userName.includes("UNITED STATES")) return "USD";

    // If still nothing, check roles or session country defaults if available
    const roleStr = (session?.roles?.[0] || "").toUpperCase();
    if (roleStr.includes("EMIRATES") || roleStr.includes("DUBAI") || roleStr.includes("AE")) return "AED";

    // Only fallback to selected form if we really can't tell (e.g. super admin looking at a specific record)
    if (selectedForm) {
      const sec = selectedForm.secondaryCurrency || "";
      if (sec) return sec.replace(" - Rs", "").trim().toUpperCase();
      return (selectedForm.salesAccountCurrency || "PKR").toUpperCase();
    }

    return "PKR";
  }, [selectedSourceLedger, selectedForm, selected, session]);

  const poCurrency = useMemo(() => {
    const form = selected?.form_data?.form || {};
    return String(
      form.currencyType ||
      form.currency ||
      selected?.currency_code ||
      selected?.form_data?.goodsEntries?.[0]?.purchaseCurrency ||
      currency ||
      "USD"
    ).toUpperCase();
  }, [selected, currency]);

  // Sync PO currency, exchange rate, and Super Admin filters when order changes
  useEffect(() => {
    if (selected) {
      const searchParams = new URLSearchParams(window.location.search);
      const urlAmount = searchParams.get("amount");
      const urlExchangeRate = searchParams.get("exchangeRate");
      const urlFinalAmount = searchParams.get("finalAmount");
      const urlAmountPKR = searchParams.get("amountPKR");
      const urlRemarks = searchParams.get("remarks");
      const urlCurrency = searchParams.get("currency");

      if (urlExchangeRate) {
        setExchangeRate(urlExchangeRate);
      } else {
        if (selected.currency_code === baseCurrency && currency === baseCurrency) {
          setExchangeRate("1");
        } else {
          const rate = String(getEffectiveRate(selected));
          setExchangeRate(rate);
        }
      }

      if (urlAmount) {
        setCalcAmount(urlAmount);
      } else {
        setCalcAmount("");
      }

      if (urlFinalAmount) {
        setFinalPayment(urlFinalAmount);
      } else if (urlAmountPKR) {
        setFinalPayment(urlAmountPKR);
      } else {
        setFinalPayment("");
      }

      if (urlRemarks) {
        setRemarks(urlRemarks);
      } else {
        setRemarks("");
      }

      if (urlCurrency) {
        setCurrency(urlCurrency.toUpperCase());
      } else {
        const poCur = selected.currency_code || "USD";
        // Auto-enforce local currency for payment
        setCurrency(baseCurrency || poCur.toUpperCase());
      }

      // Pre-populate Super Admin selectors with selected order scope
      if (isSuperAdmin) {
        setSaCountryId(selected.country_id || "");
        setSaBranchId(selected.city_branch_id || selected.country_branch_id || "");
      }
    }
  }, [selectedId, selected, baseCurrency, currency, getEffectiveRate, isSuperAdmin]);

  const cards = useMemo(() => kpis(filtered, baseCurrency, currentLanguage), [filtered, baseCurrency, currentLanguage]);
  const countryOptions = useMemo(() => Array.from(new Set(orders.map(rowCountryName))).filter(Boolean).sort(), [orders]);
  const branchOptions = useMemo(() => Array.from(new Set(orders.filter((row) => !countryFilter || rowCountryName(row) === countryFilter).map(rowBranchName))).filter(Boolean).sort(), [orders, countryFilter]);
  const currencyOptions = useMemo(() => Array.from(new Set(orders.filter((row) => !countryFilter || rowCountryName(row) === countryFilter).map(rowCurrency))).filter(Boolean).sort(), [orders, countryFilter]);

  const dashboardSummary = useMemo(() => {
    return getDashboardSummaryData(filtered, session, activeMode);
  }, [filtered, session, activeMode]);

  // Quick add saved options on mount
  useEffect(() => {
    setSavedBanks(readLocalBankList(SAVED_BANKS_KEY));
    setSavedMethods(readLocalList(SAVED_METHODS_KEY));
  }, []);

  function openAddOption(type: "bank" | "method") {
    setAddOptionType(type);
    setAddOptionValue("");
    setAddOptionAddress("");
    setAddOptionOpen(true);
  }

  function commitAddOption() {
    const val = addOptionValue.trim();
    if (!val) return;
    if (addOptionType === "bank") {
      const updated = [...savedBanks, { name: val, address: addOptionAddress.trim() }];
      setSavedBanks(updated);
      writeLocalBankList(SAVED_BANKS_KEY, updated);
      setTypeDetails((prev) => ({ ...prev, bankName: val }));
    } else {
      const updated = [...savedMethods, val];
      setSavedMethods(updated);
      writeLocalList(SAVED_METHODS_KEY, updated);
      setTypeDetails((prev) => ({ ...prev, method: val }));
    }
    setAddOptionOpen(false);
  }

  function deleteCustomMethod(method: string) {
    const updated = savedMethods.filter((m) => m !== method);
    setSavedMethods(updated);
    writeLocalList(SAVED_METHODS_KEY, updated);
    if (typeDetails.method === method) {
      setTypeDetails((p) => ({ ...p, method: "" }));
    }
  }

  function renameCustomMethod(oldVal: string, newVal: string) {
    const updated = savedMethods.map((m) => (m === oldVal ? newVal : m));
    setSavedMethods(updated);
    writeLocalList(SAVED_METHODS_KEY, updated);
    if (typeDetails.method === oldVal) {
      setTypeDetails((p) => ({ ...p, method: newVal }));
    }
  }

  // Load custom select options
  const ledgerOptions = useMemo(() => {
    // Determine the target country and branch to filter by
    const targetCountryId = selected?.country_id || session?.scopes?.countryIds?.[0] || session?.countryId || null;
    const targetCityBranchId = selected?.city_branch_id || session?.scopes?.cityBranchIds?.[0] || session?.cityBranchId || null;
    const targetCountryBranchId = selected?.country_branch_id || null;

    // Filter strictly by the active sales order's branch and country scope
    const filteredLedgers = ledgers.filter((l) => {
      const lCountryId = l.country_id || l.countryId;
      const lCityBranchId = l.city_branch_id || l.cityBranchId;
      const lCountryBranchId = l.country_branch_id || l.countryBranchId;

      // Filter by Country ID if specified
      if (targetCountryId && lCountryId && lCountryId !== targetCountryId) {
        return false;
      }
      // Filter by Branch ID if specified
      if (targetCityBranchId && lCityBranchId && lCityBranchId !== targetCityBranchId) {
        return false;
      }
      if (!targetCityBranchId && targetCountryBranchId && lCountryBranchId && lCountryBranchId !== targetCountryBranchId) {
        return false;
      }
      return true;
    });

    const list = filteredLedgers.length > 0 ? filteredLedgers : ledgers;
    return list.map(toLedgerOption);
  }, [ledgers, session, selected]);

  // Calculate dynamic currency values
  const isPOCurrencyLocal = useMemo(() => {
    const poCurr = (selected?.currency_code || "USD").toUpperCase();
    return poCurr === baseCurrency.toUpperCase();
  }, [selected?.currency_code, baseCurrency]);

  const showCalcPanel = useMemo(() => {
    return currency !== (selected?.currency_code || "USD") || currency !== baseCurrency;
  }, [currency, selected?.currency_code, baseCurrency]);

  const calcFinal = useMemo(() => {
    if (!showCalcPanel) return null;
    const fAmt = Number(calcAmount || 0);
    // If PO currency is local (PKR), no conversion rate is needed (rate is 1).
    // Otherwise we use the user-entered exchangeRate (e.g. 289).
    const exRate = isPOCurrencyLocal ? 1 : Number(exchangeRate || 1);
    if (calcOp === "mul") {
      return fAmt * exRate;
    } else {
      return exRate > 0 ? fAmt / exRate : 0;
    }
  }, [showCalcPanel, calcAmount, exchangeRate, calcOp, isPOCurrencyLocal]);

  // Derive target numeric payment amount
  const amount = useMemo(() => {
    if (showCalcPanel && calcFinal !== null) return calcFinal;
    return Number(finalPayment || 0);
  }, [showCalcPanel, calcFinal, finalPayment]);



  // Dynamic double entry preview values
  const doubleEntry = useMemo(() => {
    // For payments (advance, remaining, credit), the debit account is the supplier's party account (salesAccountNo / salesAccountName)
    // and the credit account is the user-selected payment source account (bank/cash).
    // If it's a booking entry, we debit the purchase account and credit the supplier's account.
    if (receiptQueue) return {
      debitCode: selectedSourceLedger ? ledgerCode(selectedSourceLedger) : "—",
      debitName: selectedSourceLedger ? ledgerName(selectedSourceLedger) : "—",
      debitBranch: selectedSourceLedger?.branchName ?? "—",
      creditCode: selectedForm.customerAccountNo || "—",
      creditName: selectedForm.customerAccountName || "—",
      creditBranch: selectedForm.customerAccountBranch || "—",
    };
    const isBooking = (activeMode as string) === "booking";

    // Sales receipt (advance / remaining / credit): DR = receiving account (the ledger the user picks),
    // CR = the customer. Same as the form and as the receipt-queue branch above. Until a receiving
    // account is chosen the DR side stays empty ("—") instead of showing a made-up cash book.
    if (!isBooking) {
      return {
        debitCode: selectedSourceLedger ? ledgerCode(selectedSourceLedger) : "—",
        debitName: selectedSourceLedger ? ledgerName(selectedSourceLedger) : "—",
        debitBranch: selectedSourceLedger?.branchName ?? "—",
        creditCode: selectedForm.customerAccountNo || selectedForm.salesAccountNo || "—",
        creditName: selectedForm.customerAccountName || selectedForm.salesAccountName || "—",
        creditBranch: selectedForm.customerAccountBranch || selectedForm.salesAccountBranch || "—",
      };
    }

    const debitCode = selectedForm.purchaseAccountNo || "-";
    const debitName = selectedForm.purchaseAccountName || "Purchase Account";
    const debitBranch = selectedForm.purchaseAccountBranch || "-";
    const creditCode = selectedForm.salesAccountNo || "-";
    const creditName = selectedForm.salesAccountName || "Supplier Liability Ledger";
    const creditBranch = selectedForm.salesAccountBranch || "-";

    return { debitCode, debitName, debitBranch, creditCode, creditName, creditBranch };
  }, [selectedSourceLedger, selectedForm, activeMode, receiptQueue]);

  // Suggested values to make input easier
  const suggestedAdvance = useMemo(() => {
    if (!selected) return 0;
    const form = selected.form_data?.form || {};
    const totalPrice = selected.form_data?.goodsEntries?.length
      ? selected.form_data.goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0)
      : Number(form.totalAmount || 0);
    const advancePercent = Number(form.advancePercent || 0);
    const requiredAdvanceBC = (totalPrice * advancePercent) / 100;
    const paidAdvanceBC = Number(selected.paid_amount || 0);
    return Math.max(0, requiredAdvanceBC - paidAdvanceBC);
  }, [selected]);

  const sharedReceiptPage = Boolean(receiptQueue || invoiceReceipt || activeMode === "credit" || activeMode === "remaining" || activeMode === "final");
  function mayOpenPayment(row: PurchaseOrderRow) {
    if (activeMode === "advance_completed" || activeMode === "history") return false;
    // A verified, cleared posted bill must not offer a new receipt even if the order cache is stale.
    if (!receiptQueue && !invoiceReceipt && (activeMode === "credit" || activeMode === "final")) {
      const verifiedBill = postedByKey.get(postedBillKey(row.id, (row as any).order_type === "local_sales" ? "local" : "booking"));
      if (verifiedBillStatus(verifiedBill) === "paid") return false;
    }
    const approved = reviewedSalesSettlement(row.form_data?.transferTrace?.settlement);
    if (approved) {
      // a settled bill has no payment button; "Edit" on one of its entries still opens it (openedBillId)
      if (!(Number(reviewedSalesPayableAmount(row)) > 0)) return false;
      if (activeMode === "advance" && !receiptQueue && !salesReceiptPaymentKind(row)) return Boolean(linkedSalesAdvanceReceipt(row));
      const stage = linkedSalesBalanceReceipt(row);
      if (!stage) return false;
      if (receiptQueue) return stage.queue === receiptQueue;
      if (activeMode === "credit") return stage.kind === "credit";
      if (activeMode === "remaining") return stage.kind === "remaining";
      return true;
    }
    if (invoiceReceipt) return false;
    if (activeMode !== "final") return true;
    // Final still displays reconciled rows. Only open a receipt for real outstanding amounts.
    return linkedSalesBalanceReceipt(row) !== null || (
      /^(posted|transferred)$/i.test(String(row.ledger_posting_status ?? "")) &&
      !/^(paid|completed)$/i.test(String(row.payment_status ?? "")) &&
      Number(row.remaining_amount) > 0.01 && !row.form_data?.transferTrace?.settlement
    );
  }
  const reviewedSettlement = selected?.form_data?.transferTrace?.settlement;
  // every bill opens in the one bill page, also where no payment can be entered (History, a settled bill); a bill without a verified
  // settlement says so there and keeps its earlier form one press away
  const useSharedReceiptFor = (_row: PurchaseOrderRow) => true;
  const hasClassicReceipt = Boolean(selected && !selected.form_data?.transferTrace?.settlement && !receiptQueue &&
    !invoiceReceipt && [null, "credit"].includes(salesReceiptPaymentKind(selected)) &&
    // The classic path was already available in the Credit, Remaining and Final journals.
    (activeMode === "credit" || activeMode === "remaining" || activeMode === "final" || (activeMode === "advance" && !receiptQueue)));
  // Local Sales bills never get a booking settlement, so the settlement-based receipt is always paused for them. For those bills
  // (and an advance without a settlement) "New payment entry" opens the original payment form, under the bill, as it always posted.
  const classicDirect = Boolean(selected && hasClassicReceipt && (activeMode === "advance" || isLocalSalesFormData(selected.form_data)));
  // a Remaining receipt without a settlement first asks which loading it pays: that step lives in the earlier window
  const classicWindow = Boolean(selected && classicPaymentId === selected.id && activeMode === "remaining");
  const useReviewedReceiptForm = Boolean(selected && useSharedReceiptFor(selected) && !classicWindow);
  const advanceReceipt = Boolean(selected && !receiptQueue && activeMode === "advance" && !salesReceiptPaymentKind(selected));
  const selectedAdvanceStage = advanceReceipt && selected ? linkedSalesAdvanceReceipt(selected) : null;
  const selectedLinkedStage = selected ? (advanceReceipt ? selectedAdvanceStage : linkedSalesBalanceReceipt(selected)) : null;
  const paymentQueue = receiptQueue ?? (useReviewedReceiptForm ? selectedLinkedStage?.queue : undefined);
  const receiptQueueLabel = paymentQueue === "cash" ? "Cash Payment" : paymentQueue === "account-transfer" ? "Account Transfer" : null;
  const acceptedSettlement = reviewedSalesSettlement(reviewedSettlement);
  const confirmedReceiptCurrency = acceptedSettlement?.currency ?? "";
  const reviewedParty = String(selected?.form_data?.form?.customerAccountName || selected?.form_data?.form?.customerName || "");
  const receiptCurrencies = reviewedSalesReceiptCurrencies(reviewedSettlement);

  const ledgerAccount = (l: any): PickAccount => ({
    id: ledgerId(l) || "", no: ledgerCode(l), name: ledgerName(l), company: l?.companyName ?? l?.company_name ?? "",
    type: String(l?.accountKind || l?.account_type || l?.accountType || l?.nature || l?.type || ""),
    branch: l?.cityBranchName ?? l?.city_branch_name ?? l?.countryBranchName ?? l?.country_branch_name ?? l?.branchName ?? l?.branch_name ?? "",
    currency: ledgerCurrency(l) || "", balance: Number(l?.currentBalance ?? l?.current_balance ?? l?.balance ?? 0) || 0,
  });

  /** The account the money arrives in: the approved currency and this bill's branch, the matching kind (bank / cash). */
  function receivingAccounts(category: PaymentCategory, partyId?: string | null, currencies: string[] = [confirmedReceiptCurrency]): PickAccount[] {
    const usable = (ledgers as any[]).filter((l) => {
      if (!ledgerId(l) || ledgerId(l) === partyId || !currencies.includes(ledgerCurrency(l).toUpperCase())) return false;
      return ([[selected?.country_id, l.country_id ?? l.countryId], [selected?.country_branch_id, l.country_branch_id ?? l.countryBranchId], [selected?.city_branch_id, l.city_branch_id ?? l.cityBranchId]])
        .every(([bill, account]) => !bill || !account || bill === account);
    });
    const wanted = category === "cash" ? /cash|petty/i : category === "bank" ? /bank|current account/i : null;
    const kind = wanted ? usable.filter((l) => wanted.test([ledgerCode(l), ledgerName(l), l.account_type, l.type].join(" "))) : usable;
    return [...(kind.length ? kind : usable)].sort((a, b) => ledgerName(a).localeCompare(ledgerName(b))).map(ledgerAccount);
  }

  /** Save from the New / Edit window. The customer pays in the bill's own currency; the receipt posts in the approved final currency. */
  async function postBillReceipt(values: PaymentEntryValues, context: { another: boolean; bill: BillPaymentBill; partyId: string; replaces: { id: string; date: string } | null }) {
    if (processingPayment || !selected || !acceptedSettlement) return false;
    setProcessingPayment(true);
    setPaymentSuccess("");
    setPaymentError("");
    if (!paymentIdempotencyKeyRef.current) paymentIdempotencyKeyRef.current = newUuid();
    try {
      const receiptInput = { currency: context.bill.billCurrency, amount: values.amount };
      const converted = convertReviewedSalesReceipt(reviewedSettlement, receiptInput);
      if (!converted) throw new Error(tGlobal(currentLanguage, "bpe.bad_amount", "Write the amount with up to four decimals and a correct rate."));
      const { entry } = values;
      const channel = roznamchaCategoryOf(entry.category);
      const queue = context.replaces ? undefined : paymentQueue;
      const now = new Date();
      const payload = {
        kind: context.replaces ? context.bill.kind : selectedLinkedStage?.kind,
        linkedBalanceReceipt: true,
        receiptDetails: channel === "cash"
          ? { channel, partyName: entry.receiverName, mobile: entry.receiverMobile, idTail: entry.idNumber?.trim().slice(-4) || undefined }
          : channel === "bank" ? { channel, bankId: entry.bankId, mode: entry.transferType } : { channel },
        receiptInput, entry,
        ...(queue ? { salesWorkflowQueue: queue } : {}),
        ...(invoiceReceipt && !context.replaces ? { salesInvoiceId: invoiceReceipt.invoiceId } : {}),
        ...(context.replaces ? { replacePaymentId: context.replaces.id } : {}),
        debitLedgerId: values.accountId, creditLedgerId: context.partyId,
        currencyCode: confirmedReceiptCurrency, exchangeRate: converted.rate, amount: converted.amount,
        narration: entry.remarks || undefined,
        entryDate: values.date,
        // every receipt of a bill needs its own reference; without a typed one the time of saving is used
        referenceNo: entry.reference || entry.number || `RCV-${localToday(now).replace(/-/g, "")}-${now.toTimeString().slice(0, 8).replace(/:/g, "")}`,
        typeDetails: { paymentMethod: channel === "cash" ? "cash" : channel === "bank" ? "bank" : "transfer" },
      };
      const res = await fetch(`/api/erp/sales/orders/${selected.id}/payments`, {
        method: "POST", body: JSON.stringify(payload), credentials: "include",
        headers: { "Content-Type": "application/json", "X-Idempotency-Key": paymentIdempotencyKeyRef.current },
      });
      const body = await res.json();
      if (!res.ok || body?.ok === false) throw new Error(body?.error?.message ?? body?.message ?? "");
      paymentIdempotencyKeyRef.current = "";
      setPaymentSuccess(context.replaces ? tGlobal(currentLanguage, "bpe.saved_edit", "The payment entry was corrected.") : tGlobal(currentLanguage, "bpe.saved", "The payment entry was saved."));
      setLoadingAmount(null);
      setOpenedBillId(selected.id);
      if (!context.another) setEntryWindow(null);
      setPaymentsTick((n) => n + 1);
      await loadOrders();
      return true;
    } catch (err: any) {
      setPaymentError(translateHeader(currentLanguage, err?.message || "") || tGlobal(currentLanguage, "bpe.not_saved", "The payment was not saved. Please try again."));
      return false;
    } finally {
      setProcessingPayment(false);
    }
  }

  /** A bill without a booking settlement (every Local Sale): the same window, posted the way those bills always were, in the bill's own currency. */
  async function postDirectReceipt(values: PaymentEntryValues, context: { order: PurchaseOrderRow; bill: BillPaymentBill; partyId: string }) {
    if (processingPayment) return false;
    setProcessingPayment(true); setPaymentSuccess(""); setPaymentError("");
    if (!paymentIdempotencyKeyRef.current) paymentIdempotencyKeyRef.current = newUuid();
    try {
      const { entry } = values, { bill } = context, number = entry.number?.trim();
      const method = entry.category === "cash" ? "cash" : entry.category === "bank" ? (/che(que|ck)/i.test(entry.transferType ?? "") ? "cheque" : "bank_transfer") : "internal_transfer";
      const payload = {
        targetType: bill.module === "local_sales" ? "local_sales" : "sales_booking", targetId: context.order.id, direction: "sales_payment", condition: activeMode === "advance" || activeMode === "credit" || activeMode === "final" ? activeMode : "remaining", method,
        entryDate: values.date, amount: values.amount, currencyCode: bill.billCurrency, exchangeRate: bill.billCurrency === bill.finalCurrency ? 1 : factorOf(values.rate, values.operator),
        debitLedgerId: values.accountId, creditLedgerId: context.partyId, referenceNo: entry.reference || number || null, narration: entry.remarks || null, entry,
        methodDetails: { method, ...(method === "cash" ? { cashPartyName: entry.receiverName, cashMobile: entry.receiverMobile, cashIdTail: entry.idNumber?.trim().slice(-4) } : method === "cheque" ? { bankName: entry.bankName, chequeNumber: number, chequeDate: entry.paymentDate } : method === "bank_transfer" ? { bankName: entry.bankName, transferType: entry.transferType, ttReference: number, valueDate: entry.paymentDate } : {}) },
      };
      const res = await fetch("/api/erp/daily-payments/post", { method: "POST", credentials: "include", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", "X-Idempotency-Key": paymentIdempotencyKeyRef.current } });
      const body = await res.json();
      if (!res.ok || body?.ok === false) throw new Error(body?.error?.message ?? body?.message ?? "");
      paymentIdempotencyKeyRef.current = "";
      setPaymentSuccess(`${tGlobal(currentLanguage, "bpe.saved", "The payment entry was saved.")}${body?.data?.detailsSaved === false ? ` ${tGlobal(currentLanguage, "bpe.details_lost", "Its details and file could not be kept; the money is posted, do not enter it again.")}` : ""}`);
      setClassicPaymentId(""); setLoadingAmount(null); setOpenedBillId(context.order.id);
      window.dispatchEvent(new CustomEvent("refresh-payments"));
      setPaymentsTick((n) => n + 1);
      await loadOrders();
      return true;
    } catch (err: any) {
      setPaymentError(translateHeader(currentLanguage, err?.message || "") || tGlobal(currentLanguage, "bpe.not_saved", "The payment was not saved. Please try again."));
      return false;
    } finally { setProcessingPayment(false); }
  }

  /** The earlier entry form, for a bill that has no verified settlement yet (every Local Sale). It posts as it always did. */
  const existingPaymentForm = (order: PurchaseOrderRow) => (
    <StandardizedDailyPaymentForm
      scope="sales"
      orderType={(order as any)?.order_type === "local_sales" ? "local_sales" : "sales_booking"}
      order={order}
      condition={
        activeMode === "advance"
          ? "advance"
          : activeMode === "credit"
          ? "credit"
          : activeMode === "final"
          ? "final"
          : "remaining"
      }
      ledgers={ledgers}
      countryId={order.country_id || (erpScope as any)?.countryId || (erpScope as any)?.lockedCountryId || null}
      countryName={rowCountryName(order) || erpScope.countryName}
      branchId={(order as any)?.branch_id || order.city_branch_id || order.country_branch_id || (erpScope as any)?.branchId || (erpScope as any)?.lockedCityBranchId || null}
      branchName={rowBranchName(order) || erpScope.branchDisplayName}
      baseCurrency={baseCurrency}
      onSuccess={(result) => {
        setPostedReceipt(null);
        if (typeof result?.paymentId === "string") {
          const paymentId = result.paymentId;
          void fetch(`/api/erp/sales/orders/${encodeURIComponent(order.id)}/payments`, { cache: "no-store", credentials: "include" })
            .then(res => res.ok ? res.json() : null)
            .then(body => {
              const receipt = body?.data?.payments?.find((payment: any) => payment.id === paymentId)?.receipt;
              if (receipt) setPostedReceipt(receipt);
            }).catch(() => undefined);
        }
        window.dispatchEvent(new CustomEvent("refresh-payments"));
        setPaymentsTick((n) => n + 1);
        router.refresh();
      }}
    />
  );

  /** Sales Booking and Local Sales: the same screen as Purchase, with the customer as the locked CR account. */
  function renderBillPayment(order: PurchaseOrderRow) {
    const row = order as any;
    const form = (order.form_data?.form || {}) as Record<string, any>;
    const goods = (order.form_data?.goodsEntries || []) as Record<string, any>[];
    const foreign = receiptCurrencies?.foreign ?? null;
    const billCurrency = foreign?.currency ?? (confirmedReceiptCurrency || String(form.salesCurrency || order.currency_code || "").toUpperCase());
    const finalCurrency = confirmedReceiptCurrency || billCurrency;
    const operator = foreign?.operator === "/" ? "div" as const : "mul" as const;
    const factor = foreign ? (operator === "div" ? 1 / foreign.rate : foreign.rate) : 1;
    // saved balances are in the original bill currency; without a verified rate the screen stays in the approved final currency
    const scale = acceptedSettlement && !foreign ? acceptedSettlement.final / acceptedSettlement.original : 1;
    const goodsTotal = goods.reduce((sum, g) => sum + Number(g.totalAmount || 0), 0) || Number(form.totalAmount || 0);
    const total = acceptedSettlement ? (foreign ? acceptedSettlement.original : acceptedSettlement.final) : goodsTotal;
    const paid = Number(order.paid_amount || 0) * scale;
    const balance = Number(order.remaining_amount || 0) * scale;
    const totalFinal = acceptedSettlement?.final ?? total;
    const balanceFinal = reviewedSalesPayableAmount(order) ?? balance * factor;
    const party = findPartyLedger(ledgers as any[], {
      ids: [row.form_data?.transferTrace?.debitLedgerId, row.customer_ledger_id, row.customerLedgerId, form.customerAccountLedgerId, form.customerAccountId, form.customerId],
      codes: [form.customerAccountNo, form.customerCode], names: [form.customerAccountName, form.customerName],
    }, { id: ledgerId, accountIds: (l) => [l.account_id, l.accountId, l.enterprise_account_id, l.enterpriseAccountId], code: ledgerCode, name: ledgerName })
      ?? savedPartyLedger([row.form_data?.transferTrace?.debitLedgerId, row.customer_ledger_id, form.customerAccountLedgerId], form.customerAccountNo, reviewedParty);
    const customer: BillAccount = party ? ledgerAccount(party) : { no: String(form.customerAccountNo || ""), name: reviewedParty };
    const bill: BillPaymentBill = {
      side: "sales", module: isLocalSalesFormData(order.form_data) || row.order_type === "local_sales" ? "local_sales" : "sales_booking", stage: activeMode === "final" ? "final" : undefined, kind: selectedLinkedStage?.kind === "credit" || activeMode === "credit" || (!selectedLinkedStage && !["advance", "remaining"].includes(activeMode) && /credit/i.test(String(form.paymentCondition || form.paymentType || ""))) ? "credit" : (selectedLinkedStage?.kind ?? activeMode) === "advance" ? "advance" : "remaining",
      billNo: order.sales_order_no || "", country: rowCountryName(order) || "", branch: rowBranchName(order) || "", user: order.audit?.userName || "", role: String((order.audit as any)?.userRole || "").replace(/_/g, " "),
      date: String(form.saleDate || form.bookingDate || order.created_at || "").slice(0, 10),
      quantity: goods.reduce((sum, g) => sum + Number(g.qtyNo || g.quantity || 0), 0), unit: String(goods[0]?.qtyName || goods[0]?.unit || ""),
      gross: goods.reduce((sum, g) => sum + Number(g.grossWeight || g.qtyKgs || 0), 0), net: goods.reduce((sum, g) => sum + Number(g.netWeight || g.netKgs || 0), 0),
      // DR = the customer who buys, CR = our sales account: the two sides the bill itself was posted to
      purchaseAccount: { no: customer.no, name: customer.name, company: customer.company || String(form.customerCompanyName || form.purchaseCompanyName || ""), currency: customer.currency || billCurrency },
      salesAccount: { no: String(form.salesAccountNo || ""), name: String(form.salesAccountName || ""), company: String(form.salesCompanyName || ""), currency: String(form.salesAccountCurrency || billCurrency).toUpperCase() },
      paymentType: /credit/i.test(String(form.paymentType || form.paymentCondition || "")) ? tGlobal(currentLanguage, "bpe.kind_credit_s", "Credit receipt") : translateHeader(currentLanguage, String(form.paymentType || form.paymentCondition || "")),
      billCurrency, finalCurrency, factor, operator, total, totalFinal, paid, paidFinal: Math.max(0, totalFinal - balanceFinal), balance, balanceFinal,
      goods: goods.map((g) => ({ ...billGoodsLine(g, factor * scale), ...(scale === 1 ? {} : { amount: Number(g.totalAmount || 0) * scale }) })),
      advancePercent: Number(form.advancePercent || 0), countryId: order.country_id ?? null, ...(row.order_type === "local_sales" ? { ...localBillPlaces(row, "sales", tGlobal(currentLanguage, "gtj.purchase_location", "Purchase location"), localLoadings), loaded: localLoaded(row, "sales", localLoadings) } : { ...billPlaces(form), journey: salesJourney(row, salesLoadings) }),
    };
    const payments = selectedOrderPayments.filter((p: any) => p.kind !== "booking" && String(p.status || "posted") === "posted");
    const toBill = acceptedSettlement && foreign ? acceptedSettlement.original / acceptedSettlement.final : 1;
    const rows: BillPaymentRow[] = withBalances(payments.map((p: any) => ({
      id: String(p.id), kind: String(p.kind || ""), date: String(p.entry_date || p.created_at || ""), serial: String(p.entry_serial || p.receipt?.number || ""),
      user: String(p.roznamcha_entries?.profiles?.full_name || ""), userCode: String(p.roznamcha_entries?.profiles?.user_code || ""), rozSerial: String(p.roznamcha_entries?.branch_transaction_serial_number || p.roznamcha_entries?.super_admin_serial_number || ""),
      dr: { no: p.debit_account?.code || "", name: p.debit_account?.name || "" }, cr: { no: p.credit_account?.code || "", name: p.credit_account?.name || "" },
      category: categoryOfSaved(p.entry, p.roznamcha_entries?.entry_category, p.debit_account?.name),
      amount: Math.round(Number(p.amount || 0) * toBill * 100) / 100, factor, final: Number(p.amount || 0), narration: String(p.narration || p.roznamcha_entries?.source_reference_no || ""), entry: p.entry ?? null,
    })), total);
    // without a settlement there is no approved rate: a bill in another currency than the branch asks for it, starting from the bill's own
    const branchCurrency = String(rowOfficeCurrency(order) || billCurrency).toUpperCase(), typedOwn = Number(form.exchangeRate || 0), ownOperator = form.operator === "/" || form.operator === "div" ? "div" as const : "mul" as const, ownRate = typedOwn > 0 ? factorOf(typedOwn, ownOperator) : 0;
    const directBill: BillPaymentBill = classicDirect && branchCurrency !== billCurrency
      ? { ...bill, finalCurrency: branchCurrency, factor: ownRate, operator: ownOperator, totalFinal: total * ownRate, paidFinal: paid * ownRate, balanceFinal: balance * ownRate } : bill;
    const edited = entryWindow && entryWindow !== "new" ? rows.find((item) => item.id === entryWindow) : null;
    const editedPayment = edited ? payments.find((p: any) => String(p.id) === edited.id) : null;
    // an advance is collected only up to the agreed advance
    const stageLimit = selectedAdvanceStage && !edited ? selectedAdvanceStage.limit / factor : undefined;
    const open = (id: string) => { setPaymentError(""); setPaymentSuccess(""); setEntryWindow(id); };
    const close = () => { setEntryWindow(null); setDirectOpen(false); setPaymentSuccess(""); setLoadingAmount(null); setOpenedBillId(""); setSelectedId(""); setClassicPaymentId(""); };
    const queueCategories: readonly PaymentCategory[] | undefined = edited ? undefined : paymentQueue === "cash" ? ["cash"] : paymentQueue === "account-transfer" ? ["bank", "exchange"] : undefined;
    const note = "rounded-lg border p-3 text-sm font-semibold";
    return (
      <>
        <BillPaymentScreen lang={currentLanguage} bill={bill} rows={rows} loading={loadingPayments} canAdd={mayOpenPayment(order) && (Boolean(party && acceptedSettlement && selectedLinkedStage) || (classicDirect && Boolean(party) && balance > 0.005))} canEdit={Boolean(acceptedSettlement)}
          onBack={close} onPrintBill={() => void handleOpenA4PDF(order, true)} onNew={() => { setPaymentError(""); setPaymentSuccess(""); if (classicDirect) setDirectOpen(true); else open("new"); }} onEdit={(item) => open(item.id)}
          onPrintEntry={(item) => {
            const receipt = payments.find((p: any) => String(p.id) === item.id)?.receipt;
            if (receipt) printSalesReceiptCopies(receipt, currentLanguage);
            else setPaymentError(tGlobal(currentLanguage, "bpe.no_print", "This entry has no verified receipt to print."));
          }}
          notice={<>
            <LoadingPayableBanner salesOrderNo={order.sales_order_no} lang={currentLanguage} onUse={(amount, currency) => { setLoadingAmount(currency.toUpperCase() === billCurrency ? amount : amount / factor); if (classicDirect) setDirectOpen(true); else open("new"); }} />
            {paymentSuccess && !entryWindow && <p role="status" className={cn(note, "border-emerald-300 bg-emerald-50 text-emerald-900")}>{paymentSuccess}</p>}
            {paymentError && !entryWindow && <p role="alert" className={cn(note, "border-red-300 bg-red-50 text-red-800")}>{paymentError}</p>}
            {(acceptedSettlement || classicDirect) && !party && ledgers.length > 0 && <p role="alert" className={cn(note, "border-amber-300 bg-amber-50 text-amber-900")}>{tGlobal(currentLanguage, "bpe.no_party", "The party account of this bill was not found, so no payment can be entered. Correct the account on the bill first.")}</p>}
            {acceptedSettlement && !selectedLinkedStage && !classicDirect && <p role="status" className={cn(note, "border-slate-300 bg-white text-slate-800")}>
              {translateHeader(currentLanguage, Number(order.remaining_amount) <= 0 ? "No outstanding balance" : "Receipt is not available for this sales bill and payment stage.")}</p>}
            {!acceptedSettlement && !classicDirect && <section role="alert" className={cn(note, "space-y-2 border-amber-300 bg-amber-50 text-amber-900")}>
              <p>{translateHeader(currentLanguage, "Receipt paused: ask Accounts to verify the original bill and its posted settlement before recording payment.")}</p>
              <button type="button" className="min-h-10 underline" onClick={() => router.push(`/dashboard/sales/sales-order/view?id=${encodeURIComponent(order.id)}&transfer=1${isLocalSalesFormData(order.form_data) ? "&source=local" : ""}`)}>{translateHeader(currentLanguage, "View Original Sales Bill")}</button>
              {hasClassicReceipt && <button type="button" className="ms-4 min-h-10 underline" onClick={() => setClassicPaymentId(order.id)}>{translateHeader(currentLanguage, "Open Existing Payment Form")}</button>}
            </section>}
          </>}
        />
        {classicPaymentId === order.id && hasClassicReceipt && !classicWindow && <PaymentWindow dir={["ur", "ar", "fa", "ps"].includes(currentLanguage) ? "rtl" : "ltr"} title={tGlobal(currentLanguage, "bpe.new_entry", "New payment entry")} subtitle={order.sales_order_no || ""} closeLabel={tGlobal(currentLanguage, "common.close", "Close")} onClose={() => setClassicPaymentId("")}>{existingPaymentForm(order)}{postedReceipt?.orderId === order.id && <Button type="button" size="sm" className="mt-3" onClick={() => printSalesReceiptCopies(postedReceipt, currentLanguage)}><Printer className="me-1 h-4 w-4" />{tGlobal(currentLanguage, "pay.print_receipt", "Print Receipt")}</Button>}</PaymentWindow>}
        {directOpen && classicDirect && party && (
          <PaymentEntryDialog key={`direct-${order.id}`} lang={currentLanguage} bill={directBill} fixedAccount={customer} countryId={order.country_id ?? undefined}
            accounts={(category) => receivingAccounts(category, ledgerId(party), [billCurrency, directBill.finalCurrency])} mobileRequired startAmount={loadingAmount}
            busy={processingPayment} error={paymentError} onClose={() => setDirectOpen(false)}
            onSave={async (values) => { const done = await postDirectReceipt(values, { order, bill: directBill, partyId: ledgerId(party) || "" }); if (done) setDirectOpen(false); return done; }} />
        )}
        {entryWindow && party && acceptedSettlement && (entryWindow === "new" || edited) && (
          <PaymentEntryDialog key={entryWindow} lang={currentLanguage} bill={edited ? { ...bill, kind: edited.kind === "advance" || edited.kind === "credit" ? edited.kind : "remaining" } : bill} fixedAccount={customer} countryId={order.country_id ?? undefined}
            accounts={(category) => receivingAccounts(category, ledgerId(party))} categories={queueCategories} masterBankOnly mobileRequired rateLocked limit={stageLimit} startAmount={entryWindow === "new" ? loadingAmount : null}
            editing={edited ? { id: edited.id, date: edited.date, accountId: String(editedPayment?.debit_account?.id || ""), amount: edited.amount, factor, entry: edited.entry ?? { category: edited.category ?? "bank", files: [] } } : null}
            busy={processingPayment} error={paymentError} saved={paymentSuccess} onClose={() => setEntryWindow(null)}
            onSave={(values, another) => postBillReceipt(values, { another, bill: edited ? { ...bill, kind: edited.kind === "advance" || edited.kind === "credit" ? edited.kind : "remaining" } : bill, partyId: ledgerId(party) || "", replaces: edited ? { id: edited.id, date: edited.date.slice(0, 10) } : null })} />
        )}
      </>
    );
  }

  const verifiedReportView = !receiptQueue && !invoiceReceipt && (activeMode === "credit" || activeMode === "history" || activeMode === "final");
  const renderRow = (row: PurchaseOrderRow, index: number) => {
    const calcs = resolvePurchaseCalculations(row);
    const verified = verifiedReportView ? postedBillFigures(postedByKey.get(postedBillKey(row.id,(row as any).order_type === "local_sales" ? "local" : "booking"))) : null;
    const fmtVerified = (amount: number | null | undefined, currency: string) => amount == null ? "—" : `${currency} ${amount.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
    const actualFigures = (original: number | null, final: number | null, tone: string) => <><div className={`font-bold ${tone}`}>{fmtVerified(verified!.originalCurrency === verified!.currency ? final : original,verified!.originalCurrency || verified!.currency)}</div>{verified!.originalCurrency && verified!.originalCurrency !== verified!.currency && <div className="font-semibold text-[11px]">{fmtVerified(final,verified!.currency)}</div>}</>;
    const form = row.form_data?.form || {};
    const goods = row.form_data?.goodsEntries || [];
    const transport = (row.form_data?.transportDetails || row.form_data?.transport || {}) as any;

    const rowKey = (row as any).__rowKey || row.id;
    const isSelected = selected?.id === row.id;
    const isExpanded = Boolean(expandedIds[rowKey]);
    const isPosted = row.ledger_posting_status === "Posted"
      || row.ledger_posting_status === "posted"
      || row.ledger_posting_status === "Transferred"
      || row.ledger_posting_status === "transferred";

    const billNo = row.sales_order_no ? `S#${row.sales_order_no}` : (form.billNo || form.contractNo || `S#${index + 1}`);
    const type = form.orderType || form.type || "B";
    const branchName = rowBranchName(row) || "—";
    const branchCode = (row.audit?.branchCode || form.branchCode || (branchName || "—")).toUpperCase();
    const countryName = rowCountryName(row) || "—";
    const countryCode = (getCountryCode(countryName) || countryName || "").toUpperCase();

    const rawDate = form.saleDate || form.purchaseDate || form.bookingDate || row.created_at;
    const dateStr = rawDate
      ? (formatErpDate(String(rawDate).slice(0, 10), currentLanguage) || String(rawDate).slice(0, 10))
      : "—";

    const partyName = form.customerAccountName || form.customerName || (row as any).customer_name || form.partyName || form.salesAccountName || "—";
    const goodsName = goods.map((g: any) => g.goodsName || g.name).filter(Boolean).join(", ") || form.goodsName || "—";

    const totalQty = goods.length > 0
      ? goods.reduce((sum: number, g: any) => sum + Number(g.qtyNo || g.quantity || g.qty || 0), 0)
      : Number(form.quantity || 0);

    const grossWeight = goods.length > 0
      ? goods.reduce((sum: number, g: any) => sum + Number(g.qtyKgs || g.grossWeight || g.grossWt || 0), 0)
      : Number(form.grossWeight || 0);

    const netWeight = goods.length > 0
      ? goods.reduce((sum: number, g: any) => sum + Number(g.netKgs || g.netWeight || g.netWt || 0), 0)
      : Number(form.netWeight || 0);

    const dueTracking = calculatePaymentDueTracking({
      module: "sales",
      record: row,
      referenceDate: new Date(),
      preferredKind: ["advance", "credit", "remaining", "final"].includes(activeMode) ? (activeMode as any) : undefined
    });
    const dueDateStr = dueTracking.agreedDueDate
      ? new Date(`${dueTracking.agreedDueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })
      : tGlobal(currentLanguage, "paytrack.due_date_not_set", "Due Date Not Set");

    const pCode = form.purchaseAccountNo || form.pCode || form.purchaseCode || "";
    const sCode = form.salesAccountNo || form.sCode || form.salesCode || "";
    const route = transport.shippingLine || transport.route || form.route || "";

    const rowBgClass = isSelected
      ? "bg-blue-50/90 dark:bg-blue-950/40"
      : index % 2 === 0
      ? "bg-white dark:bg-[#0c1427]"
      : "bg-slate-50/70 dark:bg-[#080e1d]";

    return (
      <React.Fragment key={rowKey}>
        <tr
          className={cn(
            "border-b border-slate-150 dark:border-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-blue-900/20 transition cursor-pointer",
            rowBgClass
          )}
          onClick={() => setExpandedIds((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))}
        >
          {/* 1. BILL # / DATE */}
          <td className="py-2.5 px-2.5 whitespace-nowrap">
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectOrder(row.id);
                }}
                className="text-[#2563eb] dark:text-blue-400 font-extrabold hover:underline font-mono text-xs text-left"
              >
                {billNo}
              </button>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                <span>📅</span>
                <span>{dateStr}</span>
              </div>
              <JourneyPhoneNote journey={salesJourney(row, salesLoadings)} lang={currentLanguage} />
              <div className="flex items-center gap-1 mt-0.5">
                {(row as any).order_type === "local_sales" ? (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 whitespace-nowrap">
                    {translateValue(currentLanguage, "Local Sales")}
                  </span>
                ) : (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800 whitespace-nowrap">
                    {translateValue(currentLanguage, "Sales Booking")}
                  </span>
                )}
              </div>
            </div>
          </td>

          {/* 2. TYPE */}
          <td className="py-2.5 px-2 text-center font-bold text-xs">
            {translateValue(currentLanguage, (row as any).order_type === "local_sales" ? "Local" : (type || "Booking"))}
          </td>

          {/* 3. BRANCH / COUNTRY */}
          <td className="py-2.5 px-2 font-mono whitespace-nowrap text-xs">
            <div className="font-bold text-slate-800 dark:text-slate-200">{branchCode} / {countryCode}</div>
            <div className="text-[10px] text-slate-500 truncate max-w-[110px]" title={branchName}>{branchName}</div>
          </td>

          {/* 4. CUSTOMER / SALES ACCOUNT */}
          <td className="py-2.5 px-2.5 whitespace-nowrap max-w-[160px]">
            <div className="font-extrabold text-slate-900 dark:text-white text-xs truncate" title={partyName}>{partyName}</div>
            <div className="text-[10px] font-mono text-blue-600 dark:text-blue-400 truncate" title={sCode || pCode || "—"}>
              {form.customerAccountNo || sCode || pCode || "—"}{form.salesAccountName && form.salesAccountName !== partyName ? ` · ${form.salesAccountName}` : ""}
            </div>
          </td>

          {/* 5. GOODS BRAND / SIZE */}
          <td
            className="py-3 px-2.5 border-r border-slate-200/80 dark:border-slate-800 text-[12.5px] max-w-[180px] w-[180px]"
            onClick={(e) => e.stopPropagation()}
          >
            <GoodsPopoverCell
              goods={goods.length > 0 ? goods : goodsName}
              fallbackName={form.goodsName || form.productName || "—"}
              maxWidthClass="max-w-[160px]"
            />
          </td>

          {/* 6a. Loading and receiving: country, port, date and where the goods are */}
          <td className="px-2 py-2 text-start align-top"><JourneyLoadingCell journey={salesJourney(row, salesLoadings)} lang={currentLanguage} /></td>
          <td className="px-2 py-2 text-start align-top"><JourneyReceivingCell journey={salesJourney(row, salesLoadings)} lang={currentLanguage} /></td>

          {/* 6. QTY / UNIT */}
          <td className="py-3 px-2 text-right font-mono whitespace-nowrap">
            <div className="font-bold text-slate-900 dark:text-white">{totalQty.toLocaleString()}</div>
            <div className="text-[10px] text-slate-500">{localizeUom(currentLanguage, form.quantityUnit || form.unit || "Cartons")}</div>
          </td>

          {/* 7. GROSS / NET WT (KG) */}
          <td className="py-3 px-2 text-right font-mono whitespace-nowrap">
            <div className="font-bold text-slate-800 dark:text-slate-200">{grossWeight.toLocaleString()}</div>
            <div className="text-[10px] text-slate-500">{netWeight.toLocaleString()}</div>
          </td>

          {/* 8. CURRENCY / FX RATE */}
          <td className="py-3 px-2 text-center font-mono whitespace-nowrap">
            <div className="font-bold text-indigo-600 dark:text-indigo-400">{calcs.purchCurr} / {calcs.finalCurr}</div>
            <div className="text-[10px] text-slate-500">{calcs.exRate.toFixed(4)}</div>
          </td>

          {/* 9. TOTAL SALES (PC / FC) */}
          <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap">{verified ? actualFigures(verified.originalTotal, verified.total, "text-blue-700 dark:text-blue-400") : <>
            <div className="font-bold text-blue-700 dark:text-blue-400">
              <span className="text-[10px] text-blue-500/70 font-semibold mr-1">{calcs.purchCurr}</span>
              {calcs.totalPurchaseFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
              <span className="text-[10px] text-slate-400 font-semibold mr-1">{calcs.finalCurr}</span>
              {(calcs.totalPurchaseFC * calcs.exRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </>}</td>

          {/* 10. ADV % */}
          <td className="py-3 px-2 text-center font-mono font-bold">
            {calcs.advancePercent.toFixed(2)}%
          </td>

          {/* 11. ADVANCE AMOUNT (PC / FC) */}
          <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap">{verified ? actualFigures(verified.paidOriginal, verified.paid, "text-emerald-600 dark:text-emerald-400") : <>
            <div className="font-bold text-emerald-600 dark:text-emerald-400">
              <span className="text-[10px] text-emerald-500/70 font-semibold mr-1">{calcs.purchCurr}</span>
              {calcs.advanceAmountFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="font-semibold text-emerald-600/90 dark:text-emerald-400/90 text-[11px]">
              <span className="text-[10px] text-emerald-500/70 font-semibold mr-1">{calcs.finalCurr}</span>
              {calcs.advanceAmountLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </>}</td>

          {/* 12. REMAINING AMOUNT (PC / FC) */}
          <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap">{verified ? actualFigures(verified.dueOriginal, verified.due, "text-rose-600 dark:text-rose-400") : <>
            <div className="font-bold text-rose-600 dark:text-rose-400">
              <span className="text-[10px] text-rose-500/70 font-semibold mr-1">{calcs.purchCurr}</span>
              {calcs.remainingPurchaseFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="font-semibold text-rose-600/90 dark:text-rose-400/90 text-[11px]">
              <span className="text-[10px] text-rose-500/70 font-semibold mr-1">{calcs.finalCurr}</span>
              {(calcs.remainingPurchaseFC * calcs.exRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </>}{verified?.status === "review" && <div className="text-xs">{translateHeader(currentLanguage,"Requires review")}</div>}</td>

          {/* 14. PAYMENT DUE TRACKING & DUE DATE */}
          <td className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[11.5px]">
            <div className="flex flex-col gap-0.5 items-start">
              <span className={cn("font-bold font-mono inline-flex items-center gap-1", dueTracking.agreedDueDate ? "text-slate-800 dark:text-slate-200" : "text-slate-400 italic text-[11px]")}>
                <Calendar className="h-3 w-3 text-slate-400" />
                {dueDateStr}
              </span>
              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                {(!verified || (verified.status !== "paid" && verified.status !== "review")) && (dueTracking.isDueToday ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 whitespace-nowrap">
                    {tGlobal(currentLanguage, "paytrack.due_today", "Due Today")}
                  </span>
                ) : dueTracking.isOverdue ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 whitespace-nowrap">
                    {dueTracking.overdueDays}d {tGlobal(currentLanguage, "paytrack.overdue", "Overdue")}
                  </span>
                ) : dueTracking.isUpcoming ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 whitespace-nowrap">
                    {dueTracking.daysRemaining} {tGlobal(currentLanguage, "paytrack.days_remaining", "Remaining")}
                  </span>
                ) : null)}

                {verified ? <span className={cn("px-1.5 py-0.5 rounded text-[11px] font-bold",verified.status === "paid" ? "text-emerald-700" : verified.status === "review" ? "text-amber-700" : "text-rose-700")}>{verified.status === "partial" ? tGlobal(currentLanguage,"paytrack.status_partially_paid","Partially Paid") : translateHeader(currentLanguage,verified.status === "paid" ? "Fully Paid" : verified.status === "unpaid" ? "Unpaid" : "Requires review")}</span> : <span className={cn(
                  "px-1.5 py-0.5 rounded text-[11px] font-bold",
                  dueTracking.statusBadgeVariant === "emerald" && "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300",
                  dueTracking.statusBadgeVariant === "amber" && "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300",
                  dueTracking.statusBadgeVariant === "rose" && "bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300",
                  dueTracking.statusBadgeVariant === "blue" && "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300",
                  dueTracking.statusBadgeVariant === "slate" && "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                )}>
                  {tGlobal(
                    currentLanguage,
                    dueTracking.paymentStatus === "Upcoming" ? "paytrack.status_upcoming" :
                    dueTracking.paymentStatus === "Due Today" ? "paytrack.status_due_today" :
                    dueTracking.paymentStatus === "Overdue" ? "paytrack.status_overdue" :
                    dueTracking.paymentStatus === "Partially Paid" ? "paytrack.status_partially_paid" :
                    dueTracking.paymentStatus === "Fully Paid" ? "paytrack.status_fully_paid" : "paytrack.due_date_not_set",
                    dueTracking.paymentStatus
                  )}
                </span>}
              </div>
            </div>
          </td>

          {/* 28. ACTION */}
          <td className="py-3 px-2 text-center" onClick={(e) => e.stopPropagation()}>
            {mayOpenPayment(row) && useSharedReceiptFor(row) && (
              <button type="button" onClick={() => selectOrder(row.id)}
                className="me-1 inline-flex h-7 w-7 items-center justify-center rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                aria-label={`${translateHeader(currentLanguage, "Payment Entry")} ${row.sales_order_no}`}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <ViewportActionMenu
              ariaLabel={translateHeader(currentLanguage, "Row actions")}
              buttonClassName="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 transition text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 shadow-sm"
              trigger={<MoreVertical className="h-3.5 w-3.5" />}
              menuClassName="font-semibold p-1 w-48 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg"
            >
              {(close) => (
                <div className="py-1 text-xs">
                  {mayOpenPayment(row) && (
                    <button
                      className="flex w-full items-center px-3 py-2 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded transition font-bold"
                      onClick={() => {
                        selectOrder(row.id);
                        close();
                      }}
                    >
                      <WalletCards className="mr-2 h-4 w-4" />
                      <span>{translateHeader(currentLanguage, "Payment Entry")}</span>
                    </button>
                  )}
                  <button
                    className="flex w-full items-center px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition"
                    onClick={() => {
                      selectOrder(row.id);
                      close();
                    }}
                  >
                    <Eye className="mr-2 h-4 w-4 text-blue-500" />
                    <span>{translateHeader(currentLanguage, "Open Full Bill")}</span>
                  </button>
                  <button
                    className="flex w-full items-center px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition"
                    onClick={() => {
                      handleOpenA4PDF(row, true);
                      close();
                    }}
                  >
                    <Printer className="mr-2 h-4 w-4 text-slate-500" />
                    <span>{translateHeader(currentLanguage, "Print Statement")}</span>
                  </button>
                  <button
                    className="flex w-full items-center px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition"
                    onClick={() => {
                      setExpandedIds((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }));
                      close();
                    }}
                  >
                    {isExpanded ? <XCircle className="mr-2 h-4 w-4 text-slate-500" /> : <Plus className="mr-2 h-4 w-4 text-slate-500" />}
                    <span>{isExpanded ? "Hide History" : "View History"}</span>
                  </button>
                </div>
              )}
            </ViewportActionMenu>
          </td>
        </tr>

        {/* Expandable Payment History Row spanning all 28 cols */}
        {isExpanded && (
          <tr onClick={(e) => e.stopPropagation()} className="bg-slate-100/60 dark:bg-slate-950/60">
            <td colSpan={28} className="p-2 sm:p-2.5 border-b border-slate-300 dark:border-slate-800 shadow-inner">
              <NestedPaymentHistory
                row={row}
                ledgers={ledgers}
                baseCurrency={baseCurrency}
                activeMode={activeMode}
                selectOrder={mayOpenPayment(row) ? selectOrder : undefined}
                expandedIds={expandedIds}
                setExpandedIds={setExpandedIds}
                logClientError={logClientError}
                onOpenFullBill={() => selectOrder(row.id)}
              />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  /* Sales Remaining (owner demo 26-Dec-2026, same as Purchase Remaining): booking no. with 4-serial hover · role-wise branch / user ·
     goods (size · brand · HS · origin) · B/L · quantity / weight · sales / advance received / remaining · route · remaining date · status. */
  const remLevel: "super" | "country" | "branch" = isSuperAdmin ? "super" : erpScope.mode === "country" ? "country" : "branch";
  const rs = (k: string, fb: string) => tGlobal(currentLanguage as never, k as never, fb);
  const renderRemainingRow = (row: PurchaseOrderRow, index: number) => {
    const calcs = resolvePurchaseCalculations(row);
    const form = (row.form_data?.form || {}) as Record<string, any>;
    const goods = (row.form_data?.goodsEntries || []) as Record<string, any>[];
    const g0 = goods[0] || {};
    const transport = (row.form_data?.transportDetails || row.form_data?.transport || {}) as any;
    const no = String(row.sales_order_no || form.billNo || "—");
    const r = row as any;
    const serials = [
      `${rs("rg.serial_super", "Super admin serial")}: ${r.super_admin_serial_number || form.superAdminSerialNo || "—"}`,
      `${rs("rg.serial_city", "City serial")}: ${r.country_transaction_serial_number || form.countrySerialNo || "—"}`,
      `${rs("rg.serial_branch", "Branch serial")}: ${r.branch_transaction_serial_number || form.branchSerialNo || "—"}`,
      `${rs("rg.col_sales_code", "Sales code")}: ${no}`,
    ];
    const qty = goods.reduce((sum, g) => sum + Number(g.qtyNo || g.quantity || g.qty || 0), 0) || Number(form.quantity || 0);
    const gross = goods.reduce((sum, g) => sum + Number(g.qtyKgs || g.grossWeight || g.grossWt || 0), 0) || Number(form.grossWeight || 0);
    const net = goods.reduce((sum, g) => sum + Number(g.netKgs || g.netWeight || g.netWt || 0), 0) || Number(form.netWeight || 0);
    const due = calculatePaymentDueTracking({ module: "sales", record: row, referenceDate: new Date(), preferredKind: "remaining" });
    const m = (v: number) => Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const branchName = rowBranchName(row) || "—";
    const st = due.paymentStatus === "Fully Paid" ? "y" : due.paymentStatus === "Partially Paid" ? "p" : "n";
    const bl = String(transport.blNo || transport.blNumber || form.blNo || form.blNumber || "");
    const vessel = String(transport.vesselName || transport.vessel || form.vesselName || "");
    return (
      <tr key={(row as any).__rowKey || row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
        <td className={rgTd}><b>{String(pageIndex * pageSize + index + 1).padStart(2, "0")}</b></td>
        <td className={cn(rgTd, "whitespace-nowrap")}>
          <button type="button" title={serials.join("\n")} onClick={(e) => { e.stopPropagation(); selectOrder(row.id); }}
            className="cursor-help border-b border-dotted border-blue-400 font-mono font-extrabold text-[#1d4ed8] hover:underline dark:text-blue-300" dir="ltr">{row.sales_order_no ? `S#${row.sales_order_no}` : no}</button>
          <RgSub><span dir="ltr">{String(form.saleDate || form.bookingDate || row.created_at || "").slice(0, 10) || "—"}</span></RgSub>
          <JourneyPhoneNote journey={salesJourney(row, salesLoadings)} lang={currentLanguage} />
        </td>
        <td className={cn(rgTd, "whitespace-nowrap")}>
          <RgBranchOrUser level={remLevel} code={String(row.audit?.branchCode || form.branchCode || branchName)} name={branchName}
            path={[rowCountryName(row), branchName].filter((v) => v && v !== "—").join(" › ")} userCode={String((row.audit as any)?.userCode || "")} userName={String(row.audit?.userName || "")} />
        </td>
        <td className={cn(rgTd, "whitespace-nowrap")}>
          <b>{goods.map((g) => g.goodsName || g.name).filter(Boolean).join(", ") || form.goodsName || "—"}</b>
          <RgSub>{[g0.size, g0.brand].filter(Boolean).join(" · ") || "—"}</RgSub>
          <RgSub>{[g0.hsCode ? `HS ${g0.hsCode}` : "", g0.origin || form.origin || ""].filter(Boolean).join(" · ") || "—"}</RgSub>
        </td>
        <td className={cn(rgTd, "whitespace-nowrap")}><b dir="ltr">{bl || "—"}</b><RgSub>{vessel || "—"}</RgSub></td>
        <td className={cn(rgTd, rgNum)}><b className="text-[13px]" dir="ltr">{qty.toLocaleString("en-US")}</b><RgSub>{String(g0.qtyName || g0.unit || "")}</RgSub></td>
        <td className={cn(rgTd, rgNum)}><span dir="ltr">{gross.toLocaleString("en-US")}</span><RgSub><span dir="ltr">{net.toLocaleString("en-US")}</span></RgSub></td>
        <td className={cn(rgTd, rgNum)}><RgMoney value={m(calcs.totalPurchaseFC)} cur={calcs.purchCurr} sub={`${m(calcs.totalPurchaseFC * calcs.exRate)} ${calcs.finalCurr}`} /></td>
        <td className={cn(rgTd, rgNum)}><RgMoney tone="green" value={m(calcs.advanceAmountFC)} cur={calcs.purchCurr} sub={`${m(calcs.advanceAmountFC * calcs.exRate)} ${calcs.finalCurr}`} /></td>
        <td className={cn(rgTd, rgNum)}><RgMoney tone="red" value={m(calcs.remainingPurchaseFC)} cur={calcs.purchCurr} sub={`${m(calcs.remainingPurchaseFC * calcs.exRate)} ${calcs.finalCurr}`} /></td>
        <td className={rgTd}><JourneyLoadingCell journey={salesJourney(row, salesLoadings)} lang={currentLanguage} /></td>
        <td className={rgTd}><JourneyReceivingCell journey={salesJourney(row, salesLoadings)} lang={currentLanguage} /></td>
        <td className={cn(rgTd, "whitespace-nowrap")}><b dir="ltr">{due.agreedDueDate || "—"}</b>
          <RgSub>{due.isOverdue ? `${due.overdueDays}d ${tGlobal(currentLanguage, "paytrack.overdue", "Overdue")}` : due.isUpcoming ? `${due.daysRemaining}d ${tGlobal(currentLanguage, "paytrack.days_remaining", "Remaining")}` : ""}</RgSub></td>
        <td className={cn(rgTd, "min-w-[120px]")}>
          <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-black", st === "y" ? "bg-[#d1fae5] text-[#047857]" : st === "p" ? "bg-[#fef3c7] text-[#92400e]" : "bg-[#dbeafe] text-[#1d4ed8]")}>
            {tGlobal(currentLanguage, due.paymentStatus === "Fully Paid" ? "paytrack.status_fully_paid" : due.paymentStatus === "Partially Paid" ? "paytrack.status_partially_paid" : due.paymentStatus === "Overdue" ? "paytrack.status_overdue" : "paytrack.status_upcoming", due.paymentStatus)}
          </span>
        </td>
        <td className={cn(rgTd, "whitespace-nowrap text-center")} onClick={(e) => e.stopPropagation()}>
          {mayOpenPayment(row) && useSharedReceiptFor(row) && (
            <button type="button" onClick={() => selectOrder(row.id)}
              className="me-1 inline-flex h-8 w-8 items-center justify-center rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
              aria-label={`${translateHeader(currentLanguage, "Payment Entry")} ${row.sales_order_no}`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <ViewportActionMenu
            ariaLabel={translateHeader(currentLanguage, "Row actions")}
            buttonClassName="inline-flex items-center justify-center h-8 w-8 rounded-md border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            trigger={<MoreVertical className="h-4 w-4" />}
            menuClassName="font-semibold p-1 w-48 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg"
          >
            {(close) => (
              <div className="py-1 text-xs">
                <button className="flex w-full items-center px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded" onClick={() => { selectOrder(row.id); close(); }}>
                  <Eye className="me-2 h-4 w-4 text-blue-500" /><span>{translateHeader(currentLanguage, "View")}</span>
                </button>
                {mayOpenPayment(row) && (
                  <button className="flex w-full items-center px-3 py-2 font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded" onClick={() => { selectOrder(row.id); close(); }}>
                    <WalletCards className="me-2 h-4 w-4" /><span>{translateHeader(currentLanguage, "Payment Entry")}</span>
                  </button>
                )}
                <button className="flex w-full items-center px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded" onClick={() => { handleOpenA4PDF(row, true); close(); }}>
                  <Printer className="me-2 h-4 w-4 text-slate-500" /><span>{translateHeader(currentLanguage, "Print Statement")}</span>
                </button>
              </div>
            )}
          </ViewportActionMenu>
        </td>
      </tr>
    );
  };


  const recordsTextMap: Record<LanguageCode, string> = {
    en: "records",
    ur: "Ø±ÛÚ©Ø§Ø±ÚØ²",
    ar: "Ø³Ø¬ÙØ§Øª",
    fa: "Ø±Ú©ÙØ±Ø¯ÙØ§",
    ps: "Ø±ÛÚ©Ø§Ø±ÚÙÙÙ"
  };

  const refreshTextMap: Record<LanguageCode, string> = {
    en: "Refresh",
    ur: "ØªØ§Ø²Û Ú©Ø±ÛÚº",
    ar: "ØªØ­Ø¯ÙØ«",
    fa: "Ø¨Ø±ÙØ²Ø±Ø³Ø§ÙÛ",
    ps: "ØªØ§Ø²Ù Ú©ÙÙ"
  };

  // getTableHeader hoisted to module scope (getSalesOrderTableHeader) to avoid a
  // webpack chunk-splitting bug where the in-component const became undefined.

  if (selected && useReviewedReceiptForm) return renderBillPayment(selected);

  return (
    <div data-responsive-tables dir={isRtl ? "rtl" : "ltr"} className={cn("flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950", isRtl ? "text-right" : "text-left")}>
      <TableCellLabeler />
      {postedReceipt && <section className="m-3 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
        <span>{tGlobal(currentLanguage, "rvp.receipt_no", "Receipt No.")}: <bdi className="font-bold">{postedReceipt.number}</bdi></span>
        <Button type="button" size="sm" onClick={() => printSalesReceiptCopies(postedReceipt, currentLanguage)}>
          <Printer className="me-1 h-4 w-4" />{tGlobal(currentLanguage, "pay.print_receipt", "Print Receipt")}
        </Button>
        <Button type="button" size="sm" variant="ghost" aria-label={translateHeader(currentLanguage, "Close")} onClick={() => setPostedReceipt(null)}><X className="h-4 w-4" /></Button>
      </section>}
      {/* Approved payment-page header (title, page toolbar, yellow summary · blue payment types · green countries). The toolbar wraps this
          page's EXISTING search, Filters panel, date range, refresh, print and export handlers; the payment-type rows link to the existing routes. */}
      <PaymentModuleHeader
        module="sales"
        title={translateHeader(currentLanguage, receiptQueue ? (receiptQueue === "cash" ? "Cash Payment" : "Account Transfer") : ({ advance: "Advance Payment / Receipt", advance_completed: "Advance Payment / Receipt", credit: "Credit Payment / Receipt", charges: "Credit Payment / Receipt", remaining: "Remaining Payment / Recovery", history: "Sales Payment History", final: "Final Payment" } as Record<string, string>)[activeMode] ?? "Sales Payments")}
        activeKey={activeMode === "credit" ? "credit" : activeMode === "advance_completed" ? "advance" : activeMode}
        rows={moduleRows}
        source={shownSource}
        refreshOn={orders}
        postedRegister={postedRegister}
        scopeBranch={branchFilter}
        fromDate={startDateFilter}
        toDate={endDateFilter}
        payments={modulePayments}
        rates={dailyUsdRates}
        scopeCountry={countryFilter && countryFilter !== "All Countries" ? countryFilter : undefined}
        onCountryOpen={(name) => { setCountryFilter(name); setPageIndex(0); }}
        translateLabel={(label) => translateHeader(currentLanguage, label)}
        toolbar={
          <>
            {(["Cash", "Account Transfer"] as const).map(method => {
              const destination = salesWorkflowDestination(method, {});
              return destination && <a key={method} className="dgt-pa-ctrl" href={withPaymentSource(destination.href, shownSource)}
                aria-current={destination.payment === receiptQueue ? "page" : undefined}>
                {translateHeader(currentLanguage, destination.label)}
              </a>;
            })}
            <PapSearch
              value={query}
              onChange={(v) => { setQuery(v); setPageIndex(0); }}
              placeholder={translateHeader(currentLanguage, "Search")}
            />
            <button type="button" className="dgt-pa-ctrl" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
              <SlidersHorizontal aria-hidden="true" />
              {translateHeader(currentLanguage, "Advanced Search & Filter")}{activeFiltersCount ? <span dir="ltr">({activeFiltersCount})</span> : null}
            </button>
            <div className="dgt-pa-date">
              <ErpDatePicker
                mode="range"
                lang={currentLanguage}
                size="sm"
                value={{ from: startDateFilter || null, to: endDateFilter || null }}
                onApply={(v) => { setStartDateFilter(v.from ?? ""); setEndDateFilter(v.to ?? ""); setPageIndex(0); }}
              />
            </div>
            <PapRefresh title={translateHeader(currentLanguage, "Refresh")} spinning={loading} onClick={() => void loadOrders()} />
            {/* Print / PDF, Excel and the banking-balance shortcut: the same handlers the old header buttons used */}
            <PapMenu
              label={translateHeader(currentLanguage, "Actions")}
              items={[
                ...(orderCoverage && !loading ? [
                { key: "print", label: translateHeader(currentLanguage, "Print") + " / PDF", icon: <Printer />, onClick: () => void printPaymentJournal({
                  kind: "sales",
                  rows: filtered as Record<string, unknown>[],
                  lang: currentLanguage,
                  title: translateHeader(currentLanguage, "Sales Payments Journal"),
                  modeLabel: String(mode).toUpperCase(),
                  filters: [
                    ...(startDateFilter || endDateFilter ? [{ label: pl("Period"), value: `${startDateFilter || "…"} → ${endDateFilter || "…"}` }] : []),
                    ...(partyFilter ? [{ label: pl("Party"), value: partyFilter }] : []),
                    ...(currencyFilter ? [{ label: pl("Currency"), value: String(currencyFilter) }] : []),
                    ...(query ? [{ label: pl("Search"), value: String(query) }] : []),
                  ],
                  countryId: erpScope.lockedCountryId,
                  countryBranchId: erpScope.lockedCountryBranchId,
                  cityBranchId: erpScope.lockedCityBranchId,
                  countryName: erpScope.countryName,
                  branchName: erpScope.branchDisplayName,
                  printedBy: erpScope.userName,
                  reportPeriod: startDateFilter || endDateFilter ? `${startDateFilter || "…"} → ${endDateFilter || "…"}` : null,
                }) },
                { key: "excel", label: translateHeader(currentLanguage, "Export Excel"), icon: <FileSpreadsheet />, onClick: () => exportRows(filtered, activeMode, currentLanguage) },
                ] : []),
                { key: "bank", label: translateHeader(currentLanguage, "Banking Balance"), icon: <Landmark />, onClick: () => { const el = document.getElementById("ledger-cash-entry-section"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); } },
              ]}
            />
          </>
        }
      />

      {/* ── Search & Filter Popup Modal (Matching Reference Screenshot) ── */}
      <AdvancedRegisterSearch open={filtersOpen} onClose={() => setFiltersOpen(false)}
        value={advancedPaymentFilters} fields={paymentSearchFields} lang={currentLanguage}
        onApply={value => { setAdvancedPaymentFilters(value); setPageIndex(0); }} />

      {error && (
        <div className="mx-6 my-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-400">
          {error}
        </div>
      )}

      {!orderCoverage && <p role="status" className="mx-6 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">{translateHeader(currentLanguage, "Register limit reached; displayed results and totals are incomplete.")}</p>}
      {/* ── Main Table Card ── */}
      <div className="dgt-purchase-table-skin mx-6 mb-6 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Table Title Bar (Matching Reference Screenshot: SALES ORDER PAYMENTS (18)) */}
        <div className="px-4 py-2.5 border-b border-blue-700 bg-blue-700 text-white dark:bg-blue-800 flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-black tracking-wide text-white">
              {translateHeader(currentLanguage, "SALES ORDER PAYMENTS")} ({filtered.length})
            </h3>
            {/* Source Segmented Control — hidden on a Daily Payment Entry option page (source fixed by the menu) */}
            {!lockedSource && <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-100/60 dark:bg-slate-950/60 text-xs">
              <button
                type="button"
                onClick={() => { setSourceFilter("all"); setPageIndex(0); }}
                className={cn(
                  "px-3 py-1 rounded-md font-bold transition-all text-[11px] cursor-pointer",
                  sourceFilter === "all"
                    ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                )}
              >
                {translateHeader(currentLanguage, "All Sources")} ({orders.length})
              </button>
              <button
                type="button"
                onClick={() => { setSourceFilter("sales_booking"); setPageIndex(0); }}
                className={cn(
                  "px-3 py-1 rounded-md font-bold transition-all text-[11px] cursor-pointer",
                  sourceFilter === "sales_booking"
                    ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                )}
              >
                {translateHeader(currentLanguage, "Sales Booking")} ({orders.filter((o: any) => o.order_type !== "local_sales").length})
              </button>
              <button
                type="button"
                onClick={() => { setSourceFilter("local_sales"); setPageIndex(0); }}
                className={cn(
                  "px-3 py-1 rounded-md font-bold transition-all text-[11px] cursor-pointer",
                  sourceFilter === "local_sales"
                    ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                )}
              >
                {translateHeader(currentLanguage, "Local Sales")} ({orders.filter((o: any) => o.order_type === "local_sales").length})
              </button>
            </div>}
            {activeFiltersCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#2563eb] border border-blue-200/80 dark:bg-blue-950/50 dark:text-blue-400 whitespace-nowrap">
                {activeFiltersCount} {translateHeader(currentLanguage, "Active")}
              </span>
            )}
          </div>
          <span className="text-xs font-semibold text-blue-100">
            {tGlobal(currentLanguage as never, "ujr.showing_range" as never, "Showing {from} to {to} of {count} entries").replace("{from}", String(pageRows.length > 0 ? pageIndex * pageSize + 1 : 0)).replace("{to}", String(Math.min((pageIndex + 1) * pageSize, pageRows.length))).replace("{count}", String(pageRows.length))}
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {sourceFilter === "local_sales" ? (
          <LocalPaymentRegister side="sales" salesLoadings={localLoadings} rows={pageRows} lang={currentLanguage} level={remLevel} mode={activeMode} postedByKey={postedByKey} firstNumber={pageIndex * pageSize + 1} loading={loading}
            onRow={(row) => setExpandedIds((prev) => ({ ...prev, [row.__rowKey || row.id]: !prev[row.__rowKey || row.id] }))}
            extra={(row) => expandedIds[row.__rowKey || row.id] ? <NestedPaymentHistory row={row} ledgers={ledgers} baseCurrency={baseCurrency} activeMode={activeMode} selectOrder={mayOpenPayment(row) ? selectOrder : undefined}
              expandedIds={expandedIds} setExpandedIds={setExpandedIds} logClientError={logClientError} onOpenFullBill={() => selectOrder(row.id)} /> : null}
            onOpen={(row) => selectOrder(row.id)} onPay={(row) => (mayOpenPayment(row) ? () => selectOrder(row.id) : null)}
            branchOf={(row) => { const name = rowBranchName(row) || "—"; return { code: String(row.audit?.branchCode || row.form_data?.form?.branchCode || name), name, path: [rowCountryName(row), name].filter((v) => v && v !== "—").join(" › "), userCode: String(row.audit?.userCode || ""), userName: String(row.audit?.userName || "") }; }}
            actions={(row) => (
              <ViewportActionMenu
                ariaLabel={translateHeader(currentLanguage, "Row actions")}
                buttonClassName="inline-flex items-center justify-center h-8 w-8 rounded-md border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                trigger={<MoreVertical className="h-4 w-4" />}
                menuClassName="font-semibold p-1 w-48 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg"
              >
                {(close) => (
                  <div className="py-1 text-xs">
                    {mayOpenPayment(row) && <button className="flex w-full items-center rounded px-3 py-2 font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40" onClick={() => { selectOrder(row.id); close(); }}><WalletCards className="me-2 h-4 w-4" /><span>{translateHeader(currentLanguage, "Payment Entry")}</span></button>}
                    <button className="flex w-full items-center rounded px-3 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={() => { selectOrder(row.id); close(); }}><Eye className="me-2 h-4 w-4 text-blue-500" /><span>{translateHeader(currentLanguage, "Open Full Bill")}</span></button>
                    <button className="flex w-full items-center rounded px-3 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={() => { handleOpenA4PDF(row, true); close(); }}><Printer className="me-2 h-4 w-4 text-slate-500" /><span>{translateHeader(currentLanguage, "Print Statement")}</span></button>
                    <button className="flex w-full items-center rounded px-3 py-2 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" onClick={() => { setExpandedIds((prev) => ({ ...prev, [row.__rowKey || row.id]: !prev[row.__rowKey || row.id] })); close(); }}><FileSpreadsheet className="me-2 h-4 w-4 text-slate-500" /><span>{translateHeader(currentLanguage, "View History")}</span></button>
                  </div>
                )}
              </ViewportActionMenu>
            )} />
          ) : activeMode === "remaining" ? (
          <table data-no-cards data-testid="sales-remaining-register" className="w-full min-w-[1180px] border-collapse text-xs [&_th]:!whitespace-normal [&_td]:!whitespace-normal [&_td]:!px-1.5 [&_th]:!px-1.5">
            <thead>
              <tr>
                <th colSpan={2} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")} />
                <th colSpan={2} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{rs("rg.g_general", "General")}</th>
                <th colSpan={1} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{rs("rp.g_shipping", "Shipping")}</th>
                <th colSpan={2} className={cn(rgGroupTh, "bg-[#dbeafe] text-[#1d4ed8]")}>{rs("rg.g_goods", "Goods")}</th>
                <th colSpan={3} className={cn(rgGroupTh, "bg-[#fef3c7] text-[#92400e]")}>{rs("rg.g_money", "Amount")}</th>
                <th colSpan={2} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{rs("rp.g_route", "Route")}</th>
                <th colSpan={3} className={cn(rgGroupTh, "bg-[#fee2e2] text-[#b91c1c]")}>{rs("rp.g_pay_status", "Payment status")}</th>
              </tr>
              <tr>
                <RgHead label={rs("rg.col_sr", "SR#")} />
                <RgHead label={rs("rp.col_sales_booking_no", "Sales booking no.")} sub={rs("rg.sub_date", "Date")} />
                {remLevel === "branch" ? <RgHead label={rs("rg.col_user", "User")} sub={rs("rg.sub_user", "Code · Name")} /> : <RgHead label={rs("rg.col_branch", "Branch")} />}
                <RgHead label={rs("rg.col_goods", "Goods name")} sub={rs("rp.sub_goods", "Size · Brand · HS · Origin")} />
                <RgHead label={rs("rp.col_bl", "B/L no.")} sub={rs("rp.sub_vessel", "Vessel")} />
                <RgHead numeric label={rs("rg.col_qty", "Quantity")} sub={rs("lsx.col_packing", "Packing")} />
                <RgHead numeric label={rs("rg.col_gross", "Gross weight")} sub={rs("rg.sub_net", "Net weight (kg)")} />
                <RgHead numeric label={rs("rp.col_sales", "Sales")} sub={rs("rp.sub_final", "Final")} />
                <RgHead numeric label={rs("rp.col_advance_received", "Advance received")} sub={rs("rp.sub_final", "Final")} />
                <RgHead numeric label={rs("rg.col_remaining", "Remaining")} sub={rs("rp.sub_final", "Final")} />
                <RgHead label={rs("rg.col_loading", "Loading country")} sub={rs("rg.sub_port_date", "Port · date")} />
                <RgHead label={rs("rg.col_received", "Received country")} sub={rs("rg.sub_port_date", "Port · date")} />
                <RgHead label={rs("rp.col_remaining_date", "Remaining date")} sub={rs("rp.sub_due_in", "Due date")} />
                <RgHead label={rs("rg.col_status", "Status")} />
                <RgHead label={rs("rg.col_actions", "Actions")} />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, index) => renderRemainingRow(row, index))}
              {!pageRows.length && (
                <tr><td colSpan={15} className="py-16 text-center text-xs text-slate-400">{loading ? t("loading_records", currentLanguage) : t("no_payment_records_found", currentLanguage)}</td></tr>
              )}
            </tbody>
          </table>
          ) : (
          <table data-no-cards className={cn("w-full min-w-[1180px] border-collapse text-xs [&_th]:!whitespace-normal [&_td]:!whitespace-normal [&_td]:!px-1.5 [&_th]:!px-1.5", isRtl ? "text-right" : "text-left")}>
            <thead>
              <tr className="border-b border-amber-300 bg-[#ffd257] dark:border-amber-800 dark:bg-amber-950/40 text-[11px] font-black text-slate-900 dark:text-slate-100">
                {[
                  { label: "BILL # / DATE", tip: "Sales Order / Bill Number and Date" },
                  { label: "TYPE", tip: "Order Type" },
                  { label: "BRANCH / COUNTRY", tip: "Branch and Country" },
                  { label: "CUSTOMER / SALES ACCOUNT", tip: "Customer and Sales Account" },
                  { label: "GOODS / BRAND / SIZE", tip: "Goods Description" },
                  { label: tGlobal(currentLanguage, "pjy.col_loading", "Loading"), tip: "Loading and Receiving Date" },
                  { label: tGlobal(currentLanguage, "pjy.col_receiving", "Receiving"), tip: "Loading and Receiving Date" },
                  { label: "QTY / UNIT", tip: "Quantity and Unit" },
                  { label: "GROSS / NET WT (KG)", tip: "Gross and Net Weight (Kgs)" },
                  { label: "CURRENCY / FX RATE", tip: "Currency and Exchange Rate" },
                  { label: "TOTAL SALES (PC / FC)", tip: "Total Sales Amount" },
                  { label: "ADV %", tip: "Advance Percentage" },
                  { label: verifiedReportView ? translateHeader(currentLanguage,"Paid") : "ADVANCE AMOUNT (PC / FC)", tip: verifiedReportView ? translateHeader(currentLanguage,"Paid Amount") : "Sales Advance Amount" },
                  { label: "REMAINING AMOUNT (PC / FC)", tip: "Remaining Sales Amount" },
                  { label: "DUE DATE", tip: "Payment Due Date & Status" },
                  { label: "ACTION", tip: "Available Actions" }
                ].map((col, i) => (
                  <Th
                    key={col.label}
                    title={translateHeader(currentLanguage, col.tip)}
                    className={cn(
                      "px-2 py-2 border-r border-amber-300/80 dark:border-slate-800/80 last:border-0 cursor-default",
                      i === 4 ? "w-[180px] max-w-[180px]" : "",
                      i === 7 || i === 8 || i === 10 || i === 12 || i === 13 ? "text-right" :
                      i === 1 || i === 9 || i === 11 || i === 15 ? "text-center" : "text-left"
                    )}
                  >
                    <span className="inline-flex items-center gap-1">
                      {translateHeader(currentLanguage, col.label)}
                      <span className="text-slate-400 text-[11px]">↕</span>
                    </span>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, index) => renderRow(row, index))}

              {!pageRows.length && !loading && (
                <tr>
                  <td
                    colSpan={16}
                    className="py-16 text-center text-slate-400 dark:text-slate-500 text-xs"
                  >
                    <div className="flex flex-col items-center justify-center gap-2">
                      <FileSpreadsheet className="h-10 w-10 opacity-30" />
                      <span>{t("no_payment_records_found", currentLanguage)}</span>
                      <span className="text-[11px] text-slate-400">{t("try_adjusting_filters", currentLanguage)}</span>
                    </div>
                  </td>
                </tr>
              )}

              {loading && !pageRows.length && (
                <tr>
                  <td colSpan={28} className="py-16 text-center text-slate-400 text-xs font-bold animate-pulse">
                    {t("loading_records", currentLanguage)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          )}
        </div>

        {/* Footer / Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-6">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("showing", currentLanguage)} <strong className="font-semibold text-slate-700 dark:text-slate-300">{pageRows.length ? pageIndex * pageSize + 1 : 0} {t("range_to", currentLanguage)} {Math.min(filtered.length, (pageIndex + 1) * pageSize)}</strong> {t("of_records", currentLanguage)} <strong className="font-semibold text-slate-700 dark:text-slate-300">{filtered.length}</strong> {t("records_word", currentLanguage)}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t("rows_per_page", currentLanguage)}</span>
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPageIndex(0);
                }}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((idx) => Math.max(0, idx - 1))}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-650 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400",
                pageIndex === 0 && "text-slate-400 opacity-50 cursor-not-allowed"
              )}
              aria-label={t("previous_page", currentLanguage)}
            >
              <ChevronRight className="h-3.5 w-3.5" style={{ transform: isRtl ? "none" : "rotate(180deg)" }} />
            </button>
            {Array.from({ length: Math.ceil(filtered.length / pageSize) }).slice(0, 5).map((_, idx) => (
              <button
                key={idx}
                onClick={() => setPageIndex(idx)}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold transition",
                  pageIndex === idx
                    ? "border-blue-500 bg-blue-50 text-blue-600 dark:border-blue-500 dark:bg-blue-950/20 dark:text-blue-400"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
                )}
              >
                {idx + 1}
              </button>
            ))}
            <button
              disabled={(pageIndex + 1) * pageSize >= filtered.length}
              onClick={() => setPageIndex((idx) => idx + 1)}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-655 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400",
                (pageIndex + 1) * pageSize >= filtered.length && "text-slate-400 opacity-50 cursor-not-allowed"
              )}
              aria-label={t("next_page", currentLanguage)}
            >
              <ChevronRight className="h-3.5 w-3.5" style={{ transform: isRtl ? "rotate(180deg)" : "none" }} />
            </button>
          </div>
        </div>
      </div>


      {/* Existing payment tools for legacy records without reviewed posting data. */}
      {selected && !useReviewedReceiptForm && mayOpenPayment(selected) && (
        <SimpleModal
          title={receiptQueueLabel ? `${translateHeader(currentLanguage, receiptQueueLabel)} - ${selected.sales_order_no}` : `Payment Entry - SO ${selected.sales_order_no}`}
          onClose={() => setSelectedId("")}
          className="h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[1760px] rounded-2xl shadow-2xl"
        >
          <div className="space-y-4 text-[12px]">
            {/* Info bar: Sales No / User / Date / Type / Country / Branch / Status */}
            <div className="-mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Sales No.")}</div>
                <div className="text-xs font-black text-slate-900 dark:text-slate-100">{selected.sales_order_no}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "User")}</div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">{selected.audit?.userName || "ERP USER"}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Date")}</div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">{date(selected.created_at)}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Type")}</div>
                <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-black uppercase text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 whitespace-nowrap">
                  {receiptQueueLabel ? translateHeader(currentLanguage, receiptQueueLabel) : activeMode === "advance" ? "Advance" : activeMode === "credit" ? "Credit" : activeMode === "remaining" ? "Remaining" : "History"}
                </span>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Country")}</div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">{rowCountryName(selected) || "-"}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Branch")}</div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">{rowBranchName(selected) || "-"}</div>
              </div>
              <div className="ms-auto">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Status")}</div>
                <span className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-black uppercase",
                  (selected.ledger_posting_status || "").toLowerCase() === "posted" || (selected.ledger_posting_status || "").toLowerCase() === "transferred"
                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                    : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                )}>
                  {selected.ledger_posting_status === "posted" || selected.ledger_posting_status === "transferred" ? "Transferred" : (selected.ledger_posting_status || "Pending")}
                </span>
              </div>
            </div>
            <div className="text-xs text-slate-500 font-semibold">
              {receiptQueueLabel ? translateHeader(currentLanguage, receiptQueueLabel) : activeMode === "advance" ? "Sales Advance Payment Entry" : activeMode === "credit" ? "Sales Credit Payment Entry" : activeMode === "remaining" ? "Sales Remaining Payment Entry" : "Sales Payment Entry"}
            </div>
            {/* Already Transferred / Overpaid Warning Banner */}
            {(() => {
              const form = selected.form_data?.form || {};
              const totalPrice = (selected as any).form_data?.goodsEntries?.length
                ? (selected as any).form_data.goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0)
                : Number(form.totalAmount || 0);
              const advancePercent = Number(form.advancePercent || 0);
              const requiredAdvanceBC = (totalPrice * advancePercent) / 100;
              const paidAdvanceBC = Number(selected.paid_amount || 0);
              const remainingAdvanceBC = Math.max(0, requiredAdvanceBC - paidAdvanceBC);
              const remainingDue = Number(selected.remaining_amount || 0);
              const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
              const fromLoading = searchParams.get("fromLoading") === "true";
              if (!receiptQueue && activeMode === "advance" && advancePercent > 0 && remainingAdvanceBC <= 0.01) {
                return (
                  <div className="bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold p-3.5 rounded-xl flex items-center gap-2 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400 animate-in fade-in duration-300">
                    <XCircle className="h-5 w-5 shrink-0" /> Already Transferred: The advance payment for PO {selected.sales_order_no} has already been fully paid.
                  </div>
                );
              }
              if (activeMode === "remaining" && remainingDue <= 0.01 && !fromLoading) {
                return (
                  <div className="bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold p-3.5 rounded-xl flex items-center gap-2 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400 animate-in fade-in duration-300">
                    <XCircle className="h-5 w-5 shrink-0" /> Already Transferred: The remaining due for PO {selected.sales_order_no} has already been fully paid.
                  </div>
                );
              }
              return null;
            })()}

            {/* Professional Sales Order Details Header */}
            {(() => {
              const form = selected.form_data?.form || {};
              const goods = selected.form_data?.goodsEntries || [];
              const poCurrencyHeader = String(form.currencyType || form.currency || selected.currency_code || "USD").toUpperCase();
              const exRateHeader = Number(selected.exchange_rate || form.exchangeRate || 1);
              const purchaseTotalHeader = Number(selected.order_total || form.totalAmount || goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0));
              const advanceHeader = Number(selected.paid_amount || form.advanceAmount || ((purchaseTotalHeader * Number(form.advancePercent || 0)) / 100));
              const remainingHeader = Math.max(0, Number(selected.remaining_amount ?? (purchaseTotalHeader - advanceHeader)));
              // compact payment summary: built from the SAVED payment rows (the order's own totals only when no row is loaded yet)
              const summaryRows = (Array.isArray(selectedOrderPayments) ? selectedOrderPayments : [])
                .filter((p: any) => p.kind !== "booking")
                .map((p: any) => {
                  const a = paymentAmountsOf(p, exRateHeader, baseCurrency);
                  return { id: String(p.id), kind: String(p.kind || ""), amountPurchase: a.purchase, amountLocal: a.local, date: String(p.entry_date || p.created_at || "") };
                });
              const summaryPaid = summaryRows.length > 0 ? summaryRows.reduce((sum: number, r: any) => sum + r.amountPurchase, 0) : Number(selected.paid_amount || 0);
              const summaryGoodsLocal = goods.reduce((sum: number, g: any) => sum + Number(g.finalAmount || g.localAmount || 0), 0);
              const summaryPercent = orderPaymentPercent(form);
              const summaryModel = buildPaymentEntryModel({
                mode: "advance",
                contractTotal: purchaseTotalHeader,
                contractTotalLocal: summaryGoodsLocal > 0 ? summaryGoodsLocal : purchaseTotalHeader * exRateHeader,
                rate: exRateHeader,
                percent: summaryPercent,
                endorsementOrder: false,
                goods: [],
                payments: summaryRows,
                totalPaid: summaryPaid,
                balance: Math.max(0, purchaseTotalHeader - summaryPaid)
              });
              const summaryStrip = (
                <PaymentSummaryStrip variant="sales" lang={currentLanguage} currency={poCurrencyHeader} localCurrency={baseCurrency} figures={paymentSummaryFigures(summaryModel, summaryPercent, exRateHeader)} loading={loadingPayments} />
              );
              const supplierHeader = form.salesAccountName || form.supplierName || form.salesCompanyName || "-";
              const companyHeader = form.purchaseCompanyName || form.salesCompanyName || form.companyName || "-";
              const branchHeader = rowBranchName(selected) || form.branchName || "-";
              const statusHeader = selected.payment_status || selected.status || "Pending";
              const goodsHeader = goods.map((g: any) => g.goodsName || g.productName || g.name).filter(Boolean).join(", ") || form.goodsName || "-";
              const grossWeightHeader = goods.reduce((sum: number, g: any) => sum + Number(g.grossWeight || g.gross_weight || 0), 0);
              const netWeightHeader = goods.reduce((sum: number, g: any) => sum + Number(g.netWeight || g.net_weight || 0), 0);

              const detailCells = [
                ["PO Number", selected.sales_order_no || "-"],
                ["Contract", selected.sales_contract_no || form.contractNo || "-"],
                ["Supplier", supplierHeader],
                ["Company", companyHeader],
                ["Branch", branchHeader],
                ["Currency", `${poCurrencyHeader} / ${baseCurrency}`],
                ["Exchange Rate", `1 ${poCurrencyHeader} = ${Number(exRateHeader || 1).toFixed(4)} ${baseCurrency}`],
                ["Status", statusHeader]
              ];


              if (!isOrderDetailsExpanded) {
                return (
                  <div className="space-y-3">
                  {summaryStrip}
                  <section className="rounded-xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20 shadow-sm transition-all">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-4">
                        <div>
                          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{translateHeader(currentLanguage, "Order Summary")}</div>
                          <div className="text-base font-black text-slate-900 dark:text-slate-50">{selected.sales_order_no}</div>
                        </div>
                        <div className="h-6 w-px bg-emerald-200 dark:bg-emerald-900 hidden sm:block" />
                        <div className="text-xs">
                          <span className="text-[11px] text-slate-400 uppercase font-bold block">{translateHeader(currentLanguage, "Supplier")}</span>
                          <span className="font-extrabold text-slate-800 dark:text-slate-200">{supplierHeader}</span>
                        </div>
                        <div className="h-6 w-px bg-emerald-200 dark:bg-emerald-900 hidden md:block" />
                        <div className="text-xs">
                          <span className="text-[11px] text-slate-400 uppercase font-bold block">{translateHeader(currentLanguage, "Invoice Total")}</span>
                          <span className="font-mono font-black text-slate-900 dark:text-slate-100">{money(purchaseTotalHeader, poCurrencyHeader)}</span>
                        </div>
                        <div className="h-6 w-px bg-emerald-200 dark:bg-emerald-900 hidden md:block" />
                        <div className="text-xs">
                          <span className="text-[11px] text-slate-400 uppercase font-bold block">{translateHeader(currentLanguage, "Remaining Balance")}</span>
                          <span className="font-mono font-black text-rose-600 dark:text-rose-400">{money(remainingHeader, poCurrencyHeader)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-black uppercase text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300">{poCurrencyHeader} / <CurrencyName code={baseCurrency} /></span>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-black uppercase text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{statusHeader}</span>
                        <button
                          type="button"
                          onClick={() => setIsOrderDetailsExpanded(true)}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white px-3 py-1.5 text-xs font-black uppercase tracking-wider shadow-sm transition-all"
                        >
                          <Plus className="h-4 w-4 stroke-[3]" />
                          <span>{translateHeader(currentLanguage, "Expand Details")}</span>
                        </button>
                      </div>
                    </div>
                  </section>
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                {summaryStrip}
                <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950 transition-all">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
                    <div>
                      <div className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-300">{translateHeader(currentLanguage, "Sales Order Details")}</div>
                      <div className="mt-1 text-lg font-black text-slate-900 dark:text-slate-50">{selected.sales_order_no}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-wider">
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300">{poCurrencyHeader} / <CurrencyName code={baseCurrency} /></span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{statusHeader}</span>
                      <button
                        type="button"
                        onClick={() => setIsOrderDetailsExpanded(false)}
                        className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white px-3 py-1.5 text-xs font-black uppercase tracking-wider shadow-sm transition-all ml-2"
                      >
                        <Minus className="h-4 w-4 stroke-[3]" />
                        <span>{translateHeader(currentLanguage, "Collapse Details")}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-slate-100 p-4 text-xs dark:border-slate-800 lg:grid-cols-4">
                    {detailCells.map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, String(label))}</span>
                        <span className="block truncate font-extrabold text-slate-850 dark:text-slate-200" title={String(value)}>{value}</span>
                      </div>
                    ))}
                    <div className="lg:col-span-2">
                      <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Goods")}</span>
                      <span className="block truncate font-extrabold text-slate-850 dark:text-slate-200" title={goodsHeader}>{goodsHeader}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Weights")}</span>
                      <span className="block font-mono font-extrabold text-slate-850 dark:text-slate-200">G: {grossWeightHeader.toLocaleString()} KG / N: {netWeightHeader.toLocaleString()} KG</span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{translateHeader(currentLanguage, "Payment Status")}</span>
                      <span className="block font-extrabold text-slate-850 dark:text-slate-200">Total Paid {money(summaryPaid, poCurrencyHeader)}</span>
                    </div>
                  </div>
                </section>
                </div>
              );
            })()}
            {/* Purchase & Container Loading Context Details Card */}
            {(() => {
              const form = selected.form_data?.form || {};
              const goods = selected.form_data?.goodsEntries || [];
              const goodsName = goods.map((g: any) => g.goodsName || g.name).filter(Boolean).join(", ") || form.goodsName || "-";

              const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
              const isUrlLoading = searchParams.get("fromLoading") === "true";
              const fromLoading = isUrlLoading || Boolean(selectedLoadingRecord);

              const cLoadedQty = selectedLoadingRecord
                ? String(selectedLoadingRecord.report_payload?.loadedQuantity || selectedLoadingRecord.loadedQuantity || 0)
                : (searchParams.get("loadedQty") || "0");
              const cGrossWeight = selectedLoadingRecord
                ? String(selectedLoadingRecord.report_payload?.grossWeight || 0)
                : (searchParams.get("grossWeight") || "0");
              const cNetWeight = selectedLoadingRecord
                ? String(selectedLoadingRecord.report_payload?.netWeight || 0)
                : (searchParams.get("netWeight") || "0");
              const cPriceRate = selectedLoadingRecord
                ? String(selectedLoadingRecord.report_payload?.priceRateC1 || 0)
                : (searchParams.get("priceRate") || "0");

              return (
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 dark:bg-slate-900/50 dark:border-slate-800 shadow-sm space-y-4">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">
                      {translateHeader(currentLanguage, "Sales Order & Loading Specifications")}
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                      <div>
                        <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Seller (Supplier)")}</span>
                        <span className="font-extrabold text-slate-855 dark:text-slate-200">
                          {form.salesAccountName || form.supplierName || "-"}
                        </span>
                        <span className="block text-[11px] font-mono text-slate-500 font-bold mt-0.5">
                          {form.salesAccountNumber || "-"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Purchaser (Purchase A/C)")}</span>
                        <span className="font-extrabold text-slate-855 dark:text-slate-200">
                          {form.purchaseAccountName || "-"}
                        </span>
                        <span className="block text-[11px] font-mono text-slate-500 font-bold mt-0.5">
                          {form.purchaseAccountNumber || "-"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Goods & Brand")}</span>
                        <span className="font-extrabold text-slate-855 dark:text-slate-200 block truncate max-w-[200px]" title={goodsName}>
                          {goodsName}
                        </span>
                        <span className="block text-[11px] font-semibold text-slate-500 mt-0.5">
                          Brand: {goods.map((g: any) => g.brand || "").filter(Boolean).join(", ") || "-"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Quantity & Loading Status")}</span>
                        <span className="font-extrabold text-slate-855 dark:text-slate-200 block">
                          PO: {form.quantity || 0} {form.quantityUnit || "BAGS"}
                        </span>
                        <span className="block text-[11px] font-semibold text-slate-500 mt-0.5">
                          Loaded: <span className="font-bold text-blue-600 dark:text-blue-400">{selected.form_data?.workflow?.loadedQuantity || 0}</span> / {translateHeader(currentLanguage, "Balance:")} <span className="font-bold text-rose-600">{selected.form_data?.workflow?.remainingQuantity || 0}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {fromLoading && (
                    <div className="border-t border-dashed border-slate-200 dark:border-slate-850 pt-3">
                      <div className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-2 flex justify-between items-center">
                        <span>{translateHeader(currentLanguage, "Transferred Container Specifications")}</span>
                        {/* Change Container option if direct select flow */}
                        {!isUrlLoading && selectedLoadingRecord && (
                          <button
                            type="button"
                            onClick={() => setSelectedLoadingRecord(null)}
                            className="text-[11px] font-bold text-rose-500 hover:text-rose-700 hover:underline transition uppercase tracking-wider"
                          >
                            {translateHeader(currentLanguage, "Change Container")}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs bg-blue-50/20 border border-blue-100/50 p-3 rounded-lg dark:bg-blue-950/10 dark:border-blue-900/20">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Container Load Qty")}</span>
                          <span className="font-black text-slate-900 dark:text-slate-100">{cLoadedQty || "0"} {form.quantityUnit || "BAGS"}</span>
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Gross Weight")}</span>
                          <span className="font-extrabold text-slate-855 dark:text-slate-200">{Number(cGrossWeight || 0).toLocaleString()} KGs</span>
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Net Weight")}</span>
                          <span className="font-extrabold text-slate-855 dark:text-slate-200">{Number(cNetWeight || 0).toLocaleString()} KGs</span>
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">{translateHeader(currentLanguage, "Purchase Price Rate")}</span>
                          <span className="font-mono font-bold text-slate-855 dark:text-slate-200">{Number(cPriceRate || 0).toFixed(4)} USD</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Comprehensive Payment Summary Dashboard */}
            {(() => {
              const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
              const isUrlLoading = searchParams.get("fromLoading") === "true";
              const fromLoading = isUrlLoading || Boolean(selectedLoadingRecord);

              const cLoadedQty = selectedLoadingRecord
                ? Number(selectedLoadingRecord.report_payload?.loadedQuantity || selectedLoadingRecord.loadedQuantity || 0)
                : Number(searchParams.get("loadedQty") || 0);
              const cGrossWeight = selectedLoadingRecord
                ? Number(selectedLoadingRecord.report_payload?.grossWeight || 0)
                : Number(searchParams.get("grossWeight") || 0);
              const cNetWeight = selectedLoadingRecord
                ? Number(selectedLoadingRecord.report_payload?.netWeight || 0)
                : Number(searchParams.get("netWeight") || 0);
              const cPriceRate = selectedLoadingRecord
                ? Number(selectedLoadingRecord.report_payload?.priceRateC1 || 0)
                : Number(searchParams.get("priceRate") || 0);
              const cLoadingRecordId = selectedLoadingRecord
                ? selectedLoadingRecord.id
                : (searchParams.get("loadingRecordId") || "");

              const form = (selected as any).form_data?.form || {};
              const goods = (selected as any).form_data?.goodsEntries || [];
              const totalPrice = goods.length
                ? goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0)
                : Number(form.totalAmount || 0);
              const poOrderTotal = Number(selected.order_total || totalPrice || 0);
              const totalPOQuantity = Number(
                selected.form_data?.totals?.totalQuantity ||
                goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || 0), 0) ||
                form.quantity ||
                1
              );
              const advancePercent = Number(form.advancePercent || 0);

              // Resolve price type: is it weight-based?
              const firstGood = goods[0] || {};
              const isPerKg = firstGood.priceType === "P/KGs" || String(firstGood.priceType || "").toLowerCase().includes("kg");

              // Purchase Amount for this loading only
              const loadingPurchaseAmount = fromLoading
                ? (isPerKg ? cNetWeight * cPriceRate : cLoadedQty * cPriceRate)
                : poOrderTotal;

              // Total Purchase Amount metric: loadingPurchaseAmount
              // Required Advance allocated to this loading
              const loadingRequiredAdvance = (loadingPurchaseAmount * advancePercent) / 100;

              // Advance already paid for this loading: pro-rated share of actual advance paid on the PO
              const poAdvancePaid = Number(selected.paid_amount || 0);
              const loadingAdvancePaid = fromLoading
                ? (totalPOQuantity > 0 ? (cLoadedQty / totalPOQuantity) * poAdvancePaid : poAdvancePaid)
                : poAdvancePaid;

              // Remaining Advance for this loading
              const loadingRemainingAdvance = Math.max(0, loadingRequiredAdvance - loadingAdvancePaid);

              // Final Purchase Amount
              const finalPurchaseAmount = loadingPurchaseAmount;

              // Total Remaining Amount (which is Final Purchase Amount - Advance deducted/allocated)
              const totalRemainingAmount = Math.max(0, finalPurchaseAmount - loadingAdvancePaid);

              // Total Remaining Paid (specifically for this loading)
              const remainingPaymentsForThisLoading = selectedOrderPayments.filter((p: any) => {
                const payKind = p.kind || "";
                if (payKind !== "remaining") return false;
                if (!fromLoading) return true; // if not from loading, sum all remaining payments
                const payRecordId = p.typeDetails?.loadingRecordId || p.typeDetails?.loading_record_id || "";
                return payRecordId === cLoadingRecordId;
              });
              const totalRemainingPaid = remainingPaymentsForThisLoading.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

              // Outstanding Balance (Final Currency Balance remaining)
              const outstandingBalance = Math.max(0, finalPurchaseAmount - loadingAdvancePaid - totalRemainingPaid);

              const totalPaidSoFar = loadingAdvancePaid + totalRemainingPaid;
              const paidPercent = finalPurchaseAmount > 0 ? Math.min(100, (totalPaidSoFar / finalPurchaseAmount) * 100) : 0;
              const advancePaidPercent = loadingRequiredAdvance > 0 ? Math.min(100, (loadingAdvancePaid / loadingRequiredAdvance) * 100) : 0;

              const poCurrency = (selected as any).form_data?.form?.currencyType || (selected as any).form_data?.form?.currency || selected.currency_code || "USD";
              const exRate = selected.exchange_rate || 1;
              const isAdvComplete = loadingRemainingAdvance <= 0.01;
              const isFullyPaid = outstandingBalance <= 0.01;

              return (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-sm overflow-hidden">
                  {/* Header Bar */}
                  <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 font-extrabold text-xs shadow-sm">{receiptQueue ? "SO" : "PO"}</span>
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-widest opacity-80">
                          {fromLoading ? "Active Container Loading Selection" : "Active Bill Selection"}
                        </div>
                        <div className="font-extrabold text-base flex items-center gap-2">
                          {selected.sales_order_no}
                          {selected.sales_contract_no && (
                            <span className="text-[11px] font-bold bg-white/20 px-1.5 py-0.5 rounded font-mono tracking-wide whitespace-nowrap">
                              Contract: {selected.sales_contract_no}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      {isFullyPaid ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-500 text-white px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider">
                          <CheckCircle className="h-3 w-3" /> {translateHeader(currentLanguage, "Fully Paid")}
                        </span>
                      ) : receiptQueue ? (
                        <span className="inline-flex items-center gap-1 bg-white/20 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider">
                          {translateHeader(currentLanguage, "Outstanding Balance")}
                        </span>
                      ) : isAdvComplete ? (
                        <span className="inline-flex items-center gap-1 bg-amber-400 text-amber-900 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider">
                          <CheckCircle className="h-3 w-3" /> {translateHeader(currentLanguage, "Advance Done")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-white/20 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider animate-pulse">
                          {translateHeader(currentLanguage, "Advance Pending")}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Overall Progress Bar */}
                  <div className="px-5 pt-3 pb-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                      <span>{fromLoading ? "Loading Payment Progress" : "Payment Progress"}</span>
                      <span className="font-mono">{paidPercent.toFixed(1)}% paid</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: `${paidPercent}%`,
                          background: isFullyPaid ? "#10b981" : "linear-gradient(90deg, #3b82f6, #6366f1)"
                        }}
                      />
                    </div>
                    {loadingRequiredAdvance > 0 && (
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mt-1">
                        <span>Advance Progress: {advancePaidPercent.toFixed(1)}%</span>
                        <span className="font-mono">{money(loadingAdvancePaid, poCurrency)} / {money(loadingRequiredAdvance, poCurrency)}</span>
                      </div>
                    )}
                  </div>

                  {/* TOP 4 SUMMARY CARDS GRID (matches Purchase Payment Entry modal) */}
                  <div className="px-5 pt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {/* Card 1: 1. PAYMENT SUMMARY */}
                    <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-950 flex flex-col justify-between">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-black text-white">1</span>
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">{translateHeader(currentLanguage, "PAYMENT SUMMARY")}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 mt-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-100 dark:border-blue-900/40">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="space-y-1 text-xs w-full">
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Payment No.")}</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-black text-slate-900 dark:text-slate-100">{selected.sales_order_no}</span>
                              <span className="rounded-full bg-emerald-100 text-emerald-700 px-1.5 py-0.2 text-[11px] font-black uppercase dark:bg-emerald-950 dark:text-emerald-300">{translateHeader(currentLanguage, "ACTIVE")}</span>
                            </div>
                          </div>
                          <div className="pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Entry Date")}</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{date(selected.created_at)}</span>
                          </div>
                          <div className="pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Total Amount")}</span>
                            <span className="font-mono font-black text-rose-600 dark:text-rose-400">{money(loadingPurchaseAmount, poCurrency)}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card 2: 2. SALES / INVOICE SUMMARY */}
                    <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-950 flex flex-col justify-between">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-black text-white">2</span>
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">{translateHeader(currentLanguage, "SALES / INVOICE SUMMARY")}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 mt-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40">
                          <ShoppingCart className="h-5 w-5" />
                        </div>
                        <div className="space-y-1 text-xs w-full">
                          <div className="grid grid-cols-2 gap-1">
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "SO / Bill No.")}</span>
                              <span className="font-mono font-black text-slate-900 dark:text-slate-100 text-[11px] break-words block">{selected.sales_order_no}</span>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Customer")}</span>
                              <span className="font-extrabold text-slate-800 dark:text-slate-200 text-[11px] break-words block" title={form.customerAccountName || form.customerName || form.salesAccountName || "-"}>{form.customerAccountName || form.customerName || form.salesAccountName || "-"}</span>
                            </div>
                          </div>
                          <div className="pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Endorsement % / Amount")}</span>
                            <span className="font-black text-slate-900 dark:text-slate-100">{advancePercent.toFixed(2)}% ({money(loadingRequiredAdvance, poCurrency)})</span>
                          </div>
                          {advancePercent > 0 && form.advancePaymentDate && (
                            <div className="pt-0.5">
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Advance Payment Due Date")}</span>
                              <span className="font-bold text-amber-600 dark:text-amber-400">{String(form.advancePaymentDate)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Card 3: 3. ACCOUNTING SUMMARY (Highlighted Active Blue Border) */}
                    <div className="rounded-xl border-2 border-blue-500 bg-white p-2.5 shadow-md ring-2 ring-blue-500/20 dark:bg-slate-950 flex flex-col justify-between">
                      <div className="flex items-center justify-between pb-2 border-b border-blue-100 dark:border-blue-900/40">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-purple-600 text-[11px] font-black text-white">3</span>
                          <span className="text-[11px] font-black uppercase tracking-wider text-purple-900 dark:text-purple-300">{translateHeader(currentLanguage, "ACCOUNTING SUMMARY")}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 mt-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400 border border-purple-100 dark:border-purple-900/40">
                          <Scale className="h-5 w-5" />
                        </div>
                        <div className="space-y-1 text-xs w-full">
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">Total Final Amount (<CurrencyName code={baseCurrency} />)</span>
                            <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs">{money(loadingPurchaseAmount * exRate, baseCurrency)}</span>
                          </div>
                          <div className="pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 block">Remaining Balance (<CurrencyName code={baseCurrency} />)</span>
                            <span className="font-mono font-black text-slate-900 dark:text-slate-100">{money(outstandingBalance * exRate, baseCurrency)}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 pt-0.5 text-[11px]">
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Exchange Rate")}</span>
                              <span className="font-mono font-extrabold">{Number(exRate || 1).toFixed(4)}</span>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Payment Currency")}</span>
                              <span className="font-mono font-extrabold"><CurrencyName code={baseCurrency} /></span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card 4: 4. REPORT / BRANCH DETAILS */}
                    <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-950 flex flex-col justify-between">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-600 text-[11px] font-black text-white">4</span>
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">{translateHeader(currentLanguage, "REPORT / BRANCH DETAILS")}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 mt-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-100 dark:border-amber-900/40">
                          <Building className="h-5 w-5" />
                        </div>
                        <div className="space-y-1 text-xs w-full">
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Branch")}</span>
                            <span className="font-extrabold text-slate-900 dark:text-slate-100 text-[11px] break-words block">{rowBranchName(selected) || form.branchName || "-"}</span>
                          </div>
                          <div className="pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Country")}</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{rowCountryName(selected) || "-"}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 pt-0.5 text-[11px]">
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Prepared By")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">{selected.audit?.userName || "ERP USER"}</span>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold text-slate-400 block">{translateHeader(currentLanguage, "Created")}</span>
                              <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{date(selected.created_at)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Exchange Rate & Recorded Payments Pill Footer */}
                  <div className="flex items-center justify-between px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20">
                    <div className="text-[11px] font-semibold text-slate-500">
                      {translateHeader(currentLanguage, "Exchange Rate")}: <span className="font-mono font-black text-slate-700 dark:text-slate-300">1 <CurrencyName code={poCurrency} /> = {Number(exRate).toFixed(2)} <CurrencyName code={baseCurrency} /></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-900 whitespace-nowrap">
                        {remainingPaymentsForThisLoading.length} Payment{remainingPaymentsForThisLoading.length !== 1 ? 's' : ''} Recorded
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {activeMode === "remaining" && !selectedLoadingRecord ? (
              <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-6 dark:bg-amber-955/5 dark:border-amber-900/30 text-center space-y-4 max-w-3xl mx-auto my-6 animate-in fade-in slide-in-from-bottom-3 duration-300">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-600">
                  <Truck className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-black text-amber-800 dark:text-amber-400">{t("select_loaded_container", currentLanguage)}</h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {t("select_container_instruction", currentLanguage)}
                  </p>
                </div>
                {loadingLoadingRecords ? (
                  <div className="text-xs text-amber-700 italic flex items-center justify-center gap-1.5 py-8">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" />
                    {t("loading_container_records", currentLanguage)}
                  </div>
                ) : loadingRecords.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-h-[350px] overflow-y-auto p-1">
                    {loadingRecords.map((lr) => {
                      const poRow = selected || {};
                      const finance = calcLoadingFinance(lr, poRow, poRow.form_data?.form || {});
                      
                      const loadedQty = lr.report_payload?.loadedQuantity || lr.loadedQuantity || 0;
                      const poAdvanceAmt = Number(poRow.paid_amount || poRow.form_data?.form?.advanceAmount || 0);
                      const goods = poRow.form_data?.goodsEntries || [];
                      const totalPOQuantity = Number(
                        poRow.form_data?.totals?.totalQuantity ||
                        goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || 0), 0) ||
                        poRow.form_data?.form?.quantity ||
                        1
                      );
                      const loadedAdvanceUSD = totalPOQuantity > 0 ? (loadedQty / totalPOQuantity) * poAdvanceAmt : poAdvanceAmt;
                      const loadedRemainingUSD = Math.max(0, finance.amountUSD - loadedAdvanceUSD);
                      
                      return (
                        <button
                          key={lr.id}
                          type="button"
                          onClick={() => handleSelectLoadingRecord(lr)}
                          className="flex flex-col text-left p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-500 hover:shadow-md hover:scale-[1.01] active:scale-[0.99] transition text-xs space-y-2 dark:bg-slate-900 dark:border-slate-800 shadow-sm"
                        >
                          <div className="flex justify-between items-center w-full">
                            <span className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                              Container #{lr.loading_record_no || lr.report_payload?.containerNumber || "-"}
                            </span>
                            <span className="text-[11px] font-black uppercase text-blue-600 bg-blue-50 dark:bg-blue-950/30 dark:text-blue-400 px-2 py-0.5 rounded-full whitespace-nowrap">
                              {loadedQty.toLocaleString()} Bags
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 w-full">
                            <div>{translateHeader(currentLanguage, "Net Wt:")} <span className="font-semibold text-slate-700 dark:text-slate-300">{finance.netWeight.toLocaleString()} KGs</span></div>
                            <div>{translateHeader(currentLanguage, "Gross Wt:")} <span className="font-semibold text-slate-700 dark:text-slate-300">{finance.grossWeight.toLocaleString()} KGs</span></div>
                            <div className="col-span-2 border-t border-slate-100 dark:border-slate-800/85 pt-1.5 mt-1 flex justify-between items-center w-full">
                              <span>{t("remaining_bal_short", currentLanguage)}</span>
                              <span className="font-black text-xs text-emerald-600">{money(loadedRemainingUSD, lr.currency || "USD")}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic py-8 bg-slate-50 dark:bg-slate-900/10 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    {translateHeader(currentLanguage, "No loaded containers found for this sales order.")}
                    <div className="text-[11px] text-slate-400 mt-1 font-normal">{translateHeader(currentLanguage, "Please make sure the containers are added and loaded in the Loading module first.")}</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-12 space-y-4">
                {/* Payment Entry History */}
                {(() => {
                  const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
                  const isUrlLoading = searchParams.get("fromLoading") === "true";
                  const fromLoading = isUrlLoading || Boolean(selectedLoadingRecord);

                  const cLoadedQty = selectedLoadingRecord
                    ? Number(selectedLoadingRecord.report_payload?.loadedQuantity || selectedLoadingRecord.loadedQuantity || 0)
                    : Number(searchParams.get("loadedQty") || 0);
                  const cGrossWeight = selectedLoadingRecord
                    ? Number(selectedLoadingRecord.report_payload?.grossWeight || 0)
                    : Number(searchParams.get("grossWeight") || 0);
                  const cNetWeight = selectedLoadingRecord
                    ? Number(selectedLoadingRecord.report_payload?.netWeight || 0)
                    : Number(searchParams.get("netWeight") || 0);
                  const cPriceRate = selectedLoadingRecord
                    ? Number(selectedLoadingRecord.report_payload?.priceRateC1 || 0)
                    : Number(searchParams.get("priceRate") || 0);
                  const cLoadingRecordId = selectedLoadingRecord
                    ? selectedLoadingRecord.id
                    : (searchParams.get("loadingRecordId") || "");

                  const form = (selected as any).form_data?.form || {};
                  const goods = (selected as any).form_data?.goodsEntries || [];
                  const totalPurchaseBC = Number(selected.order_total || 0) ||
                    (goods.length ? goods.reduce((s: number, g: any) => s + Number(g.totalAmount || 0), 0) : Number(form.totalAmount || 0));
                  const totalPOQuantity = Number(
                    selected.form_data?.totals?.totalQuantity ||
                    goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || 0), 0) ||
                    form.quantity ||
                    1
                  );
                  const advancePercent = Number(form.advancePercent || 0);
                  const poCurrency = (selected as any).form_data?.form?.currencyType || (selected as any).form_data?.form?.currency || selected.currency_code || "USD";
                  const exRate = selected.exchange_rate || 1;

                  // Resolve pricing mode
                  const firstGood = goods[0] || {};
                  const isPerKg = firstGood.priceType === "P/KGs" || String(firstGood.priceType || "").toLowerCase().includes("kg");

                  // Determine active totals based on loading record vs PO total
                  const loadingPurchaseAmount = fromLoading
                    ? (isPerKg ? cNetWeight * cPriceRate : cLoadedQty * cPriceRate)
                    : totalPurchaseBC;

                  const loadingRequiredAdvance = (loadingPurchaseAmount * advancePercent) / 100;
                  const statementPurchaseForeign = fromLoading ? loadingPurchaseAmount : totalPurchaseBC;
                  const statementPurchaseLocal = statementPurchaseForeign * Number(exRate || 1);

                  // Build history array
                  let displayPayments: any[] = [];
                  
                  if (fromLoading && cLoadingRecordId) {
                    // 1. Synthetic pro-rated advance deduction row
                    const poAdvancePaid = Number(selected.paid_amount || 0);
                    const loadingAdvancePaid = totalPOQuantity > 0 ? (cLoadedQty / totalPOQuantity) * poAdvancePaid : poAdvancePaid;
                    
                    const poAdvancePayment = selectedOrderPayments.find((p: any) => p.kind === "advance");
                    const advanceSynthetic = {
                      id: "synthetic-advance-payment",
                      kind: "advance",
                      entry_date: poAdvancePayment?.entry_date || selected.created_at,
                      created_at: poAdvancePayment?.created_at || selected.created_at,
                      amount: loadingAdvancePaid,
                      currency_code: poCurrency,
                      exchange_rate: exRate,
                      payment_method: poAdvancePayment?.payment_method || "Advance deducted",
                      created_by_name: poAdvancePayment?.created_by_name || "System Allocation",
                      typeDetails: poAdvancePayment?.typeDetails || { method: "Advance deducted" },
                      narration: `Advance deduction allocated for ${cLoadedQty.toLocaleString()} units`,
                      reference_no: poAdvancePayment?.reference_no || "-"
                    };
                    
                    const loadingRemainingPayments = selectedOrderPayments.filter((p: any) => {
                      const payKind = p.kind || "";
                      if (payKind !== "remaining") return false;
                      const payRecordId = p.typeDetails?.loadingRecordId || p.typeDetails?.loading_record_id || "";
                      return payRecordId === cLoadingRecordId;
                    });
                    
                    displayPayments = [advanceSynthetic, ...loadingRemainingPayments];
                  } else {
                    // Exclude "booking" entries — the initial sales posting, not a payment
                    // against the balance. Matches the same fix on the purchase-side screen.
                    displayPayments = selectedOrderPayments.filter((p: any) => p.kind !== "booking");
                  }

                  if (displayPayments.length === 0) return null;

                  // Compute chronological running balances
                  const chronological = displayPayments.sort((a: any, b: any) =>
                    new Date(a.entry_date || a.created_at).getTime() - new Date(b.entry_date || b.created_at).getTime()
                  );
                  let runningTotalUSD = 0;
                  let runningTotalAED = 0;
                  const historyWithBalance = chronological.map((p: any, idx: number) => {
                    const isPayLocal = p.currency_code?.toUpperCase() === baseCurrency.toUpperCase();
                    
                    // Amount in USD (Transaction Currency)
                    const amtUSD = isPayLocal
                      ? Number(p.amount || 0) / Number(p.exchange_rate || exRate || 1)
                      : Number(p.amount || 0);

                    // Amount in AED (Final Currency)
                    const amtAED = isPayLocal
                      ? Number(p.amount || 0)
                      : Number(p.amount || 0) * Number(p.exchange_rate || exRate || 1);

                    runningTotalUSD += amtUSD;
                    runningTotalAED += amtAED;

                    const showRemainUSD = Math.max(0, statementPurchaseForeign - runningTotalUSD);

                    const showRemainAED = Math.max(0, statementPurchaseLocal - runningTotalAED);

                    const remainingIndex = p.kind === "remaining"
                      ? chronological.slice(0, idx + 1).filter((x: any) => x.kind === "remaining").length
                      : 0;

                    const paymentTypeLabel = p.kind === "advance"
                      ? "Advance Payment"
                      : p.kind === "remaining"
                        ? `Remaining Payment - ${remainingIndex}`
                        : p.kind || "Payment";

                    return {
                      ...p,
                      paymentNo: idx + 1,
                      paymentTypeLabel,
                      amtUSD,
                      amtAED,
                      runningTotalUSD,
                      runningTotalAED,
                      showRemainUSD,
                      showRemainAED
                    };
                  });


                  const latestHistory = historyWithBalance[historyWithBalance.length - 1];
                  const totalReceivedPurchaseCurrency = Number(latestHistory?.runningTotalUSD || 0);
                  const totalReceivedLocalCurrency = Number(latestHistory?.runningTotalAED || 0);
                  const remainingPurchaseCurrency = Number(latestHistory?.showRemainUSD ?? statementPurchaseForeign);
                  const remainingLocalCurrency = Number(latestHistory?.showRemainAED ?? statementPurchaseLocal);
                  const goodsQuantity = goods.reduce((sum: number, item: any) => sum + Number(item.qtyNo || item.quantity || item.qty || 0), 0);
                  const goodsGrossWeight = goods.reduce((sum: number, item: any) => sum + Number(item.grossWeight || item.gross_weight || 0), 0);
                  const goodsNetWeight = goods.reduce((sum: number, item: any) => sum + Number(item.netWeight || item.net_weight || 0), 0);
                  const goodsNames = goods.map((item: any) => item.goodsName || item.productName || item.name).filter(Boolean).join(", ") || firstGood.goodsName || firstGood.productName || "-";
                  const selectedPaymentSource = selectedSourceLedger;
                  const purchaseAccountPanel = {
                    title: t("purchase_account_dr", currentLanguage),
                    code: selectedForm.purchaseAccountNo || form.purchaseAccountNo || "-",
                    manual: selectedForm.purchaseManualRef || selectedForm.purchaseManualReference || form.purchaseManualRef || form.purchaseManualReference || "-",
                    name: selectedForm.purchaseAccountName || form.purchaseAccountName || "Purchase Account",
                    company: selectedForm.purchaseCompanyName || form.purchaseCompanyName || form.purchaseAccountCompany || "-",
                    branch: selectedForm.purchaseAccountBranch || form.purchaseAccountBranch || rowBranchName(selected) || "-",
                    currency: selectedForm.purchaseAccountCurrency || form.purchaseAccountCurrency || poCurrency
                  };
                  const salesAccountPanel = {
                    title: t("sales_supplier_account_cr", currentLanguage),
                    code: selectedForm.salesAccountNo || form.salesAccountNo || "-",
                    manual: selectedForm.salesManualRef || selectedForm.salesManualReference || form.salesManualRef || form.salesManualReference || "-",
                    name: selectedForm.salesAccountName || form.salesAccountName || "Sales Account",
                    company: selectedForm.salesCompanyName || form.salesCompanyName || form.salesAccountCompany || "-",
                    branch: selectedForm.salesAccountBranch || form.salesAccountBranch || rowBranchName(selected) || "-",
                    currency: selectedForm.salesAccountCurrency || form.salesAccountCurrency || poCurrency
                  };

                  return (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-sm overflow-hidden">
                      {/* Header */}
                      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
                        <div className="flex items-center gap-2">
                          <Landmark className="h-4 w-4 text-blue-500" />
                          <h3 className="text-[11px] font-black tracking-wider uppercase text-slate-800 dark:text-slate-200">
                            {fromLoading ? "2. Payment Entry History (Container Wise)" : "2. Payment Entry History (All Transactions)"}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-900 whitespace-nowrap">
                            {historyWithBalance.length} Entry/Entries
                          </span>
                          {historyWithBalance[historyWithBalance.length - 1]?.showRemainUSD <= 0.01 && (
                            <span className="text-[11px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full uppercase tracking-wide whitespace-nowrap">{translateHeader(currentLanguage, "Fully Paid")}</span>
                          )}
                        </div>
                      </div>

                      {/* Account, goods and currency audit summary */}
                      <div className="space-y-3 border-b border-slate-100 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-900/20">
                        <div className="grid gap-3 lg:grid-cols-4">
                          {[purchaseAccountPanel, salesAccountPanel].map((panel) => (
                            <div key={panel.title} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{panel.title}</span>
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-black text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 whitespace-nowrap"><CurrencyName code={panel.currency} /></span>
                              </div>
                              <div className="space-y-1 text-[11px]">
                                <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Account")}</span><span className="text-right font-black text-slate-800 dark:text-slate-100">{panel.name}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Code")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-200">{panel.code}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Manual")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-200">{panel.manual}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Company")}</span><span className="text-right font-semibold text-slate-700 dark:text-slate-200">{panel.company}</span></div>
                                <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Branch")}</span><span className="text-right font-semibold text-slate-700 dark:text-slate-200">{panel.branch}</span></div>
                              </div>
                            </div>
                          ))}

                          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                            <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500">{translateHeader(currentLanguage, "Goods & Loading")}</div>
                            <div className="space-y-1 text-[11px]">
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Goods")}</span><span className="text-right font-black text-slate-800 dark:text-slate-100">{goodsNames}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Brand")}</span><span className="font-semibold text-slate-700 dark:text-slate-200">{firstGood.brand || "-"}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Quantity")}</span><span className="font-mono font-bold">{(fromLoading ? cLoadedQty : goodsQuantity).toLocaleString()}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Gross WT")}</span><span className="font-mono font-bold">{(fromLoading ? cGrossWeight : goodsGrossWeight).toLocaleString()} KG</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Net WT")}</span><span className="font-mono font-bold">{(fromLoading ? cNetWeight : goodsNetWeight).toLocaleString()} KG</span></div>
                            </div>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                            <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500">{translateHeader(currentLanguage, "Payment Source / CR")}</div>
                            <div className="space-y-1 text-[11px]">
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Account")}</span><span className="text-right font-black text-slate-800 dark:text-slate-100">{selectedPaymentSource ? ledgerName(selectedPaymentSource) : "-"}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Code")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-200">{selectedPaymentSource ? ledgerCode(selectedPaymentSource) : "-"}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Currency")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-200">{selectedPaymentSource ? ledgerCurrency(selectedPaymentSource) : baseCurrency}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Balance")}</span><span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{sourceBalanceText}</span></div>
                              <div className="flex justify-between gap-2"><span className="text-slate-400">{translateHeader(currentLanguage, "Posting")}</span><span className="font-semibold text-slate-700 dark:text-slate-200">{translateHeader(currentLanguage, "DR Party / CR Source")}</span></div>
                            </div>
                          </div>
                        </div>

                        {fromLoading && (
                        <div className="grid gap-2 md:grid-cols-4 xl:grid-cols-7">
                          {[
                            ["Purchase Total", money(statementPurchaseForeign, poCurrency), poCurrency, "text-slate-900 dark:text-slate-100"],
                            ["Required Advance", money(loadingRequiredAdvance, poCurrency), poCurrency, "text-orange-700 dark:text-orange-300"],
                            ["Received / Paid", money(totalReceivedPurchaseCurrency, poCurrency), poCurrency, "text-emerald-700 dark:text-emerald-300"],
                            ["Balance", money(remainingPurchaseCurrency, poCurrency), poCurrency, "text-rose-700 dark:text-rose-300"],
                            ["Final Local Total", money(statementPurchaseLocal, baseCurrency), baseCurrency, "text-slate-900 dark:text-slate-100"],
                            ["Local Paid", money(totalReceivedLocalCurrency, baseCurrency), baseCurrency, "text-emerald-700 dark:text-emerald-300"],
                            ["Local Balance", money(remainingLocalCurrency, baseCurrency), baseCurrency, "text-rose-700 dark:text-rose-300"]
                          ].map(([label, value, cur, tone]) => (
                            <div key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">{label}</span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-black text-slate-500 dark:bg-slate-900 whitespace-nowrap">{cur}</span>
                              </div>
                              <div className={"mt-1 font-mono text-[11px] font-black " + tone}>{value}</div>
                            </div>
                          ))}
                        </div>
                        )}
                      </div>

                      {/* Running Ledger Table */}
                      <div className="max-h-[420px] overflow-auto">
                        <table className="w-full min-w-[1320px] text-left text-xs border-collapse">
                          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-[11px] uppercase font-black tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <Th className="px-3 py-2 text-center w-10">#</Th>
                              <Th className="px-3 py-2">{translateHeader(currentLanguage, "General Serial / Date")}</Th>
                              <Th className="px-3 py-2">{translateHeader(currentLanguage, "Reference / User")}</Th>
                              <Th className="px-3 py-2">{translateHeader(currentLanguage, "Debit & Credit Ledger Accounts")}</Th>
                              <Th className="px-3 py-2 text-right">Advance Required (<CurrencyName code={poCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">Received (<CurrencyName code={poCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">Balance (<CurrencyName code={poCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">{translateHeader(currentLanguage, "Exchange Rate")}</Th>
                              <Th className="px-3 py-2 text-right">Advance Required (<CurrencyName code={baseCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">Received (<CurrencyName code={baseCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">Balance (<CurrencyName code={baseCurrency} />)</Th>
                              <Th className="px-3 py-2 text-right">{translateHeader(currentLanguage, "Total Received")}</Th>
                              <Th className="px-3 py-2 text-center w-12">{translateHeader(currentLanguage, "Actions")}</Th>
                            </tr>
                          </thead>
                          <tbody>
                            {historyWithBalance.map((payment: any) => {
                              const drLedger = ledgers.find((l) => ledgerId(l) === payment.debit_ledger_id);
                              const crLedger = ledgers.find((l) => ledgerId(l) === payment.credit_ledger_id);
                              const re = payment.roznamcha_entries || {};
                              const method = payment.typeDetails?.method || payment.payment_method || payment.typeDetails?.bankName || payment.bank_name || "-";
                              const userName = payment.created_by_name || payment.audit?.userName || payment.typeDetails?.receiverSenderName || re.created_by_name || "Admin";
                              const journalSerial = re.super_admin_serial_number || payment.super_admin_serial_number || "Pending";
                              const countrySerial = re.country_transaction_serial_number || payment.country_transaction_serial_number || "-";
                              const branchSerial = re.branch_transaction_serial_number || payment.branch_transaction_serial_number || "-";
                              const debitSerialBase = String(re.debit_serial_number || payment.debit_serial_number || journalSerial || "Pending");
                              const creditSerialBase = String(re.credit_serial_number || payment.credit_serial_number || journalSerial || "Pending");
                              const debitSerial = debitSerialBase.endsWith("-DR") ? debitSerialBase : debitSerialBase + "-DR";
                              const creditSerial = creditSerialBase.endsWith("-CR") ? creditSerialBase : creditSerialBase + "-CR";
                              const drLabel = drLedger ? ledgerName(drLedger) : "-";
                              const crLabel = crLedger ? ledgerName(crLedger) : "-";
                              const isCompleted = payment.showRemainUSD <= 0.01;

                              return (
                                <tr
                                  key={payment.id}
                                  className={"border-b border-slate-100 dark:border-slate-800/60 text-xs transition " + (isCompleted ? "bg-emerald-50/20 dark:bg-emerald-950/5" : "hover:bg-slate-50/50 dark:hover:bg-slate-900/30")}
                                >
                                  <td className="px-3 py-2 text-center font-bold text-slate-700 dark:text-slate-300">{payment.paymentNo}</td>
                                  <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-400 font-semibold">
                                    <div className="font-mono text-[11px] font-black text-slate-800 dark:text-slate-200">{journalSerial}</div>
                                    <div className="text-[11px]">Country: {countrySerial}</div>
                                    <div className="text-[11px]">Branch: {branchSerial}</div>
                                    <div className="text-[11px] mt-1">{date(payment.entry_date || payment.created_at)}</div>
                                  </td>
                                  <td className="px-3 py-2 font-bold text-slate-700 dark:text-slate-300">
                                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">Ref: {payment.reference_no || payment.roznamcha_number || payment.voucher_no || "-"}</div>
                                    <div className="flex items-center gap-1 mt-1"><User className="h-3 w-3 text-slate-400" />{userName}</div>
                                    <div className="text-[11px] mt-1">{payment.paymentTypeLabel}</div>
                                    <div className="text-[11px] font-normal text-slate-400">Via {method}</div>
                                  </td>
                                  <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 min-w-[210px]">
                                    <div className="rounded-lg border border-blue-100 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/20 px-2 py-1">
                                      <div className="inline-flex items-center rounded-full bg-blue-600 px-2 py-0.5 font-mono text-[11px] font-black text-white shadow-sm whitespace-nowrap">DR Serial: {debitSerial}</div>
                                      <div className="font-bold text-blue-700 dark:text-blue-400">DR: {drLabel}</div>
                                    </div>
                                    <div className="mt-1 rounded-lg border border-rose-100 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/20 px-2 py-1">
                                      <div className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-black text-white shadow-sm whitespace-nowrap">CR Serial: {creditSerial}</div>
                                      <div className="font-bold text-rose-700 dark:text-rose-400">CR: {crLabel}</div>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-800 dark:text-slate-200">{money(statementPurchaseForeign, poCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-emerald-700 dark:text-emerald-400">{money(payment.amtUSD, poCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-rose-600 dark:text-rose-400">{money(payment.showRemainUSD, poCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-700 dark:text-slate-300">{Number(payment.exchange_rate || exRate || 1).toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-800 dark:text-slate-200">{money(statementPurchaseLocal, baseCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-emerald-700 dark:text-emerald-400">{money(payment.amtAED, baseCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-rose-600 dark:text-rose-400">{money(payment.showRemainAED, baseCurrency)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-extrabold text-blue-600 dark:text-blue-400">
                                    <div>{money(payment.runningTotalUSD, poCurrency)}</div>
                                    <div className="text-[11px] text-blue-500">{money(payment.runningTotalAED, baseCurrency)}</div>
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <NestedRowActions payment={payment} row={selected} />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-100 dark:bg-slate-900 border-t-2 border-slate-300 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-300">
                              <td colSpan={5} className="px-3 py-2 uppercase tracking-wide text-center">{translateHeader(currentLanguage, "Totals")}</td>
                              <td className="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400 font-black">{money(historyWithBalance.reduce((sum: number, p: any) => sum + p.amtUSD, 0), poCurrency)}</td>
                              <td className="px-3 py-2 text-right font-mono text-rose-600 dark:text-rose-400 font-black">{money(historyWithBalance[historyWithBalance.length - 1]?.showRemainUSD || 0, poCurrency)}</td>
                              <td />
                              <td />
                              <td className="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400 font-black">{money(historyWithBalance.reduce((sum: number, p: any) => sum + p.amtAED, 0), baseCurrency)}</td>
                              <td className="px-3 py-2 text-right font-mono text-rose-600 dark:text-rose-400 font-black">{money(historyWithBalance[historyWithBalance.length - 1]?.showRemainAED || 0, baseCurrency)}</td>
                              <td className="px-3 py-2 text-right font-mono text-blue-700 dark:text-blue-400 font-black">{money(historyWithBalance[historyWithBalance.length - 1]?.runningTotalUSD || 0, poCurrency)}</td>
                              <td />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      <div className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/20 lg:grid-cols-2">
                        <div className="rounded-xl border border-blue-200 bg-white shadow-sm dark:border-blue-900/60 dark:bg-slate-950">
                          <div className="flex items-center justify-between border-b border-blue-100 px-3 py-2 dark:border-blue-900/60">
                            <div>
                              <div className="text-[11px] font-black uppercase tracking-[0.14em] text-blue-700 dark:text-blue-300">{translateHeader(currentLanguage, "Debit Entries")}</div>
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{translateHeader(currentLanguage, "Purchase side ledger postings")}</div>
                            </div>
                            <span className="rounded-full bg-blue-600 px-2 py-1 text-[11px] font-black text-white">{translateHeader(currentLanguage, "DR")}</span>
                          </div>
                          <div className="max-h-[220px] overflow-auto">
                            <table className="w-full min-w-[620px] text-[11px]">
                              <thead className="sticky top-0 bg-blue-50 text-left uppercase tracking-[0.08em] text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                                <tr>
                                  <Th className="px-3 py-2">{translateHeader(currentLanguage, "Serial / Date")}</Th>
                                  <Th className="px-3 py-2">{translateHeader(currentLanguage, "Debit Account")}</Th>
                                  <Th className="px-3 py-2 text-right">Amount (<CurrencyName code={poCurrency} />)</Th>
                                  <Th className="px-3 py-2 text-right">Amount (<CurrencyName code={baseCurrency} />)</Th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {historyWithBalance.map((payment: any) => {
                                  const drLedger = ledgers.find((l) => ledgerId(l) === payment.debit_ledger_id);
                                  const entry = payment.roznamcha_entries || {};
                                  const rawSerial = String(entry.debit_serial_number || payment.debit_serial_number || entry.super_admin_serial_number || payment.super_admin_serial_number || "Pending");
                                  const serial = rawSerial.endsWith("-DR") ? rawSerial : `${rawSerial}-DR`;
                                  return (
                                    <tr key={`debit-entry-${payment.id}`} className="hover:bg-blue-50/60 dark:hover:bg-blue-950/20">
                                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                                        <div className="font-black text-blue-700 dark:text-blue-300">{serial}</div>
                                        <div className="text-[11px]">{date(payment.payment_date || payment.created_at)}</div>
                                      </td>
                                      <td className="px-3 py-2">
                                        <div className="font-black text-slate-800 dark:text-slate-100">{ledgerName(drLedger)}</div>
                                        <div className="font-mono text-[11px] text-slate-500">{ledgerCode(drLedger) || payment.debit_ledger_id || "-"}</div>
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono font-black text-blue-700 dark:text-blue-300">{money(payment.amtUSD, poCurrency)}</td>
                                      <td className="px-3 py-2 text-right font-mono font-black text-blue-700 dark:text-blue-300">{money(payment.amtAED, baseCurrency)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                        <div className="rounded-xl border border-rose-200 bg-white shadow-sm dark:border-rose-900/60 dark:bg-slate-950">
                          <div className="flex items-center justify-between border-b border-rose-100 px-3 py-2 dark:border-rose-900/60">
                            <div>
                              <div className="text-[11px] font-black uppercase tracking-[0.14em] text-rose-700 dark:text-rose-300">{translateHeader(currentLanguage, "Credit Entries")}</div>
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{translateHeader(currentLanguage, "Payment source ledger postings")}</div>
                            </div>
                            <span className="rounded-full bg-rose-600 px-2 py-1 text-[11px] font-black text-white">{translateHeader(currentLanguage, "CR")}</span>
                          </div>
                          <div className="max-h-[220px] overflow-auto">
                            <table className="w-full min-w-[620px] text-[11px]">
                              <thead className="sticky top-0 bg-rose-50 text-left uppercase tracking-[0.08em] text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                                <tr>
                                  <Th className="px-3 py-2">{translateHeader(currentLanguage, "Serial / Date")}</Th>
                                  <Th className="px-3 py-2">{translateHeader(currentLanguage, "Credit Account")}</Th>
                                  <Th className="px-3 py-2 text-right">Amount (<CurrencyName code={poCurrency} />)</Th>
                                  <Th className="px-3 py-2 text-right">Amount (<CurrencyName code={baseCurrency} />)</Th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {historyWithBalance.map((payment: any) => {
                                  const crLedger = ledgers.find((l) => ledgerId(l) === payment.credit_ledger_id);
                                  const entry = payment.roznamcha_entries || {};
                                  const rawSerial = String(entry.credit_serial_number || payment.credit_serial_number || entry.super_admin_serial_number || payment.super_admin_serial_number || "Pending");
                                  const serial = rawSerial.endsWith("-CR") ? rawSerial : `${rawSerial}-CR`;
                                  return (
                                    <tr key={`credit-entry-${payment.id}`} className="hover:bg-rose-50/60 dark:hover:bg-rose-950/20">
                                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                                        <div className="font-black text-rose-700 dark:text-rose-300">{serial}</div>
                                        <div className="text-[11px]">{date(payment.payment_date || payment.created_at)}</div>
                                      </td>
                                      <td className="px-3 py-2">
                                        <div className="font-black text-slate-800 dark:text-slate-100">{ledgerName(crLedger)}</div>
                                        <div className="font-mono text-[11px] text-slate-500">{ledgerCode(crLedger) || payment.credit_ledger_id || "-"}</div>
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono font-black text-rose-700 dark:text-rose-300">{money(payment.amtUSD, poCurrency)}</td>
                                      <td className="px-3 py-2 text-right font-mono font-black text-rose-700 dark:text-rose-300">{money(payment.amtAED, baseCurrency)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Payment Entry Form */}
              <div className="xl:col-span-7 space-y-4">
                {/* MANDATORY PAYMENT DUE TRACKING & SETTLEMENT DETAILS PANEL */}
                {selected && (() => {
                  const sTrack = calculatePaymentDueTracking({
                    module: "sales",
                    record: selected,
                    referenceDate: new Date(),
                    preferredKind: ["advance", "credit", "remaining", "final"].includes(activeMode) ? (activeMode as any) : undefined
                  });
                  return (
                    <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/20 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-blue-900 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Receipt className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          <span>{tGlobal(currentLanguage, "paytrack.payment_status", "Payment Due Tracking & Settlement Details")}</span>
                        </span>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {selected.sales_order_no ? `S#${selected.sales_order_no}` : "SO"}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <span className="text-[11px] text-slate-500 font-bold block uppercase">{tGlobal(currentLanguage, "paytrack.supplier_or_customer", "Customer")}</span>
                          <span className="font-bold break-words block">{sTrack.supplierOrCustomerName}</span>
                        </div>
                        <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <span className="text-[11px] text-slate-500 font-bold block uppercase">{tGlobal(currentLanguage, "paytrack.total_payment_amount", "Total Payment Amount")}</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100"><CurrencyName code={sTrack.currency} /> {sTrack.totalPaymentAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <span className="text-[11px] text-slate-500 font-bold block uppercase">{tGlobal(currentLanguage, "paytrack.amount_paid_received", "Amount Received")}</span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300"><CurrencyName code={sTrack.currency} /> {sTrack.amountPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <span className="text-[11px] text-emerald-600 font-bold block uppercase">{tGlobal(currentLanguage, "paytrack.outstanding_balance", "Outstanding Balance")}</span>
                          <span className="font-mono font-black text-emerald-600 dark:text-emerald-400"><CurrencyName code={sTrack.currency} /> {sTrack.outstandingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-blue-500" />
                          <span className="text-slate-500 font-bold">{tGlobal(currentLanguage, "paytrack.agreed_payment_due_date", "Agreed Payment Due Date")}:</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {sTrack.agreedDueDate || tGlobal(currentLanguage, "paytrack.due_date_not_set", "Due Date Not Set")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {sTrack.isDueToday ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 whitespace-nowrap">
                              {tGlobal(currentLanguage, "paytrack.due_today", "Due Today")}
                            </span>
                          ) : sTrack.isOverdue ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 whitespace-nowrap">
                              {sTrack.overdueDays}d {tGlobal(currentLanguage, "paytrack.overdue", "Overdue")}
                            </span>
                          ) : sTrack.isUpcoming ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 whitespace-nowrap">
                              {sTrack.daysRemaining} {tGlobal(currentLanguage, "paytrack.days_remaining", "Days Remaining")}
                            </span>
                          ) : null}

                          <span className={cn(
                            "px-2 py-0.5 rounded text-[11px] font-bold",
                            sTrack.statusBadgeVariant === "emerald" && "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300",
                            sTrack.statusBadgeVariant === "amber" && "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300",
                            sTrack.statusBadgeVariant === "rose" && "bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300",
                            sTrack.statusBadgeVariant === "blue" && "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300",
                            sTrack.statusBadgeVariant === "slate" && "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                          )}>
                            {tGlobal(
                              currentLanguage,
                              sTrack.paymentStatus === "Upcoming" ? "paytrack.status_upcoming" :
                              sTrack.paymentStatus === "Due Today" ? "paytrack.status_due_today" :
                              sTrack.paymentStatus === "Overdue" ? "paytrack.status_overdue" :
                              sTrack.paymentStatus === "Partially Paid" ? "paytrack.status_partially_paid" :
                              sTrack.paymentStatus === "Fully Paid" ? "paytrack.status_fully_paid" : "paytrack.due_date_not_set",
                              sTrack.paymentStatus
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {existingPaymentForm(selected)}
                {postedReceipt?.orderId === selected.id && <Button type="button" size="sm" className="mt-2"
                  onClick={() => printSalesReceiptCopies(postedReceipt, currentLanguage)}>
                  <Printer className="me-1 h-4 w-4" />{tGlobal(currentLanguage, "pay.print_receipt", "Print Receipt")}
                </Button>}
              </div>

              {/* Double-entry Preview, Ledger Posting, and supporting notes */}
              <div className="xl:col-span-5 space-y-4">
                {/* Unified Professional Payment Summary Context Card */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm dark:border-blue-900/60 dark:bg-blue-950/20">
                  <div className="mb-3 flex items-center justify-between border-b border-blue-200/70 pb-2 dark:border-blue-900/60">
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-300">
                      {t("professional_payment_summary", currentLanguage)}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-blue-700 shadow-sm dark:bg-blue-950 dark:text-blue-200 whitespace-nowrap">
                      {selected.payment_status ? t(selected.payment_status, currentLanguage) : t("Pending", currentLanguage)}
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    {/* 1. Original Purchase Amount */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("original_purchase_amount", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-slate-900 dark:text-slate-100">
                        {money(loadingPurchaseAmount, poCurrency)}
                      </div>
                    </div>
                    {/* 2. Purchase Currency */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("purchase_currency", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-slate-900 dark:text-slate-100">
                        <CurrencyName code={poCurrency} />
                      </div>
                    </div>
                    {/* 3. Exchange Rate */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("exchange_rate_label", currentLanguage)}
                      </div>
                      <div className="font-mono text-[11px] font-black text-slate-900 dark:text-slate-100">
                        1 <CurrencyName code={poCurrency} /> = {Number(exchangeRate || 1).toFixed(4)} <CurrencyName code={baseCurrency} />
                      </div>
                    </div>
                    {/* 4. Final Converted Amount */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("final_converted_amount", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-slate-900 dark:text-slate-100">
                        {money(loadingPurchaseAmount * Number(exchangeRate || 1), baseCurrency)}
                      </div>
                    </div>
                    {/* 5. Total Advance Required */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("total_advance_required", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-blue-700 dark:text-blue-300">
                        {money(loadingRequiredAdvance, poCurrency)}
                      </div>
                    </div>
                    {/* 6. Total Paid */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("total_paid", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-emerald-700 dark:text-emerald-300">
                        {money(totalPaidSoFar, poCurrency)}
                      </div>
                    </div>
                    {/* 7. Outstanding Amount */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("outstanding_amount", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-rose-700 dark:text-rose-300">
                        {money(outstandingBalance, poCurrency)}
                      </div>
                    </div>
                    {/* 8. Remaining Balance */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t("remaining_balance_label", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-rose-700 dark:text-rose-300">
                        {money(outstandingBalance * Number(exchangeRate || 1), baseCurrency)}
                      </div>
                    </div>
                    {/* 9. Final Debit Amount */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50 ring-1 ring-inset ring-indigo-400/20">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                        {t("final_debit_amount", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-indigo-700 dark:text-indigo-300">
                        {money(showCalcPanel && calcFinal !== null ? calcFinal : Number(finalPayment || 0), baseCurrency)}
                      </div>
                    </div>
                    {/* 10. Final Credit Amount */}
                    <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-950/50 ring-1 ring-inset ring-purple-400/20">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-purple-600">
                        {t("final_credit_amount", currentLanguage)}
                      </div>
                      <div className="font-mono text-xs font-black text-purple-700 dark:text-purple-300">
                        {money(showCalcPanel && calcFinal !== null ? calcFinal : Number(finalPayment || 0), baseCurrency)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mt-4 block">
                  {t("double_entry_posting_preview", currentLanguage)}
                </div>
                <div className="overflow-x-auto rounded-xl border border-border bg-white dark:bg-slate-950">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/60 border-b border-border text-[11px] uppercase font-black tracking-wider text-muted-foreground">
                        <Th className="px-3 py-2.5 text-left w-16">{translateHeader(currentLanguage, "DR / CR")}</Th>
                        <Th className="px-3 py-2.5 text-left">{t("account_label", currentLanguage)}</Th>
                        <Th className="px-3 py-2.5 text-right">{t("amount_label", currentLanguage)} (<CurrencyName code={poCurrency} />)</Th>
                        <Th className="px-3 py-2.5 text-right">{t("amount_label", currentLanguage)} (<CurrencyName code={baseCurrency} />)</Th>
                        <Th className="px-2 py-2.5 text-center">✓</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const previewUsd = showCalcPanel 
                          ? (currency === baseCurrency ? amount : Number(calcAmount || 0)) 
                          : (amount / Number(exchangeRate || 1));
                        const previewAed = amount;

                        return (
                          <>
                            <tr className="border-b border-border bg-indigo-500/5 ring-1 ring-inset ring-indigo-400/20">
                              <td className="px-3 py-3 font-black text-xs text-indigo-600">{translateHeader(currentLanguage, "DR")}</td>
                              <td className="px-3 py-3">
                                <div className="font-bold text-foreground line-clamp-1">{doubleEntry.debitName}</div>
                                <div className="text-[11px] text-muted-foreground font-mono">
                                  {doubleEntry.debitCode} {doubleEntry.debitBranch && doubleEntry.debitBranch !== "-" && `| ${t("branch", currentLanguage)}: ${doubleEntry.debitBranch}`}
                                </div>
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-indigo-600 whitespace-nowrap">
                                {previewUsd > 0 ? money(previewUsd, poCurrency) : "—"}
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-indigo-600 whitespace-nowrap">
                                {previewAed > 0 ? money(previewAed, baseCurrency) : "—"}
                              </td>
                              <td className="px-2 py-3 text-center">
                                <input
                                  type="radio"
                                  checked
                                  readOnly
                                  className="h-3.5 w-3.5 accent-indigo-600"
                                />
                              </td>
                            </tr>
                            <tr className="bg-violet-500/5 ring-1 ring-inset ring-violet-400/20">
                              <td className="px-3 py-3 font-black text-xs text-violet-600">{translateHeader(currentLanguage, "CR")}</td>
                              <td className="px-3 py-3">
                                <div className="font-bold text-foreground line-clamp-1">{doubleEntry.creditName}</div>
                                <div className="text-[11px] text-muted-foreground font-mono">
                                  {doubleEntry.creditCode} {doubleEntry.creditBranch && doubleEntry.creditBranch !== "-" && `| ${t("branch", currentLanguage)}: ${doubleEntry.creditBranch}`}
                                </div>
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-violet-600 whitespace-nowrap">
                                {previewUsd > 0 ? money(previewUsd, poCurrency) : "—"}
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-violet-600 whitespace-nowrap">
                                {previewAed > 0 ? money(previewAed, baseCurrency) : "—"}
                              </td>
                              <td className="px-2 py-3 text-center">
                                <input
                                  type="radio"
                                  checked
                                  readOnly
                                  className="h-3.5 w-3.5 accent-violet-600"
                                />
                              </td>
                            </tr>
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-[11px] text-muted-foreground dark:border-slate-800 dark:bg-slate-900/30 leading-relaxed space-y-2">
                  <div className="font-bold text-slate-700 dark:text-slate-300">
                    {t("double_entry_posting_guide", currentLanguage)}
                  </div>
                  <p>
                    {t("every_transaction_balances", currentLanguage)}
                  </p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>{t("debit_records_updated", currentLanguage)}</li>
                    <li>{t("credit_records_deduct", currentLanguage)}</li>
                    <li>{t("exchange_conversion_calculates", currentLanguage).replace("{baseCurrency}", baseCurrency)}</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </SimpleModal>
    )}


      {addOptionOpen ? (
        <SimpleModal
          title={addOptionType === "bank" ? "Add New Bank" : "Payment Method Manager"}
          onClose={() => setAddOptionOpen(false)}
          className="max-w-md"
        >
          {addOptionType === "bank" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-black">{translateHeader(currentLanguage, "Bank Name")}</Label>
                <Input
                  className="text-xs font-semibold"
                  value={addOptionValue}
                  onChange={(e) => setAddOptionValue(e.target.value)}
                  placeholder={translateHeader(currentLanguage, "e.g. HBL Karachi Branch")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-black">{translateHeader(currentLanguage, "Bank Address")}</Label>
                <textarea
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-semibold focus-visible:outline-none"
                  value={addOptionAddress}
                  onChange={(e) => setAddOptionAddress(e.target.value)}
                  placeholder={t("bank_branch_address_ph", currentLanguage)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" onClick={() => setAddOptionOpen(false)}>
                  {translateHeader(currentLanguage, "Cancel")}
                </Button>
                <Button type="button" className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs" onClick={commitAddOption}>
                  {translateHeader(currentLanguage, "Save Bank")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 pb-3 border-b">
                <Label className="text-xs font-black">{translateHeader(currentLanguage, "Add New Payment Method")}</Label>
                <div className="flex gap-2">
                  <Input
                    className="text-xs font-semibold"
                    value={addOptionValue}
                    onChange={(e) => setAddOptionValue(e.target.value)}
                    placeholder={translateHeader(currentLanguage, "e.g. EasyPaisa / JazzCash")}
                  />
                  <Button type="button" className="bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs" onClick={commitAddOption}>
                    {translateHeader(currentLanguage, "Add")}
                  </Button>
                </div>
              </div>

              {savedMethods.length > 0 ? (
                <div className="space-y-2">
                      <div className="max-h-[180px] overflow-y-auto space-y-2 pr-1">
                    {savedMethods.map((m) => (
                      <div key={m} className="flex items-center gap-2">
                        <Input
                          defaultValue={m}
                          className="h-8 text-xs font-semibold"
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== m) {
                              renameCustomMethod(m, val);
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-8 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 text-[11px] font-bold"
                          onClick={() => deleteCustomMethod(m)}
                        >
                          {translateHeader(currentLanguage, "Delete")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs font-semibold text-slate-400 italic text-center py-2">
                  {translateHeader(currentLanguage, "No custom payment methods added yet.")}
                </p>
              )}

              <div className="flex justify-end pt-2 border-t">
                <Button type="button" variant="outline" onClick={() => setAddOptionOpen(false)}>
                  {translateHeader(currentLanguage, "Close")}
                </Button>
              </div>
            </div>
          )}
        </SimpleModal>
      ) : null}

      {/* Detailed PO Modal */}
      {viewingRow && (
        <OpenFullBillModal
          isOpen={Boolean(viewingRow)}
          onClose={() => setViewingRow(null)}
          order={viewingRow}
          payments={viewingRowPayments}
          lang={currentLanguage}
          onOpenPaymentEntry={(ord) => {
            if (!mayOpenPayment(ord)) return;
            setViewingRow(null);
            selectOrder(ord.id);
          }}
        />
      )}

    </div>
  );
}

function Metric({ label, value, sublabel, icon, tone }: KpiCard) {
  const colorClasses = {
    blue: {
      text: "text-blue-800 dark:text-blue-400",
      iconBg: "bg-blue-50 dark:bg-blue-950/30",
      iconText: "text-blue-800 dark:text-blue-400"
    },
    green: {
      text: "text-emerald-700 dark:text-emerald-400",
      iconBg: "bg-emerald-50 dark:bg-emerald-950/30",
      iconText: "text-emerald-700 dark:text-emerald-400"
    },
    amber: {
      text: "text-amber-700 dark:text-amber-400",
      iconBg: "bg-amber-50 dark:bg-amber-950/30",
      iconText: "text-amber-700 dark:text-amber-400"
    },
    red: {
      text: "text-red-700 dark:text-red-400",
      iconBg: "bg-red-50 dark:bg-red-950/30",
      iconText: "text-red-700 dark:text-red-400"
    },
    slate: {
      text: "text-slate-700 dark:text-slate-300",
      iconBg: "bg-slate-50 dark:bg-slate-800",
      iconText: "text-slate-600 dark:text-slate-400"
    }
  }[tone];

  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
      <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", colorClasses.iconBg, colorClasses.iconText)}>
        {React.isValidElement(icon) ? React.cloneElement(icon as React.ReactElement<any>, { className: "h-5 w-5" }) : icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider dark:text-slate-400">{label}</p>
        <p className={cn("mt-0.5 text-lg font-extrabold tracking-tight", colorClasses.text)}>{value}</p>
        <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">{sublabel}</p>
      </div>
    </div>
  );
}

function MiniFilter({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{translateHeader(currentLanguage, label)}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-primary">
        <option value="">{translateHeader(currentLanguage, "All")}</option>
        {options.map((option) => <option key={option} value={option.toLowerCase()}>{translateHeader(currentLanguage, option)}</option>)}
      </select>
    </label>
  );
}

function ReportActions({ rows, mode }: { rows: PurchaseOrderRow[]; mode: PaymentMode }) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const scope = useErpScope();
  function handleReportAction(fn: () => void) {
    fn();
    const details = document.activeElement?.closest("details");
    if (details) (details as HTMLDetailsElement).open = false;
  }
  return (
    <details className="relative">
      <summary className="flex h-9 w-10 cursor-pointer list-none items-center justify-center rounded-lg border border-input bg-background text-foreground transition hover:bg-muted [&::-webkit-details-marker]:hidden" aria-label={translateHeader(currentLanguage, "Payment report actions")} title={translateHeader(currentLanguage, "Payment report actions")}>
        <MoreVertical className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-52 rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-xl">
        <MenuAction icon={<Eye />} label={t("plate_view", currentLanguage)} onClick={() => handleReportAction(() => undefined)} />
        <MenuAction icon={<DownloadActionIcon />} label={t("download", currentLanguage)} onClick={() => handleReportAction(() => exportRows(rows, mode, currentLanguage))} />
        <MenuAction icon={<FileSpreadsheet />} label={t("export_excel", currentLanguage)} onClick={() => handleReportAction(() => exportRows(rows, mode, currentLanguage))} />
        <MenuAction icon={<PdfActionIcon />} label={t("export_pdf", currentLanguage)} onClick={() => handleReportAction(() => {
          void printPaymentJournal({ kind: "sales", rows: rows as Record<string, unknown>[], lang: currentLanguage, title: translateHeader(currentLanguage, "Sales Payments Journal"), modeLabel: String(mode).toUpperCase(), countryId: scope.lockedCountryId, countryBranchId: scope.lockedCountryBranchId, cityBranchId: scope.lockedCityBranchId, countryName: scope.countryName, branchName: scope.branchDisplayName, printedBy: scope.userName });
        })} />
        <MenuAction icon={<Printer />} label={t("print_btn", currentLanguage)} onClick={() => handleReportAction(() => {
          void printPaymentJournal({ kind: "sales", rows: rows as Record<string, unknown>[], lang: currentLanguage, title: translateHeader(currentLanguage, "Sales Payments Journal"), modeLabel: String(mode).toUpperCase(), countryId: scope.lockedCountryId, countryBranchId: scope.lockedCountryBranchId, cityBranchId: scope.lockedCityBranchId, countryName: scope.countryName, branchName: scope.branchDisplayName, printedBy: scope.userName });
        })} />
      </div>
    </details>
  );
}

function RowActions({ onSelect, rowId }: { onSelect: () => void; rowId: string }) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = React.useRef<HTMLButtonElement>(null);

  function openMenu(e: React.MouseEvent) {
    e.stopPropagation();
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      setPos({ top: rect.bottom + window.scrollY + 4, left: rect.right + window.scrollX - 192 });
    }
    setOpen((o) => !o);
  }

  function handleItem(fn: () => void) {
    fn();
    setOpen(false);
  }

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick() { setOpen(false); }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={openMenu}
        style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          height: 32, width: 32, borderRadius: 8,
          border: "1px solid #e2e8f0", background: "#fff", cursor: "pointer",
          color: "#64748b", transition: "background 0.15s"
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "#f1f5f9"; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "#fff"; }}
        aria-label={t("row_actions", currentLanguage)}
      >
        <MoreVertical style={{ width: 15, height: 15 }} />
      </button>

      {open && typeof document !== "undefined" && (
        <div
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            zIndex: 9999,
            minWidth: 192,
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            boxShadow: "0 10px 40px rgba(0,0,0,0.14)",
            padding: "4px",
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {[
            { icon: <Eye style={{ width: 14, height: 14 }} />, label: t("row_view_details", currentLanguage), color: "#2563eb", fn: () => handleItem(onSelect) },
            { icon: <WalletCards style={{ width: 14, height: 14 }} />, label: t("payment_history", currentLanguage), color: "#7c3aed", fn: () => handleItem(onSelect) },
            { icon: <Banknote style={{ width: 14, height: 14 }} />, label: t("journal_entry", currentLanguage), color: "#059669", fn: () => handleItem(onSelect) },
            { icon: <Printer style={{ width: 14, height: 14 }} />, label: t("print_btn", currentLanguage), color: "#475569", fn: () => handleItem(onSelect) },
            { icon: <PdfActionIcon />, label: t("export_pdf", currentLanguage), color: "#dc2626", fn: () => handleItem(onSelect) },
          ].map(({ icon, label, color, fn }) => (
            <button
              key={label}
              type="button"
              onClick={fn}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                width: "100%", padding: "9px 12px",
                background: "none", border: "none", borderRadius: 8,
                cursor: "pointer", textAlign: "left",
                fontSize: 12, fontWeight: 600, color: "#1e293b",
                transition: "background 0.12s"
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "#f8fafc"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "none"; }}
            >
              <span style={{ color, flexShrink: 0 }}>{icon}</span>
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function MenuAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-muted">
      <span className="text-primary [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      {label}
    </button>
  );
}

function InfoRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border pb-1.5 last:border-b-0 dark:border-slate-800">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className={cn("text-xs font-semibold text-foreground text-right break-words", highlight && "text-primary font-black")}>{value}</span>
    </div>
  );
}

function getStatusBadge(status: string | null | undefined) {
  const badgeStyle = statusClass(status);
  return (
    <span className={cn("inline-flex rounded border px-2 py-0.5 text-[11px] font-bold uppercase whitespace-nowrap shadow-sm tracking-wider", badgeStyle)}>
      {status || "Pending"}
    </span>
  );
}















