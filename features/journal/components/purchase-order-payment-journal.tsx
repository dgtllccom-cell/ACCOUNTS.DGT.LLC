"use client";

import { keepRows, lastRows } from "@/lib/api/last-rows";
import { DemoCard, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsGrid } from "@/components/design/sl-demo-extras";
import { fetchBranding, brandingName } from "@/lib/branding/client";
import { BillPaymentScreen } from "@/features/journal/components/bill-payment/bill-payment-screen";
import { PaymentEntryDialog, type PaymentEntryValues } from "@/features/journal/components/bill-payment/payment-entry-dialog";
import { billPlaces, loadedGoodsLines, billGoodsLine, categoryOfSaved, withBalances, type BillAccount, type BillPaymentBill, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
import { findPartyLedger, savedPartyLedger } from "@/lib/payments/bill-party-ledger";
import type { PaymentCategory } from "@/lib/payments/entry-details";
import { markFirst } from "@/features/journal/components/marked-bill";
import { BookingLedgerTransferDialog } from "@/features/purchases/components/booking-ledger-transfer-dialog";
import { CurrencyName } from "@/components/i18n/currency-name";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { billDividesByRate, billToLocalFactor, paymentShownAmounts } from "@/lib/purchases/bill-fx";
import { isAdvanceShortfallCleared } from "@/lib/purchases/advance-cleared";
import { TableCellLabeler } from "@/components/layout/table-cell-labeler";
import { purchaseSourceFilter, withPaymentSource, type PaymentSource } from "@/lib/journal/payment-options";
import { localPurchaseBillNo } from "@/lib/purchases/local-purchase-number";
import { SourceFilteredTable } from "./source-filtered-table";
import { isActualInvoicePayment } from "@/lib/journal/purchase-invoice-summary";
import { usePostedPaymentRegister } from "@/lib/journal/use-posted-payment-register";
import { postedBillIndex, postedBillKey, verifiedBillStatus } from "@/lib/journal/posted-payment-summary";
import { purchasePaymentRegisterUrl } from "@/lib/journal/after-purchase-payment";
import { groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import { payableRemainingLoadings, remainingLoadingEntry, splitAcrossMembers, splitLoadingIds, type RemainingDueBill } from "@/lib/journal/remaining-loading-entry";
 
import { pl } from "@/lib/reports/print-label";
import { DownloadActionIcon, PdfActionIcon } from "@/components/ui/download-action-icon";
import { printStore } from "@/lib/store/print-store";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { printPaymentJournal } from "@/lib/reports/payment-journal-print";
import { printPaymentVoucherCopies, type PaymentVoucherCopies } from "@/lib/reports/payment-voucher-copies";
import {
  officeCurrencyForCountryName} from "@/lib/journal/purchase-payment-entry-model";
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  BarChart3,
  Building,
  Building2,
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
  MoreVertical,
  Paperclip,
  Plus,
  Printer,
  SlidersHorizontal,
  RefreshCw,
  Save,
  Scale,
  Search,
  Shield,
  Ship,
  ShoppingCart,
  User,
  Users,
  Wallet,
  WalletCards,
  X,
  XCircle
} from "lucide-react";
import { newUuid } from "@/lib/client/new-uuid";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SimpleModal } from "@/components/ui/simple-modal";
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";
import { GoodsPopoverCell } from "@/components/ui/goods-popover-cell";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { openPurchaseA4ReportWindow, type PurchaseReportData } from "@/lib/reports/open-purchase-a4-report-window";
import { localLoaded, purchaseJourney } from "@/lib/journal/bill-journey";
import { localBillPlaces, localPurchaseDueDate, localPurchaseGoods } from "@/lib/journal/local-payment-row";
import { FinalPaymentReconciliation } from "./final-payment-reconciliation";
import { finalPaymentReconciliation } from "@/lib/journal/final-payment-reconciliation";
import { openScopedGenericReport } from "@/lib/reports/open-scoped-report";
import { Th } from "@/components/ui/translated-th";
import { t, tData, type LanguageCode } from "@/features/i18n/purchase-journal-translations";
import { t as tGlobal } from "@/lib/i18n/ui";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { PaymentModuleHeader, useModulePayments, type ModuleRow } from "./payment-module-approved-header";
import { PapMenu, PapRefresh, PapSearch } from "@/components/purchase-ui/purchase-approved-header";
import { useUsdRates } from "@/lib/purchase-ui/use-usd-rates";
import "@/components/purchase-ui/purchase-table-skin.css";
import { rtlLanguages } from "@/lib/i18n/languages";
import { CurrencyTotalsGrid } from "@/components/payment-report/currency-totals-grid";
import { PaymentJournalV2Header } from "./payment-journal-v2-header";
import { PaymentJournalV2FilterModal } from "./payment-journal-v2-filter-modal";
import { PurchasePaymentJournalRemainingView } from "./purchase-payment-journal-remaining-view";
import { StandardizedDailyPaymentForm } from "@/components/daily-payments/standardized-daily-payment-form";
import { calculatePaymentDueTracking, resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";
import { exactPurchaseAllocation, supportsExactPurchaseAllocation } from "@/lib/purchases/payment-request";
import { isPurchaseBalanceCleared } from "@/lib/purchases/payment-precision";
import { paymentInPurchaseCurrency } from "@/lib/purchases/loaded-payable";
import { localPurchaseSettlement } from "@/lib/purchases/local-purchase-balance";
function isUuid(value: any): boolean {
  if (!value || typeof value !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

type PaymentMode = "advance" | "advance_completed" | "remaining" | "credit" | "charges" | "history" | "final" | "endorsement";

type PurchaseOrderRow = {
  id: string;
  purchase_order_no: string;
  purchase_contract_no: string | null;
  country_id?: string | null;
  country_branch_id?: string | null;
  city_branch_id?: string | null;
  currency_code: string | null;
  payment_currency?: string | null;
  currency?: string | null;
  exchange_rate: number | null;
  order_total: number | null;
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
  countries?: { currency_code?: string | null } | null;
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

function handlePrintReceipt(payment: any, orderRow: any, ledgers: any[], localCurrency: string, autoPrint = true, lang: LanguageCode = "en") {
  const isRtl = rtlLanguages.includes(lang as any);
  const dir = isRtl ? "rtl" : "ltr";
  const rt = (key: string) => t(key, lang);
  const drLedger = ledgers.find((l) => (l.id || l.account_id) === payment.debit_ledger_id);
  const crLedger = ledgers.find((l) => (l.id || l.account_id) === payment.credit_ledger_id);
  const drLabel = drLedger ? (drLedger.account_name || drLedger.name) : "-";
  const crLabel = crLedger ? (crLedger.account_name || crLedger.name) : "-";
  const re = payment.roznamcha_entries || {};
  const form = orderRow?.form_data?.form || {};

  const companyName = form.purchaseCompanyName || form.companyName || form.purchaseAccountName || orderRow?.company_name || "";
  const receiptTitle = rt("receipt_payment_receipt");
  const receiptNo = payment.reference_no || re.super_admin_serial_number || "N/A";
  const printDate = new Date().toLocaleString();
  const paymentDate = new Date(payment.entry_date || payment.created_at).toLocaleDateString();
  const purchaseDate = form.orderDate ? new Date(form.orderDate).toLocaleDateString() : "N/A";
  const poNo = orderRow?.purchase_order_no || "N/A";
  const contractNo = orderRow?.purchase_contract_no || "N/A";
  const vendorName = form.vendorName || "N/A";
  
  const paymentAmt = Number(payment.amount || 0);
  const paymentExRate = Number(payment.exchange_rate || 1);
  const currency = payment.currency_code || localCurrency.toUpperCase();
  
  const prevPaid = Number(payment.previous_balance_paid || 0);
  const totalPaid = prevPaid + paymentAmt;
  
  const goodsTotal = orderRow?.form_data?.goodsEntries?.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0) || Number(form.subTotal || 0);
  const freight = Number(form.freightCharges || 0);
  const discount = Number(form.discount || 0);
  
  const grandTotalFC = Number(orderRow?.order_total || form.totalAmount || 0);
  const poExRate = Number(orderRow?.exchange_rate || 1);
  const outstanding = Math.max(0, grandTotalFC - totalPaid);
  
  const displayNarration = payment.narration || "-";

  const startAlign = isRtl ? "right" : "left";
  const endAlign = isRtl ? "left" : "right";
  const startBorder = isRtl ? "border-right" : "border-left";
  const endFloat = isRtl ? "left" : "right";

  const html = `
    <!DOCTYPE html>
    <html lang="${lang}" dir="${dir}">
    <head>
      <meta charset="UTF-8">
      <title>${receiptTitle} - ${receiptNo}</title>
      <style>
        @page { size: A4; margin: 15mm; }
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; font-size: 11px; color: #1e293b; margin: 0; padding: 0; direction: ${dir}; }
        .container { width: 100%; max-width: 800px; margin: 0 auto; }
        .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 20px; }
        .header-left h1 { margin: 0; font-size: 26px; color: #1e3a8a; letter-spacing: 1px; text-transform: uppercase; font-weight: 900; }
        .header-left p { margin: 4px 0 0; font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 2px; }
        .header-right { text-align: ${endAlign}; }
        .header-right h2 { margin: 0; font-size: 20px; color: #334155; font-weight: 800; }
        .header-right p { margin: 4px 0 0; font-size: 11px; font-weight: bold; color: #1e293b; }
        .section-title { background: #f1f5f9; padding: 6px 10px; font-weight: 800; font-size: 11px; border: 1px solid #cbd5e1; ${startBorder}: 4px solid #1e3a8a; margin: 20px 0 10px; text-transform: uppercase; color: #0f172a; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: ${startAlign}; font-size: 11px; }
        th { background: #f8fafc; font-weight: 700; color: #475569; width: 25%; }
        .text-right { text-align: ${endAlign}; }
        .font-bold { font-weight: bold; }
        .summary-box { display: flex; border: 1px solid #cbd5e1; border-radius: 4px; overflow: hidden; margin-top: 15px; }
        .summary-item { flex: 1; padding: 12px; text-align: center; background: #f8fafc; border-${isRtl ? "left" : "right"}: 1px solid #cbd5e1; }
        .summary-item:last-child { border-${isRtl ? "left" : "right"}: none; }
        .summary-item .lbl { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; }
        .summary-item .val { font-size: 16px; font-weight: 900; margin-top: 5px; color: #0f172a; }
        .summary-item.highlight { background: #eff6ff; }
        .summary-item.highlight .lbl { color: #1d4ed8; }
        .summary-item.highlight .val { color: #1e40af; }
        .footer { margin-top: 50px; display: flex; justify-content: space-between; page-break-inside: avoid; }
        .sig-block { width: 22%; text-align: center; }
        .sig-line { border-top: 1px solid #94a3b8; padding-top: 5px; font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-top: 50px; }
        .stamp-box { width: 90px; height: 90px; border: 2px dashed #cbd5e1; display: flex; align-items: center; justify-content: center; color: #cbd5e1; font-weight: 900; margin: 0 auto; border-radius: 50%; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
        .sys-gen { text-align: center; font-size: 9px; color: #94a3b8; margin-top: 30px; font-style: italic; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
        .qr-placeholder { width: 60px; height: 60px; background: #f1f5f9; border: 1px solid #cbd5e1; float: ${endFloat}; margin-${isRtl ? "right" : "left"}: 15px; display: flex; align-items: center; justify-content: center; font-size: 8px; color: #94a3b8; text-align: center; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="header-left">
            ${companyName ? `<h1>${companyName}</h1>` : ""}
            <p>${rt("receipt_purchase_payment_receipt")}</p>
          </div>
          <div class="header-right">
            <h2>${receiptTitle}</h2>
            <p>${rt("receipt_no")}: ${receiptNo}</p>
            <p style="font-weight: normal; color: #64748b; font-size: 10px;">${rt("receipt_printed")}: ${printDate}</p>
          </div>
        </div>

        <div class="section-title">${rt("receipt_purchase_vendor_details")}</div>
        <table>
          <tr>
            <Th>${rt("receipt_purchase_order_no")}</Th><td><strong>${poNo}</strong></td>
            <Th>${rt("receipt_contract_grn_no")}</Th><td>${contractNo}</td>
          </tr>
          <tr>
            <Th>${rt("receipt_supplier_name")}</Th><td colspan="3"><strong>${vendorName}</strong></td>
          </tr>
          <tr>
            <Th>${rt("receipt_purchase_date")}</Th><td>${purchaseDate}</td>
            <Th>${rt("receipt_currency")}</Th><td><strong>${currency}</strong></td>
          </tr>
        </table>

        <div class="section-title">${rt("receipt_purchase_financial_summary")}</div>
        <table>
          <tr>
            <Th>${rt("receipt_goods_total_amount")}</Th><td class="text-right">${Number(goodsTotal).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
            <Th>${rt("receipt_discount")}</Th><td class="text-right">${Number(discount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <Th>${rt("receipt_freight_charges")}</Th><td class="text-right">${Number(freight).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
            <Th>${rt("receipt_grand_total")} (${currency})</Th><td class="text-right font-bold">${Number(grandTotalFC).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
          </tr>
        </table>

        <div class="section-title">${rt("receipt_accounting_audit_trail")}</div>
        <table>
          <tr>
            <Th>${rt("receipt_debit_ledger")}</Th><td colspan="3">${drLabel}</td>
          </tr>
          <tr>
            <Th>${rt("receipt_credit_ledger")}</Th><td colspan="3">${crLabel}</td>
          </tr>
          <tr>
            <Th>${rt("payment_date")}</Th><td>${paymentDate}</td>
            <Th>${rt("receipt_posted_by")}</Th><td>${re.profiles?.full_name ? re.profiles.full_name.toUpperCase() : "—"}</td>
          </tr>
          <tr>
            <Th>${rt("reference_no")}</Th><td>${payment.reference_no || "-"}</td>
            <Th>${rt("receipt_journal_serial")}</Th><td>${re.super_admin_serial_number || "-"}</td>
          </tr>
          <tr>
            <Th>${rt("receipt_remarks")}</Th><td colspan="3">${displayNarration || "-"}</td>
          </tr>
        </table>

        <div class="section-title">${rt("receipt_payment_summary")}</div>
        <div class="summary-box">
          <div class="summary-item">
            <div class="lbl">${rt("receipt_previously_paid")}</div>
            <div class="val">${Number(prevPaid).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-item highlight">
            <div class="lbl">${rt("receipt_current_payment")}</div>
            <div class="val">${Number(paymentAmt).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-item">
            <div class="lbl">${rt("receipt_total_paid_to_date")}</div>
            <div class="val">${Number(totalPaid).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-item">
            <div class="lbl" style="color: #be123c;">${rt("receipt_running_purchase_balance")}</div>
            <div class="val" style="color: #be123c;">${Number(outstanding).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
          </div>
        </div>

        <div class="footer">
          <div class="sig-block">
            <div class="sig-line">${rt("receipt_prepared_by")}</div>
          </div>
          <div class="sig-block" style="width: auto;">
            <div class="stamp-box">${rt("receipt_company_stamp")}</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">${rt("receipt_authorized_signatory")}</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">${rt("receipt_receiver_signature")}</div>
          </div>
        </div>

        <div class="sys-gen">
          <div class="qr-placeholder">${rt("receipt_verify_qr")}<br/>QR</div>
          ${rt("receipt_system_generated_document")}<br/>
          UUID: ${payment.id || "N/A"} | ${rt("receipt_exchange_rate_applied")}: ${paymentExRate.toFixed(4)}
        </div>
      </div>
      <script>
        window.onload = function() { 
          if (${autoPrint}) { window.print(); window.close(); }
        }
      </script>
    </body>
    </html>
  `;
  printStore.openPrint(html, receiptTitle + " " + receiptNo);
}

type OrdersPayload = {
  orders?: PurchaseOrderRow[];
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
  endorsement: "Endorsement Payment",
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
  return row?.form_data?.form || {};
}

function rowCountryName(row: PurchaseOrderRow) {
  if (!row) return "Unknown Country";
  const form = rowForm(row);
  const rawCountry = String(row.countryName || (row as any).country_name || form.branchCountry || form.countryName || form.loadingCountry || form.destinationCountry || form.originCountry || "Unknown Country").trim();
  const c = rawCountry.toUpperCase();
  if (c.includes("PAKISTAN") || c === "QUETTA" || c === "CHAMAN" || c === "KARACHI" || c === "ISLAMABAD" || c === "PESHAWAR" || c === "MULTAN" || c === "LAHORE") {
    return "Pakistan";
  }
  if (c.includes("UAE") || c.includes("EMIRATES") || c === "DUBAI" || c === "ABU DHABI" || c === "SHARJAH") {
    return "United Arab Emirates";
  }
  return rawCountry || "Unknown Country";
}

function rowBranchName(row: PurchaseOrderRow) {
  if (!row) return "—";
  const form = rowForm(row);
  return String((row as any).branchName || (row as any).branch_name || form.branchName || form.purchaseAccountBranch || form.salesAccountBranch || "—");
}

function rowCurrency(row: PurchaseOrderRow) {
  if (!row) return "USD";
  const form = rowForm(row);
  const explicit = normalizeCurrency(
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
  const country = (rowCountryName(row) || "").toLowerCase();
  return COUNTRY_CURRENCY[country] || "USD";
}

function rowOfficeCurrency(row: PurchaseOrderRow): string {
  if (!row) return "USD";
  return officeCurrencyForCountryName(rowCountryName(row)); // also recognises the translated (UR/AR/FA/PS) country names
}

// Invoice display must keep missing historical currency metadata unknown.
// Existing payment-entry defaults continue to use rowOfficeCurrency above.
function rowInvoiceOfficeCurrency(row: PurchaseOrderRow): string {
  return officeCurrencyForCountryName(rowCountryName(row), "");
}

function getUsdExchangeRate(cur: string, row: any, liveRates: any[] = []) {
  if (cur === "USD") return 1.0;
  const match = liveRates.find((r) => r.currency_code === cur);
  if (match && Number(match.exchange_rate || 0) > 0) return Number(match.exchange_rate);

  // No live rate: fall back only to the transaction's own frozen exchange rate —
  // never a hard-coded placeholder rate.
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
  const isCredit = String(form.paymentType || form.paymentCondition || "").trim().toLowerCase() === "credit";
  if (isCredit) return 0;
  const pct = Number(form.advancePercent || 0);
  return pct > 0 ? (orderTotal(row) * pct) / 100 : Number(row.advance_paid || 0);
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

  // Check if credit bill
  const isCredit = String(form.paymentType || form.paymentCondition || "").trim().toLowerCase() === "credit";

  // Advance Percentage
  const advancePercent = isCredit ? 0 : Number(form.advancePercent || 0);

  // Advance Amount in purchase currency
  let advanceAmountFC = 0;
  if (isCredit) {
    advanceAmountFC = 0;
  } else if (advancePercent > 0) {
    advanceAmountFC = (totalPurchaseFC * advancePercent) / 100;
  } else {
    const rawAdv = Number(row.advance_paid || form.advanceAmount || 0);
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
  const country = rowCountryName(firstRow) || session?.countryName || "—";
  const branchName = rowBranchName(firstRow) || session?.branchName || "—";
  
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

    const advancePaidRaw = parseNumber(row.advance_paid || 0);
    const advancePaidFC = (conversionRate > 1 && advancePaidRaw > invoiceAmountFC * 1.05) ? advancePaidRaw / conversionRate : advancePaidRaw;
    const advancePaidLC = advancePaidFC * conversionRate;

    const explicitRemainingRaw = parseNumber(row.remaining_due || 0);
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
  const loadedQty = Number(payload.loadedQuantity || payload.loadQty || loadingRecord?.loadedQuantity || loadingRecord?.loaded_quantity || 0);
  const netWeight = Number(payload.netWeight || payload.netWt || loadingRecord?.net_weight || 0);
  const grossWeight = Number(payload.grossWeight || payload.grossWt || loadingRecord?.gross_weight || 0);
  const priceRate = Number(payload.priceRateC1 || payload.priceRate || payload.purchaseRate || loadingRecord?.purchase_rate || firstGood.priceRate || firstGood.rate || 0);
  const isPerKg = String(firstGood.priceType || payload.priceType || "").toLowerCase().includes("kg");
  const totalQuantity = Number(
    poRow?.form_data?.totals?.totalQuantity ||
    goods.reduce((acc: number, item: any) => acc + Number(item.qtyNo || item.quantity || item.qty || 0), 0) ||
    form.quantity ||
    0
  );
  const contractPurchase = Number(
    firstGood.totalAmount ||
    form.totalAmount ||
    poRow?.order_total ||
    0
  );
  const explicitPurchase = Number(payload.totalPurchase || payload.purchaseAmount || loadingRecord?.purchase_amount || 0);
  const calculatedPurchase = isPerKg && netWeight > 0 && priceRate > 0
    ? netWeight * priceRate
    : loadedQty > 0 && priceRate > 0
      ? loadedQty * priceRate
      : totalQuantity > 0 && loadedQty > 0 && contractPurchase > 0
        ? (loadedQty / totalQuantity) * contractPurchase
        : 0;
  const totalPurchase = explicitPurchase > 0 ? explicitPurchase : calculatedPurchase;
  const exchangeRate = Number(
    payload.exchangeRate ||
    loadingRecord?.exchange_rate ||
    poRow?.exchange_rate ||
    form.exchangeRate ||
    1
  ) || 1;
  return {
    amountUSD: totalPurchase,
    amountPKR: totalPurchase * exchangeRate,
    currency: payload.currency || loadingRecord?.currency || form.currencyType || form.currency || poRow?.currency_code || "USD",
    exRate: exchangeRate,
    loadedQty,
    totalQuantity,
    netWeight,
    grossWeight
  };
}

function normalizeAdvanceToPurchaseCurrency(rawAdvance: number, purchaseAmount: number, exchangeRate: number) {
  if (!Number.isFinite(rawAdvance) || rawAdvance <= 0) return 0;
  const rate = Number(exchangeRate || 1) || 1;
  const purchase = Number(purchaseAmount || 0);
  return rate > 1 && purchase > 0 && rawAdvance > purchase * 1.05 ? rawAdvance / rate : rawAdvance;
}

function allocateAdvanceForLoadedBill(rawAdvance: number, loadingFinance: ReturnType<typeof calcLoadingFinance> | null, purchaseAmount: number, exchangeRate: number) {
  const normalized = normalizeAdvanceToPurchaseCurrency(rawAdvance, purchaseAmount, exchangeRate);
  if (!loadingFinance) return normalized;
  const ratio = loadingFinance.totalQuantity > 0 && loadingFinance.loadedQty > 0
    ? loadingFinance.loadedQty / loadingFinance.totalQuantity
    : 1;
  return Math.min(loadingFinance.amountUSD, normalized * ratio);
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
    const paidAdvanceLC = Number(row.advance_paid || 0) * conversionRate;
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
        row.purchase_order_no,
        row.purchase_contract_no ?? "-",
        date(row.created_at),
        row.currency_code ?? "-",
        money(row.order_total),
        money(row.advance_paid),
        money(row.remaining_due),
        money(row.credit_amount),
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

function ledgerAccountIds(row: any): unknown[] {
  return [row?.account_id, row?.accountId, row?.enterprise_account_id, row?.enterpriseAccountId];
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


function getInitialPurchaseOrderNo(): string {
  if (typeof window === "undefined" || !window.location) return "";
  try {
    return new URLSearchParams(window.location.search).get("purchaseOrderNo") ?? "";
  } catch {
    return "";
  }
}


function NestedRowActions({ payment, row, ledgers, localCurrency, onPrintPaymentVoucher }: any) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  function handleAction(fn: () => void) {
    fn();
    const details = document.activeElement?.closest("details");
    if (details) (details as HTMLDetailsElement).open = false;
  }
  return (
    <details className="relative">
      <summary className="flex h-7 w-8 cursor-pointer list-none items-center justify-center rounded border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100 [&::-webkit-details-marker]:hidden mx-auto" aria-label={translateHeader(currentLanguage, "Payment actions")} title={translateHeader(currentLanguage, "Actions")}>
        <MoreVertical className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-40 rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-xl">
        <MenuAction icon={<Eye />} label={t("row_view_details", currentLanguage)} onClick={() => handleAction(() => handlePrintReceipt(payment, row, ledgers, localCurrency, false, currentLanguage))} />
        <MenuAction icon={<Edit3 />} label={t("row_edit_line", currentLanguage)} onClick={() => handleAction(() => window.dispatchEvent(new CustomEvent("open-edit-payment", { detail: { payment, row } })))} />
        {payment.id && payment.kind !== "booking" && String(payment.status).toLowerCase() === "posted" &&
          <MenuAction icon={<Printer />} label={t("row_print_receipt", currentLanguage)} onClick={() => handleAction(() => onPrintPaymentVoucher(row.id, payment.id))} />}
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
  setExpandedIds,
  onOpenFullBill,
  onPrintPaymentVoucher,
}: { 
  row: any, 
  ledgers: any[], 
  baseCurrency: string, 
  activeMode: string,
  selectOrder: (id: string) => void,
  expandedIds: Record<string, boolean>,
  setExpandedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
  logClientError: (msg: string) => void,
  onOpenFullBill?: () => void,
  loadingRemainingLoadingRecords?: boolean,
  onPrintPaymentVoucher: (orderId: string, paymentId: string) => void
}) {
  const currentLanguage = useActiveLanguage() as LanguageCode;
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showFxFlow, setShowFxFlow] = useState(false);

  useEffect(() => {
    setPayments([]);
    let cancelled = false;
    async function fetchPayments() {
      setLoading(true);
      try {
        const response = await fetch(`/api/erp/purchases/orders/${row.id}/payments?lang=${currentLanguage}`, { credentials: "include" });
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
  const purchaseCurrency = String(
    form.currencyType ||
    form.currency ||
    row.currency_code ||
    row.form_data?.goodsEntries?.[0]?.purchaseCurrency ||
    "USD"
  ).toUpperCase();
  const orderExchangeRate = Number(row.exchange_rate || form.exchangeRate || form.usdRate || 1) || 1;
  const totalPrice = row.form_data?.goodsEntries?.length
    ? row.form_data.goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || g.amount || 0), 0)
    : Number(form.totalAmount || row.order_total || 0);
  const totalPurchaseLocal = totalPrice * orderExchangeRate;
  const advancePercent = Number(form.advancePercent || 0);
  const totalRequiredAdvanceFC = (totalPrice * advancePercent) / 100;
  
  // Filter out the initial booking liability transfer so it only shows actual payments.
  const filteredPayments = payments.filter(
    (p: any) => p.kind !== "booking" && !p.narration?.toLowerCase().includes("initial booking transfer")
  );
  
  // Payments come newest first. Sort chronologically (oldest first) to compute running balances.
  const chronological = [...filteredPayments].sort((a: any, b: any) =>
    new Date(a.entry_date || a.created_at).getTime() - new Date(b.entry_date || b.created_at).getTime()
  );

  let runningPaidForeign = 0;
  let runningPaidLocal = 0;

  const computedHistory = chronological.map((p: any) => {
    const drLedger = ledgers.find((l) => ledgerId(l) === p.debit_ledger_id);
    const crLedger = ledgers.find((l) => ledgerId(l) === p.credit_ledger_id);
    const localCurrency = (ledgerCurrency(drLedger) || ledgerCurrency(crLedger) || baseCurrency).toUpperCase();

    const paymentCurrency = String(p.currency_code || purchaseCurrency).toUpperCase();
    const rate = Number(p.exchange_rate || orderExchangeRate || 1) || 1;
    const rawAmount = Number(p.amount || 0);
    const storedLocalAmount = Number(p.local_currency_amount || p.base_currency_amount || 0);

    let amtForeign = 0;
    let amtLocal = 0;
    if (paymentCurrency === purchaseCurrency) {
      amtForeign = rawAmount;
      amtLocal = storedLocalAmount || rawAmount * rate;
    } else if (paymentCurrency === localCurrency || paymentCurrency === baseCurrency.toUpperCase()) {
      amtLocal = rawAmount;
      amtForeign = rate ? rawAmount / rate : rawAmount;
    } else {
      amtForeign = rawAmount;
      amtLocal = storedLocalAmount || rawAmount * rate;
    }

    runningPaidForeign += amtForeign;
    runningPaidLocal += amtLocal;

    // Remaining balance is calculated in purchase currency first, then converted to local currency.
    const remainingForeign = Math.max(0, totalPrice - runningPaidForeign);
    const remainingLocal = remainingForeign * rate;

    // Remaining required advance balance after this payment
    const remainingRequiredAdvance = Math.max(0, totalRequiredAdvanceFC - runningPaidForeign);

    return {
      ...p,
      purchaseCurrency,
      paymentCurrency,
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
  const calcs = resolvePurchaseCalculations(row);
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
            {row.purchase_order_no ? `P#${row.purchase_order_no}` : form.billNo || "Purchase Order"}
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
            {translateHeader(currentLanguage, "Total Purchase")}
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
            {money(totalPaidForeign, purchaseCurrency)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {money(totalPaidLocal, calcs.finalCurr)}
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
              isPurchaseBalanceCleared(stageBalanceForeign) ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            )}
          >
            {isPurchaseBalanceCleared(stageBalanceForeign) ? "Cleared" : money(stageBalanceForeign, purchaseCurrency)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            Local: {isPurchaseBalanceCleared(stageBalanceLocal) ? "Cleared" : money(stageBalanceLocal, calcs.finalCurr)}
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
                  <span className="text-slate-500">Total Purchase:</span>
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
          <button
            type="button"
            onClick={() => selectOrder(row.id)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-[11px] font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{translateHeader(currentLanguage, "POST PAYMENT ENTRY")}</span>
          </button>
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
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">{money(p.runningPaidForeign, p.purchaseCurrency)}</div>
                      <div className="text-[11px] text-slate-400">Entry: {money(p.amtForeign, p.purchaseCurrency)}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className={cn("font-bold", isPurchaseBalanceCleared(remainingTargetForeign) ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                        {isPurchaseBalanceCleared(remainingTargetForeign) ? "Cleared" : money(remainingTargetForeign, p.purchaseCurrency)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-center font-mono text-slate-600 align-top dark:border-slate-800">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold dark:bg-slate-800 whitespace-nowrap">
                        {Number(p.exchangeRateUsed || 1).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                      </span>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{money(requiredTargetLocal, p.localCurrency)}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">{money(p.runningPaidLocal, p.localCurrency)}</div>
                      <div className="text-[11px] text-slate-400">Entry: {money(p.amtLocal, p.localCurrency)}</div>
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2.5 py-1.5 text-right font-mono align-top dark:border-slate-800">
                      <div className={cn("font-bold", isPurchaseBalanceCleared(remainingTargetLocal) ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                        {isPurchaseBalanceCleared(remainingTargetLocal) ? "Cleared" : money(remainingTargetLocal, p.localCurrency)}
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 text-center align-top">
                      <NestedRowActions payment={p} row={row} ledgers={ledgers} localCurrency={p.localCurrency} onPrintPaymentVoucher={onPrintPaymentVoucher} />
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
                  {money(totalPaidForeign, purchaseCurrency)}
                </td>
                <td className="px-2.5 py-1.5 text-right text-rose-600 dark:text-rose-400">
                  {isPurchaseBalanceCleared(stageBalanceForeign) ? "Cleared" : money(stageBalanceForeign, purchaseCurrency)}
                </td>
                <td className="px-2.5 py-1.5 text-center text-slate-400">⇄</td>
                <td className="px-2.5 py-1.5 text-right text-slate-400">
                  {money(stageRequiredLocal, calcs.finalCurr)}
                </td>
                <td className="px-2.5 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                  {money(totalPaidLocal, calcs.finalCurr)}
                </td>
                <td className="px-2.5 py-1.5 text-right text-rose-600 dark:text-rose-400">
                  {isPurchaseBalanceCleared(stageBalanceLocal) ? "Cleared" : money(stageBalanceLocal, calcs.finalCurr)}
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
      const paidAdvance = Number(row.advance_paid || 0) * conversionRate;
      const remainingAdvance = Math.max(0, requiredAdvance - paidAdvance);
      const remainingDue = Number(row.remaining_due || 0) * conversionRate;
      const remPaid = Number(row.remaining_paid || 0) * conversionRate;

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
        {translateHeader(lang, label)}:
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
        <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">1. {translateHeader(lang, "BRANCH & USER DETAILS")}</h4>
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
      const fCur = rowOfficeCurrency(r) || "";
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
  
  const adminCountry = selectedCountryForSummary || summary.country || session?.countryName || "—";
  const adminBranch = (summary.branchName && summary.branchName !== "All Branches") ? summary.branchName : (session?.branchName || "—");
  const adminUserName = summary.userName || session?.name || session?.username || "—";
  const adminRole = session?.role || summary.role || "—";

  // Calculate Date Range from actual rows
  const dates = (rows || [])
    .map((r) => r.form_data?.form?.purchaseDate || r.form_data?.form?.bookingDate || r.created_at)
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

  const th = (label: string) => translateHeader(lang, label);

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
        {/* Left Card: Currency Wise Purchase Total (Original Currency) - 6 cols */}
        <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0c1427]">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="h-6 w-6 rounded-md bg-emerald-600/10 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 flex items-center justify-center font-bold">
                <Coins className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {th("Currency Wise Purchase Total")} <span className="text-slate-500 font-normal text-[11px]">({th("Original Currency")})</span>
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
            {th("Note: Purchase amounts are shown in original currencies. Do not mix different currencies.")}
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
                    <span className="text-slate-500">{th("Total Purchase")}</span>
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

// Module-scope so the binding stays in the same chunk as its usages regardless
// of webpack code-splitting (previously an in-component const that could be
// dropped/undefined in a shared server chunk -> "getTableHeader is not defined").
const PURCHASE_ORDER_TABLE_HEADERS: Record<string, Record<LanguageCode, string>> = {
  "PO No.": { en: "PO Number", ur: "Ø¢Ø±ÚØ± ÙÙØ¨Ø±", ar: "Ø±ÙÙ Ø·ÙØ¨ Ø§ÙØ´Ø±Ø§Ø¡", fa: "Ø´ÙØ§Ø±Ù Ø³ÙØ§Ø±Ø´", ps: "Ø¯ Ø§ÙØ± Ø´ÙÛØ±Ù" },
  "Bill / Date": { en: "Bill & Date", ur: "Ø¨Ù Ø§ÙØ± ØªØ§Ø±ÛØ®", ar: "Ø§ÙÙØ§ØªÙØ±Ø© ÙØ§ÙØªØ§Ø±ÙØ®", fa: "ØµÙØ±ØªØ­Ø³Ø§Ø¨ Ù ØªØ§Ø±ÛØ®", ps: "Ø¨Ù Ø§Ù ÙÛÙ¼Ù" },
  "Branch / Country": { en: "Branch & Country", ur: "Ø¨Ø±Ø§ÙÚ Ø§ÙØ± ÙÙÚ©", ar: "Ø§ÙÙØ±Ø¹ ÙØ§ÙØ¨ÙØ¯", fa: "Ø´Ø¹Ø¨Ù Ù Ú©Ø´ÙØ±", ps: "ÚØ§ÙÚ«Ù Ø§Ù ÙÛÙØ§Ø¯" },
  "Exchange Rate": { en: "Exchange Rate", ur: "Ø´Ø±Ø­ ØªØ¨Ø§Ø¯ÙÛ", ar: "Ø³Ø¹Ø± Ø§ÙØµØ±Ù", fa: "ÙØ±Ø® Ø§Ø±Ø²", ps: "Ø¯ ØªØ¨Ø§Ø¯ÙÛ ÙØ±Ø®" },
  "Local Currency Amount": { en: "Local Currency Amount", ur: "ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û Ø±ÙÙ", ar: "Ø§ÙÙØ¨ÙØº Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "ÙØ¨ÙØº Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ø¯ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±Ù ÙÙØ¯Ø§Ø±" },
  "Local Currency Advance": { en: "Local Currency Advance", ur: "ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û Ø§ÛÚÙØ§ÙØ³", ar: "Ø§ÙØ¯ÙØ¹Ø© Ø§ÙÙÙØ¯ÙØ© Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "Ù¾ÛØ´ Ù¾Ø±Ø¯Ø§Ø®Øª Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ø¯ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±Ù Ù¾Ø±ÙØ®ØªÚ«" },
  "Remaining Local Currency": { en: "Remaining Local Currency", ur: "Ø¨ÙØ§ÛØ§ ÙÙØ§ÙÛ Ú©Ø±ÙØ³Û", ar: "Ø§ÙÙØªØ¨ÙÙ Ø¨Ø§ÙØ¹ÙÙØ© Ø§ÙÙØ­ÙÙØ©", fa: "Ø¨Ø§ÙÛÙØ§ÙØ¯Ù Ø§Ø±Ø² ÙØ­ÙÛ", ps: "Ù¾Ø§ØªÛ ÚØ§ÛÛ Ø§Ø³Ø¹Ø§Ø±" },
  "Payment Status": { en: "Payment Status", ur: "Ø§Ø¯Ø§Ø¦ÛÚ¯Û Ú©Û ØµÙØ±ØªØ­Ø§Ù", ar: "Ø­Ø§ÙØ© Ø§ÙØ¯ÙØ¹", fa: "ÙØ¶Ø¹ÛØª Ù¾Ø±Ø¯Ø§Ø®Øª", ps: "Ø¯ ØªØ§Ø¯ÛÛ Ø­Ø§ÙØª" },
  "Action": { en: "Action", ur: "Ø¹ÙÙ", ar: "Ø¥Ø¬Ø±Ø§Ø¡", fa: "Ø¹ÙÙ", ps: "Ø¹ÙÙ" }
};
function getPurchaseOrderTableHeader(h: string, currentLanguage: LanguageCode): string {
  return PURCHASE_ORDER_TABLE_HEADERS[h]?.[currentLanguage] || h;
}


function isLocalRow(row: any): boolean {
  return Boolean(row?.is_local_purchase || row?.order_type === "local_purchase" || row?.source_type === "local_purchase" || row?.local_purchase_id);
}

function billEditHref(row: any): string {
  if (isLocalRow(row)) return `/dashboard/purchase/local-purchase?edit=${encodeURIComponent(String(row.local_purchase_id || row.id))}`;
  return `/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(String(row.id))}&purchaseOrderNo=${encodeURIComponent(String(row.purchase_order_no || ""))}`;
}

export function PurchaseOrderPaymentJournal({ mode = "advance", approvedLayout = false, paymentPage = false, source }: { mode?: PaymentMode; approvedLayout?: boolean; paymentPage?: boolean; /** Daily Payment Entry option (Purchase Booking / Local Purchase). Set → source filter fixed; unset → combined view. */ source?: PaymentSource }) {
  const router = useRouter();
  const activeMode: PaymentMode = mode === "charges" ? "credit" : mode;
  const logClientError = (msg: string) => {
    fetch("/api/erp/purchases/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientLog: msg })
    }).catch(() => {});
  };
  const [orders, setOrders] = useState<PurchaseOrderRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const entryClosedRef = React.useRef(false);
  const [invoiceRow, setInvoiceRow] = useState<PurchaseOrderRow | null>(null);
  const [fullBillRow, setFullBillRow] = useState<PurchaseOrderRow | null>(null);
  // View shows the whole bill; on Remaining an entry always belongs to one loading, so no payment is entered from a whole bill there
  const [viewOnlyId, setViewOnlyId] = useState("");
  const selectOrder = (id: string) => {
    entryClosedRef.current = false;
    setViewOnlyId("");
    // The next bill must never inherit the previous bill's selected container.
    setSelectedLoadingRecord(null);
    setCalcAmount("");
    setManualPurchaseFx(null);
    setFinalPayment("");
    setSelectedOrderPayments([]);
    setPaymentError("");
    setSelectedId(id);
    setEntryInDialog(false);
    setIsDoubleEntryExpanded(true);
  };
  const viewBill = (id: string) => { selectOrder(id); setViewOnlyId(id); };
  const lockedSource = purchaseSourceFilter(source);
  const [sourceFilterState, setSourceFilterState] = useState<"all" | "purchase_booking" | "local_purchase">(lockedSource ?? "purchase_booking");
  const sourceFilter = lockedSource ?? sourceFilterState;
  const setSourceFilter = (value: "all" | "purchase_booking" | "local_purchase") => { if (!lockedSource) setSourceFilterState(value); };
  const [settlementFilter, setSettlementFilter] = useState<"all" | "paid" | "remaining">("all");
  const [query, setQuery] = useState("");
  const [draftFilter, setDraftFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("");
  const [startDateFilter, setStartDateFilter] = useState("");
  const [endDateFilter, setEndDateFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [partyFilter, setPartyFilter] = useState("");

  const reset = () => {
    setSourceFilter("purchase_booking");
    setSettlementFilter("all");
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

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      const form = o.form_data?.form || {};
      const name = form.supplierName || o.sales_account_name || o.purchase_account_name;
      if (name && typeof name === "string") set.add(name);
    });
    return Array.from(set).map((s) => ({ label: s, value: s }));
  }, [orders]);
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
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (countryFilter) count++;
    if (branchFilter) count++;
    if (cityFilter) count++;
    if (draftFilter) count++;
    if (startDateFilter || endDateFilter) count++;
    if (query) count++;
    if (partyFilter) count++;
    if (currencyFilter) count++;
    return count;
  }, [countryFilter, branchFilter, cityFilter, draftFilter, startDateFilter, endDateFilter, query, partyFilter, currencyFilter]);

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
  
  // "Edit" on a payment line of the register: open that bill with the Edit window of that payment.
  useEffect(() => {
    const handleOpenEdit = (e: any) => {
      const { payment, row } = e.detail || {};
      const billId = row?.id || payment?.purchase_order_id || payment?.local_purchase_id;
      if (!billId || !payment?.id) return;
      entryClosedRef.current = false;
      if (payment.loading_record_id) setSelectedLoadingRecord({ id: payment.loading_record_id });
      setSelectedId(String(billId));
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
      const response = await fetch(`/api/erp/purchases/orders/${row.id}/payments?lang=${currentLanguage}`, { credentials: "include" });
      const body = await response.json();
      if (body?.ok && body.data?.payments) {
        paymentHistory = body.data.payments.filter(
          (p: any) => p.kind !== "booking" && !p.narration?.toLowerCase().includes("initial booking transfer")
        );
      }
    } catch (err) {
      console.error("Failed to load nested payments for statement:", err);
    }

    const purchaseData: PurchaseReportData = {
      id: row.id,
      purchaseBookingOrderNumber: row.purchase_order_no,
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
      countryName: rowCountryName(row) || form.loadingCountry || "—",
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

    // company details for the header: the same branding resolver every print uses (Settings → Company)
    const brand = await fetchBranding(row.country_id ?? null).catch(() => null);
    const company = brand ? {
      name: brandingName(brand, currentLanguage) || brand.legalName || null, logoUrl: brand.logoUrl ?? null,
      branchLine: purchaseData.branchName && purchaseData.branchName !== "—" ? purchaseData.branchName : null,
      contact: [brand.address, brand.taxNumber ? `${tGlobal(currentLanguage, "bpe.trn", "TRN")} ${brand.taxNumber}` : "", brand.phone, brand.email].filter(Boolean).join(" · ") || null,
    } : null;

    openPurchaseA4ReportWindow({
      title: t("verification_report_title", currentLanguage),
      purchaseData,
      autoPrint,
      lang: currentLanguage,
      company,
    });
  };

  // Ledger Entry Panel state
  const [, setPaymentDebitLedgerId] = useState("");
  const [paymentSourceLedgerId, setPaymentSourceLedgerId] = useState("");
  const [, setRoznamchaType] = useState("Cash Book No.");
  const [, setRoznamchaNumber] = useState("");
  const [paymentType, setPaymentType] = useState<"" | "bank" | "business" | "invoice" | "cash" | "transfer">("");
  const [currency, setCurrency] = useState("USD");
  const [calcAmount, setCalcAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [calcOp, setCalcOp] = useState<"mul" | "div">("mul");
  const [manualPurchaseFx, setManualPurchaseFx] = useState<{ orderId: string; rate: string; operator: "mul" | "div" } | null>(null);
  const [finalPayment, setFinalPayment] = useState("");
  const [, setRemarks] = useState("");
  const [typeDetails, setTypeDetails] = useState<Record<string, string>>({});
  const [] = useState<File | null>(null);
  const [pageSize, setPageSize] = useState(10);
  const [pageIndex, setPageIndex] = useState(0);
  const [, setIsDoubleEntryExpanded] = useState<boolean>(true);
  /** "new", the id of the payment being edited, or null */
  const [entryWindow, setEntryWindow] = useState<string | null>(null);
  const [, setEntryInDialog] = useState(false);

  // Container state moved below 'selected' declaration to prevent ReferenceError

  // Local cache for Bank/Method quick add
  const [savedBanks, setSavedBanks] = useState<SavedBankItem[]>([]);
  const [savedMethods, setSavedMethods] = useState<string[]>([]);
  const [addOptionOpen, setAddOptionOpen] = useState(false);
  const [addOptionType] = useState<"bank" | "method">("bank");
  const [activeTab, setActiveTab] = useState<"remaining" | "advance" | "history">("advance");
  const [isPoDetailsExpanded, setIsPoDetailsExpanded] = useState<boolean>(false);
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
  const [paymentsTick, setPaymentsTick] = useState(0);
  const registerRefresh = useMemo(() => ({ orders, paymentsTick }), [orders, paymentsTick]);
  const postedRegister = usePostedPaymentRegister("purchase", source ?? (sourceFilter === "purchase_booking" ? "booking" : sourceFilter === "local_purchase" ? "local" : undefined), registerRefresh);
  const postedByKey = useMemo(() => postedBillIndex(postedRegister.data?.rows ?? []), [postedRegister.data]);
  // the order's supplier company (name / code / country / contacts) for the payment document's Supplier Details card — the list API does not carry it
  const [, setSupplierRecord] = useState<{ orderId: string; company: any } | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState("");
  const [receiptError, setReceiptError] = useState("");
  const [, setReceiptLoading] = useState(false);
  const voucherRequest = React.useRef(0);
  async function openPostedPurchaseVoucher(orderId: string, paymentId: string) {
    const request = ++voucherRequest.current;
    setReceiptError("");
    setReceiptLoading(true);
    try {
      const response = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/payments/${encodeURIComponent(paymentId)}?lang=${encodeURIComponent(currentLanguage)}`, {
        method: "GET", credentials: "include", cache: "no-store",
      });
      const body = await response.json();
      if (!response.ok || !body?.ok || !body.data?.number) {
        throw new Error(body?.error?.message || tGlobal(currentLanguage, "common.error", "Something went wrong."));
      }
      const { source, ...voucher } = body.data as Omit<PaymentVoucherCopies, "source" | "documentKind"> & { source: "local_purchase" | "purchase_booking" };
      if (request === voucherRequest.current) {
        printPaymentVoucherCopies({ ...voucher, documentKind: "purchase", source: translateHeader(currentLanguage, source === "local_purchase" ? "Local Purchase" : "Purchase Booking") }, currentLanguage);
      }
    } catch (err) {
      if (request === voucherRequest.current) {
        setReceiptError(err instanceof Error ? err.message : tGlobal(currentLanguage, "common.error", "Something went wrong."));
      }
    } finally {
      if (request === voucherRequest.current) setReceiptLoading(false);
    }
  }
  const [paymentError, setPaymentError] = useState("");
  const [selectedOrderPayments, setSelectedOrderPayments] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [viewingRowPayments, setViewingRowPayments] = useState<any[]>([]);
  const [loadingViewingRowPayments, setLoadingViewingRowPayments] = useState(false);
  const [showModalHistory, setShowModalHistory] = useState(false);
  const [remainingLoadingRecords, setRemainingLoadingRecords] = useState<any[]>([]);
  const [registryDueBills, setRegistryDueBills] = useState<RemainingDueBill[]>([]);
  const [selectedDueDetail, setSelectedDueDetail] = useState<RemainingDueBill | null>(null);
  const [selectedDueError, setSelectedDueError] = useState("");
  const [selectedDueRetry, setSelectedDueRetry] = useState(0);
  const [registryDueReady, setRegistryDueReady] = useState(false);
  const [registryLoadingRecords, setRegistryLoadingRecords] = useState<any[]>([]);
  useEffect(() => {
    if (!paymentPage || !["remaining", "final"].includes(activeMode)) return;
    let cancelled = false;
    setRegistryDueBills([]);
    setRegistryDueReady(false);
    fetch(`/api/erp/purchases/remaining-due?includeSettled=1&lang=${currentLanguage}`, { credentials: "include", cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok || !Array.isArray(body?.data?.bills)) return;
        if (!cancelled) setRegistryDueBills(body.data.bills);
      })
      .catch(err => { if (!cancelled) console.warn("[RemainingDue] background fetch failed:", err); })
      .finally(() => { if (!cancelled) setRegistryDueReady(true); });
    return () => { cancelled = true; };
  }, [paymentPage, activeMode, currentLanguage, paymentsTick]);
  // Every payment list shows where the goods of a booking load and arrive (owner, 1-Jan-2027); local bills keep their loadings themselves.
  const needsLoadings = Boolean(paymentPage) && (sourceFilter !== "local_purchase" || ["remaining", "final"].includes(activeMode));
  useEffect(() => {
    if (!needsLoadings) return;
    let cancelled = false;
    fetch(`/api/erp/purchases/loading-records?limit=10000&lang=${currentLanguage}`, { credentials: "include", cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok || !Array.isArray(body?.data?.records)) return;
        if (!cancelled) setRegistryLoadingRecords(body.data.records);
      })
      .catch(err => { if (!cancelled) console.warn("[LoadingRecords] background fetch failed:", err); });
    return () => { cancelled = true; };
  }, [needsLoadings, activeMode, currentLanguage, paymentsTick]);
  const [loadingRemainingLoadingRecords, setLoadingRemainingLoadingRecords] = useState(false);
  // Stable per-payment-attempt key so a genuine double submission (double-click, network retry)
  // replays against the same server-side idempotency lock instead of posting twice. Regenerated
  // whenever a different order is opened for payment or after a successful post.
  const paymentIdempotencyKeyRef = React.useRef<string>("");
  const paymentPartKeysRef = React.useRef<string[]>([]);

  useEffect(() => {
    // A new order was opened for payment (or the modal was closed) — the next submission is a
    // genuinely new attempt, not a retry of whatever was being entered before.
    paymentIdempotencyKeyRef.current = "";
    paymentPartKeysRef.current = [];
    if (!selectedId) {
      setSelectedOrderPayments([]);
      setShowModalHistory(false);
      return;
    }
    let cancelled = false;
    async function fetchPayments() {
      setLoadingPayments(true);
      try {
        const response = await fetch(`/api/erp/purchases/orders/${selectedId}/payments?lang=${currentLanguage}`, { credentials: "include" });
        const body = await response.json();
        if (!response.ok || !body?.ok || !Array.isArray(body.data?.payments)) throw new Error(body?.error?.message || tGlobal(currentLanguage, "purchase.pmw_err_load_failed", "Purchase records could not be loaded."));
        if (!cancelled) setSelectedOrderPayments(body.data.payments);
      } catch (err) {
        console.error("Failed to load payments for selected order:", err);
        if (!cancelled) setPaymentError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoadingPayments(false);
      }
    }
    void fetchPayments();
    return () => { cancelled = true; };
  }, [selectedId, currentLanguage, paymentsTick]);
  useEffect(() => {
    if (!selectedId) { setSupplierRecord(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/erp/purchases/orders/${selectedId}`, { credentials: "include", cache: "no-store" });
        const body = await response.json().catch(() => null);
        const company = (body?.data?.order ?? body?.data)?.companies ?? null;
        if (!cancelled) setSupplierRecord({ orderId: selectedId, company });
      } catch { if (!cancelled) setSupplierRecord({ orderId: selectedId, company: null }); }
    })();
    return () => { cancelled = true; };
  }, [selectedId]);
  // A payment was posted or edited: reload the open order's payment list (the "refresh-payments" event was dispatched but never listened to).
  useEffect(() => {
    const refresh = () => setPaymentsTick((n) => n + 1);
    window.addEventListener("refresh-payments", refresh);
    return () => window.removeEventListener("refresh-payments", refresh);
  }, []);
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
        const response = await fetch(`/api/erp/purchases/orders/${viewingRowId}/payments?lang=${currentLanguage}`, { credentials: "include" });
        const body = await response.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setViewingRowPayments(body.data.payments.filter(
            (p: any) => p.kind !== "booking" && !p.narration?.toLowerCase().includes("initial booking transfer")
          ));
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
          reportScope: scopedCountryId ? "country" : "super_admin",
          countryId: scopedCountryId,
          countryBranchId: scopedCountryBranchId,
          limit: 2000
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
  }, [session, selectedOrderForLedger?.country_id, selectedOrderForLedger?.country_branch_id]);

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

  const [urlParamPurchaseOrderNo, setUrlParamPurchaseOrderNo] = useState(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("purchaseOrderNo") || "" : ""
  );
  const [fromLoadingParam, setFromLoadingParam] = useState(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("fromLoading") === "true" : false
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const pNo = params.get("purchaseOrderNo") || "";
      if (pNo) setUrlParamPurchaseOrderNo(pNo);
      if (params.get("fromLoading") === "true") setFromLoadingParam(true);
      // Local Purchase Payment action: preset the source (cash / bank / invoice / transfer) for the bill's saved condition.
      const presetType = params.get("paymentType");
      if (presetType === "cash" || presetType === "bank" || presetType === "invoice" || presetType === "transfer") {
        setPaymentType(presetType);
        if (presetType === "bank") setRoznamchaType("Bank Book No.");
      }
    }
  }, []);

  // "?markBill=AE-001-0007": opened from a bill's payment condition. The bill comes first in the list, in red; no entry is started.
  const [markedBill, setMarkedBill] = useState("");
  useEffect(() => { setMarkedBill(new URLSearchParams(window.location.search).get("markBill")?.trim() || ""); }, []);

  const returnToPaymentRegister = () => {
    entryClosedRef.current = true;
    pendingLoadingPick.current = null;
    setEntryInDialog(false);
    setEntryWindow(null);
    setPaymentSuccess("");
    setUrlParamPurchaseOrderNo("");
    setFromLoadingParam(false);
    setSelectedLoadingRecord(null);
    setSelectedId("");
    setCalcAmount("");
    setFinalPayment("");
    setPaymentError("");
    if (typeof window !== "undefined") {
      window.history.replaceState(window.history.state, "", purchasePaymentRegisterUrl(window.location.href));
    }
  };

  async function loadOrders() {
    setLoading(true);
    setError("");
    try {
      // A register that cannot be read shows no rows, as before; the other one is not held up by it.
      const read = (url: string, toRows: (body: any) => PurchaseOrderRow[]) => fetch(url, { cache: "no-store", credentials: "include" })
        .then(async (response) => (response.ok ? toRows(await response.json()) : []), () => [] as PurchaseOrderRow[]);

      const readingBookings = read("/api/erp/purchases/orders?limit=200", (body) => {
        const payload = (body?.data ?? body) as OrdersPayload | PurchaseOrderRow[];
        const rawPo = Array.isArray(payload) ? payload : payload.orders ?? [];
        return rawPo.map((po: any) => ({
          ...po,
          order_type: "purchase_booking"
        }));
      });

      const readingLocals = read("/api/erp/purchases/local-purchase", (lpBody) => {
        const rawLp = Array.isArray(lpBody?.data?.purchases)
          ? lpBody.data.purchases
          : Array.isArray(lpBody?.purchases)
          ? lpBody.purchases
          : Array.isArray(lpBody?.data)
          ? lpBody.data
          : Array.isArray(lpBody)
          ? lpBody
          : (lpBody?.records || []);
        return rawLp.map((lp: any) => {
          const rawTotal = Number(lp.final_cost || lp.purchase_cost || 0);
          const rawAdvance = Number(lp.posted_advance_amount || 0);
          const pMode = String(lp.payment_mode || "Credit").trim();
          const pModeLower = pMode.toLowerCase();
          const isCredit = pModeLower.includes("credit");
          const isAdvance = pModeLower.includes("advance") || Number(lp.advance_percentage || 0) > 0;
          const pType = isAdvance ? "Advance" : (isCredit ? "Credit" : pMode);
          const billNo = localPurchaseBillNo(lp);
          // the names of both accounts, as the server read them from the chart of accounts
          const supplierAccount = lp.resolved_cr_account_name || "", purchaseAccount = lp.resolved_dr_account_name || "";

          // Ledger-verified payments only (same rule as the transfer gate); the payment-mode label and remaining_balance are not used.
          const lpPaidAmount = Number(lp.posted_other_amount || 0);
          const lpSettle = localPurchaseSettlement(rawTotal, rawAdvance, lpPaidAmount);
          const rawRemaining = lpSettle.remaining;
          const isCleared = lpSettle.cleared;

          return {
            ...lp,
            order_type: "local_purchase",
            source_type: "Local Purchase",
            purchase_order_no: billNo,
            order_total: rawTotal,
            total_goods_original: rawTotal,
            total_goods_usd: rawTotal,
            advance_paid: rawAdvance,
            remaining_paid: lpPaidAmount,
            credit_amount: isCredit ? rawTotal : 0,
            remaining_due: rawRemaining,
            currency_code: lp.purchase_currency || lp.local_currency || "AED",
            exchange_rate: Number(lp.exchange_rate || 1),
            country_name: lp.country_name || lp.origin_country_name || "United Arab Emirates",
            branch_name: lp.branch_name || "Main Branch",
            supplier_name: lp.supplier_name || lp.party_name || supplierAccount || lp.sales_account_no || "Local Supplier",
            purchase_account_name: purchaseAccount || (lp.purchase_account_no ? `Purchase (${lp.purchase_account_no})` : "Purchase Account"),
            sales_account_name: lp.supplier_name || supplierAccount || lp.sales_account_no || "Supplier Payable",
            sales_account_no: lp.sales_account_no || lp.broker_account_no || "",
            supplier_account_no: lp.sales_account_no || lp.broker_account_no || "",
            supplier_ledger_id: lp.resolved_cr_ledger_id || null,
            status: lp.posting_status || lp.status || "active",
            payment_status: isCleared ? "Paid" : (rawAdvance > 0 || lpPaidAmount > 0 ? "Partial" : "Pending"),
            form_data: {
              form: {
                orderType: "local_purchase",
                sourceType: "Local Purchase",
                paymentType: pType,
                paymentCondition: pType,
                dueDate: localPurchaseDueDate(lp.payment_mode),
                advancePercent: Number(lp.advance_percentage || 0),
                advanceAmount: rawAdvance,
                remainingBalance: rawRemaining,
                supplierName: lp.supplier_name || "Local Supplier",
                purchaseAccountName: purchaseAccount || lp.purchase_account_no,
                purchaseAccountNo: lp.purchase_account_no,
                supplierAccountNo: lp.sales_account_no || lp.broker_account_no,
                salesAccountName: lp.supplier_name || supplierAccount || lp.sales_account_no,
                salesAccountNo: lp.sales_account_no || lp.broker_account_no,
                goodsName: lp.goods_name,
                totalAmount: rawTotal,
                exchangeRate: Number(lp.exchange_rate || 1),
                currency: lp.purchase_currency || lp.local_currency || "AED",
                pricingCurrency: lp.purchase_currency || lp.local_currency || "AED",
                manualBillNumber: lp.manual_bill_no || lp.contract_no || billNo,
                purchaseOrderNo: billNo,
                branchCountry: lp.country_name || "United Arab Emirates",
                branchName: lp.branch_name || "Main Branch",
              },
              workflow: {
                transferStatus: lp.warehouse_transfer_status || lp.status || "transferred",
                transferredToRemaining: true,
                loadedQuantity: lp.quantity_kgs || 1,
              },
              goodsEntries: localPurchaseGoods(lp, rawTotal),
              totals: {
                totalAmount: rawTotal,
                subTotal: Number(lp.purchase_cost || 0),
              }
            }
          };
        });
      });

      const both = Promise.all([readingBookings, readingLocals]);
      both.catch(() => undefined); // reported below, where it is awaited
      // The list on screen is one kind of bill: it shows as soon as its own rows are in, without waiting for the other kind.
      if (sourceFilter !== "all") {
        const shown = await (sourceFilter === "local_purchase" ? readingLocals : readingBookings);
        if (shown.length) setOrders((before) => (before.length ? before : shown));
      }
      const rows = (await both).flat();
      setOrders(rows);
      keepRows("purchase-payments", rows);
      // Auto-select by URL param
      const urlOrderNo = urlParamPurchaseOrderNo || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("purchaseOrderNo") || "" : "");
      if (urlOrderNo && !entryClosedRef.current) {
        const match = rows.find((r) => r.purchase_order_no === urlOrderNo || r.id === urlOrderNo);
        // a link that names a bill without its kind shows the list of that kind
        if (match) setSourceFilter(isLocalPurchaseRecord(match) ? "local_purchase" : "purchase_booking");
        // Enter the Payments tab for a new link, but do not reset a draft
        // when data refreshes for the bill that is already open.
        if (match && match.id !== selectedId) selectOrder(match.id);
      }
    } catch (err) {
      setOrders([]);
      setError(err instanceof Error ? err.message : t("unable_to_load_records", currentLanguage));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const kept = lastRows<PurchaseOrderRow[]>("purchase-payments");
    if (kept) setOrders(kept);
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const modeFilteredAll = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const draft = draftFilter.trim().toLowerCase();
    const urlOrderNo = urlParamPurchaseOrderNo || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("purchaseOrderNo") || "" : "");
    return orders.filter((row) => {
      const postingStatus = (row.ledger_posting_status || "").toLowerCase();
      const workflowTransferStatus = (row.form_data?.workflow?.transferStatus || "").toLowerCase();
      const hasTransferAudit = Boolean(row.form_data?.form?.transferAudit);
      const statusLower = (row.status || "").toLowerCase();
      
      // Broad eligibility: Any purchase order in the system is eligible (including newly booked draft/pending, active, submitted, approved, posted, transferred)
      const isDraftOrPending = statusLower === "draft"
        || statusLower === "pending"
        || postingStatus === "pending"
        || postingStatus === "draft";

      const isPosted = statusLower === "posted"
        || statusLower === "approved"
        || statusLower === "submitted"
        || statusLower === "active"
        || statusLower === "accepted"
        || statusLower === ""
        || isDraftOrPending
        || postingStatus === "posted"
        || postingStatus === "transferred"
        || workflowTransferStatus === "transferred"
        || hasTransferAudit
        || (row.form_data?.workflow?.journalStatus || "").toLowerCase() === "posted"
        || (row as any).journalStatus?.toLowerCase() === "posted";
      
      if (!isPosted) return false;
      if (draft && !(row.payment_status ?? "").toLowerCase().includes(draft)) return false;
      if (countryFilter && countryFilter !== "All Countries") {
        const cName = rowCountryName(row).toLowerCase();
        const fCountry = String(row.form_data?.form?.purchaseCountry || row.form_data?.form?.branchCountry || "").toLowerCase();
        const filterCountry = countryFilter.toLowerCase();
        if (!cName.includes(filterCountry) && !fCountry.includes(filterCountry)) return false;
      }
      if (branchFilter && branchFilter !== "All Branches") {
        const bName = rowBranchName(row).toLowerCase();
        const fBranch = String(row.form_data?.form?.branchName || row.form_data?.form?.purchaseAccountBranch || "").toLowerCase();
        const filterBranch = branchFilter.toLowerCase();
        if (!bName.includes(filterBranch) && !fBranch.includes(filterBranch)) return false;
      }
      if (cityFilter && cityFilter !== "All Cities") {
        const b = (rowBranchName(row) || "").toLowerCase();
        if (!b.includes(cityFilter.toLowerCase())) return false;
      }
      if (partyFilter) {
        const p = (row.form_data?.form?.supplierName || row.sales_account_name || row.purchase_account_name || "").toLowerCase();
        if (!p.includes(partyFilter.toLowerCase())) return false;
      }
      if (currencyFilter && currencyFilter !== "All Currencies" && rowCurrency(row) !== currencyFilter) return false;

      const urlPurchaseOrderNo = urlOrderNo;
      const isUrlLoadingScope = activeMode === "remaining" && (fromLoadingParam || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fromLoading") === "true")) && (!urlPurchaseOrderNo || row.purchase_order_no === urlPurchaseOrderNo);
      if (activeMode === "remaining" && urlPurchaseOrderNo && row.purchase_order_no !== urlPurchaseOrderNo) return false;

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
      // The bill's total in its PURCHASE currency: advance_paid and remaining_due are stored in that currency, whereas order_total is the LOCAL
      // currency figure. Comparing a local-currency requirement with a purchase-currency payment kept fully paid advance bills in the Advance
      // list and hid them from Loading / Remaining (e.g. USD 1,158,750 at 10 % looked like "AED 425,261 required, USD 115,875 paid").
      const finalAmount = resolvePurchaseCalculations(row).totalPurchaseFC;
      const paymentType = String(
        form.paymentType || 
        form.paymentCondition || 
        (row as any).payment_mode || 
        (row as any).paymentMode ||
        (row as any).payment_type ||
        (row as any).transfer_destination ||
        (row as any).destination ||
        ""
      ).trim().toLowerCase();
      const isCreditBill = paymentType.includes("credit") ||
        String((row as any).payment_mode || "").toLowerCase().includes("credit") ||
        String(form.paymentType || "").toLowerCase().includes("credit") ||
        String((row as any).warehouse_transfer_status || "").toLowerCase().includes("credit");
      const isCashBill = paymentType.includes("cash");
      const advancePercent = isCreditBill ? 0 : Number(form.advancePercent || 0);
      const isAdvanceBill = paymentType.includes("advance") || paymentType.includes("endorsement") || (!isCreditBill && !isCashBill && advancePercent > 0);
      const requiredAdvance = (finalAmount * advancePercent) / 100;
      const paidAdvance = Number(row.advance_paid || 0);
      const remainingAdvance = requiredAdvance - paidAdvance;
      let remainingDue = Number(row.remaining_due || 0);
      if (remainingDue === 0) {
        // Fallback calculation if db field is not populated
        const remPaid = Number(row.remaining_paid || 0);
        remainingDue = finalAmount - paidAdvance - remPaid;
      }
      
      const verifiedBill = postedByKey.get(postedBillKey(row.id, isLocalRow(row) ? "local" : "booking"));
      // A cached status never hides an unpaid credit bill. Unknown links remain visible for review.
      const isCreditPaid = verifiedBillStatus(verifiedBill) === "paid";

      const isAdvanceCleared = advancePercent > 0 ? paidAdvance > 0 && isAdvanceShortfallCleared(remainingAdvance, requiredAdvance) : paidAdvance > 0;
      const isRemainingCleared = isPurchaseBalanceCleared(remainingDue);

      if (activeMode === "advance") {
        if (isCreditBill) return false;
        
        if (isCashBill) {
          if (paidAdvance > 0.01 && !isAdvanceBill) return false;
          return true;
        }
        
        if (!isAdvanceBill && advancePercent <= 0) return false;

      } else if (activeMode === "advance_completed") {
        if (isCreditBill) return false;
        
        if (isCashBill) {
          if (paidAdvance <= 0.01) return false;
          return true;
        }
        
        if (advancePercent === 0 && paidAdvance <= 0) return false;
        if (advancePercent > 0 && !isAdvanceShortfallCleared(remainingAdvance, requiredAdvance)) return false;
        if (paidAdvance <= 0) return false;
      } else if (activeMode === "remaining") {
        if (isCreditBill) return false;

        const workflow = row.form_data?.workflow || {};
        const hasTransferStatus = (workflow.transferStatus || "").toLowerCase() === "transferred";
        const hasTransferAudit = Boolean(row.form_data?.form?.transferAudit || workflow.transferAudit);
        const hasLoadingRecord = Number((row as any).loading_record_count || 0) > 0
          || Boolean(workflow.loadedQuantity && Number(workflow.loadedQuantity) > 0)
          || Boolean(workflow.transferredToRemaining);
        const isInvoiceBill = paymentType.includes("invoice");
        const loadedQty = Number(workflow.loadedQuantity || 0) > 0 || Number((row as any).loaded_loading_count || 0) > 0;
        const isAdvanceBillInRemaining = isAdvanceBill && advancePercent > 0 && !isCashBill && !isInvoiceBill;
        // A Local Purchase remaining payment is not tied to a loaded container (the payment route applies that rule to
        // purchase orders only), so every posted local bill with a balance is listed here.
        const isLocalPurchaseRow = (row as any).order_type === "local_purchase";
        const isDirectTargetOrder = Boolean(urlPurchaseOrderNo) && row.purchase_order_no === urlPurchaseOrderNo;
        const hasContainerMovement = isLocalPurchaseRow || (isAdvanceBillInRemaining
          ? (loadedQty || hasLoadingRecord || isUrlLoadingScope || (isDirectTargetOrder && isAdvanceCleared))
          : (hasTransferStatus || hasTransferAudit || hasLoadingRecord || isUrlLoadingScope || isInvoiceBill || isDirectTargetOrder));

        if (!hasContainerMovement && !isUrlLoadingScope) return false;

        // Keep all eligible remaining bills (both pending and cleared) in modeFilteredAll so
        // summary card counts (Total, Paid, Remaining) reconcile accurately and users can filter
        // by settlement status (all / paid / remaining).
      } else if (activeMode === "credit") {
        // Strict Business Rule: ONLY show Credit bills in Credit Payment Journal
        if (!isCreditBill) return false;
        if (isCreditPaid) return false; // Already cleared
      } else if (activeMode === "history") {
        // Show in history if fully cleared
        const isFullyCleared = isCreditBill ? isCreditPaid : ((advancePercent > 0 ? isAdvanceCleared : true) && isRemainingCleared);
        // A local purchase is in the history from its first payment on, as the History card counts it (owner, 1-Jan-2027).
        const hasPayment = (row as any).order_type === "local_purchase" && Number(row.advance_paid || 0) + Number((row as any).remaining_paid || 0) > 0.005;
        if (!isFullyCleared && !isCreditPaid && !hasPayment) return false;
      } else if (activeMode === "final") {
        // Final / Remaining Balance report: a read-only reconciliation across every
        // order regardless of bill type or payment status — intentionally no
        // exclusion rules (unlike advance/remaining/credit/history above), so every
        // order's final paid/remaining position is visible in one place.
      }

      if (!needle) return true;
      const supplierName = form.salesAccountName || form.supplierName || "";
      const supplierCode = form.salesAccountNo || "";
      const customerName = form.customerName || form.buyerName || "";
      const goodsName = form.goodsName || form.productName || "";
      const containerNo = form.containerNo || form.containerNumber || "";
      return [
        row.purchase_order_no,
        row.purchase_contract_no,
        form.manualBillNo,
        form.manual_bill_no,
        form.manualBillNumber,
        form.billNo,
        form.invoiceNo,
        form.invoiceNumber,
        form.purchaseContractNo,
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
  }, [activeMode, branchFilter, countryFilter, currencyFilter, draftFilter, orders, query, startDateFilter, endDateFilter, postedByKey]);

  const isSettledRow = (r: any) => verifiedBillStatus(postedByKey.get(postedBillKey(r.id, isLocalRow(r) ? "local" : "booking"))) === "paid";

  const isLocalPurchaseRecord = (r: any) => Boolean(
    r && (
      r.is_local_purchase ||
      r.order_type === "local_purchase" ||
      r.source_type === "local_purchase" ||
      r.source_type === "Local Purchase" ||
      r.local_purchase_id
    )
  );

  const billSummaryCounts = useMemo(() => {
    const totalAll = modeFilteredAll.length;
    const paidAll = modeFilteredAll.filter(isSettledRow).length;
    const remainingAll = Math.max(0, totalAll - paidAll);

    const bookingRows = modeFilteredAll.filter((o: any) => !isLocalPurchaseRecord(o));
    const totalBooking = bookingRows.length;
    const paidBooking = bookingRows.filter(isSettledRow).length;
    const remainingBooking = Math.max(0, totalBooking - paidBooking);

    const localRows = modeFilteredAll.filter(isLocalPurchaseRecord);
    const totalLocal = localRows.length;
    const paidLocal = localRows.filter(isSettledRow).length;
    const remainingLocal = Math.max(0, totalLocal - paidLocal);

    return {
      total: {
        totalBills: totalAll,
        paidBills: paidAll,
        remainingBills: remainingAll,
        onFilterTotal: () => { setSourceFilter("all"); setSettlementFilter("all"); setPageIndex(0); },
        onFilterPaid: () => { setSourceFilter("all"); setSettlementFilter("paid"); setPageIndex(0); },
        onFilterRemaining: () => { setSourceFilter("all"); setSettlementFilter("remaining"); setPageIndex(0); }
      },
      booking: {
        totalBills: totalBooking,
        paidBills: paidBooking,
        remainingBills: remainingBooking,
        onFilterTotal: () => { setSourceFilter("purchase_booking"); setSettlementFilter("all"); setPageIndex(0); },
        onFilterPaid: () => { setSourceFilter("purchase_booking"); setSettlementFilter("paid"); setPageIndex(0); },
        onFilterRemaining: () => { setSourceFilter("purchase_booking"); setSettlementFilter("remaining"); setPageIndex(0); }
      },
      local: {
        totalBills: totalLocal,
        paidBills: paidLocal,
        remainingBills: remainingLocal,
        onFilterTotal: () => { setSourceFilter("local_purchase"); setSettlementFilter("all"); setPageIndex(0); },
        onFilterPaid: () => { setSourceFilter("local_purchase"); setSettlementFilter("paid"); setPageIndex(0); },
        onFilterRemaining: () => { setSourceFilter("local_purchase"); setSettlementFilter("remaining"); setPageIndex(0); }
      }
    };
  }, [modeFilteredAll, postedByKey]);

  const sourceCounts = useMemo(() => ({
    all: modeFilteredAll.length,
    booking: modeFilteredAll.filter((o: any) => !isLocalPurchaseRecord(o)).length,
    local: modeFilteredAll.filter(isLocalPurchaseRecord).length,
  }), [modeFilteredAll]);

  const filtered = useMemo(() => {
    let rows = modeFilteredAll;
    if (sourceFilter !== "all") {
      rows = rows.filter((row: any) => {
        const rowSource = isLocalPurchaseRecord(row) ? "local_purchase" : "purchase_booking";
        return rowSource === sourceFilter;
      });
    }
    if (settlementFilter === "paid") {
      rows = rows.filter(isSettledRow);
    } else if (settlementFilter === "remaining") {
      rows = rows.filter((r) => !isSettledRow(r));
    }
    return markFirst(rows, markedBill);
  }, [modeFilteredAll, sourceFilter, settlementFilter, markedBill, postedByKey]);

  // ── Approved header data: this page's RBAC-scoped orders (narrowed by the Country / Branch filters) + the real payment records ──
  const modulePayments = useModulePayments("purchase");
  const dailyUsdRates = useUsdRates();
  const countryNameById = useMemo(() => new Map<string, string>((saCountries as any[]).map((c) => [String(c.id), String(c.name)])), [saCountries]);
  const moduleRows = useMemo<ModuleRow[]>(() => orders
    .filter((row) => (!countryFilter || countryFilter === "All Countries" || rowCountryName(row) === countryFilter) && (!branchFilter || branchFilter === "All Branches" || rowBranchName(row) === branchFilter))
    .map((row) => {
      const total = orderTotal(row);
      const r: any = row;
      const paid = Number(r.advance_paid || 0) + Number(r.remaining_paid || 0) + (r.order_type === "local_purchase" ? 0 : Number(r.credit_amount || 0));
      const rawDue = r.remaining_due;
      const due = rawDue === null || rawDue === undefined ? Math.max(0, total - paid) : Math.max(0, Number(rawDue) || 0);
      const status = String(r.payment_status || "").toLowerCase();
      const form = rowForm(row);
      return {
        id: String(row.id),
        // the order's own country (by id, from the scoped countries list) and its stored currency — the amounts are denominated in currency_code
        country: countryNameById.get(String((row as any).country_id)) || rowCountryName(row),
        currency: String(rowCurrency(row) || (row as any).currency_code).toUpperCase(),
        total,
        paid,
        due,
        settled: status === "paid" || status === "completed" || (total > 0 && isPurchaseBalanceCleared(due)),
        endorsement: String(form.paymentType || form.paymentCondition || "").toLowerCase().includes("endorsement"),
      };
    }), [orders, countryFilter, branchFilter, countryNameById]);

  const advanceCardData = useMemo(() => {
    if (activeMode !== "advance" && activeMode !== "advance_completed") return undefined;
    const rateAED = dailyUsdRates?.["AED"] ?? 3.6725;
    const fmt = (curr: string, amt: number) => {
      const rounded = Math.round(amt);
      if (curr === "USD") return `$${rounded.toLocaleString("en-US")}`;
      if (curr === "AED") return `AED ${rounded.toLocaleString("en-US")}`;
      return `${curr} ${rounded.toLocaleString("en-US")}`;
    };

    let totalBills = filtered.length;
    let totalPurchPC = 0;
    let totalPurchFC = 0;

    let advReqBills = 0;
    let advReqPC = 0;
    let advReqFC = 0;

    let advPaidBills = 0;
    let advPaidPC = 0;
    let advPaidFC = 0;

    let advBalBills = 0;
    let advBalPC = 0;
    let advBalFC = 0;

    let fullyPaidCount = 0;
    let partiallyPaidCount = 0;
    let pendingCount = 0;

    const branchMap = new Map<string, { bills: number; advReq: number; advPaid: number; advBal: number }>();

    filtered.forEach((r: any) => {
      const form = r.form_data?.form || {};
      const exRate = Number(r.exchange_rate || form.exchangeRate || rateAED) || rateAED;
      const purchPC = Number(r.total_goods_original || r.purchase_cost || form.totalAmount || r.order_total || 0);
      const purchFC = purchPC * exRate;

      const advPct = Number(form.advancePercent || form.advancePercentage || r.advance_percent || 10) || 10;
      const rowAdvReqPC = Number(form.advanceAmount || form.advanceRequired || ((purchPC * advPct) / 100));
      const rowAdvReqFC = rowAdvReqPC * exRate;

      const rowAdvPaidPC = Number(r.advance_paid || form.advancePaid || 0);
      const rowAdvPaidFC = rowAdvPaidPC * exRate;

      const rowAdvBalPC = Math.max(0, rowAdvReqPC - rowAdvPaidPC);
      const rowAdvBalFC = rowAdvBalPC * exRate;

      totalPurchPC += purchPC;
      totalPurchFC += purchFC;

      if (rowAdvReqPC > 0) {
        advReqBills++;
        advReqPC += rowAdvReqPC;
        advReqFC += rowAdvReqFC;
      }

      if (rowAdvPaidPC > 0) {
        advPaidBills++;
        advPaidPC += rowAdvPaidPC;
        advPaidFC += rowAdvPaidFC;
      }

      if (rowAdvBalPC > 0.05) {
        advBalBills++;
        advBalPC += rowAdvBalPC;
        advBalFC += rowAdvBalFC;
      }

      if (rowAdvBalPC <= 0.05 && rowAdvReqPC > 0) {
        fullyPaidCount++;
      } else if (rowAdvPaidPC > 0) {
        partiallyPaidCount++;
      } else {
        pendingCount++;
      }

      const branchName = String(form.branchName || r.branch_name || form.countryName || r.country_name || "UAE").toUpperCase();
      const existing = branchMap.get(branchName) || { bills: 0, advReq: 0, advPaid: 0, advBal: 0 };
      existing.bills++;
      existing.advReq += rowAdvReqPC;
      existing.advPaid += rowAdvPaidPC;
      existing.advBal += rowAdvBalPC;
      branchMap.set(branchName, existing);
    });

    const totalCountSafe = totalBills || 1;

    const branchRows: Array<{ branch: string; bills: number; advReq: string; advPaid: string; advBal: string; isTotal?: boolean }> = Array.from(branchMap.entries()).map(([branch, data]) => ({
      branch,
      bills: data.bills,
      advReq: fmt("USD", data.advReq),
      advPaid: fmt("USD", data.advPaid),
      advBal: fmt("USD", data.advBal),
    }));

    branchRows.push({
      branch: translateHeader(currentLanguage, "Total"),
      bills: totalBills,
      advReq: fmt("USD", advReqPC),
      advPaid: fmt("USD", advPaidPC),
      advBal: fmt("USD", advBalPC),
      isTotal: true,
    });

    return {
      summary: {
        title: translateHeader(currentLanguage, "Advance Payment Summary"),
        rows: [
          { description: translateHeader(currentLanguage, "Total Bills"), bills: totalBills, purchaseAmt: fmt("USD", totalPurchPC), finalAmt: fmt("AED", totalPurchFC) },
          { description: translateHeader(currentLanguage, "Advance Required"), bills: advReqBills, purchaseAmt: fmt("USD", advReqPC), finalAmt: fmt("AED", advReqFC) },
          { description: translateHeader(currentLanguage, "Advance Paid"), bills: advPaidBills, purchaseAmt: fmt("USD", advPaidPC), finalAmt: fmt("AED", advPaidFC) },
          { description: translateHeader(currentLanguage, "Advance Balance (Remaining)"), bills: advBalBills, purchaseAmt: fmt("USD", advBalPC), finalAmt: fmt("AED", advBalFC) },
        ],
      },
      status: {
        title: translateHeader(currentLanguage, "Payment Status"),
        rows: [
          { status: translateHeader(currentLanguage, "Fully Paid"), dotColor: "green" as const, bills: fullyPaidCount, pct: `${((fullyPaidCount / totalCountSafe) * 100).toFixed(1)}%` },
          { status: translateHeader(currentLanguage, "Partially Paid"), dotColor: "blue" as const, bills: partiallyPaidCount, pct: `${((partiallyPaidCount / totalCountSafe) * 100).toFixed(1)}%` },
          { status: translateHeader(currentLanguage, "Pending"), dotColor: "orange" as const, bills: pendingCount, pct: `${((pendingCount / totalCountSafe) * 100).toFixed(1)}%` },
          { status: translateHeader(currentLanguage, "Total"), dotColor: "green" as const, bills: totalBills, pct: "100.0%", isTotal: true },
        ],
      },
      branchWise: {
        title: translateHeader(currentLanguage, "Branch Wise (Advance)"),
        rows: branchRows,
      },
    };
  }, [activeMode, filtered, dailyUsdRates, currentLanguage]);

  const selected = selectedId ? (orders.find((row) => row.id === selectedId) ?? filtered.find((row) => row.id === selectedId) ?? null) : null;

  // Container Selection local state (moved here to allow access to 'selected' initialization)
  const [selectedLoadingRecord, setSelectedLoadingRecord] = useState<any>(null);
  // the containers of ONE loading entry opened together (link: loadingRecordId=id1,id2): paid as one entry, posted per container
  const [loadingGroupIds, setLoadingGroupIds] = useState<string[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<any[]>([]);
  const [, setLoadingLoadingRecords] = useState(false);
  const viewOnly = Boolean(selected && viewOnlyId === selected.id);
  const isLocalSelected = Boolean(selected && (selected as any).order_type === "local_purchase");
  // Never permit a payment from stale list data. The selected bill is always
  // fetched again through the authoritative per-order financial endpoint.
  const selectedDueBill = selected && !isLocalSelected && selectedDueDetail?.id === selected.id
    ? selectedDueDetail
    : undefined;
  const payableLoadingChoices = payableRemainingLoadings(selectedDueBill);
  const selectedLoadingDue = remainingLoadingEntry(selectedDueBill, selectedLoadingRecord?.id, true, loadingGroupIds);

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
    // A Remaining Payment opened from the journal is payable for a SAVED loading,
    // not the whole booking. Read the values from the API used by the posting gate.
    if (activeMode === "remaining" && !isLocalSelected) {
      const batch = selectedLoadingDue;
      const batchValue = batch?.value ?? 0;
      const batchPaid = (batch?.advanceAllocated ?? 0) + (batch?.remainingPaid ?? 0);
      const outstanding = batch?.outstanding ?? 0;
      const rate = batch?.exchangeRate || Number(selected.exchange_rate || form.exchangeRate || 1) || 1;
      return {
        fromLoading: Boolean(batch),
        loadingPurchaseAmount: batchValue,
        loadingRequiredAdvance: batch?.advanceAllocated ?? 0,
        totalPaidSoFar: batchPaid,
        outstandingBalance: outstanding,
        poCurrency: batch?.currency || String(rowCurrency(selected) || selected.currency_code || "USD"),
        exRate: rate,
        isAdvComplete: Boolean(batch),
        isFullyPaid: Boolean(batch) && isPurchaseBalanceCleared(outstanding),
        loadingAdvancePaid: batch?.advanceAllocated ?? 0,
        loadingRemainingAdvance: 0,
        finalPurchaseAmount: batchValue,
        totalRemainingAmount: outstanding,
        paidPercent: batchValue > 0 ? 100 * batchPaid / batchValue : 0,
        advancePaidPercent: 100
      };
    }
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
    const explicitLoadingPurchaseAmount = Number(
      searchParams.get("purchaseAmount") ||
      searchParams.get("loadedPurchaseAmount") ||
      selectedLoadingRecord?.report_payload?.totalPurchase ||
      selectedLoadingRecord?.report_payload?.purchaseAmount ||
      0
    );
    const loadingPurchaseAmount = fromLoading
      ? (explicitLoadingPurchaseAmount > 0 ? explicitLoadingPurchaseAmount : (isPerKg ? cNetWeight * cPriceRate : cLoadedQty * cPriceRate))
      : poOrderTotal;

    const exRate = Number(selected.exchange_rate || form.exchangeRate || 1) || 1;

    // Required Advance allocated to this loading
    const loadingRequiredAdvance = (loadingPurchaseAmount * advancePercent) / 100;

    // Advance already paid for this loading: normalize local stored advance, then allocate only this loaded bill share.
    const rawPOAdvancePaid = Number(selected.advance_paid || form.advanceAmount || 0);
    const poAdvancePaid = normalizeAdvanceToPurchaseCurrency(rawPOAdvancePaid, poOrderTotal, exRate);
    const loadingAdvancePaid = fromLoading
      ? Math.min(loadingPurchaseAmount, totalPOQuantity > 0 ? (cLoadedQty / totalPOQuantity) * poAdvancePaid : poAdvancePaid)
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
      // the payments API now returns the loading each Remaining payment settled (loading_record_id)
      const payRecordId = p.loading_record_id || p.typeDetails?.loadingRecordId || p.typeDetails?.loading_record_id || "";
      return payRecordId === cLoadingRecordId;
    });
    // payment rows hold the PAYMENT currency (e.g. AED); the balance above is in the order's purchase currency
    const orderCcyForPayments = String(rowCurrency(selected) || selected.currency_code || "").toUpperCase();
    const totalRemainingPaid = remainingPaymentsForThisLoading.reduce(
      (sum: number, p: any) => sum + (orderCcyForPayments ? paymentInPurchaseCurrency(p, orderCcyForPayments, billToLocalFactor(exRate, selected.form_data?.goodsEntries, form)) : Number(p.amount || 0)),
      0
    );

    // Outstanding Balance (Final Currency Balance remaining)
    const outstandingBalance = Math.max(0, finalPurchaseAmount - loadingAdvancePaid - totalRemainingPaid);

    const totalPaidSoFar = loadingAdvancePaid + totalRemainingPaid;
    const paidPercent = finalPurchaseAmount > 0 ? Math.min(100, (totalPaidSoFar / finalPurchaseAmount) * 100) : 0;
    const advancePaidPercent = loadingRequiredAdvance > 0 ? Math.min(100, (loadingAdvancePaid / loadingRequiredAdvance) * 100) : 0;

    const isAdvComplete = loadingRemainingAdvance <= 0.01;
    const isFullyPaid = isPurchaseBalanceCleared(outstandingBalance);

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
  }, [selected, selectedLoadingRecord, selectedOrderPayments, selectedLoadingDue, activeMode, isLocalSelected]);

  const {
    fromLoading,
    loadingPurchaseAmount,
    loadingRequiredAdvance,
    totalPaidSoFar,
    outstandingBalance,
    exRate,
    isAdvComplete,
    isFullyPaid,
    loadingRemainingAdvance,
    finalPurchaseAmount,
    totalRemainingAmount,
    paidPercent,
    advancePaidPercent
  } = orderDetails;

  // The server's own per-loading figures (value from the goods actually loaded, the advance allocated, what is payable): the amount offered for a
  // loading must be the amount the payment API will accept, so it comes from the same rules and not from a client-side estimate.
  const [dueLoadings, setDueLoadings] = useState<Record<string, { outstanding: number; value: number; advanceAllocated: number }>>({});
  const [dueReady, setDueReady] = useState(false);
  const pendingLoadingPick = React.useRef<string | null>(null);
  useEffect(() => {
    const onPay = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      pendingLoadingPick.current = d.loadingId ? String(d.loadingId) : null;
    };
    window.addEventListener("remaining-pay", onPay);
    return () => window.removeEventListener("remaining-pay", onPay);
  }, []);
  useEffect(() => {
    setDueReady(false);
    setDueLoadings({});
    setSelectedDueDetail(null);
    setSelectedDueError("");
    if (!(selected && activeMode === "remaining") || isLocalSelected) return;
    let cancelled = false;
    fetch(`/api/erp/purchases/remaining-due?orderNo=${encodeURIComponent(String(selected.purchase_order_no))}&includeSettled=1`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.ok) throw new Error(body?.error?.message || "Unable to load verified Remaining Payment details.");
        return body;
      })
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, { outstanding: number; value: number; advanceAllocated: number }> = {};
        const bill = (res?.data?.bills ?? []).find((row: any) => String(row.id) === String(selected.id));
        setSelectedDueDetail(bill || { id: String(selected.id), loadings: [] });
        for (const l of bill?.loadings ?? []) map[String(l.id)] = { outstanding: Number(l.outstanding || 0), value: Number(l.value || 0), advanceAllocated: Number(l.advanceAllocated || 0) };
        setDueLoadings(map);
      })
      .catch((err) => { if (!cancelled) setSelectedDueError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (!cancelled) setDueReady(true); });
    return () => { cancelled = true; };
  }, [selected?.id, selected?.purchase_order_no, activeMode, isLocalSelected, paymentsTick, selectedDueRetry]);

  // Fetch loaded container records for Remaining Payment mode
  useEffect(() => {
    if (selected && activeMode === "remaining") {
      setLoadingLoadingRecords(true);
      fetch(`/api/erp/purchases/loading-records?q=${selected.purchase_order_no}`, { credentials: "include" })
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

  // URL loading IDs are hints only. Never trust query-string quantities/prices
  // and never create synthetic loading rows for a financial payment.
  useEffect(() => {
    if (activeMode !== "remaining" || !selected || isLocalSelected || !dueReady) return;
    if (selectedLoadingDue) return;
    const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const urlLoadingIds = params.get("fromLoading") === "true" ? splitLoadingIds(params.get("loadingRecordId")) : [];
    const urlLoadingId = urlLoadingIds.find((id) => payableLoadingChoices.some((loading) => String(loading.id) === id)) || urlLoadingIds[0] || null;
    if (viewOnly) return;
    const requestedId = pendingLoadingPick.current || urlLoadingId;
    const choice = payableLoadingChoices.find((loading) => String(loading.id) === String(requestedId));
    const chosen = choice || (!requestedId && payableLoadingChoices.length === 1 ? payableLoadingChoices[0] : null);
    if (!chosen) return;
    pendingLoadingPick.current = null;
    const saved = registryLoadingRecords.find((item) => String(item.id) === String(chosen.id));
    // several containers of one entry: open them together (only those that belong to this bill)
    const group = !pendingLoadingPick.current && urlLoadingIds.length > 1 && urlLoadingIds.includes(String(chosen.id))
      ? urlLoadingIds.filter((id) => (selectedDueBill?.loadings ?? []).some((loading) => String(loading.id) === id))
      : [];
    setLoadingGroupIds(group);
    setSelectedLoadingRecord(saved || { id: chosen.id, loading_record_no: chosen.loadingNo, loaded_quantity: chosen.quantity });
    // Default to precisely what this saved loading (entry) still owes, not the full
    // booking balance. User can type a smaller partial payment if needed.
    const payable = group.length > 1
      ? payableLoadingChoices.filter((loading) => group.includes(String(loading.id))).reduce((sum, loading) => sum + Math.max(0, Number(loading.outstanding || 0)), 0)
      : Math.max(0, Number(chosen.outstanding || 0));
    const rate = Number(selectedDueBill?.exchangeRate || selected.exchange_rate || 1);
    setCalcAmount(payable.toFixed(4));
    setFinalPayment((payable * rate).toFixed(2));
  }, [activeMode, selected?.id, isLocalSelected, dueReady, registryLoadingRecords, selectedDueBill, selectedLoadingDue]);

  const handleSelectLoadingRecord = (lr: any) => {
    if (!selected) return;
    if (activeMode === "remaining" && !isLocalSelected) {
      const saved = payableLoadingChoices.find((loading) => String(loading.id) === String(lr?.id));
      if (!saved) return; // no payable quantity or settled batch: never open a full bill fallback
      setLoadingGroupIds([]);
      setSelectedLoadingRecord(lr);
      setCalcAmount(Number(saved.outstanding || 0).toFixed(4));
      setFinalPayment((Number(saved.outstanding || 0) * (Number(selectedDueBill?.exchangeRate || selected.exchange_rate || 1))).toFixed(2));
      return;
    }
    setSelectedLoadingRecord(lr);

    const poRow = selected || {};
    const finance = calcLoadingFinance(lr, poRow, poRow.form_data?.form || {});
    const loadedQty = lr.loaded_quantity ?? lr.report_payload?.loadedQuantity ?? lr.loadedQuantity ?? 0;
    const poAdvanceAmt = Number(poRow.advance_paid || poRow.form_data?.form?.advanceAmount || 0);
    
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
    const due = dueLoadings[String(lr?.id)];
    const payableNow = due ? due.outstanding : loadedRemainingUSD;
    setCalcAmount(payableNow.toFixed(4));
    setFinalPayment((payableNow * exRateVal).toFixed(2));
  };

  // a loading chosen on the "Bills waiting for Remaining Payment" list is selected here as soon as the bill's loadings and figures are in
  useEffect(() => {
    const want = pendingLoadingPick.current;
    if (!want || !selected || activeMode !== "remaining" || !dueReady) return;
    const lr = loadingRecords.find((r: any) => String(r.id) === want);
    if (lr && payableLoadingChoices.some((entry) => String(entry.id) === want)) {
      pendingLoadingPick.current = null;
      handleSelectLoadingRecord(lr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingRecords, dueReady, selected, activeMode, selectedDueBill]);

  const displayRows = useMemo(() => {
    if (activeMode !== "remaining") return filtered;

    // remainingLoadingRecords is only ever populated when arriving from the Loading Records
    // module with real loading-record data attached; on direct navigation (the normal case —
    // clicking the "Remaining" tab/menu item) it's empty, and there is nothing to enrich rows
    // with. Fall back to the already-correctly-filtered order list rather than silently
    // rendering zero rows.
    if (!remainingLoadingRecords.length) return filtered;

    const needle = query.trim().toLowerCase();
    const start = startDateFilter ? new Date(startDateFilter) : null;
    const end = endDateFilter ? new Date(endDateFilter) : null;
    if (start) start.setHours(0, 0, 0, 0);
    if (end) end.setHours(23, 59, 59, 999);

    return remainingLoadingRecords
      .map((loadingRecord: any) => {
        const linkedPo = orders.find((row) => {
          return row.id === loadingRecord.purchase_order_id
            || row.purchase_order_no === loadingRecord.purchase_order_no;
        });
        const nestedPo = loadingRecord.purchase_orders || {};
        const nestedFormData = nestedPo.form_data || {};
        const row = (linkedPo || {
          id: loadingRecord.purchase_order_id || loadingRecord.id,
          purchase_order_no: loadingRecord.purchase_order_no || loadingRecord.loading_record_no || "-",
          purchase_contract_no: nestedFormData?.form?.contractNo || "-",
          form_data: nestedFormData,
          country_id: loadingRecord.country_id || null,
          country_branch_id: loadingRecord.country_branch_id || null,
          city_branch_id: loadingRecord.city_branch_id || null,
          status: "Posted",
          ledger_posting_status: "Posted",
          payment_status: "Pending",
          advance_paid: nestedPo.advance_paid || 0,
          remaining_due: nestedPo.remaining_due || 0,
          order_total: nestedPo.order_total || 0,
          created_at: loadingRecord.loaded_at || loadingRecord.created_at || new Date().toISOString()
        }) as PurchaseOrderRow;

        const form = { ...(row.form_data?.form || {}) };
        if (!form.countryName && loadingRecord.countries?.name) form.countryName = loadingRecord.countries.name;
        if (!form.branchCountry && loadingRecord.countries?.name) form.branchCountry = loadingRecord.countries.name;
        if (!form.branchName && loadingRecord.city_branches?.name) form.branchName = loadingRecord.city_branches.name;
        if (!form.branchName && loadingRecord.country_branches?.name) form.branchName = loadingRecord.country_branches.name;
        if (!form.purchaseCurrency && loadingRecord.purchase_currency) form.purchaseCurrency = loadingRecord.purchase_currency;
        if (!form.currencyType && loadingRecord.purchase_currency) form.currencyType = loadingRecord.purchase_currency;
        if (!form.exchangeRate && loadingRecord.exchange_rate) form.exchangeRate = loadingRecord.exchange_rate;

        return {
          ...row,
          form_data: {
            ...(row.form_data || {}),
            form
          },
          country_id: loadingRecord.country_id || row.country_id,
          country_branch_id: loadingRecord.country_branch_id || row.country_branch_id,
          city_branch_id: loadingRecord.city_branch_id || row.city_branch_id,
          created_at: loadingRecord.loaded_at || loadingRecord.created_at || row.created_at,
          __rowKey: `${row.id}::loading::${loadingRecord.id}`,
          __loadingRecord: loadingRecord,
          __isLoadingBill: true
        } as PurchaseOrderRow & { __rowKey: string; __loadingRecord: any; __isLoadingBill: boolean };
      })
      .filter((row: any) => {
        if (countryFilter && rowCountryName(row) !== countryFilter) return false;
        if (branchFilter && rowBranchName(row) !== branchFilter) return false;
        if (currencyFilter && rowCurrency(row) !== currencyFilter) return false;

        const record = row.__loadingRecord || {};
        const rowDate = new Date(record.loaded_at || record.created_at || row.created_at || "");
        if (start && (Number.isNaN(rowDate.getTime()) || rowDate < start)) return false;
        if (end && (Number.isNaN(rowDate.getTime()) || rowDate > end)) return false;

        if (!needle) return true;
        const form = row.form_data?.form || {};
        return [
          row.purchase_order_no,
          row.purchase_contract_no,
          record.loading_record_no,
          record.container_number,
          record.loading_location,
          record.receiving_location,
          form.goodsName,
          form.purchaseAccountName,
          form.salesAccountName,
          rowCountryName(row),
          rowBranchName(row)
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      });
  }, [activeMode, branchFilter, countryFilter, currencyFilter, endDateFilter, filtered, orders, query, remainingLoadingRecords, startDateFilter]);

  const pageRows = useMemo(() => {
    return displayRows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
  }, [displayRows, pageIndex, pageSize]);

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
    if (cashLedger && !paymentSourceLedgerId && !paymentType) {
      setPaymentSourceLedgerId(ledgerId(cashLedger) || "");
      const name = ledgerName(cashLedger).toLowerCase();
      const code = ledgerCode(cashLedger).toLowerCase();
      if (name.includes("cash") || code.includes("cash")) {
        setPaymentType("cash");
        setRoznamchaType("Cash Book No.");
      } else {
        setPaymentType("bank");
        setRoznamchaType("Bank Book No.");
      }
    }
  }, [cashLedger, paymentSourceLedgerId, paymentType]);

  const selectedSourceLedger = useMemo(() => {
    return ledgers.find((l) => ledgerId(l) === paymentSourceLedgerId) || (!paymentType ? cashLedger : null) || null;
  }, [ledgers, paymentSourceLedgerId, cashLedger, paymentType]);


  const baseCurrency = useMemo(() => {
    if (selected) {
      const bookingCurrency = String(selected.countries?.currency_code ?? "").trim().toUpperCase();
      if ((selected as any).order_type === "purchase_booking" && /^[A-Z]{3}$/.test(bookingCurrency)) return bookingCurrency;
      return rowOfficeCurrency(selected);
    }

    if (selectedSourceLedger) {
      const ledgerCurrency = selectedSourceLedger.currency || "";
      if (ledgerCurrency) {
        return ledgerCurrency.toUpperCase();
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
  }, [selected, selectedSourceLedger, selectedForm, session]);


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

      // Never overwrite a user-entered partial batch amount when currency or
      // ledgers change. For Remaining Booking the saved loading is the source
      // of truth; query-string amounts may refer to the full contract.
      if (!(activeMode === "remaining" && !isLocalSelected && selectedLoadingDue)) {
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

      // Auto-resolve initial paymentDebitLedgerId for the selected order
      const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || "").trim());
      const f = selected.form_data?.form || {};
      const sCode = String(f.salesAccountNo || f.supplierAccountNo || f.supplierAccountCode || (selected as any).sales_account_no || (selected as any).supplier_account_no || "").trim().toLowerCase();
      const sName = String(f.salesAccountName || f.supplierName || f.supplierAccountName || (selected as any).supplier_name || "").trim().toLowerCase();

      let foundDebit = "";
      // 1. Direct match in loaded ledgers by account code or supplier name
      if (sCode || sName) {
        const matched = ledgers.find((l) => {
          const id = ledgerId(l);
          if (!id || !isUuid(id)) return false;
          const c = ledgerCode(l).toLowerCase();
          const n = ledgerName(l).toLowerCase();
          return (sCode && c === sCode) || (sName && n === sName) || (sCode && c.includes(sCode)) || (sName && n.includes(sName));
        });
        if (matched) foundDebit = ledgerId(matched) || "";
      }

      // 2. Fallback to candidate IDs only if verified in ledgers
      if (!foundDebit) {
        const candidateDebitIds = [
          (selected as any).supplier_ledger_id,
          (selected as any).supplierLedgerId,
          f.supplier_ledger_id,
          f.supplierLedgerId,
          f.salesAccountLedgerId,
          f.salesAccountId,
          f.supplierAccountId,
          f.purchaseAccountLedgerId,
          f.purchaseAccountId
        ].filter(Boolean);

        for (const cid of candidateDebitIds) {
          const matchedByCandidate = ledgers.find((l) => ledgerId(l) === String(cid));
          if (matchedByCandidate) {
            foundDebit = ledgerId(matchedByCandidate) || "";
            break;
          }
        }
      }

      // 3. Fallback to any liability/payable ledger
      if (!foundDebit) {
        const matchedPayable = ledgers.find((l) => {
          const id = ledgerId(l);
          if (!id || !isUuid(id)) return false;
          const n = ledgerName(l).toLowerCase();
          const type = String(l.account_type || l.nature || "").toLowerCase();
          return type.includes("liability") || type.includes("payable") || n.includes("payable") || n.includes("supplier") || n.includes("trade");
        }) || ledgers.find((l) => isUuid(ledgerId(l) || ""));
        if (matchedPayable) foundDebit = ledgerId(matchedPayable) || "";
      }
      if (foundDebit) {
        setPaymentDebitLedgerId(foundDebit);
      }
    }
  }, [selectedId, selected, baseCurrency, currency, getEffectiveRate, isSuperAdmin, ledgers, activeMode, isLocalSelected, selectedLoadingDue?.id]);

  // One-time batch prefill, after the parent order's normal currency sync.
  // A later manual partial amount remains untouched until the user switches
  // loading or an actual posted payment changes the authoritative due.
  const lastPreparedLoadingRef = React.useRef("");
  useEffect(() => {
    if (activeMode !== "remaining" || isLocalSelected || !selectedLoadingDue || !selected) {
      lastPreparedLoadingRef.current = "";
      return;
    }
    const key = `${selected.id}:${selectedLoadingDue.id}:${selectedLoadingDue.outstanding}`;
    if (lastPreparedLoadingRef.current === key) return;
    lastPreparedLoadingRef.current = key;
    const payable = Math.max(0, selectedLoadingDue.outstanding);
    const rate = Number(selectedDueBill?.exchangeRate || selected.exchange_rate || 1);
    setCalcAmount(payable.toFixed(4));
    setFinalPayment((payable * rate).toFixed(2));
  }, [activeMode, selectedId, isLocalSelected, selectedLoadingDue?.id, selectedLoadingDue?.outstanding, selectedDueBill?.exchangeRate]);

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

  // Load custom select options for CR Account (Payment Source: Cash / Bank)

  const showManualPurchaseFx = supportsExactPurchaseAllocation({
    bookingSettlement: Boolean(selected && !isLocalPurchaseRecord(selected) && (selected as any).order_type === "purchase_booking"
      && ["advance", "remaining", "credit", "endorsement"].includes(activeMode)),
    billCurrency: selected?.currency_code,
    calculatorCurrency: selected?.form_data?.form?.currencyType || selected?.form_data?.form?.currency || selected?.currency_code,
    tenderCurrency: currency,
    localCurrency: baseCurrency,
  });
  const savedManualFx = manualPurchaseFx && manualPurchaseFx.orderId === selected?.id ? manualPurchaseFx : null;
  const effectiveInputRate = showManualPurchaseFx ? savedManualFx?.rate ?? "" : exchangeRate;
  const billOperator: "mul" | "div" = billDividesByRate(selected?.form_data?.goodsEntries, (selected?.form_data?.form || {}) as Record<string, any>) ? "div" : "mul";
  useEffect(() => { setCalcOp(billOperator); }, [selectedId, billOperator]);
  const effectiveInputOperator = showManualPurchaseFx ? savedManualFx?.operator ?? billOperator : calcOp;
  const exactAllocation = showManualPurchaseFx ? exactPurchaseAllocation({
    amount: calcAmount, manualRate: effectiveInputRate, operator: effectiveInputOperator,
    billCurrency: selected?.currency_code, tenderCurrency: currency,
  }) : null;

  // Calculate dynamic currency values
  const isPOCurrencyLocal = useMemo(() => {
    const poCurr = (selected?.currency_code || "USD").toUpperCase();
    return poCurr === baseCurrency.toUpperCase();
  }, [selected?.currency_code, baseCurrency]);

  const showCalcPanel = useMemo(() => {
    return currency !== (selected?.currency_code || "USD") || currency !== baseCurrency;
  }, [currency, selected?.currency_code, baseCurrency]);

  // Local-currency payment (payment currency = PO currency = local currency): no exchange rate or conversion helper; the amount is typed directly.

  const calcFinal = useMemo(() => {
    if (showManualPurchaseFx) return exactAllocation?.amountLocal ?? 0;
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
  }, [showCalcPanel, calcAmount, exchangeRate, calcOp, isPOCurrencyLocal, showManualPurchaseFx, exactAllocation?.amountLocal]);

  // Derive target numeric payment amount
  const amount = useMemo(() => {
    if (showCalcPanel && calcFinal !== null) return calcFinal;
    return Number(finalPayment || 0);
  }, [showCalcPanel, calcFinal, finalPayment]);


  // Endorsement / Advance / Remaining open as ONE in-page document instead of the 4-tab modal. `overLimit` is reported by that document
  // (the typed amount is more than the remaining balance); the payment API enforces the same rule, this only stops the click earlier.
  // every bill opens on the same bill page from every list, Final and History too (owner, 1-Jan-2027)
  const docMode = Boolean(selected);
  // The document replaces the register in place. Focus its real mount target
  // after a bill/batch changes; a timer targeting a missing id left short batch
  // selectors above the retained scroll position and made Journal look inert.
  useEffect(() => {
    if (!docMode) return;
    const panel = document.getElementById("ledger-cash-entry-section");
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [docMode, selectedId, selectedLoadingDue?.id]);
  const [, setOverLimit] = useState(false);
  useEffect(() => {
    if (!docMode) setOverLimit(false);
  }, [docMode, selectedId]);


  // Dynamic double entry preview values


  // Suggested values to make input easier
  const suggestedAdvance = useMemo(() => {
    if (!selected) return 0;
    const form = selected.form_data?.form || {};
    const totalPrice = selected.form_data?.goodsEntries?.length
      ? selected.form_data.goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || 0), 0)
      : Number(form.totalAmount || 0);
    const advancePercent = Number(form.advancePercent || 0);
    const requiredAdvanceBC = (totalPrice * advancePercent) / 100;
    const paidAdvanceBC = Number(selected.advance_paid || 0);
    return Math.max(0, requiredAdvanceBC - paidAdvanceBC);
  }, [selected]);

  // Final Action POST handler

  const ledgerAccount = (ledger: any): BillAccount & { id: string } => ({
    id: ledgerId(ledger) || "", no: ledgerCode(ledger), name: ledgerName(ledger), company: ledger?.companyName ?? ledger?.company_name ?? "",
    type: String(ledger?.accountKind || ledger?.account_type || ledger?.accountType || ledger?.nature || ledger?.type || ""),
    branch: ledger?.cityBranchName ?? ledger?.city_branch_name ?? ledger?.countryBranchName ?? ledger?.country_branch_name ?? ledger?.branchName ?? ledger?.branch_name ?? "",
    currency: ledgerCurrency(ledger) || "", balance: Number(ledger?.currentBalance ?? ledger?.current_balance ?? ledger?.balance ?? 0) || 0,
  });

  /** The supplier account this bill was posted to: the locked DR account of every payment. */
  function billPartyLedger() {
    if (!selected) return null;
    const form = (selected.form_data?.form || {}) as Record<string, any>;
    const row = selected as any;
    return findPartyLedger(ledgers as any[], {
      ids: [row.form_data?.transferTrace?.creditLedgerId, row.supplier_ledger_id, row.supplierLedgerId, form.supplier_ledger_id, form.supplierLedgerId, form.salesAccountLedgerId, form.salesAccountId, form.supplierAccountId, form.salesAccountNo],
      codes: [form.salesAccountNo, form.supplierAccountNo, form.supplierAccountCode, row.sales_account_no, row.supplier_account_no],
      names: [form.salesAccountName, form.supplierName, form.supplierAccountName, row.supplier_name],
    }, { id: ledgerId, accountIds: ledgerAccountIds, code: ledgerCode, name: ledgerName })
      ?? savedPartyLedger([row.form_data?.transferTrace?.creditLedgerId, row.supplier_ledger_id, form.supplier_ledger_id, form.salesAccountLedgerId], form.salesAccountNo || row.sales_account_no, form.salesAccountName || form.supplierName);
  }

  /** Accounts the money can be paid from: this bill's branch, the matching kind (bank / cash) first. */
  function paymentAccounts(category: PaymentCategory, partyId?: string | null) {
    const row = selected as any;
    const scope = (l: any) => [l.country_id ?? l.countryId, l.country_branch_id ?? l.countryBranchId, l.city_branch_id ?? l.cityBranchId].map((id) => id || "").join("|");
    const bill = [row?.country_id, row?.country_branch_id, row?.city_branch_id].map((id) => id || "").join("|");
    const usable = (ledgers as any[]).filter((l) => ledgerId(l) && ledgerId(l) !== partyId);
    const sameBranch = usable.filter((l) => scope(l) === bill);
    const sameCountry = usable.filter((l) => !(l.country_id ?? l.countryId) || (l.country_id ?? l.countryId) === row?.country_id);
    const wanted = category === "cash" ? /cash|petty/i : category === "bank" ? /bank|current account/i : null;
    const first = (l: any) => wanted && wanted.test(`${ledgerCode(l)} ${ledgerName(l)} ${l.account_type ?? ""} ${l.type ?? ""} ${l.category ?? ""}`) ? 0 : 1;
    return (sameBranch.length ? sameBranch : sameCountry.length ? sameCountry : usable)
      .sort((a, b) => first(a) - first(b) || ledgerName(a).localeCompare(ledgerName(b))).map(ledgerAccount);
  }

  /** Save from the New / Edit window. The amount is always in the bill's own currency; the ledger is posted in the branch currency. */
  async function postBillEntry(values: PaymentEntryValues, context: { another: boolean; bill: BillPaymentBill; party: any; loadingId: string; members?: Array<{ id: string; loadingNo: string; outstanding: number }>; replaces: { id: string; date: string } | null }) {
    if (!selected || processingPayment) return false;
    const { bill } = context;
    setProcessingPayment(true);
    setPaymentError("");
    setPaymentSuccess("");
    if (!paymentIdempotencyKeyRef.current) paymentIdempotencyKeyRef.current = newUuid();
    let postedParts = 0;
    try {
      const sameCurrency = bill.billCurrency === bill.finalCurrency;
      // One entry = all containers of the loading. The server ties each Remaining payment to ONE saved loading, so the entry's payment is
      // posted per container, each for exactly its own share (paying the whole outstanding pays every container's own outstanding).
      const parts = context.members && context.members.length > 1 && !context.replaces
        ? splitAcrossMembers(context.members, values.amount)
        : [{ id: context.loadingId, amount: values.amount }];
      if (parts.length === 0 || parts.some((part) => !(part.amount > 0))) throw new Error(tGlobal(currentLanguage, "bpe.bad_amount", "Write the amount with up to four decimals and a correct rate."));
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const exact = !sameCurrency && !isLocalSelected ? exactPurchaseAllocation({
          amount: String(part.amount), manualRate: String(values.rate), operator: values.operator, billCurrency: bill.billCurrency, tenderCurrency: bill.finalCurrency,
        }) : null;
        if (!sameCurrency && !isLocalSelected && !exact) throw new Error(tGlobal(currentLanguage, "bpe.bad_amount", "Write the amount with up to four decimals and a correct rate."));
        const local = Math.round(part.amount * (sameCurrency ? 1 : bill.factor) * 10000) / 10000;
        const payload = {
          purchaseOrderId: selected.id, purchaseOrderNo: selected.purchase_order_no, kind: bill.kind,
          debitLedgerId: ledgerId(context.party), creditLedgerId: values.accountId,
          currencyCode: bill.finalCurrency, exchangeRate: sameCurrency ? 1 : bill.factor, amount: local, amountLocal: local, ...(exact ?? {}),
          narration: values.entry.remarks || undefined,
          entryDate: values.date,
          referenceNo: values.entry.reference || values.entry.number || undefined,
          entry: values.entry,
          ...(context.replaces ? { replacePaymentId: context.replaces.id } : {}),
          typeDetails: { ...(values.entry.bankId ? { bankId: values.entry.bankId } : {}), ...(part.id ? { loadingRecordId: part.id } : {}) },
          countryId: selected.country_id || null, countryBranchId: selected.country_branch_id || null, cityBranchId: selected.city_branch_id || selected.country_branch_id || null,
        };
        const formData = new FormData();
        formData.append("payload", JSON.stringify(payload));
        if (!paymentPartKeysRef.current[i]) paymentPartKeysRef.current[i] = i === 0 ? paymentIdempotencyKeyRef.current : newUuid();
        const res = await fetch(`/api/erp/purchases/orders/${selected.id}/payments${part.id ? "?fromLoading=true" : ""}`, {
          method: "POST", body: formData, credentials: "include", headers: { "X-Idempotency-Key": paymentPartKeysRef.current[i] },
        });
        const body = await res.json();
        if (!res.ok || body?.ok === false) throw new Error(body?.error?.message ?? body?.message ?? "");
        postedParts += 1;
      }
      paymentIdempotencyKeyRef.current = "";
      paymentPartKeysRef.current = [];
      setPaymentSuccess(context.replaces ? tGlobal(currentLanguage, "bpe.saved_edit", "The payment entry was corrected.") : tGlobal(currentLanguage, "bpe.saved", "The payment entry was saved."));
      if (!context.another) setEntryWindow(null);
      if (context.loadingId) { setDueReady(false); setSelectedDueDetail(null); setDueLoadings({}); setRegistryDueReady(false); setRegistryDueBills([]); }
      setPaymentsTick((n) => n + 1);
      await loadOrders();
      return true;
    } catch (err: any) {
      setPaymentError(err?.message || tGlobal(currentLanguage, "bpe.not_saved", "The payment was not saved. Please try again."));
      if (postedParts > 0) {
        // some containers were already paid: show the new balances so a retry pays only what is still owed
        paymentIdempotencyKeyRef.current = "";
        paymentPartKeysRef.current = [];
        setDueReady(false); setSelectedDueDetail(null); setDueLoadings({}); setRegistryDueReady(false); setRegistryDueBills([]);
        setPaymentsTick((n) => n + 1);
      }
      return false;
    } finally {
      setProcessingPayment(false);
    }
  }

  const renderRow = (row: PurchaseOrderRow, index: number) => {
    const calcs = resolvePurchaseCalculations(row);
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

    const billNo = row.purchase_order_no ? `P#${row.purchase_order_no}` : (form.billNo || form.contractNo || `P#${index + 1}`);
    const type = form.orderType || form.type || "B";
    const branchName = rowBranchName(row) || "—";
    const branchCode = (row.audit?.branchCode || form.branchCode || (branchName || "—")).toUpperCase();
    const countryName = rowCountryName(row) || "—";
    const countryCode = (getCountryCode(countryName) || countryName || "").toUpperCase();

    const rawDate = form.purchaseDate || form.bookingDate || row.created_at;
    const dateStr = rawDate
      ? new Date(rawDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })
      : "—";

    const partyName = form.supplierName || form.salesAccountName || form.salesCompanyName || form.partyName || "—";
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
      module: "purchase",
      record: row,
      referenceDate: new Date(),
      preferredKind: ["advance", "endorsement", "credit", "remaining", "final"].includes(activeMode) ? (activeMode as any) : undefined
    });
    const dueDateStr = dueTracking.agreedDueDate
      ? new Date(`${dueTracking.agreedDueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })
      : tGlobal(currentLanguage, "paytrack.due_date_not_set", "Due Date Not Set");

    const pCode = form.purchaseAccountNo || form.pCode || form.purchaseCode || "";
    const sCode = form.salesAccountNo || form.sCode || form.salesCode || "";
    const route = transport.shippingLine || transport.route || form.route || "";
    const loadingCountry = transport.loadingCountry || form.loadingCountry || "";
    const loadingPort = transport.loadingPort || form.loadingPort || "";
    const loadingDate = transport.loadingDate || form.loadingDate || "";
    const receivingCountry = transport.receivingCountry || form.receivingCountry || countryName;
    const receivingPort = transport.receivingPort || form.receivingPort || "";
    const receivingDate = transport.receivedDate || form.receivedDate || transport.arrivalDate || "";

    const rowBgClass = isSelected
      ? "bg-blue-50/90 dark:bg-blue-950/40"
      : index % 2 === 0
      ? "bg-white dark:bg-[#0c1427]"
      : "bg-slate-50/70 dark:bg-[#080e1d]";

    return (
      <React.Fragment key={rowKey}>
        <tr
          className={cn(
            "border-b border-slate-150 dark:border-slate-800/80 text-[12.5px] font-semibold text-slate-800 dark:text-slate-200 hover:bg-blue-50/60 dark:hover:bg-blue-900/20 transition cursor-pointer",
            rowBgClass
          )}
          onClick={() => setExpandedIds((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))}
        >
          {/* 1. BILL # & Pay S/N */}
          <td className="py-3 px-3 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  viewBill(row.id);
                }}
                className="text-[#2563eb] dark:text-blue-400 font-extrabold hover:underline font-mono text-[13px] text-left"
              >
                {billNo}
              </button>
              <div className="flex items-center gap-1 mt-0.5">
                {(row as any).order_type === "local_purchase" ? (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 whitespace-nowrap">
                    Local Purchase
                  </span>
                ) : (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800 whitespace-nowrap">
                    Purchase Booking
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                {row.super_admin_serial_number || `PAY-${String(index + 1).padStart(4, "0")}`}
              </span>
            </div>
          </td>

          {/* 2. TYPE */}
          <td className="py-3 px-2 text-center font-bold text-[12px] border-r border-slate-200/80 dark:border-slate-800">
            {(row as any).order_type === "local_purchase" ? (
              <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">Local</span>
            ) : (
              <span className="text-blue-700 dark:text-blue-400 font-extrabold">{type || "Booking"}</span>
            )}
          </td>

          {/* 3. BRANCH CODE */}
          <td className="py-3 px-2.5 font-mono font-bold whitespace-nowrap text-[12.5px] border-r border-slate-200/80 dark:border-slate-800">{branchCode}</td>

          {/* 4. COUNTRY CODE */}
          <td className="py-3 px-2.5 font-bold whitespace-nowrap text-[12.5px] border-r border-slate-200/80 dark:border-slate-800">{countryCode}</td>

          {/* 5. DATE */}
          <td className="py-3 px-2.5 whitespace-nowrap font-mono text-[12.5px] text-slate-600 dark:text-slate-300 border-r border-slate-200/80 dark:border-slate-800">{dateStr}</td>

          {/* 6. A/C / PARTY & STATUS BADGE */}
          <td className="py-3 px-3 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-slate-900 dark:text-white text-[13px]">{partyName}</span>
              {(() => {
                const isCreditBill = (activeMode as string) === "credit" || String(form.paymentType || form.paymentCondition || "").toLowerCase().includes("credit");
                const rowRemainingDue = Number(row.remaining_due ?? (calcs.totalPurchaseFC - Number(row.advance_paid || 0)));
                const rowActualPaid = isCreditBill ? Number(row.advance_paid || 0) : calcs.advanceAmountFC;

                if (isCreditBill) {
                  if (rowActualPaid > 0 && isPurchaseBalanceCleared(rowRemainingDue)) {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Paid
                      </span>
                    );
                  }
                  if (rowActualPaid > 0 && !isPurchaseBalanceCleared(rowRemainingDue)) {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 shrink-0 whitespace-nowrap">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        Partial
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-purple-50 text-purple-700 border border-purple-200/80 dark:bg-purple-950/40 dark:text-purple-400 shrink-0 whitespace-nowrap">
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
                      Transferred / Credit Due
                    </span>
                  );
                }

                if (isPosted || (calcs.advanceAmountFC > 0 && isPurchaseBalanceCleared(calcs.remainingPurchaseFC))) {
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Paid
                    </span>
                  );
                }
                if (calcs.advanceAmountFC > 0 && calcs.remainingPurchaseFC > 0) {
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 shrink-0 whitespace-nowrap">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      Partial
                    </span>
                  );
                }
                return (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-400 shrink-0 whitespace-nowrap">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                    Pending
                  </span>
                );
              })()}
            </div>
          </td>

          {/* 7. GOODS NAME */}
          <td
            className="py-3 px-3 border-r border-slate-200/80 dark:border-slate-800 text-[12.5px] max-w-[200px] w-[200px]"
            onClick={(e) => e.stopPropagation()}
          >
            <GoodsPopoverCell
              goods={goods.length > 0 ? goods : goodsName}
              fallbackName={form.goodsName || form.productName || "—"}
              maxWidthClass="max-w-[170px]"
            />
          </td>

          {/* 8. QTY */}
          <td className="py-3.5 px-2.5 text-right font-mono font-bold border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">{totalQty.toLocaleString()}</td>

          {/* 9. GROSS WEIGHT */}
          <td className="py-3.5 px-2.5 text-right font-mono font-bold border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">{grossWeight.toLocaleString()}</td>

          {/* 10. NET WEIGHT */}
          <td className="py-3.5 px-2.5 text-right font-mono font-bold border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">{netWeight.toLocaleString()}</td>

          {/* 11. TOTAL PURCHASE AMOUNT (ORIGINAL CURRENCY) */}
          <td className="py-3.5 px-3 text-right font-mono font-bold whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">
            {calcs.totalPurchaseFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
            <span className="inline-block px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[11px] uppercase">{calcs.purchCurr}</span>
          </td>

          {/* 12. ADVANCE % */}
          <td className="py-3.5 px-2 text-center font-mono font-bold text-[12.5px]">
            {calcs.advancePercent.toFixed(2)}%
          </td>

          {/* 13. PURCHASE ADVANCE AMOUNT (ORIGINAL CURRENCY) */}
          <td className="py-3.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">
            {calcs.advanceAmountFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
            <span className="inline-block px-1 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] uppercase">{calcs.purchCurr}</span>
          </td>

          {/* 14. REMAINING PURCHASE AMOUNT (ORIGINAL CURRENCY) */}
          <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">
            {calcs.remainingPurchaseFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
            <span className="inline-block px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[11px] uppercase">{calcs.purchCurr}</span>
          </td>

          {/* 15. PAYMENT DUE TRACKING & DUE DATE */}
          <td className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[11.5px]">
            <div className="flex flex-col gap-0.5 items-start">
              <span className={cn("font-bold font-mono inline-flex items-center gap-1", dueTracking.agreedDueDate ? "text-slate-800 dark:text-slate-200" : "text-slate-400 italic text-[11px]")}>
                <Calendar className="h-3 w-3 text-slate-400" />
                {dueDateStr}
              </span>
              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                {dueTracking.isDueToday ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 whitespace-nowrap">
                    {tGlobal(currentLanguage, "paytrack.due_today", "Due Today")}
                  </span>
                ) : dueTracking.isOverdue ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 whitespace-nowrap">
                    {dueTracking.overdueDays}d {tGlobal(currentLanguage, "paytrack.overdue", "Overdue")}
                  </span>
                ) : dueTracking.isUpcoming ? (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 whitespace-nowrap">
                    {dueTracking.daysRemaining}d {tGlobal(currentLanguage, "paytrack.days_remaining", "Remaining")}
                  </span>
                ) : null}

                <span className={cn(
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
                </span>
              </div>
            </div>
          </td>

          {/* 16. EXCHANGE RATE */}
          <td className="py-3.5 px-2 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400 border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">
            {calcs.exRate.toFixed(4)}
          </td>

          {/* 17. FINAL CURRENCY (BRANCH) */}
          <td className="py-3.5 px-2 text-center font-mono font-bold border-r border-slate-200/80 dark:border-slate-800 text-[12px]">{calcs.finalCurr}</td>

          {/* 18. FINAL ADVANCE AMOUNT (BRANCH CURRENCY) */}
          <td className="py-3.5 px-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 text-[12.5px]">
            {calcs.advanceAmountLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </td>

          {/* 19. P CODE */}
          <td className="py-3.5 px-2 font-mono text-[11.5px] font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800">
            {pCode}
          </td>

          {/* 20. S CODE */}
          <td className="py-3 px-2 font-mono text-[11px] font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800">
            {sCode}
          </td>

          {/* 21. ROUTE */}
          <td className="py-3 px-2 whitespace-nowrap font-medium border-r border-slate-200/80 dark:border-slate-800">{route}</td>

          {/* 22. LOADING COUNTRY */}
          <td className="py-3 px-2 whitespace-nowrap font-medium border-r border-slate-200/80 dark:border-slate-800">{tData(loadingCountry, currentLanguage)}</td>

          {/* 23. LOADING PORT */}
          <td className="py-3 px-2 whitespace-nowrap font-medium border-r border-slate-200/80 dark:border-slate-800">{tData(loadingPort, currentLanguage)}</td>

          {/* 24. LOADING DATE */}
          <td className="py-3 px-2 whitespace-nowrap font-mono border-r border-slate-200/80 dark:border-slate-800">{loadingDate}</td>

          {/* 25. RECEIVING COUNTRY */}
          <td className="py-3 px-2 whitespace-nowrap font-medium border-r border-slate-200/80 dark:border-slate-800">{tData(receivingCountry, currentLanguage)}</td>

          {/* 26. RECEIVING PORT */}
          <td className="py-3 px-2 whitespace-nowrap font-medium border-r border-slate-200/80 dark:border-slate-800">{tData(receivingPort, currentLanguage)}</td>

          {/* 27. RECEIVING DATE */}
          <td className="py-3 px-2 whitespace-nowrap font-mono border-r border-slate-200/80 dark:border-slate-800">{receivingDate}</td>

          {/* 28. ACTION */}
          <td className="py-3 px-2 text-center" onClick={(e) => e.stopPropagation()}>
            <ViewportActionMenu
              ariaLabel={translateHeader(currentLanguage, "Row actions")}
              buttonClassName="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 transition text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 shadow-sm"
              trigger={<MoreVertical className="h-3.5 w-3.5" />}
              menuClassName="font-semibold p-1 w-48 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg"
            >
              {(close) => (
                <div className="py-1 text-xs">
                  {activeMode !== "advance_completed" && (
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
                      viewBill(row.id);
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
                selectOrder={(id: string) => {
                  selectOrder(id);
                }}
                expandedIds={expandedIds}
                setExpandedIds={setExpandedIds}
                logClientError={logClientError}
                onOpenFullBill={() => viewBill(row.id)}
                loadingRemainingLoadingRecords={loadingRemainingLoadingRecords}
                onPrintPaymentVoucher={openPostedPurchaseVoucher}
              />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  // getTableHeader hoisted to module scope (getPurchaseOrderTableHeader) to avoid
  // a webpack chunk-splitting bug where the in-component const became undefined.

  return (
    <div data-responsive-tables dir={isRtl ? "rtl" : "ltr"} className={cn("flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950", isRtl ? "text-right" : "text-left")}>
      <TableCellLabeler />
      {docMode ? null : (activeMode === "remaining" && !paymentPage) ? (
        // Owner-approved 1:1 screenshot restyle — mode="remaining" only (the route
        // this ships on: /dashboard/purchase/purchase-payments). Every other mode
        // keeps rendering the unchanged header/filters/table JSX below. The modals
        // further down (big detail modal, Open Full Bill, Add Payment Method,
        // filter modal) are OUTSIDE this conditional and stay driven by the exact
        // same shared state (selectedId/selected, viewingRow, etc.) regardless of
        // which table UI is showing, so "View Full Details" still opens the real,
        // unchanged detail modal.
        <PurchasePaymentJournalRemainingView
          layout={approvedLayout || paymentPage ? "approved" : "legacy"}
          headerKind={paymentPage ? "module" : "purchase-payments"}
          lang={currentLanguage}
          session={session}
          isSuperAdmin={isSuperAdmin}
          orders={source ? orders.filter((r) => source === "local" ? isLocalPurchaseRecord(r) : !isLocalPurchaseRecord(r)) : orders}
          source={source}
          ledgers={ledgers}
          baseCurrency={baseCurrency}
          countryOptions={countryOptions}
          branchOptions={branchOptions}
          onOpenFullDetails={(orderId) => selectOrder(orderId)}
          onPrintReceipt={(payment) => void openPostedPurchaseVoucher(payment.purchase_order_id, payment.id)}
          onDownloadPdf={(orderRow) => handleOpenA4PDF(orderRow, true)}
          onPrintJournal={() => void printPaymentJournal({
            kind: "purchase",
            rows: filtered as Record<string, unknown>[],
            lang: currentLanguage,
            title: translateHeader(currentLanguage, "Purchase Payments Journal"),
            modeLabel: String(mode).toUpperCase(),
            filters: [],
            countryId: erpScope.lockedCountryId,
            countryBranchId: erpScope.lockedCountryBranchId,
            cityBranchId: erpScope.lockedCityBranchId,
            countryName: erpScope.countryName,
            branchName: erpScope.branchDisplayName,
            printedBy: erpScope.userName,
            reportPeriod: null,
          })}
          onExportJournal={() => exportRows(filtered, activeMode, currentLanguage)}
        />
      ) : (
      <>
      {/* Approved payment-page header (title, page toolbar, yellow summary · blue payment types · green countries). The toolbar wraps this
          page's EXISTING search, Filters panel, date range, refresh, print and export handlers; the payment-type rows link to the existing routes. */}
      <PaymentModuleHeader
        module="purchase"
        title={translateHeader(currentLanguage, ({ advance: "Advance Payment", advance_completed: "Advance Payment", endorsement: "Endorsement Payment", credit: "Credit Payment", charges: "Credit Payment", remaining: "Remaining Payment", history: "Purchase Payment History", final: "Final Payment" } as Record<string, string>)[activeMode] ?? "Purchase Payments")}
        activeKey={activeMode === "credit" ? "credit" : activeMode === "advance_completed" ? "advance" : activeMode}
        rows={moduleRows}
        source={source ?? (sourceFilter === "purchase_booking" ? "booking" : sourceFilter === "local_purchase" ? "local" : undefined)}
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
        summaryBillCounts={billSummaryCounts}
        advanceCards={advanceCardData}
        branchScopeInfo={{
          countryCode: erpScope.countryName ? (getCountryCode(erpScope.countryName) || erpScope.countryName).toUpperCase() : (erpScope.isSuperAdmin ? "ALL" : undefined),
          branchCode: erpScope.branchDisplayName ? erpScope.branchDisplayName.toUpperCase() : (erpScope.isSuperAdmin ? "ALL BRANCHES" : undefined),
          userCode: erpScope.userId ? String(erpScope.userId).slice(0, 8).toUpperCase() : (erpScope.isSuperAdmin ? "SA-001" : undefined),
          userName: erpScope.userName || (erpScope.isSuperAdmin ? "Super Admin" : undefined),
          role: (erpScope.role || erpScope.roles?.[0] || (erpScope.isSuperAdmin ? "SUPER_ADMIN" : "USER")).toUpperCase(),
        }}
        toolbar={
          <>
            <PapSearch
              value={query}
              onChange={(v) => { setQuery(v); setPageIndex(0); }}
              placeholder={translateHeader(currentLanguage, "Search")}
            />
            <button type="button" className="dgt-pa-ctrl" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
              <SlidersHorizontal aria-hidden="true" />
              {translateHeader(currentLanguage, "Filters")}{activeFiltersCount ? <span dir="ltr">({activeFiltersCount})</span> : null}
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
                { key: "print", label: translateHeader(currentLanguage, "Print") + " / PDF", icon: <Printer />, onClick: () => void printPaymentJournal({
                  kind: "purchase",
                  rows: filtered as Record<string, unknown>[],
                  lang: currentLanguage,
                  title: translateHeader(currentLanguage, "Purchase Payments Journal"),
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
                { key: "bank", label: translateHeader(currentLanguage, "Banking Balance"), icon: <Landmark />, onClick: () => { const el = document.getElementById("ledger-cash-entry-section"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); } },
              ]}
            />
          </>
        }
      />

      {/* ── Search & Filter Popup Modal (Matching Reference Screenshot) ── */}
      <PaymentJournalV2FilterModal
        isOpen={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        country={countryFilter}
        onCountryChange={(val) => {
          setCountryFilter(val);
          setPageIndex(0);
        }}
        countryOptions={saCountries.map((c: any) => ({ label: tData(c.name, currentLanguage), value: c.name || c.id }))}
        branch={branchFilter}
        onBranchChange={(val) => {
          setBranchFilter(val);
          setPageIndex(0);
        }}
        branchOptions={saBranches.map((b: any) => ({ label: tData(b.name, currentLanguage), value: b.name || b.id }))}
        city={cityFilter}
        onCityChange={(val) => {
          setCityFilter(val);
          setPageIndex(0);
        }}
        status={draftFilter}
        onStatusChange={(val) => {
          setDraftFilter(val);
          setPageIndex(0);
        }}
        dateRange={{ from: startDateFilter || null, to: endDateFilter || null }}
        onDateRangeChange={(from, to) => {
          setStartDateFilter(from);
          setEndDateFilter(to);
          setPageIndex(0);
        }}
        searchQuery={query}
        onSearchQueryChange={(val) => {
          setQuery(val);
          setPageIndex(0);
        }}
        partyLabel="Supplier"
        partyValue={partyFilter}
        onPartyValueChange={(val) => {
          setPartyFilter(val);
          setPageIndex(0);
        }}
        partyOptions={supplierOptions}
        onReset={reset}
        onApply={() => setFiltersOpen(false)}
      />

      {error && (
        <div className="mx-6 my-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-400">
          {error}
        </div>
      )}

      {receiptError && <p role="alert" className="mx-6 my-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{receiptError}</p>}

      {activeMode === "remaining" && paymentSuccess && !selected && (
        <div role="status" className="mx-6 my-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {paymentSuccess}
          <a className="ms-3 underline" href={withPaymentSource("/dashboard/journal/purchase-order-payment/final", source)}>{translateHeader(currentLanguage, "Final Payment")}</a>
        </div>
      )}

      {/* ── 3-State Source Table Component (All Sources, Purchase Booking with Same-Row Loading/Receiving, Local Purchase) ── */}
      {activeMode === "final" && sourceFilter !== "local_purchase" ? (
        <FinalPaymentReconciliation
          rows={displayRows} dueBills={registryDueBills} loadingRecords={registryLoadingRecords} ready={registryDueReady} error={error}
          sourceFilter={sourceFilter} sourceLocked={Boolean(lockedSource)} onSourceChange={setSourceFilter} lang={currentLanguage}
          onOpenFullBill={(row: any) => viewBill(row.id)} onPrintStatement={(row: any) => {
            const r = finalPaymentReconciliation(row, registryDueBills.find(bill => String(bill.id) === String(row.id)));
            const tr = (key: string, fallback: string) => tGlobal(currentLanguage, key, fallback);
            const money = (amount: number) => `${r.currency} ${amount.toLocaleString(currentLanguage, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            void openScopedGenericReport({
              title: translateHeader(currentLanguage, "Final Payment"), subtitle: `${r.billNo} · ${r.supplier}`,
              lang: currentLanguage, orientation: "portrait",
              countryId: row.country_id || erpScope.lockedCountryId,
              countryBranchId: row.country_branch_id || erpScope.lockedCountryBranchId,
              cityBranchId: row.city_branch_id || erpScope.lockedCityBranchId,
              countryName: row.country_name || erpScope.countryName, branchName: r.branch,
              currency: r.currency, printedBy: erpScope.userName,
              summary: {
                [tr("rdue.col_bill_total", "Bill Total")]: money(r.total),
                [tr("ppe.f_advance_paid", "Total Advance Paid")]: money(r.advancePaid),
                [`${tr("ppe.kind_advance", "Advance")} · ${tr("ppe.f_balance", "Balance")}`]: money(r.afterAdvance),
                [tr("ppe.f_remaining_paid", "Total Remaining Paid")]: money(r.remainingPaid),
                [tr("ppe.f_total_paid", "Total Paid")]: money(r.totalPaid),
                [tr("ppe.f_balance", "Balance")]: money(r.outstanding),
              },
              filters: [
                { label: translateHeader(currentLanguage, "Date"), value: r.date },
                { label: translateHeader(currentLanguage, "DR Account"), value: row.purchase_account_no || row.form_data?.form?.purchaseAccountNo || "—" },
                { label: translateHeader(currentLanguage, "CR Account"), value: row.sales_account_no || row.form_data?.form?.salesAccountNo || "—" },
                { label: tr("plr.history_title", "Loading History"), value: tr("rdue.status_paid", "Paid in full") },
              ],
              columns: [
                { key: "loadingNo", label: tr("rdue.col_loading_no", "Loading No.") },
                { key: "container", label: tr("rdue.col_container", "Container") },
                { key: "quantity", label: translateHeader(currentLanguage, "Quantity"), align: "right" },
                { key: "value", label: tr("rdue.col_value", "Value"), align: "right" },
                { key: "advanceAllocated", label: tr("rdue.col_adv_alloc", "Advance Allocated"), align: "right" },
                { key: "paid", label: tr("ppe.f_remaining_paid", "Total Remaining Paid"), align: "right" },
                { key: "outstanding", label: tr("ppe.f_balance", "Balance"), align: "right" },
              ],
              rows: r.completed.map(entry => ({ ...entry, loadingNo: entry.loadingNo || entry.id, value: money(Number(entry.value)), advanceAllocated: money(Number(entry.advanceAllocated)), paid: money(Number(entry.paid)), outstanding: money(Number(entry.outstanding)) })),
            });
          }}
        />
      ) : <SourceFilteredTable
        sourceFilter={sourceFilter}
        sourceLocked={Boolean(lockedSource)}
        onSourceChange={(s: any) => { setSourceFilter(s); setPageIndex(0); }}
        rows={displayRows}
        counts={{ all: sourceCounts.all, booking: sourceCounts.booking, local: sourceCounts.local }}
        lang={currentLanguage}
        onSelectOrder={(id: any) => selectOrder(id)}
        onOpenFullBill={(row: any, loadingId?: string) => {
          // on Remaining, View opens the loading of that line while it still owes something
          const owes = activeMode === "remaining" && loadingId && registryDueBills.find((bill) => String(bill.id) === String(row.id))?.loadings?.some((entry: any) => String(entry.id) === String(loadingId) && Number(entry.outstanding || 0) > 0.05);
          if (isLocalRow(row)) selectOrder(row.id); else if (owes) { pendingLoadingPick.current = String(loadingId); selectOrder(row.id); } else viewBill(row.id);
        }}
        onPrintStatement={(row: any) => handleOpenA4PDF(row, true)}
        onInvoice={(row: any) => setInvoiceRow(row)}
        onFullBill={(row: any) => setFullBillRow(row)}
        onEditBill={(row: any) => router.push(billEditHref(row) as never)}
        tGlobal={tGlobal}
        activeMode={activeMode}
        markedBill={loading ? "" : markedBill}
        loadingRecords={registryLoadingRecords}
        dueBills={registryDueBills}
        invoiceRefresh={paymentsTick}
        postedByKey={postedByKey}
        showUsd={Boolean(postedRegister.data?.showUsd)}
        invoiceFinalCurrency={rowInvoiceOfficeCurrency}
        onSelectLoading={(id, loadingId) => { pendingLoadingPick.current = loadingId; selectOrder(id); }}
        session={session}
      />}
      </>
      )}

      {/* Ledger Cash Entry Panel (Modal) - Compact 4-Tab Architecture */}
      {selected && docMode && (
        <div id="ledger-cash-entry-section" tabIndex={-1} data-testid="payment-entry-shell" className="w-full bg-slate-50 dark:bg-slate-950">
          {(() => {
            const form = selected.form_data?.form || {};
            const goods = selected.form_data?.goodsEntries || [];
            const poCurrencyHeader = String(form.currencyType || form.currency || selected.currency_code || "USD").toUpperCase();
            const exRate = Number(selected.exchange_rate || form.exchangeRate || 1);
            const exRateHeader = exRate;
            // Bills that divide by the rate (PKR → AED) must not be multiplied by it anywhere in this popup.
            const fxDivides = billDividesByRate(goods, form);
            const toLocal = billToLocalFactor(exRate, goods, form);

            // Correctly resolve foreign (purchase) amount and local (converted) amount
            const goodsSumFC = Array.isArray(goods) && goods.length > 0
              ? goods.reduce((sum: number, g: any) => sum + Number(g.totalAmount || g.amount || 0), 0)
              : 0;
            const goodsSumLC = Array.isArray(goods) && goods.length > 0
              ? goods.reduce((sum: number, g: any) => sum + Number(g.finalAmount || g.localAmount || 0), 0)
              : 0;

            const formFC = Number(form.totalAmount || form.subTotal || (selected as any)?.form_data?.totals?.grandPrimaryFinal || 0);
            const rawOrderTotal = Number(selected.order_total || 0);

            let statementPurchaseForeign = 0;
            let statementPurchaseLocal = 0;

            if (fromLoading) {
              statementPurchaseForeign = loadingPurchaseAmount;
              statementPurchaseLocal = loadingPurchaseAmount * toLocal;
            } else if (goodsSumFC > 0) {
              statementPurchaseForeign = goodsSumFC;
              statementPurchaseLocal = goodsSumLC > 0 ? goodsSumLC : goodsSumFC * toLocal;
            } else if (formFC > 0) {
              statementPurchaseForeign = formFC;
              statementPurchaseLocal = formFC * toLocal;
            } else if (rawOrderTotal > 0) {
              if (toLocal > 1) {
                statementPurchaseForeign = rawOrderTotal / toLocal;
                statementPurchaseLocal = rawOrderTotal;
              } else {
                statementPurchaseForeign = rawOrderTotal;
                statementPurchaseLocal = rawOrderTotal;
              }
            }

            const purchaseTotalHeader = statementPurchaseForeign;
            const isCredit = activeMode === "credit" || String(form.paymentType || form.paymentCondition || "").toLowerCase().includes("credit");
            const advancePercent = isCredit ? 0 : Number(form.advancePercent || 0);
            const requiredAdvanceBC = isCredit ? 0 : (purchaseTotalHeader * advancePercent) / 100;
            const paidAdvanceBC = isCredit ? 0 : Number(selected.advance_paid || 0);
            const remainingAdvanceBC = Math.max(0, requiredAdvanceBC - paidAdvanceBC);

            const countryName = rowCountryName(selected) || form.countryName || "—";
            const branchName = rowBranchName(selected) || form.branchName || "—";
            const _sel = selected as any;
            const userName = selected.audit?.userName || _sel.created_by_name || "—";
            const userRoleLabel = String((selected.audit as any)?.userRole || _sel.created_by_role || "").replace(/_/g, " ") || "—";
            const supplierHeader = form.salesAccountName || form.supplierName || form.salesCompanyName || "—";
            const supplierCompany = form.salesCompanyName || "";
            const purchaseCompany = form.purchaseCompanyName || form.companyName || form.purchaseAccountName || "";
            const debitAccountName = form.purchaseAccountName || form.purchaseAccountId || "—";
            const creditAccountName = form.salesAccountName || form.salesAccountId || "—";
            const salesCurrency = String(form.salesCurrency || form.currencyType || baseCurrency || "").toUpperCase();
            const totalQtyDisplay = form.totalQuantity || (goods.length ? goods.reduce((acc: number, g: any) => acc + Number(g.qtyNo || g.quantity || 0), 0) : 0);

            // Transport details — from the record, else empty
            const paymentCondition = form.paymentCondition || (activeMode === "advance" ? "Advance Payment" : isCredit ? "Credit Payment" : "");

            // Payment calculations
            const displayPayments = selectedOrderPayments.filter((p: any) => activeMode === "advance" ? isActualInvoicePayment(p) : p.kind !== "booking");
            const chronological = displayPayments.sort((a: any, b: any) =>
              new Date(a.entry_date || a.created_at).getTime() - new Date(b.entry_date || b.created_at).getTime()
            );
            let runningTotalUSD = 0;
            let runningTotalAED = 0;
            const historyWithBalance = chronological.map((p: any, idx: number) => {
              // amtUSD = the bill's own currency (PKR, USD, ...), amtAED = the branch currency; the names are older than the other currencies
              const { bill: amtUSD, local: amtAED } = paymentShownAmounts(p, poCurrencyHeader, baseCurrency, toLocal);

              runningTotalUSD += amtUSD;
              runningTotalAED += amtAED;

              const showRemainUSD = Math.max(0, statementPurchaseForeign - runningTotalUSD);
              const showRemainAED = Math.max(0, statementPurchaseLocal - runningTotalAED);

              return {
                ...p,
                paymentNo: idx + 1,
                amtUSD,
                amtAED,
                runningTotalUSD,
                runningTotalAED,
                showRemainUSD,
                showRemainAED
              };
            });

            const statTotalPaidFC = isCredit
              ? historyWithBalance.reduce((sum, p) => sum + p.amtUSD, 0)
              : fromLoading
              ? totalPaidSoFar
              : (historyWithBalance.reduce((sum, p) => sum + p.amtUSD, 0) || (paidAdvanceBC || 0));
            const statRemainingFC = fromLoading ? outstandingBalance : Math.max(0, statementPurchaseForeign - statTotalPaidFC);

            const activePaymentAmountUSD = amount > 0
              ? (showCalcPanel && calcAmount ? Number(calcAmount) : amount / Number(exchangeRate || exRate || 1))
              : 0;
            const activePaymentAmountLocal = amount > 0
              ? amount
              : 0;

            const paymentMethodDisplay = typeDetails.method || typeDetails.bankName || paymentType?.toUpperCase() || "Bank";

            // Real goods lines only — no demo row.

            // Real advance / endorsement (payment history) entries only — no demo rows.


            // ── The bill payment screen: three cards, goods, payment entries. One screen for Advance, Remaining, Credit and Endorsement, for
            //    Purchase Booking and Local Purchase. A Remaining entry always belongs to one saved loading. ──
            let docNode: React.ReactNode = null;
            if (activeMode !== "remaining" || isLocalSelected || viewOnly || selectedLoadingDue) {
              const due = activeMode === "remaining" && !isLocalSelected && !viewOnly ? selectedLoadingDue : null;
              const operator = fxDivides ? "div" as const : "mul" as const;
              const factor = poCurrencyHeader === baseCurrency ? 1 : toLocal;
              const total = due ? due.value : statementPurchaseForeign;
              const paid = due ? due.advanceAllocated + due.remainingPaid : statTotalPaidFC;
              const balance = due ? due.outstanding : statRemainingFC;
              const history = (due
                ? historyWithBalance.filter((p: any) => p.kind === "remaining" && due.memberIds.includes(String(p.loading_record_id || "")))
                : historyWithBalance) as any[];
              const paidFinal = due ? paid * factor : history.reduce((sum, p) => sum + p.amtAED, 0) || paid * factor;
              const totalFinal = due ? due.value * factor : statementPurchaseLocal;
              const accountOf = (id: unknown, fallback: string): BillAccount => {
                const ledger = ledgers.find((l) => ledgerId(l) === String(id || ""));
                return ledger ? ledgerAccount(ledger) : { no: "", name: fallback };
              };
              const bill: BillPaymentBill = {
                side: "purchase", module: isLocalSelected ? "local_purchase" : "purchase_booking", stage: (activeMode as string) === "endorsement" ? "endorsement" : undefined, kind: activeMode === "remaining" && !(viewOnly && !isLocalSelected) ? "remaining" : activeMode === "credit" || (!["advance", "endorsement"].includes(activeMode) && /credit/i.test(String(form.paymentType || form.paymentCondition || ""))) || (isLocalSelected && /credit/i.test(String(form.paymentType || ""))) ? "credit" : "advance",
                billNo: [selected.purchase_order_no || selected.id, due?.loadingNo].filter(Boolean).join(" · "),
                country: countryName, branch: branchName, user: userName, role: userRoleLabel, date: String(form.purchaseDate || form.bookingDate || selected.created_at || "").slice(0, 10),
                quantity: due ? due.quantity : Number(totalQtyDisplay || 0), unit: String(goods[0]?.qtyName || goods[0]?.unit || ""),
                gross: due ? due.grossWeightKg ?? 0 : goods.reduce((sum: number, g: any) => sum + Number(g.grossWeight || g.qtyKgs || 0), 0),
                net: due ? due.netWeightKg ?? 0 : goods.reduce((sum: number, g: any) => sum + Number(g.netWeight || g.netKgs || 0), 0),
                purchaseAccount: { no: String(form.purchaseAccountNo || ""), name: debitAccountName, company: purchaseCompany, currency: String(form.purchaseAccountCurrency || poCurrencyHeader).toUpperCase() },
                salesAccount: { no: String(form.salesAccountNo || form.supplierAccountNo || ""), name: supplierHeader, company: supplierCompany, currency: String(form.salesAccountCurrency || salesCurrency).toUpperCase() },
                paymentType: /credit/i.test(String(form.paymentType || form.paymentCondition || "")) ? tGlobal(currentLanguage, "bpe.kind_credit", "Credit payment") : translateHeader(currentLanguage, String(form.paymentType || paymentCondition || "")),
                billCurrency: poCurrencyHeader, finalCurrency: baseCurrency, factor, operator,
                total, totalFinal, paid, paidFinal, balance, balanceFinal: balance <= 0.005 ? 0 : Math.max(0, due ? balance * factor : totalFinal - paidFinal),
                // a loading shows what was really loaded, never the whole contract
                goods: due
                  ? loadedGoodsLines(goods.map((g: any) => billGoodsLine(g, factor)), { quantity: due.quantity, gross: due.grossWeightKg ?? 0, net: due.netWeightKg ?? 0, value: due.value }, factor)
                  : goods.map((g: any) => billGoodsLine(g, factor)),
                advancePercent, countryId: selected.country_id ?? null, ...(isLocalSelected ? { ...localBillPlaces(selected, "purchase", tGlobal(currentLanguage, "gtj.purchase_location", "Purchase location")), loaded: localLoaded(selected, "purchase") } : { ...billPlaces(form), journey: purchaseJourney(selected, registryLoadingRecords, due ? String(due.id) : undefined) }),
              };
              const toRow = (p: any): Omit<BillPaymentRow, "balance"> => ({
                id: String(p.id), kind: String(p.kind || ""), date: String(p.entry_date || p.created_at || ""),
                serial: String(p.entry_serial || p.reference_no || ""), user: String(p.roznamcha_entries?.profiles?.full_name || ""), userCode: String(p.roznamcha_entries?.profiles?.user_code || ""),
                rozSerial: String(p.roznamcha_entries?.branch_transaction_serial_number || p.roznamcha_entries?.super_admin_serial_number || ""),
                dr: accountOf(p.debit_ledger_id, p.debit_ledger_name || ""), cr: accountOf(p.credit_ledger_id, p.credit_ledger_name || ""),
                category: categoryOfSaved(p.entry, p.credit_ledger_name), amount: p.amtUSD, final: p.amtAED,
                factor: factor === 1 ? 1 : String(p.currency_code || "").toUpperCase() === baseCurrency && Math.abs(Number(p.exchange_rate) * p.amtUSD / (p.amtAED || 1) - 1) < 0.01 ? Number(p.exchange_rate) : p.amtAED / (p.amtUSD || 1),
                narration: String(p.narration || ""), entry: p.entry ?? null,
              });
              const rows: BillPaymentRow[] = withBalances(history.map(toRow), total, due?.advanceAllocated ?? 0);
              // Remaining (owner design 26-Dec-2026): the advance entries really posted on the bill, and what this loading is.
              const advanceRows: BillPaymentRow[] | undefined = due
                ? withBalances((historyWithBalance as any[]).filter((p) => p.kind !== "remaining" && p.kind !== "final").map(toRow), goodsSumFC || formFC || statementPurchaseForeign, 0)
                : undefined;
              const dueRecord: any = due ? (registryLoadingRecords.find((record: any) => String(record.id) === String(due.id)) || selectedLoadingRecord || {}) : null;
              const duePayload = (dueRecord?.report_payload || {}) as Record<string, any>;
              const dueIndex = due ? (selectedDueBill?.loadings ?? []).findIndex((entry: any) => String(entry.id) === String(due.id)) : -1;
              const loadingInfo = due ? {
                loadingNo: due.loadingNo, loadingDate: String(dueRecord?.loaded_at || duePayload.loadingDate || "").slice(0, 10),
                entry: dueIndex >= 0 ? [dueIndex + 1, selectedDueBill?.loadings?.length ?? 1] as [number, number] : undefined,
                bl: String(dueRecord?.bl_number || duePayload.blNumber || duePayload.blNo || ""), vessel: String(dueRecord?.vessel_name || duePayload.vesselName || ""),
                loadPlace: [duePayload.loadingCountry || form.originCountry, duePayload.loadingPort || dueRecord?.loading_location || form.loadingPort].filter(Boolean).join(" · "),
                receivePlace: [duePayload.receivingCountry || form.destCountry, duePayload.receivingPort || form.destinationPort].filter(Boolean).join(" · "),
                receiveDate: String(duePayload.receivingDate || duePayload.expectedArrivalDate || "").slice(0, 10),
                dueDate: String((selectedDueBill as any)?.dueDate || "").slice(0, 10),
                advanceCounted: due.advanceAllocated, billQuantity: Number(totalQtyDisplay || 0),
              } : undefined;
              const party = billPartyLedger();
              const edited = entryWindow && entryWindow !== "new" ? rows.find((row) => row.id === entryWindow) : null;
              docNode = (
                <>
                  <BillPaymentScreen
                    lang={currentLanguage} bill={bill} rows={rows} loading={loadingPayments} canAdd={Boolean(party) && balance > 0.005 && (activeMode as string) !== "final" && !(viewOnly && activeMode === "remaining" && !isLocalSelected)}
                    loadingInfo={loadingInfo} advanceRows={advanceRows}
                    onBack={returnToPaymentRegister} onPrintBill={() => handleOpenA4PDF(selected, true)} onPrintEntry={(row) => void openPostedPurchaseVoucher(selected.id, row.id)}
                    onNew={() => { setPaymentError(""); setPaymentSuccess(""); setEntryWindow("new"); }}
                    onEdit={(row) => { setPaymentError(""); setPaymentSuccess(""); setEntryWindow(row.id); }}
                    notice={<>
                      {!party && ledgers.length > 0 && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">{tGlobal(currentLanguage, "bpe.no_party", "The party account of this bill was not found, so no payment can be entered. Correct the account on the bill first.")}</p>}
                      {paymentSuccess && !entryWindow && <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900"><CheckCircle2 className="h-5 w-5" />{paymentSuccess}</p>}
                      {receiptError && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{receiptError}</p>}
                      {due && <div data-testid="ppe-selected-loading-summary" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100">
                        <span><b>{due.loadingNo}</b> · {tGlobal(currentLanguage, "bpe.loaded_qty", "Loaded quantity")}: <b>{due.quantity.toLocaleString("en-US")}</b> · {tGlobal(currentLanguage, "bpe.loaded_advance", "Advance counted for this loading")}: <b>{money(due.advanceAllocated, poCurrencyHeader)}</b></span>
                        <span className="flex flex-wrap gap-2">
                          {isPurchaseBalanceCleared(due.outstanding) && <a className="inline-flex min-h-10 items-center rounded-lg bg-emerald-700 px-4 font-bold text-white"
                            href={`/dashboard/purchase/purchase-transit-lane?source=purchase_booking&sourceId=${encodeURIComponent(due.id)}&focus=${encodeURIComponent(String(selected.purchase_order_no || ""))}`}>{translateHeader(currentLanguage, "Transfer to Lane")}</a>}
                          {(selectedDueBill?.loadings?.length ?? 0) > 1 && <button type="button" data-testid="ppe-change-loading" onClick={() => { setLoadingGroupIds([]); setSelectedLoadingRecord(null); }} className="min-h-10 rounded-lg border border-blue-400 bg-white px-4 font-bold text-blue-900">{tGlobal(currentLanguage, "bpe.other_loading", "Choose another loading")}</button>}
                        </span>
                      </div>}
                    </>}
                  />
                  {entryWindow && party && (entryWindow === "new" || edited) && (
                    <PaymentEntryDialog
                      key={entryWindow} lang={currentLanguage} bill={bill} fixedAccount={ledgerAccount(party)} countryId={selected.country_id ?? undefined}
                      accounts={(category) => paymentAccounts(category, ledgerId(party))}
                      rateLocked={isLocalSelected}
                      editing={edited ? { id: edited.id, date: edited.date, accountId: String(history.find((p) => String(p.id) === edited.id)?.credit_ledger_id || ""), amount: edited.amount, factor: edited.factor,
                        entry: edited.entry ?? { category: edited.category ?? "bank", files: [] } } : null}
                      busy={processingPayment} error={paymentError} saved={paymentSuccess}
                      onClose={() => setEntryWindow(null)}
                      onSave={(values, another) => postBillEntry(values, { another, bill, party, loadingId: edited ? String(history.find((p) => String(p.id) === edited.id)?.loading_record_id || due?.id || "") : due?.id ?? "", members: edited ? [] : due?.members ?? [], replaces: edited ? { id: edited.id, date: edited.date.slice(0, 10) } : null })}
                    />
                  )}
                </>
              );
            } else if (docMode && activeMode === "remaining" && !isLocalSelected) {
              // Never open the whole booking as a Remaining Payment entry while
              // a loading is unselected, still loading, or fully settled.
              docNode = (
                <section className="mx-auto w-full max-w-5xl space-y-4 px-4 py-5" data-testid="remaining-select-loading">
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-blue-200 bg-white p-4 shadow-xs">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">{translateHeader(currentLanguage, "Remaining Payment")} — {selected.purchase_order_no}</h2>
                      <p className="text-xs font-semibold text-slate-500">{translateHeader(currentLanguage, "Select Loaded Container / Batch")}</p>
                    </div>
                    <button type="button" onClick={returnToPaymentRegister} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white">Back to Register</button>
                  </div>
                  {selectedDueError ? (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                      <p>{selectedDueError}</p>
                      <button type="button" onClick={() => { setSelectedDueError(""); setSelectedDueRetry(value => value + 1); }} className="mt-3 min-h-11 rounded-lg border border-red-300 px-4 font-bold">
                        {translateHeader(currentLanguage, "Retry")}
                      </button>
                    </div>
                  ) : !dueReady ? (
                    <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Loading saved remaining-payment records…</p>
                  ) : payableLoadingChoices.length > 0 ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {groupLoadingEntries(payableLoadingChoices.map((entry) => ({ ...(registryLoadingRecords.find((record) => String(record.id) === String(entry.id)) || {}), id: entry.id, __entry: entry }))).map(({ key, rows }) => {
                        // one card per loading ENTRY: the containers saved together (same loading no. / B-L and date) are paid as one entry
                        const members = rows.map((row: any) => row.__entry as (typeof payableLoadingChoices)[number]);
                        const entry = members[0];
                        const sum = (pick: (m: (typeof members)[number]) => unknown) => members.reduce((t, m) => t + Number(pick(m) || 0), 0);
                        const netKg = members.every((m) => m.netWeightKg == null) ? null : sum((m) => m.netWeightKg);
                        const savedRecord = registryLoadingRecords.find((record) => String(record.id) === String(entry.id));
                        const displayCcy = selectedDueBill?.currency || poCurrencyHeader;
                        const label = Array.from(new Set(members.map((m) => m.loadingNo || m.container || m.id))).join(" + ");
                        return (
                          <button key={key} type="button"
                            onClick={() => {
                              handleSelectLoadingRecord(savedRecord || { id: entry.id, loading_record_no: entry.loadingNo, loaded_quantity: entry.quantity });
                              if (members.length > 1) {
                                setLoadingGroupIds(members.map((m) => String(m.id)));
                                const owed = sum((m) => m.outstanding);
                                setCalcAmount(owed.toFixed(4));
                                setFinalPayment((owed * Number(selectedDueBill?.exchangeRate || selected.exchange_rate || 1)).toFixed(2));
                              }
                            }}
                            className="rounded-xl border border-blue-200 bg-white p-4 text-start shadow-xs transition hover:border-blue-500 hover:bg-blue-50"
                            data-testid="remaining-payable-loading">
                            <div className="font-bold text-blue-800">{label}{members.length > 1 ? ` · ${members.length} ${tGlobal(currentLanguage, "lsx.containers", "containers")}` : ""}</div>
                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-700">
                              <span>Loaded Quantity: <b>{sum((m) => m.quantity).toLocaleString()}</b></span>
                              <span>Net KG: <b>{netKg == null ? "—" : netKg.toLocaleString()}</b></span>
                              <span>Loaded Value: <b>{sum((m) => m.value).toLocaleString()} <CurrencyName code={displayCcy} /></b></span>
                              <span>Allocated Advance: <b>{sum((m) => m.advanceAllocated).toLocaleString()} <CurrencyName code={displayCcy} /></b></span>
                              <span className="col-span-2 text-rose-700">Remaining Payable: <b>{sum((m) => m.outstanding).toLocaleString()} <CurrencyName code={displayCcy} /></b></span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : selectedDueBill?.loadings?.some(entry => entry.complete && Number(entry.outstanding || 0) <= 0.05) ? (
                    <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
                      {tGlobal(currentLanguage, "plr.history_title", "Loading History")} · {tGlobal(currentLanguage, "rdue.status_paid", "Paid in full")}
                      <a className="ms-3 underline" href={withPaymentSource("/dashboard/journal/purchase-order-payment/final", source)}>{translateHeader(currentLanguage, "Final Payment")}</a>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                      No verified loaded quantity is available for Remaining Payment. Return to the Loading Journal and verify the required advance and actual loaded goods.
                    </p>
                  )}
                  {(selectedDueBill?.loadings ?? []).some((entry) => entry.id && Number(entry.value || 0) > 0 && Number(entry.outstanding || 0) <= 0.05) && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                      <h3 className="text-sm font-bold text-slate-900">{tGlobal(currentLanguage, "bpe.paid_loadings", "Paid loadings: see, print or correct their entries")}</h3>
                      <div className="flex flex-wrap gap-2">
                        {(selectedDueBill?.loadings ?? []).filter((entry) => entry.id && Number(entry.value || 0) > 0 && Number(entry.outstanding || 0) <= 0.05).map((entry) => (
                          <button key={entry.id} type="button" data-testid="remaining-paid-loading" className="min-h-11 rounded-lg border border-emerald-400 bg-emerald-50 px-4 text-sm font-bold text-emerald-900"
                            onClick={() => setSelectedLoadingRecord({ id: entry.id, loading_record_no: entry.loadingNo, loaded_quantity: entry.quantity })}>{entry.loadingNo || entry.container || entry.id}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            return docNode;
          })()}
        </div>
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
                  placeholder={translateHeader(currentLanguage, "Enter bank physical branch address...")}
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
                  <Label className="text-xs font-black">{translateHeader(currentLanguage, "Custom Methods List (Click text to rename, or Blur to save)")}</Label>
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

      {invoiceRow && (
        <InvoiceDocumentView
          isOpen
          onClose={() => setInvoiceRow(null)}
          title={String(invoiceRow.purchase_order_no || "")}
          source={isLocalRow(invoiceRow) ? "local_purchase" : "purchase_order"}
          record={invoiceRow as unknown as Record<string, any>}
          companyId={(invoiceRow.form_data?.form as any)?.purchaseCompanyId || null} scope={{ countryId: (invoiceRow.form_data?.form as any)?.countryId || null, countryBranchId: (invoiceRow.form_data?.form as any)?.countryBranchId || null, cityBranchId: (invoiceRow.form_data?.form as any)?.cityBranchId || null }}
        />
      )}

      {fullBillRow && (
        <BookingLedgerTransferDialog
          open
          orderId={String(fullBillRow.id)}
          order={fullBillRow as unknown as Record<string, any>}
          finalCurrency={rowInvoiceOfficeCurrency(fullBillRow)}
          lang={currentLanguage}
          onClose={() => setFullBillRow(null)}
          onPosted={() => { void loadOrders(); }}
          onOpenPayment={(row) => { setFullBillRow(null); selectOrder(String(row.id)); }}
        />
      )}

      {/* Detailed PO Modal */}
      {viewingRow && (
        <OpenFullBillModal
          isOpen={Boolean(viewingRow)}
          onClose={() => setViewingRow(null)}
          order={viewingRow}
          purchaseBooking={!isLocalRow(viewingRow as any)}
          payments={viewingRowPayments}
          lang={currentLanguage}
          onOpenPaymentEntry={(ord) => {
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
        <MenuAction icon={<Eye />} label={translateHeader(currentLanguage, "Plate View")} onClick={() => handleReportAction(() => undefined)} />
        <MenuAction icon={<DownloadActionIcon />} label={translateHeader(currentLanguage, "Download")} onClick={() => handleReportAction(() => exportRows(rows, mode, currentLanguage))} />
        <MenuAction icon={<FileSpreadsheet />} label={translateHeader(currentLanguage, "Export Excel")} onClick={() => handleReportAction(() => exportRows(rows, mode, currentLanguage))} />
        <MenuAction icon={<PdfActionIcon />} label={translateHeader(currentLanguage, "Export PDF")} onClick={() => handleReportAction(() => {
          void printPaymentJournal({ kind: "purchase", rows: rows as Record<string, unknown>[], lang: currentLanguage, title: translateHeader(currentLanguage, "Purchase Payments Journal"), modeLabel: String(mode).toUpperCase(), countryId: scope.lockedCountryId, countryBranchId: scope.lockedCountryBranchId, cityBranchId: scope.lockedCityBranchId, countryName: scope.countryName, branchName: scope.branchDisplayName, printedBy: scope.userName });
        })} />
        <MenuAction icon={<Printer />} label={translateHeader(currentLanguage, "Print")} onClick={() => handleReportAction(() => {
          void printPaymentJournal({ kind: "purchase", rows: rows as Record<string, unknown>[], lang: currentLanguage, title: translateHeader(currentLanguage, "Purchase Payments Journal"), modeLabel: String(mode).toUpperCase(), countryId: scope.lockedCountryId, countryBranchId: scope.lockedCountryBranchId, cityBranchId: scope.lockedCityBranchId, countryName: scope.countryName, branchName: scope.branchDisplayName, printedBy: scope.userName });
        })} />
      </div>
    </details>
  );
}

function RowActions({ onSelect }: { onSelect: () => void; rowId: string }) {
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
        aria-label={translateHeader(currentLanguage, "Row actions")}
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
            { icon: <Eye style={{ width: 14, height: 14 }} />, label: translateHeader(currentLanguage, "View Details"), color: "#2563eb", fn: () => handleItem(onSelect) },
            { icon: <WalletCards style={{ width: 14, height: 14 }} />, label: translateHeader(currentLanguage, "Payment History"), color: "#7c3aed", fn: () => handleItem(onSelect) },
            { icon: <Banknote style={{ width: 14, height: 14 }} />, label: translateHeader(currentLanguage, "Journal Entry"), color: "#059669", fn: () => handleItem(onSelect) },
            { icon: <Printer style={{ width: 14, height: 14 }} />, label: translateHeader(currentLanguage, "Print"), color: "#475569", fn: () => handleItem(onSelect) },
            { icon: <PdfActionIcon />, label: translateHeader(currentLanguage, "Export PDF"), color: "#dc2626", fn: () => handleItem(onSelect) },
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

