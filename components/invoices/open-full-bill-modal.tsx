"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X, Printer, Eye, ArrowUpRight, ArrowDownLeft,
  Calendar, Building2, User, Wallet, DollarSign, FileText, CheckCircle2, AlertCircle,
  ChevronRight, Shield, Layers, Scale, Truck, Anchor, Package, MoreVertical, WalletCards, Send
} from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import type { SupportedLanguage as LanguageCode } from "@/lib/i18n/languages";
import { autoTranslate5Languages } from "@/lib/i18n/multilingual-translator";
import { openPurchaseBookingOrderPrintReport } from "@/lib/reports/open-purchase-booking-print-report";
import { cn } from "@/lib/utils";
import { billAccounts } from "@/lib/purchases/bill-accounts";
import { Th } from "@/components/ui/translated-th";
import { buildPurchaseBookingBillAmounts } from "@/lib/purchases/booking-report";

export interface OpenFullBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: any;
  payments?: any[];
  onPaymentAdded?: () => void;
  onOpenPaymentEntry?: (order: any) => void;
  lang?: LanguageCode;
  onTransfer?: (order: any) => void;
  /** The booking register supplies saved Purchase Booking records, not local or sales bills. */
  purchaseBooking?: boolean;
}

export function OpenFullBillModal({
  isOpen,
  onClose,
  order,
  payments: initialPayments,
  onPaymentAdded,
  onOpenPaymentEntry,
  lang: propLang,
  onTransfer,
  purchaseBooking = false,
}: OpenFullBillModalProps) {
  const router = useRouter();
  const hookLang = useActiveLanguage();
  const activeLang = (propLang || hookLang || "en") as LanguageCode;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(activeLang);

  const [activeTab, setActiveTab] = useState<string>("Overview");
  const [payments, setPayments] = useState<any[]>(initialPayments || []);
  const [loadingPayments, setLoadingPayments] = useState<boolean>(false);
  const [session, setSession] = useState<any>(null);

  // Helper translations
  const t = (text: string) => {
    if (!text || text === "-") return text;
    try {
      const translated = translateHeader(activeLang, text);
      if (translated && translated !== text) return translated;
      const auto = autoTranslate5Languages(text);
      return auto[activeLang as keyof typeof auto] || text;
    } catch {
      return text;
    }
  };

  // Fetch session
  useEffect(() => {
    let cancelled = false;
    async function fetchSession() {
      try {
        const res = await fetch("/api/erp/auth/session", { credentials: "include" });
        const body = await res.json();
        if (body?.ok && !cancelled) setSession(body.data);
      } catch (err) {
        console.error("Failed to load session:", err);
      }
    }
    void fetchSession();
    return () => { cancelled = true; };
  }, []);

  // Fetch live payments for this order
  useEffect(() => {
    if (!order?.id || !isOpen) return;
    let cancelled = false;
    async function loadPayments() {
      setLoadingPayments(true);
      try {
        const res = await fetch(`/api/erp/purchases/orders/${order.id}/payments?lang=${activeLang}`, { credentials: "include" });
        const body = await res.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setPayments(body.data.payments);
        } else if (Array.isArray(initialPayments) && !cancelled) {
          setPayments(initialPayments);
        }
      } catch (err) {
        console.error("Failed to load payments for full bill:", err);
        if (Array.isArray(initialPayments) && !cancelled) {
          setPayments(initialPayments);
        }
      } finally {
        if (!cancelled) setLoadingPayments(false);
      }
    }
    void loadPayments();
    return () => { cancelled = true; };
  }, [order?.id, isOpen, activeLang, initialPayments]);

  if (!isOpen || !order) return null;

  // Extract form and data
  const form = order.form_data?.form || {};
  const goodsEntries = (Array.isArray(order.form_data?.goodsEntries) && order.form_data.goodsEntries.length > 0)
    ? order.form_data.goodsEntries
    : [
        {
          goodsName: order.productName || order.goodsDescription || form.goodsName || "—",
          spec: form.specLot || form.origin || "Standard Quality",
          qtyNo: Number(order.quantity || form.qtyNo || 1),
          grossWeight: Number(order.totalGrossWeight || order.totalWeight || form.grossWeight || 0),
          netWeight: Number(order.totalNetWeight || order.totalWeight || form.netWeight || 0),
          coursePrice: Number(order.purchaseRate || form.coursePrice || form.unitPrice || 0),
          totalAmount: Number(order.totalPurchaseAmount || order.purchaseAmount || form.totalAmount || order.order_total || 0)
        }
      ];

  const poNumber = order.purchase_order_no || order.purchaseBookingOrderNumber || `PO-${order.id?.slice(0, 8) || "001"}`;
  const billNumber = form.manualBillNumber || form.billNo || order.purchase_contract_no || "BILL-2026-0001";
  const purchaseDate = form.purchaseDate || order.purchaseDate || order.bookingDate || order.created_at || new Date().toISOString();
  const dateFormatted = new Date(purchaseDate).toLocaleDateString("en-GB");

  const countryName = String(order.countryName || order.countries?.name || form.countryName || form.originCountry || "United Arab Emirates");
  const branchName = String(order.branchName || order.country_branches?.name || form.branchName || "Main Branch");
  const branchCode = String(order.country_branches?.code || form.branchCode || "AEG-ALMIN-001");
  
  const currency = String(order.currency_code || order.currency || form.currencyType || "USD").toUpperCase();
  const localCurrency = String(form.secondaryCurrency?.split(" ")[0] || "AED").toUpperCase();
  const exchangeRate = Number(order.exchange_rate || form.exchangeRate || 3.6725) || 1;

  // Detect Local Purchase (LP) vs Purchase Booking (PO)
  const isLocalPurchase = !!(order.goods_name || order.quantity_kgs || order.purchase_account_no || order.journal_entry_id || order.transferred_at) && !order.form_data?.form?.purchaseContractNo;
  const lpTransferred = !!(order.transferred_at || order.journal_entry_id || order.roznamcha_entry_id || String(order.status || "").toLowerCase() === "posted");
  const lpJournalRef = String(order.journal_entry_id || "");
  const lpRoznamchaRef = String(order.roznamcha_entry_id || "");
  const lpTransferredAt = order.transferred_at ? new Date(order.transferred_at).toLocaleDateString("en-GB") : "";

  // Seller & Buyer
  const { debit, credit } = billAccounts(isLocalPurchase ? "local_purchase" : "purchase_order", order);
  const purchaseAccountNo = debit.code || String(order.purchaseAccountNumber || "—");
  const salesAccountNo = credit.code || String(order.salesAccountNumber || "—");
  const purchaseAccountName = debit.name || String(order.purchaseAccountName || "—");
  const salesAccountName = credit.name || String(order.salesAccountName || "—");
  const supplierName = credit.name || salesAccountNo;
  const buyerName = form.purchaseCompanyName && form.purchaseCompanyName !== "—"
    ? String(form.purchaseCompanyName)
    : purchaseAccountName;

  // Totals
  const totalPurchaseFC = goodsEntries.reduce((sum: number, g: any) => sum + Number(g.totalAmount || g.finalAmount || (Number(g.qtyNo || 0) * Number(g.coursePrice || 0)) || 0), 0) || Number(order.totalPurchaseAmount || order.order_total || 0);
  const totalPurchaseLC = totalPurchaseFC * exchangeRate;

  // Contract amounts only; payments, remaining balances and other callers keep their existing paths.
  const bookingAmounts = purchaseBooking ? buildPurchaseBookingBillAmounts(order) : null;
  const billCurrency = bookingAmounts ? bookingAmounts.currency || "—" : currency;
  const finalBillCurrency = bookingAmounts ? bookingAmounts.baseCurrency || "—" : localCurrency;
  const billAmount = bookingAmounts ? bookingAmounts.amount : totalPurchaseFC;
  const finalBillAmount = bookingAmounts ? bookingAmounts.finalAmount : totalPurchaseLC;
  const billRateLabel = bookingAmounts?.rateLabel || "—";
  const displayNumber = (amount: number | null) => amount === null
    ? "—" : amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const displayAmount = (amount: number | null, code: string) => amount === null ? "—" : `${displayNumber(amount)} ${code}`;
  const invoiceGoods = bookingAmounts?.goods.length ? bookingAmounts.goods : goodsEntries;

  // Filter out any non-payment / duplicate rows
  const paymentList = [...payments].filter((p: any) => !String(p.narration || "").toLowerCase().includes("initial booking transfer"));

  // Total Paid
  const totalPaidFC = paymentList.reduce((sum: number, p: any) => {
    const rawAmt = Math.abs(Number(p.amount || p.payment_amount || p.base_currency_amount || 0));
    const pCur = String(p.currency_code || currency).toUpperCase();
    const rate = Number(p.exchange_rate || exchangeRate) || 1;
    return sum + (pCur === localCurrency ? rawAmt / rate : rawAmt);
  }, 0);

  const totalPaidLC = totalPaidFC * exchangeRate;
  const remainingFC = Math.max(0, totalPurchaseFC - totalPaidFC);
  const remainingLC = Math.max(0, totalPurchaseLC - totalPaidLC);

  const isCompleted = remainingFC <= 0.01 && totalPaidFC > 0;
  const isPartiallyPaid = totalPaidFC > 0 && remainingFC > 0.01;
  const statusBadge = isCompleted ? "Completed" : isPartiallyPaid ? "Partially Paid" : "Pending";

  // Goods totals
  const sumQty = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.qtyNo || g.quantity || 0), 0);
  const sumGrossWt = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.grossWeight || 0), 0);
  const sumNetWt = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.netWeight || 0), 0);
  const sumTotalAmt = totalPurchaseFC;
  const sumFinalAmt = totalPurchaseLC;

  // DEBIT ENTRIES (DR) - Only Liability / Bill Amount Booking side
  const debitEntries = [
    {
      srNo: 1,
      date: dateFormatted,
      voucherNo: billNumber,
      narration: `Purchase Bill (${poNumber})`,
      amountFC: totalPurchaseFC,
      amountLC: totalPurchaseLC
    }
  ];

  // CREDIT ENTRIES (CR) - Only Payments made to supplier
  const creditEntries = paymentList.map((p: any, index: number) => {
    const rawAmt = Math.abs(Number(p.amount || p.payment_amount || p.base_currency_amount || 0));
    const pCur = String(p.currency_code || currency).toUpperCase();
    const rate = Number(p.exchange_rate || exchangeRate) || 1;
    const amountFC = pCur === localCurrency ? rawAmt / rate : rawAmt;
    const amountLC = pCur === localCurrency ? rawAmt : rawAmt * rate;
    const pDate = p.entry_date || p.payment_date || p.created_at || purchaseDate;
    const refNo = p.reference_no || p.source_reference_no || `PAY-2026-${String(index + 1).padStart(4, "0")}`;
    const narration = p.narration || (index === 0 ? "Advance Payment" : index === 1 ? "Second Payment" : index === 2 ? "Third Payment" : "Final Payment");

    return {
      srNo: index + 1,
      date: new Date(pDate).toLocaleDateString("en-GB"),
      voucherNo: refNo,
      narration,
      amountFC,
      amountLC,
      exchangeRate: rate,
      raw: p
    };
  });

  const totalDebitFC = debitEntries.reduce((sum, d) => sum + d.amountFC, 0);
  const totalDebitLC = debitEntries.reduce((sum, d) => sum + d.amountLC, 0);

  const totalCreditFC = creditEntries.reduce((sum, c) => sum + c.amountFC, 0);
  const totalCreditLC = creditEntries.reduce((sum, c) => sum + c.amountLC, 0);

  // ROZNAMCHA CASH ENTRIES
  let runningRoznamchaBal = totalPurchaseFC;
  const roznamchaRows = creditEntries.map((c: any) => {
    runningRoznamchaBal = runningRoznamchaBal - c.amountFC;
    const rznNo = c.raw.roznamcha_entries?.branch_transaction_serial_number || c.raw.roznamcha_entry_id || `RZN-2026-${String(c.srNo).padStart(4, "0")}`;
    const userName = c.raw.roznamcha_entries?.profiles?.full_name || session?.fullName || session?.email || "Admin";

    return {
      srNo: c.srNo,
      date: c.date,
      userName,
      roznamchaNo: rznNo,
      narration: c.narration,
      drAccount: purchaseAccountName,
      drAmount: c.amountFC,
      crAccount: "Bank - Dubai",
      crAmount: c.amountFC,
      exchangeRate: c.exchangeRate,
      finalAmount: c.amountLC,
      balanceAfter: runningRoznamchaBal
    };
  });

  // ENDORSEMENT / PAYMENT HISTORY
  let runningEndorsementBal = totalPurchaseFC;
  const endorsementRows = creditEntries.map((c: any) => {
    runningEndorsementBal = runningEndorsementBal - c.amountFC;
    return {
      srNo: c.srNo,
      date: c.date,
      voucherNo: c.voucherNo,
      type: "Payment / Endorsement",
      drAccount: purchaseAccountName,
      crAccount: salesAccountName,
      drAmount: c.amountFC,
      crAmount: c.amountFC,
      exchangeRate: c.exchangeRate,
      finalAmount: c.amountLC,
      remainingBalance: runningEndorsementBal,
      status: "POSTED"
    };
  });

  const tabs = [
    "Overview",
    "Goods & Weights",
    "Credit Entries (CR)",
    "Debit Entries (DR)",
    "Roznamcha (Cash)",
    "Endorsement / Payment",
    "Invoices",
    "Documents",
    "History"
  ];

  const handlePrint = () => {
    openPurchaseBookingOrderPrintReport({
      order: {
        id: order.id,
        systemBillNo: poNumber,
        manualBillNo: billNumber,
        superAdminSerialNo: order.super_admin_serial_number || form.superAdminSerialNo,
        countrySerialNo: order.country_transaction_serial_number || form.countrySerialNo,
        branchSerialNo: order.branch_transaction_serial_number || form.branchSerialNo,
        bookingDate: purchaseDate,
        supplierName,
        buyerName,
        purchaseAccountNo,
        purchaseAccountName,
        salesAccountNo,
        salesAccountName,
        countryName,
        branchName,
        shippingMode: form.shippingMode || "By Sea",
        totalPurchaseFc: totalPurchaseFC,
        currencyFc: currency,
        totalPurchaseLc: totalPurchaseLC,
        currencyLc: localCurrency,
        advancePercent: Number(form.advancePercent || 0),
        advanceAmountFc: totalPaidFC,
        advanceAmountLc: totalPaidLC,
        remainingAmountFc: remainingFC,
        remainingAmountLc: remainingLC,
        status: statusBadge,
        goodsItems: goodsEntries.map((g: any, i: number) => {
          // Same row math as the on-screen goods table, so the print matches the modal.
          const qty = Number(g.qtyNo || g.quantity || 0);
          const price = Number(g.coursePrice || g.unitPrice || 0);
          const total = Number(g.totalAmount || qty * price || 0);
          const finalAmt = Number(g.finalAmount || total * exchangeRate || total);
          return {
            srNo: i + 1,
            goodsName: g.goodsName || g.productName || "—",
            origin: form.originCountry || countryName,
            quantity: qty,
            unit: g.qtyName || form.qtyName || "KG",
            grossWeight: Number(g.grossWeight || 0),
            netWeight: Number(g.netWeight || 0),
            rateKg: price,
            amountFc: total,
            currencyFc: currency,
            exchangeRate: exchangeRate,
            amountLc: finalAmt,
            currencyLc: localCurrency
          };
        })
      },
      companyInfo: {
        name: "DIGITAL DOCK ERP",
        branch: branchName
      },
      lang: activeLang
    });
  };

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      className="h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[1780px] p-0 overflow-hidden bg-slate-100 dark:bg-slate-950 rounded-2xl shadow-2xl border border-slate-300 dark:border-slate-800"
    >
      <div className={cn("flex flex-col h-full overflow-y-auto text-slate-800 dark:text-slate-200 font-sans", isRtl && "text-right")}>
        
        {/* ── TOP HEADER BAR ────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                    {translateHeader(activeLang, "Open Full Bill -")} <span className="font-mono text-blue-600 dark:text-blue-400">{poNumber}</span>
                  </h2>
                  <span className={cn(
                    "px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border shadow-sm",
                    isCompleted 
                      ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                      : isPartiallyPaid
                      ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                      : "bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300"
                  )}>
                    {statusBadge}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t("Print Full Bill Invoice (PDF)")}</span>
              </button>
              {onTransfer && (
                <button
                  type="button"
                  onClick={() => onTransfer(order)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t("Transfer Payment")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition"
              >
                <X className="h-4 w-4" />
                <span>{t("CLOSE X")}</span>
              </button>
            </div>
          </div>

          {/* Meta bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{t("PO NUMBER")}</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{poNumber}</span>
            </div>
            <div>
              <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{t("BILL NUMBER")}</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{billNumber}</span>
            </div>
            <div>
              <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{t("PURCHASE DATE")}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">{dateFormatted}</span>
            </div>
            <div>
              <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400">{t("BRANCH")}</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{branchCode}</span>
            </div>
          </div>
        </div>

        {/* ── Transfer Status Panel (Local Purchase only) ────────── */}
        {isLocalPurchase && (
          <div className={`mx-6 mt-3 mb-0 rounded-xl border-2 p-4 ${lpTransferred ? "border-slate-800 bg-slate-950 dark:bg-slate-900" : "border-rose-400 bg-rose-50 dark:bg-rose-950/50"}`}>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <div className={`text-[11px] font-black uppercase tracking-widest mb-1 ${lpTransferred ? "text-slate-400" : "text-rose-500"}`}>
                  {t("TRANSFER STATUS")}
                </div>
                <div className={`text-lg font-black ${lpTransferred ? "text-white" : "text-rose-700 dark:text-rose-300"}`}>
                  {lpTransferred ? `✓ ${t("Transferred to Ledger")}` : `✗ ${t("Not Yet Transferred")}`}
                </div>
                {lpTransferred && (
                  <div className="text-xs text-slate-400 mt-0.5">
                    {lpTransferredAt && <span>{t("Date")}: {lpTransferredAt}</span>}
                    {lpJournalRef && <span className="ms-3">{t("Journal")}: <span className="font-mono text-purple-400">{lpJournalRef.slice(0, 12)}</span></span>}
                    {lpRoznamchaRef && <span className="ms-3">{t("Roznamcha")}: <span className="font-mono text-purple-400">{lpRoznamchaRef.slice(0, 12)}</span></span>}
                  </div>
                )}
              </div>
              <div className="flex gap-3 flex-wrap">
                <div className={`rounded-xl px-4 py-3 text-center min-w-[120px] ${lpTransferred ? "bg-slate-800/80 border border-slate-700" : "bg-white/80 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-700"}`}>
                  <div className={`text-[10px] font-bold uppercase mb-1 ${lpTransferred ? "text-slate-400" : "text-rose-400"}`}>
                    DR {t("Account")}
                  </div>
                  <div className={`text-xs font-black font-mono ${lpTransferred ? "text-white" : "text-rose-800 dark:text-rose-200"}`}>
                    {purchaseAccountNo || "—"}
                  </div>
                  <div className={`text-[10px] mt-0.5 truncate max-w-[130px] ${lpTransferred ? "text-slate-400" : "text-rose-600 dark:text-rose-300"}`}>
                    {purchaseAccountName}
                  </div>
                </div>
                <div className={`rounded-xl px-4 py-3 text-center min-w-[120px] ${lpTransferred ? "bg-slate-800/80 border border-slate-700" : "bg-white/80 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-700"}`}>
                  <div className={`text-[10px] font-bold uppercase mb-1 ${lpTransferred ? "text-slate-400" : "text-rose-400"}`}>
                    CR {t("Account")}
                  </div>
                  <div className={`text-xs font-black font-mono ${lpTransferred ? "text-white" : "text-rose-800 dark:text-rose-200"}`}>
                    {salesAccountNo || "—"}
                  </div>
                  <div className={`text-[10px] mt-0.5 truncate max-w-[130px] ${lpTransferred ? "text-slate-400" : "text-rose-600 dark:text-rose-300"}`}>
                    {salesAccountName}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── MAIN CONTENT CONTAINER ────────────────────────────── */}
        <div className="p-6 space-y-6">
          
          {/* Dark summary banner */}
          <div className="rounded-2xl bg-slate-950 dark:bg-slate-900 p-5 text-white shadow-md border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                  {t("SELLER NAME")}: {supplierName}
                </div>
                <div className="mt-1 text-2xl font-black tracking-tight font-mono text-white">
                  {poNumber}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  {countryName} / {branchName} / {currency}
                </div>
              </div>

              <div className="grid w-full grid-cols-4 gap-2 sm:flex sm:w-auto sm:items-center">
                <div className="rounded-xl bg-slate-800/80 px-2 py-2 sm:px-3.5 text-center border border-slate-700 min-w-0 sm:min-w-[75px]">
                  <div className="text-[11px] font-bold uppercase text-slate-400">{t("GOODS")}</div>
                  <div className="text-sm font-black text-white">{invoiceGoods.length}</div>
                </div>
                <div className="rounded-xl bg-slate-800/80 px-2 py-2 sm:px-3.5 text-center border border-slate-700 min-w-0 sm:min-w-[75px]">
                  <div className="text-[11px] font-bold uppercase text-slate-400">{t("SYMBOL")}</div>
                  <div className="text-sm font-black text-emerald-400">{statusBadge}</div>
                </div>
                <div className="rounded-xl bg-slate-800/80 px-2 py-2 sm:px-3.5 text-center border border-slate-700 min-w-0 sm:min-w-[75px]">
                  <div className="text-[11px] font-bold uppercase text-slate-400">{t("RATE")}</div>
                  <div className="text-sm font-mono font-black text-white">{bookingAmounts ? billRateLabel : exchangeRate.toFixed(4)}</div>
                </div>
                <div className="rounded-xl bg-slate-800/80 px-2 py-2 sm:px-3.5 text-center border border-slate-700 min-w-0 sm:min-w-[75px]">
                  <div className="text-[11px] font-bold uppercase text-slate-400">{t(bookingAmounts ? "FINAL CURRENCY" : "LOCAL")}</div>
                  <div className="text-sm font-black text-white">{bookingAmounts ? finalBillCurrency : currency}</div>
                </div>
              </div>
            </div>
          </div>

          {/* ── 4 TOP KPI CARDS ─────────────────────────────────── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: DEBIT ACCOUNT (DR) — orange */}
            <div className="relative overflow-hidden rounded-2xl border border-orange-300 bg-white shadow-sm dark:border-orange-800/50 dark:bg-slate-900 flex flex-col">
              {/* header band */}
              <div className="bg-orange-500 px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 inline-flex items-center justify-center h-6 w-6 rounded-full bg-white/20 text-white text-[11px] font-black">3</span>
                  <span className="text-[11px] font-black uppercase tracking-wider text-white truncate">{t("DEBIT ACCOUNT (DR)")}</span>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded bg-white text-orange-700 text-[10px] font-black uppercase tracking-wider border border-orange-200">DR</span>
              </div>
              <div className="p-4 flex-1">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t("Account No.")}</div>
                <div className="mt-0.5 font-mono font-black text-slate-900 dark:text-slate-100 text-sm">{purchaseAccountNo}</div>
                <div className="mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t("Account Name")}</div>
                <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200 text-sm line-clamp-2">{purchaseAccountName}</div>
                <div className="mt-3 pt-2.5 border-t border-orange-100 dark:border-orange-900/30">
                  <div className="text-[10px] font-black uppercase tracking-widest text-orange-600 dark:text-orange-400 mb-1.5">{t("Company Details")}</div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-start gap-1.5">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">{t("Branch")}</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{branchCode}</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">{t("Currency")}</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{currency}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: CREDIT ACCOUNT (CR) — green */}
            <div className="relative overflow-hidden rounded-2xl border border-emerald-300 bg-white shadow-sm dark:border-emerald-800/50 dark:bg-slate-900 flex flex-col">
              {/* header band */}
              <div className="bg-emerald-600 px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 inline-flex items-center justify-center h-6 w-6 rounded-full bg-white/20 text-white text-[11px] font-black">4</span>
                  <span className="text-[11px] font-black uppercase tracking-wider text-white truncate">{t("CREDIT ACCOUNT (CR)")}</span>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded bg-white text-emerald-700 text-[10px] font-black uppercase tracking-wider border border-emerald-200">CR</span>
              </div>
              <div className="p-4 flex-1">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t("Account No.")}</div>
                <div className="mt-0.5 font-mono font-black text-slate-900 dark:text-slate-100 text-sm">{salesAccountNo}</div>
                <div className="mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t("Account Name")}</div>
                <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200 text-sm line-clamp-2">{salesAccountName}</div>
                <div className="mt-3 pt-2.5 border-t border-emerald-100 dark:border-emerald-900/30">
                  <div className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-1.5">{t("Company Details")}</div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-start gap-1.5">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">{t("Branch")}</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{branchCode}</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <span className="text-slate-400 font-semibold w-14 shrink-0">{t("Currency")}</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{currency}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: BILL SUMMARY */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t("BILL SUMMARY")}
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("Total Purchase (FC)")}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {displayAmount(billAmount, billCurrency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("Exchange Rate")}</span>
                  <span className="font-mono font-bold text-slate-600 dark:text-slate-400">
                    {bookingAmounts ? billRateLabel : `1 ${currency} = ${exchangeRate.toFixed(4)}`}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-1.5 font-bold">
                  <span className="text-slate-700 dark:text-slate-300">{t("Final Converted")} ({bookingAmounts ? finalBillCurrency : currency})</span>
                  <span className="font-mono text-blue-600 dark:text-blue-400">
                    {bookingAmounts ? displayAmount(finalBillAmount, finalBillCurrency) : displayAmount(totalPurchaseFC, currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 4: REMAINING BALANCE */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t("REMAINING BALANCE")}
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("Total Payable")}</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {totalPurchaseFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("Total Paid")}</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {totalPaidFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">{t("Remaining")}</span>
                  <span className="font-mono font-black text-red-600 dark:text-red-400">
                    {remainingFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-1.5 text-[11px]">
                  <span className="text-slate-400">{t("Local Balance")}</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                    {remainingLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {localCurrency}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── TABS NAVIGATION ROW ─────────────────────────────── */}
          <div className="sticky top-[89px] z-30 -mx-6 px-6 py-2 bg-slate-100/95 dark:bg-slate-950/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-0.5 overflow-x-auto text-xs">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    "shrink-0 px-4 py-2 font-bold whitespace-nowrap rounded-lg transition",
                    activeTab === tab
                      ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200 dark:border-slate-700"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/60"
                  )}
                >
                  {t(tab)}
                </button>
              ))}
            </div>
          </div>

          {/* ── TAB 1: PURCHASE INVOICE DETAILS ─────────────────── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-1 h-5 rounded-full bg-blue-500 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {t("PURCHASE INVOICE DETAILS")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                    <Th className="px-4 py-2.5">{t("INVOICE NO.")}</Th>
                    <Th className="px-4 py-2.5">{t("INVOICE DATE")}</Th>
                    <Th className="px-4 py-2.5">{t("ENDORSED TO")}</Th>
                    <Th className="px-4 py-2.5 text-right">{t("INVOICE AMOUNT")} ({billCurrency})</Th>
                    <Th className="px-4 py-2.5 text-right">{t("PAID AMOUNT")} ({currency})</Th>
                    <Th className="px-4 py-2.5 text-right">{t("REMAINING")} ({currency})</Th>
                    <Th className="px-4 py-2.5 text-center">{t("STATUS")}</Th>
                    <Th className="px-4 py-2.5 text-center">{t("DUE DATE")}</Th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">{billNumber}</td>
                    <td className="px-4 py-3 font-semibold">{dateFormatted}</td>
                    <td className="px-4 py-3 font-bold text-slate-800 dark:text-slate-200">{buyerName}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{displayNumber(billAmount)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">{totalPaidFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-red-600 dark:text-red-400">{remainingFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[11px] font-black uppercase",
                        isCompleted ? "bg-emerald-100 text-emerald-800" : isPartiallyPaid ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"
                      )}>
                        {statusBadge}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-500">{dateFormatted}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* ── TAB 2: GOODS & WEIGHTS DETAILS ──────────────────── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-1 h-5 rounded-full bg-violet-500 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {t("GOODS & WEIGHTS DETAILS")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                    <Th className="px-3 py-2.5 text-center w-10">#</Th>
                    <Th className="px-4 py-2.5">{t("GOODS NAME")}</Th>
                    <Th className="px-4 py-2.5 text-right">{t("QTY")}</Th>
                    <Th className="px-4 py-2.5 text-right">{t("GROSS WT")}</Th>
                    <Th className="px-4 py-2.5 text-right">{t("NET WT")}</Th>
                    <Th className="px-4 py-2.5 text-right">{t("UNIT PRICE")} ({billCurrency})</Th>
                    <Th className="px-4 py-2.5 text-right">{t("TOTAL")} ({billCurrency})</Th>
                    <Th className="px-4 py-2.5 text-right">{t("FINAL AMOUNT")} ({bookingAmounts ? finalBillCurrency : currency})</Th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceGoods.map((g: any, index: number) => {
                    const qty = Number(g.qtyNo || g.quantity || 0);
                    const gross = Number(g.grossWeight || 0);
                    const net = Number(g.netWeight || 0);
                    const price = Number(g.coursePrice || g.unitPrice || 0);
                    const total = Number(g.totalAmount || (qty * price) || 0);
                    const line = bookingAmounts?.lines[index];
                    const lineAmount = bookingAmounts ? (line ? line.amount : billAmount) : total;
                    const lineFinalAmount = bookingAmounts ? (line ? line.finalAmount : finalBillAmount) : total;

                    return (
                      <tr key={index} className={cn("border-b last:border-b-0 transition", index % 2 === 0 ? "bg-white dark:bg-slate-900" : "bg-slate-50/60 dark:bg-slate-800/20", "hover:bg-blue-50/40 dark:hover:bg-blue-950/20")}>
                        <td className="px-3 py-2 text-center font-bold text-slate-400">{index + 1}</td>
                        <td className="px-4 py-2 font-bold text-slate-800 dark:text-slate-200">
                          {g.goodsName || g.productName || "—"}
                          {g.spec && <span className="block text-[11px] font-normal text-slate-400">({g.spec})</span>}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">{qty.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">{gross.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">{net.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">{bookingAmounts && line ? displayNumber(line.price) : price.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineAmount)}</td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineFinalAmount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-black border-t border-slate-200 dark:border-slate-800 text-xs">
                    <td colSpan={2} className="px-4 py-2.5 uppercase text-slate-700 dark:text-slate-300">{t("TOTAL")}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{sumQty.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{sumGrossWt.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{sumNetWt.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right"></td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">{displayNumber(billAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">{displayNumber(bookingAmounts ? finalBillAmount : sumTotalAmt)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* ── CORE FEATURE: 2 SEPARATE LANES (DR vs CR) ───────── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            
            {/* ── LANE 1: DEBIT ENTRIES (DR) - LIABILITY / BILL AMOUNT ── */}
            <div className="rounded-2xl border border-blue-200 bg-white shadow-sm overflow-hidden dark:border-blue-900/40 dark:bg-slate-900 flex flex-col justify-between">
              <div>
                <div className="bg-blue-50 dark:bg-blue-950/60 px-4 py-2.5 border-b border-blue-200 dark:border-blue-900/40 flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <ArrowDownLeft className="h-4 w-4" />
                    {t("DEBIT ENTRIES (DR) - LIABILITY / BILL AMOUNT")}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 whitespace-nowrap">
                    {debitEntries.length} {t("Records")}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                        <Th className="px-3 py-2 text-center w-10">{t("SR#")}</Th>
                        <Th className="px-3 py-2">{t("DATE")}</Th>
                        <Th className="px-3 py-2">{t("VOUCHER / REF NO.")}</Th>
                        <Th className="px-3 py-2">{t("NARRATION")}</Th>
                        <Th className="px-3 py-2 text-right">{t("AMOUNT")} ({billCurrency})</Th>
                        <Th className="px-3 py-2 text-right">{t("FINAL AMOUNT")} ({finalBillCurrency})</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {debitEntries.map((d) => (
                        <tr key={d.srNo} className="border-b last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                          <td className="px-3 py-2 text-center font-mono font-bold text-slate-400">{d.srNo}</td>
                          <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">{d.date}</td>
                          <td className="px-3 py-2 font-mono font-bold text-blue-600 dark:text-blue-400">{d.voucherNo}</td>
                          <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{d.narration}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                            {displayNumber(bookingAmounts ? billAmount : d.amountFC)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                            {displayNumber(bookingAmounts ? finalBillAmount : d.amountLC)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="bg-blue-50/60 dark:bg-blue-950/40 p-3 border-t border-blue-200 dark:border-blue-900/40 flex items-center justify-between text-xs font-black">
                <span className="text-red-600 dark:text-red-400 uppercase tracking-wider">{t("TOTAL DEBIT")}</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-red-600 dark:text-red-400">
                    {displayAmount(bookingAmounts ? billAmount : totalDebitFC, billCurrency)}
                  </span>
                  <span className="font-mono text-red-600 dark:text-red-400">
                    {displayAmount(bookingAmounts ? finalBillAmount : totalDebitLC, finalBillCurrency)}
                  </span>
                </div>
              </div>
            </div>

            {/* ── LANE 2: CREDIT ENTRIES (CR) - PAYMENTS MADE TO SUPPLIER ── */}
            <div className="rounded-2xl border border-emerald-200 bg-white shadow-sm overflow-hidden dark:border-emerald-900/40 dark:bg-slate-900 flex flex-col justify-between">
              <div>
                <div className="bg-emerald-50 dark:bg-emerald-950/60 px-4 py-2.5 border-b border-emerald-200 dark:border-emerald-900/40 flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ArrowUpRight className="h-4 w-4" />
                    {t("CREDIT ENTRIES (CR) - PAYMENTS MADE TO SUPPLIER")}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                      {creditEntries.length} {t("Payments")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenPaymentEntry) {
                          onOpenPaymentEntry(order);
                        } else {
                          router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}`);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] uppercase shadow-sm transition"
                    >
                      <WalletCards className="h-3 w-3" />
                      <span>{t("Payment Entry")}</span>
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                        <Th className="px-3 py-2 text-center w-10">{t("SR#")}</Th>
                        <Th className="px-3 py-2">{t("DATE")}</Th>
                        <Th className="px-3 py-2">{t("VOUCHER / REF NO.")}</Th>
                        <Th className="px-3 py-2">{t("NARRATION")}</Th>
                        <Th className="px-3 py-2 text-right">{t("AMOUNT")} ({currency})</Th>
                        <Th className="px-3 py-2 text-right">{t("FINAL AMOUNT")} ({localCurrency})</Th>
                        <Th className="px-3 py-2 text-center w-12">{t("ACTION")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {creditEntries.length > 0 ? (
                        creditEntries.map((c) => (
                          <tr key={c.srNo} className="border-b last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                            <td className="px-3 py-2 text-center font-mono font-bold text-slate-400">{c.srNo}</td>
                            <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">{c.date}</td>
                            <td className="px-3 py-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{c.voucherNo}</td>
                            <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{c.narration}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                              {c.amountFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                              {c.amountLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <ViewportActionMenu
                                ariaLabel="Payment Actions"
                                buttonClassName="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
                                trigger={<MoreVertical className="h-3.5 w-3.5" />}
                                menuClassName="font-semibold p-0 w-44 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden"
                              >
                                {(close) => (
                                  <div className="py-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        close();
                                        if (onOpenPaymentEntry) {
                                          onOpenPaymentEntry(order);
                                        } else {
                                          router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}`);
                                        }
                                      }}
                                      className="flex w-full items-center px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30 transition"
                                    >
                                      <WalletCards className="mr-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                      {t("Payment Entry")}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        close();
                                        handlePrint();
                                      }}
                                      className="flex w-full items-center px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                                    >
                                      <Printer className="mr-2 h-3.5 w-3.5 text-slate-500" />
                                      {t("Print Statement")}
                                    </button>
                                  </div>
                                )}
                              </ViewportActionMenu>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-400 font-semibold italic">
                            {t("No payments recorded yet.")}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="bg-emerald-50/60 dark:bg-emerald-950/40 p-3 border-t border-emerald-200 dark:border-emerald-900/40 flex items-center justify-between text-xs font-black">
                <span className="text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">{t("TOTAL CREDIT")}</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">
                    {totalCreditFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">
                    {totalCreditLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {localCurrency}
                  </span>
                </div>
              </div>
            </div>

          </div>

          {/* ── ROZNAMCHA (CASH) ENTRIES AGAINST THIS PURCHASE ──── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-1 h-5 rounded-full bg-purple-500 shrink-0" />
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {t("ROZNAMCHA (CASH) ENTRIES AGAINST THIS PURCHASE")}
                </span>
              </div>
              <button
                type="button"
                className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300 text-[11px] font-black uppercase transition border border-blue-200 dark:border-blue-800"
              >
                {t("VIEW ROZNAMCHA SUMMARY")}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                    <Th className="px-3 py-2 text-center w-10">{t("SR#")}</Th>
                    <Th className="px-3 py-2">{t("DATE")}</Th>
                    <Th className="px-3 py-2">{t("USER NAME")}</Th>
                    <Th className="px-3 py-2">{t("ROZNAMCHA NO.")}</Th>
                    <Th className="px-3 py-2">{t("DETAILS / NARRATION")}</Th>
                    <Th className="px-3 py-2">{t("DR ACCOUNT (SUPPLIER)")}</Th>
                    <Th className="px-3 py-2 text-right">{t("DR AMOUNT")} ({currency})</Th>
                    <Th className="px-3 py-2">{t("CR ACCOUNT (PAID FROM)")}</Th>
                    <Th className="px-3 py-2 text-right">{t("CR AMOUNT")} ({currency})</Th>
                    <Th className="px-3 py-2 text-center">{t("EXCHANGE RATE")}</Th>
                    <Th className="px-3 py-2 text-right">{t("FINAL AMOUNT")} ({localCurrency})</Th>
                    <Th className="px-3 py-2 text-right">{t("BALANCE AFTER")} ({currency})</Th>
                    <Th className="px-3 py-2 text-center w-12">{t("ACTION")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {roznamchaRows.length > 0 ? (
                    roznamchaRows.map((r) => (
                      <tr key={r.srNo} className="border-b last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                        <td className="px-3 py-2 text-center font-mono font-bold text-slate-400">{r.srNo}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{r.date}</td>
                        <td className="px-3 py-2 font-semibold">{r.userName}</td>
                        <td className="px-3 py-2 font-mono font-bold text-purple-600 dark:text-purple-400">{r.roznamchaNo}</td>
                        <td className="px-3 py-2 font-semibold">{r.narration}</td>
                        <td className="px-3 py-2 font-bold text-blue-600 dark:text-blue-400">{r.drAccount}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{r.drAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 font-bold text-emerald-600 dark:text-emerald-400">{r.crAccount}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{r.crAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 text-center font-mono">{r.exchangeRate.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{r.finalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className={cn("px-3 py-2 text-right font-mono font-black", r.balanceAfter < 0 ? "text-red-600 dark:text-red-400" : "text-slate-800 dark:text-slate-200")}>
                          {r.balanceAfter.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <ViewportActionMenu
                            ariaLabel="Roznamcha Actions"
                            buttonClassName="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
                            trigger={<MoreVertical className="h-3.5 w-3.5" />}
                            menuClassName="font-semibold p-0 w-44 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden"
                          >
                            {(close) => (
                              <div className="py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    close();
                                    if (onOpenPaymentEntry) {
                                      onOpenPaymentEntry(order);
                                    } else {
                                      router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}`);
                                    }
                                  }}
                                  className="flex w-full items-center px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30 transition"
                                >
                                  <WalletCards className="mr-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  {t("Payment Entry")}
                                </button>
                              </div>
                            )}
                          </ViewportActionMenu>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={13} className="px-4 py-8 text-center text-slate-400 font-semibold italic">
                        {t("No Roznamcha cash entries posted for this purchase.")}
                      </td>
                    </tr>
                  )}
                </tbody>
                {roznamchaRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 font-black border-t border-slate-200 dark:border-slate-800 text-xs">
                      <td colSpan={6} className="px-4 py-2 uppercase">{t("TOTAL")}</td>
                      <td className="px-3 py-2 text-right font-mono">{totalCreditFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td></td>
                      <td className="px-3 py-2 text-right font-mono">{totalCreditFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td></td>
                      <td className="px-3 py-2 text-right font-mono">{totalCreditLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td></td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* ── ENDORSEMENT / PAYMENT HISTORY ───────────────────── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-1 h-5 rounded-full bg-amber-500 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {t("ENDORSEMENT / PAYMENT HISTORY")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
                    <Th className="px-3 py-2 text-center w-10">{t("SR#")}</Th>
                    <Th className="px-3 py-2">{t("DATE")}</Th>
                    <Th className="px-3 py-2">{t("VOUCHER / REF NO.")}</Th>
                    <Th className="px-3 py-2">{t("TYPE")}</Th>
                    <Th className="px-3 py-2">{t("DR ACCOUNT (SUPPLIER)")}</Th>
                    <Th className="px-3 py-2">{t("CR ACCOUNT")}</Th>
                    <Th className="px-3 py-2 text-right">{t("DR AMOUNT")} ({currency})</Th>
                    <Th className="px-3 py-2 text-right">{t("CR AMOUNT")} ({currency})</Th>
                    <Th className="px-3 py-2 text-center">{t("EXCHANGE RATE")}</Th>
                    <Th className="px-3 py-2 text-right">{t("FINAL AMOUNT")} ({localCurrency})</Th>
                    <Th className="px-3 py-2 text-right">{t("REMAINING BALANCE")} ({currency})</Th>
                    <Th className="px-3 py-2 text-center">{t("STATUS")}</Th>
                    <Th className="px-3 py-2 text-center w-12">{t("ACTION")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {endorsementRows.length > 0 ? (
                    endorsementRows.map((e) => (
                      <tr key={e.srNo} className="border-b last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                        <td className="px-3 py-2 text-center font-mono font-bold text-slate-400">{e.srNo}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{e.date}</td>
                        <td className="px-3 py-2 font-mono font-bold text-blue-600 dark:text-blue-400">{e.voucherNo}</td>
                        <td className="px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">{e.type}</td>
                        <td className="px-3 py-2 font-bold text-blue-600 dark:text-blue-400">{e.drAccount}</td>
                        <td className="px-3 py-2 font-bold text-emerald-600 dark:text-emerald-400">{e.crAccount}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{e.drAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{e.crAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 text-center font-mono">{e.exchangeRate.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">{e.finalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className={cn("px-3 py-2 text-right font-mono font-black", e.remainingBalance < 0 ? "text-red-600 dark:text-red-400" : "text-slate-800 dark:text-slate-200")}>
                          {e.remainingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className="px-2 py-0.5 rounded text-[11px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 whitespace-nowrap">
                            {e.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <ViewportActionMenu
                            ariaLabel="Endorsement Actions"
                            buttonClassName="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
                            trigger={<MoreVertical className="h-3.5 w-3.5" />}
                            menuClassName="font-semibold p-0 w-44 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden"
                          >
                            {(close) => (
                              <div className="py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    close();
                                    if (onOpenPaymentEntry) {
                                      onOpenPaymentEntry(order);
                                    } else {
                                      router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}`);
                                    }
                                  }}
                                  className="flex w-full items-center px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30 transition"
                                >
                                  <WalletCards className="mr-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  {t("Payment Entry")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    close();
                                    handlePrint();
                                  }}
                                  className="flex w-full items-center px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                                >
                                  <Printer className="mr-2 h-3.5 w-3.5 text-slate-500" />
                                  {t("Print Statement")}
                                </button>
                              </div>
                            )}
                          </ViewportActionMenu>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={13} className="px-4 py-8 text-center text-slate-400 font-semibold italic">
                        {t("No endorsement history recorded yet.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── BOTTOM 4 KPI SUMMARY BAR ────────────────────────── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Purchase */}
            <div className="rounded-2xl border border-blue-200 bg-blue-50 dark:border-blue-900/40 dark:bg-blue-950/20 p-4 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 start-0 w-1 h-full rounded-s-2xl bg-blue-500" />
              <span className="block text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 ps-2">{t("TOTAL PURCHASE (BILL AMOUNT)")}</span>
              <div className="mt-1.5 text-xl font-black font-mono text-slate-900 dark:text-slate-100 ps-2">
                {displayNumber(billAmount)} <span className="text-sm font-bold text-slate-500">{billAmount === null ? "" : billCurrency}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 ps-2">
                {bookingAmounts ? displayAmount(finalBillAmount, finalBillCurrency) : `${localCurrency} ${displayNumber(totalPurchaseLC)}`}
              </div>
            </div>

            {/* Total Paid */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/40 dark:bg-emerald-950/20 p-4 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 start-0 w-1 h-full rounded-s-2xl bg-emerald-500" />
              <span className="block text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 ps-2">{t("TOTAL PAID")}</span>
              <div className="mt-1.5 text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 ps-2">
                {totalPaidFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-sm font-bold text-emerald-500/70">{currency}</span>
              </div>
              <div className="text-[11px] font-mono text-emerald-600/70 dark:text-emerald-500/70 ps-2">
                {localCurrency} {totalPaidLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            {/* Total Remaining */}
            <div className="rounded-2xl border border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20 p-4 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 start-0 w-1 h-full rounded-s-2xl bg-red-500" />
              <span className="block text-[11px] font-black uppercase tracking-wider text-red-600 dark:text-red-400 ps-2">{t("TOTAL REMAINING")}</span>
              <div className="mt-1.5 text-xl font-black font-mono text-red-700 dark:text-red-400 ps-2">
                {remainingFC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-sm font-bold text-red-500/70">{currency}</span>
              </div>
              <div className="text-[11px] font-mono text-red-600/70 dark:text-red-500/70 ps-2">
                {localCurrency} {remainingLC.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            {/* Status */}
            <div className={cn(
              "rounded-2xl border p-4 shadow-sm flex flex-col justify-between relative overflow-hidden",
              isCompleted ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/20"
                : isPartiallyPaid ? "border-amber-300 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/20"
                : "border-red-300 bg-red-50 dark:border-red-800/50 dark:bg-red-950/20"
            )}>
              <div className={cn("absolute top-0 start-0 w-1 h-full rounded-s-2xl",
                isCompleted ? "bg-emerald-500" : isPartiallyPaid ? "bg-amber-500" : "bg-red-500"
              )} />
              <span className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ps-2">{t("STATUS")}</span>
              <div className="mt-2 ps-2">
                <span className={cn(
                  "inline-block px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm",
                  isCompleted
                    ? "bg-emerald-600 text-white"
                    : isPartiallyPaid
                    ? "bg-amber-500 text-white"
                    : "bg-red-600 text-white"
                )}>
                  {statusBadge}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 ps-2">
                {dateFormatted}
              </div>
            </div>
          </div>

          {/* ── TRANSPORT & LOGISTICS DETAILS ───────────────────── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <div className="w-1 h-5 rounded-full bg-cyan-500 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {t("TRANSPORT & LOGISTICS DETAILS")}
              </span>
            </div>
            <div className="p-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <span className="block text-[11px] font-bold text-slate-400">{t("Loading Country")}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{form.loadingCountry || form.originCountry || countryName}</span>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-slate-400">{t("Loading Date")}</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{form.loadingDate || dateFormatted}</span>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-slate-400">{t("Receiving Country")}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{form.receivedCountry || form.destinationCountry || countryName}</span>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-slate-400">{t("Received Date")}</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{form.receivedDate || dateFormatted}</span>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-slate-400">{t("Payment / Insurance Condition")}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{form.paymentType || "Advance Payment"}</span>
              </div>
            </div>
            </div>
          </div>

          {/* ── BOTTOM ACTIONS ─────────────────────────────────── */}
          <div className="flex items-center justify-between pt-2 pb-4">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-md transition"
            >
              <Printer className="h-4 w-4" />
              <span>{t("PRINT FULL BILL INVOICE (PDF)")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black text-xs transition"
            >
              <span>{t("CLOSE DETAILS")}</span>
            </button>
          </div>

        </div>
      </div>
    </SimpleModal>
  );
}
