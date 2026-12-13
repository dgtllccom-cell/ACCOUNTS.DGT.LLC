"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Printer, FileText, MoreVertical, WalletCards, Send } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import type { SupportedLanguage as LanguageCode } from "@/lib/i18n/languages";
import { autoTranslate5Languages } from "@/lib/i18n/multilingual-translator";
import { openPurchaseBookingOrderSheet } from "@/lib/reports/purchase-booking-order-sheet";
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
    // A Local Purchase row is not a purchase order: its payments come with the row (payment_entries); the
    // purchase-order payments endpoint would answer "none" and wipe them.
    if (isLocalPurchaseRow(order)) {
      setPayments(Array.isArray(initialPayments) ? initialPayments : []);
      return;
    }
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
  const lpRow = isLocalPurchaseRow(order);
  const lpGoods = lpRow ? localPurchaseGoods(order) : [];
  const goodsEntries = lpGoods.length > 0
    ? lpGoods
    : (Array.isArray(order.form_data?.goodsEntries) && order.form_data.goodsEntries.length > 0)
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

  const poNumber = order.purchase_order_no || order.purchaseBookingOrderNumber
    || (lpRow ? (order.contract_no || order.journal_serial_no || "—") : `PO-${order.id?.slice(0, 8) || "001"}`);
  const billNumber = form.manualBillNumber || form.billNo || order.purchase_contract_no
    || (lpRow ? (order.manual_bill_no || order.journal_serial_no || "—") : "BILL-2026-0001");
  const purchaseDate = form.purchaseDate || order.purchaseDate || order.bookingDate || order.loading_date || order.created_at || new Date().toISOString();
  const dateFormatted = new Date(purchaseDate).toLocaleDateString("en-GB");

  const countryName = String(order.countryName || order.countries?.name || form.countryName || form.originCountry || "United Arab Emirates");
  const branchName = String(order.branchName || order.country_branches?.name || form.branchName || "Main Branch");
  const branchCode = String(order.country_branches?.code || form.branchCode || "AEG-ALMIN-001");
  
  const currency = String(order.currency_code || order.currency || (lpRow ? order.purchase_currency : "") || form.currencyType || "USD").toUpperCase();
  const localCurrency = String((lpRow ? order.local_currency : "") || form.secondaryCurrency?.split(" ")[0] || "AED").toUpperCase();
  const exchangeRate = Number(order.exchange_rate || form.exchangeRate || (lpRow ? 1 : 3.6725)) || 1;

  // Detect Local Purchase (LP) vs Purchase Booking (PO)
  const isLocalPurchase = lpRow;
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
  // Local Purchase: the final amount is saved per line (tax included) — use it instead of re-deriving.
  const lpFinalTotal = lpRow ? goodsEntries.reduce((sum: number, g: any) => sum + Number(g.finalAmount || 0), 0) : 0;
  const totalPurchaseLC = lpFinalTotal > 0 ? lpFinalTotal : totalPurchaseFC * exchangeRate;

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
    // Same sheet as the Purchase Booking register: read from the saved booking, never re-derived here.
    openPurchaseBookingOrderSheet(order, { lang: activeLang, orientation: "portrait" });
  };

  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // One payment = one row: Credit Entries, Roznamcha and Endorsement are the same payments, shown once.
  const paymentRows = creditEntries.map((c: any, index: number) => ({
    ...c,
    roznamchaNo: roznamchaRows[index]?.roznamchaNo,
    userName: roznamchaRows[index]?.userName,
    drAccount: roznamchaRows[index]?.drAccount,
    crAccount: roznamchaRows[index]?.crAccount,
    balanceAfter: roznamchaRows[index]?.balanceAfter ?? 0,
    type: endorsementRows[index]?.type,
    status: endorsementRows[index]?.status,
  }));

  const openPaymentEntry = () => {
    if (onOpenPaymentEntry) {
      onOpenPaymentEntry(order);
    } else {
      router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}`);
    }
  };

  const statusTone = isCompleted
    ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
    : isPartiallyPaid
    ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
    : "bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300";

  const InfoRow = ({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5 last:border-b-0 dark:border-slate-800">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-end">
        <span className="font-mono text-[13px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">{children}</span>
        {sub !== undefined && <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">{sub}</span>}
      </span>
    </div>
  );

  const goodsHeaders = [
    "#",
    t("GOODS NAME"),
    t("QTY"),
    t("GROSS WT"),
    t("NET WT"),
    `${t("UNIT PRICE")} (${billCurrency})`,
    `${t("TOTAL")} (${billCurrency})`,
    `${t("FINAL AMOUNT")} (${bookingAmounts ? finalBillCurrency : currency})`,
  ];
  const payHeaders = [
    t("SR#"),
    t("DATE"),
    `${t("VOUCHER / REF NO.")} · ${t("ROZNAMCHA NO.")}`,
    `${t("DR ACCOUNT (SUPPLIER)")} / ${t("CR ACCOUNT (PAID FROM)")}`,
    `${t("AMOUNT")} (${currency}) / ${t("EXCHANGE RATE")}`,
    `${t("FINAL AMOUNT")} (${localCurrency})`,
    `${t("BALANCE AFTER")} (${currency})`,
    t("STATUS"),
    t("ACTION"),
  ];

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      className="h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[1400px] p-0 overflow-hidden bg-slate-100 dark:bg-slate-950 rounded-2xl shadow-2xl border border-slate-300 dark:border-slate-800 max-[700px]:h-[100dvh] max-[700px]:w-screen max-[700px]:rounded-none"
    >
      {/* Phones: each table row becomes a card (label from data-label, value on the other side). */}
      <style>{`
        @media (max-width: 700px) {
          .ofb-table thead { display: none; }
          .ofb-table, .ofb-table tbody, .ofb-table tfoot, .ofb-table tr { display: block; width: 100%; }
          .ofb-table tr { padding: 6px 14px; border-bottom: 8px solid rgb(241 245 249); }
          .ofb-table td { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; text-align: end !important; padding: 8px 0 !important; border-bottom: 1px solid rgb(241 245 249); }
          .ofb-table td::before { content: attr(data-label); flex: none; max-width: 55%; text-align: start; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: rgb(100 116 139); }
          .ofb-table td[data-empty="true"] { display: none; }
          .ofb-table td[data-full="true"] { display: block; text-align: center !important; }
          .ofb-table td[data-full="true"]::before { content: none; }
        }
      `}</style>
      <div dir={isRtl ? "rtl" : "ltr"} className="flex flex-col h-full overflow-y-auto text-slate-800 dark:text-slate-200 font-sans">

        {/* ── HEADER ─────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 sm:px-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
                <FileText className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                {translateHeader(activeLang, "Open Full Bill -")} <span className="font-mono text-blue-600 dark:text-blue-400">{poNumber}</span>
              </h2>
              <span className={cn("px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border", statusTone)}>
                {statusBadge}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t("Print Full Bill Invoice (PDF)")}</span>
              </button>
              {onTransfer && (
                <button
                  type="button"
                  onClick={() => onTransfer(order)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t("Transfer Payment")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition"
              >
                <X className="h-4 w-4" />
                <span>{t("CLOSE X")}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Transfer Status Panel (Local Purchase only) ────────── */}
        {isLocalPurchase && (
          <div className={`mx-4 mt-3 sm:mx-6 rounded-xl border-2 p-4 ${lpTransferred ? "border-slate-800 bg-slate-950 dark:bg-slate-900" : "border-rose-400 bg-rose-50 dark:bg-rose-950/50"}`}>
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
        )}

        <div className="p-4 sm:p-6 space-y-6">

          {/* ── FOUR CARDS ─────────────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-3 min-[701px]:grid-cols-2 min-[1001px]:grid-cols-4">
            {/* Card 1: PURCHASE BOOKING */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 bg-slate-50 px-3.5 py-2 dark:bg-slate-800/60">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">{t("PURCHASE BOOKING")}</span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">PO</span>
              </div>
              <div className="px-3.5 py-1.5">
                <InfoRow label={t("SELLER NAME")} sub={`${countryName} / ${branchName} / ${currency}`}>
                  <span className="font-sans whitespace-normal">{supplierName}</span>
                </InfoRow>
                <InfoRow label={t("PO NUMBER")}>{poNumber}</InfoRow>
                <InfoRow label={t("BILL NUMBER")}>{billNumber}</InfoRow>
                <InfoRow label={t("PURCHASE DATE")}>{dateFormatted}</InfoRow>
                <InfoRow label={t("GOODS")}>{invoiceGoods.length}</InfoRow>
              </div>
            </div>

            {/* Card 2: DEBIT ACCOUNT (DR) */}
            <div className="overflow-hidden rounded-xl border border-orange-200 bg-white dark:border-orange-900/50 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 bg-orange-50 px-3.5 py-2 dark:bg-orange-950/40">
                <span className="text-[11px] font-black uppercase tracking-wider text-orange-700 dark:text-orange-300">③ {t("DEBIT ACCOUNT (DR)")}</span>
                <span className="rounded border border-orange-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-orange-700 dark:border-orange-800 dark:bg-slate-900">DR</span>
              </div>
              <div className="px-3.5 py-1.5">
                <InfoRow label={t("Account No.")}>{purchaseAccountNo}</InfoRow>
                <InfoRow label={t("Account Name")}><span className="font-sans whitespace-normal">{purchaseAccountName}</span></InfoRow>
                <InfoRow label={t("Branch")}>{branchCode}</InfoRow>
                <InfoRow label={t("Currency")}>{currency}</InfoRow>
              </div>
            </div>

            {/* Card 3: CREDIT ACCOUNT (CR) */}
            <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white dark:border-emerald-900/50 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 bg-emerald-50 px-3.5 py-2 dark:bg-emerald-950/40">
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">④ {t("CREDIT ACCOUNT (CR)")}</span>
                <span className="rounded border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-emerald-700 dark:border-emerald-800 dark:bg-slate-900">CR</span>
              </div>
              <div className="px-3.5 py-1.5">
                <InfoRow label={t("Account No.")}>{salesAccountNo}</InfoRow>
                <InfoRow label={t("Account Name")}><span className="font-sans whitespace-normal">{salesAccountName}</span></InfoRow>
                <InfoRow label={t("Branch")}>{branchCode}</InfoRow>
                <InfoRow label={t("Currency")}>{currency}</InfoRow>
              </div>
            </div>

            {/* Card 4: BILL SUMMARY */}
            <div className="overflow-hidden rounded-xl border border-blue-200 bg-white dark:border-blue-900/50 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 bg-blue-50 px-3.5 py-2 dark:bg-blue-950/40">
                <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">{t("BILL SUMMARY")}</span>
                <span className="rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-blue-700 dark:border-blue-800 dark:bg-slate-900">{billCurrency}</span>
              </div>
              <div className="px-3.5 py-1.5">
                <InfoRow
                  label={t("TOTAL PURCHASE (BILL AMOUNT)")}
                  sub={bookingAmounts ? displayAmount(finalBillAmount, finalBillCurrency) : `${displayNumber(totalPurchaseLC)} ${localCurrency}`}
                >
                  {displayAmount(billAmount, billCurrency)}
                </InfoRow>
                <InfoRow label={t("TOTAL PAID")} sub={`${fmt(totalPaidLC)} ${localCurrency}`}>
                  <span className="text-emerald-600 dark:text-emerald-400">{fmt(totalPaidFC)} {currency}</span>
                </InfoRow>
                <InfoRow label={t("TOTAL REMAINING")} sub={`${t("Local Balance")} ${fmt(remainingLC)} ${localCurrency}`}>
                  <span className="text-red-600 dark:text-red-400">{fmt(remainingFC)} {currency}</span>
                </InfoRow>
                <InfoRow label={t("Exchange Rate")} sub={`${t("FINAL CURRENCY")} ${bookingAmounts ? finalBillCurrency : localCurrency}`}>
                  {bookingAmounts ? billRateLabel : `1 ${currency} = ${exchangeRate.toFixed(4)}`}
                </InfoRow>
                <div className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t("Final Converted")} ({bookingAmounts ? finalBillCurrency : currency})</span>
                  <span className="font-mono text-[13px] font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                    {bookingAmounts ? displayAmount(finalBillAmount, finalBillCurrency) : displayAmount(totalPurchaseFC, currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── TABS ───────────────────────────────────────────────── */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white/70 p-1 text-xs dark:bg-slate-900/70">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "min-h-9 px-3.5 py-2 font-bold rounded-lg transition",
                  activeTab === tab
                    ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200 dark:border-slate-700"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/60"
                )}
              >
                {t(tab)}
              </button>
            ))}
          </div>

          {/* ── GOODS & WEIGHTS DETAILS ────────────────────────────── */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              {t("GOODS & WEIGHTS DETAILS")}
            </div>
            <table className="ofb-table w-full border-collapse text-xs text-start">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[10.5px] border-b border-slate-200 dark:border-slate-800">
                  <Th className="px-3 py-2.5 text-center w-10">#</Th>
                  <Th className="px-3 py-2.5 text-start">{goodsHeaders[1]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[2]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[3]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[4]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[5]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[6]}</Th>
                  <Th className="px-3 py-2.5 text-end">{goodsHeaders[7]}</Th>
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
                  const lineFinalAmount = bookingAmounts ? (line ? line.finalAmount : finalBillAmount) : (lpRow ? (Number(g.finalAmount) || total * exchangeRate) : total);
                  return (
                    <tr key={index} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800">
                      <td data-label={goodsHeaders[0]} className="px-3 py-2.5 text-center font-bold text-slate-400">{index + 1}</td>
                      <td data-label={goodsHeaders[1]} className="px-3 py-2.5 font-bold text-slate-800 dark:text-slate-200">
                        {g.goodsName || g.productName || "—"}
                        {g.spec && <span className="block text-[11px] font-normal text-slate-400">({g.spec})</span>}
                      </td>
                      <td data-label={goodsHeaders[2]} className="px-3 py-2.5 text-end font-mono">{qty.toLocaleString()}</td>
                      <td data-label={goodsHeaders[3]} className="px-3 py-2.5 text-end font-mono">{gross.toLocaleString()}</td>
                      <td data-label={goodsHeaders[4]} className="px-3 py-2.5 text-end font-mono">{net.toLocaleString()}</td>
                      <td data-label={goodsHeaders[5]} className="px-3 py-2.5 text-end font-mono">{bookingAmounts && line ? displayNumber(line.price) : price.toFixed(2)}</td>
                      <td data-label={goodsHeaders[6]} className="px-3 py-2.5 text-end font-mono font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineAmount)}</td>
                      <td data-label={goodsHeaders[7]} className="px-3 py-2.5 text-end font-mono font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineFinalAmount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/60 font-black border-t border-slate-200 dark:border-slate-800">
                  <td data-label="" data-full="true" colSpan={2} className="px-3 py-2.5 uppercase text-slate-700 dark:text-slate-300">{t("TOTAL")}</td>
                  <td data-label={goodsHeaders[2]} className="px-3 py-2.5 text-end font-mono">{sumQty.toLocaleString()}</td>
                  <td data-label={goodsHeaders[3]} className="px-3 py-2.5 text-end font-mono">{sumGrossWt.toLocaleString()}</td>
                  <td data-label={goodsHeaders[4]} className="px-3 py-2.5 text-end font-mono">{sumNetWt.toLocaleString()}</td>
                  <td data-empty="true" className="px-3 py-2.5"></td>
                  <td data-label={goodsHeaders[6]} className="px-3 py-2.5 text-end font-mono text-emerald-600 dark:text-emerald-400">{displayNumber(billAmount)}</td>
                  <td data-label={goodsHeaders[7]} className="px-3 py-2.5 text-end font-mono text-emerald-600 dark:text-emerald-400">{displayNumber(bookingAmounts ? finalBillAmount : sumTotalAmt)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* ── PAYMENTS (Credit Entries + Roznamcha + Endorsement, one row per payment) ── */}
          <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden dark:border-emerald-900/40 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 dark:bg-emerald-950/40 px-4 py-2.5 border-b border-emerald-200 dark:border-emerald-900/40">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  {t("CREDIT ENTRIES (CR) - PAYMENTS MADE TO SUPPLIER")}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                  {paymentRows.length} {t("Payments")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="min-h-9 px-3 rounded-lg bg-white text-blue-700 hover:bg-blue-50 dark:bg-slate-900 dark:text-blue-300 text-[11px] font-black uppercase transition border border-blue-200 dark:border-blue-800"
                >
                  {t("VIEW ROZNAMCHA SUMMARY")}
                </button>
                <button
                  type="button"
                  onClick={openPaymentEntry}
                  className="inline-flex min-h-9 items-center gap-1 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] uppercase shadow-sm transition"
                >
                  <WalletCards className="h-3.5 w-3.5" />
                  <span>{t("Payment Entry")}</span>
                </button>
              </div>
            </div>
            <table className="ofb-table w-full border-collapse text-xs text-start">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-bold uppercase text-[10.5px] border-b border-slate-200 dark:border-slate-800 align-bottom">
                  <Th className="px-3 py-2.5 text-center w-10">{payHeaders[0]}</Th>
                  <Th className="px-3 py-2.5 text-start">{payHeaders[1]}</Th>
                  <Th className="px-3 py-2.5 text-start">{t("VOUCHER / REF NO.")} · {t("ROZNAMCHA NO.")}<span className="block font-medium">{t("TYPE")} · {t("USER NAME")}</span></Th>
                  <Th className="px-3 py-2.5 text-start">{t("DR ACCOUNT (SUPPLIER)")}<span className="block font-medium">{t("CR ACCOUNT (PAID FROM)")}</span></Th>
                  <Th className="px-3 py-2.5 text-end">{t("AMOUNT")} ({currency})<span className="block font-medium">{t("EXCHANGE RATE")}</span></Th>
                  <Th className="px-3 py-2.5 text-end">{payHeaders[5]}</Th>
                  <Th className="px-3 py-2.5 text-end">{payHeaders[6]}</Th>
                  <Th className="px-3 py-2.5 text-center">{payHeaders[7]}</Th>
                  <Th className="px-3 py-2.5 text-center w-12">{payHeaders[8]}</Th>
                </tr>
              </thead>
              <tbody>
                {paymentRows.length > 0 ? (
                  paymentRows.map((r: any) => (
                    <tr key={r.srNo} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800 align-top">
                      <td data-label={payHeaders[0]} className="px-3 py-2.5 text-center font-mono font-bold text-slate-400">{r.srNo}</td>
                      <td data-label={payHeaders[1]} className="px-3 py-2.5 whitespace-nowrap">{r.date}</td>
                      <td data-label={payHeaders[2]} className="px-3 py-2.5">
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{r.voucherNo}</span>
                        <span className="block text-[11px] text-slate-500">
                          <span className="font-mono text-purple-600 dark:text-purple-400">{r.roznamchaNo}</span> · {r.type} · {r.userName}
                        </span>
                        <span className="block text-[11px] text-slate-400 line-clamp-2" title={r.narration}>{r.narration}</span>
                      </td>
                      <td data-label={payHeaders[3]} className="px-3 py-2.5">
                        <span className="block font-bold text-blue-600 dark:text-blue-400">{r.drAccount}</span>
                        <span className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400">{r.crAccount}</span>
                      </td>
                      <td data-label={payHeaders[4]} className="px-3 py-2.5 text-end">
                        <span className="block font-mono font-bold">{fmt(r.amountFC)}</span>
                        <span className="block font-mono text-[11px] text-slate-500">× {r.exchangeRate.toFixed(4)}</span>
                      </td>
                      <td data-label={payHeaders[5]} className="px-3 py-2.5 text-end font-mono font-bold">{fmt(r.amountLC)}</td>
                      <td data-label={payHeaders[6]} className={cn("px-3 py-2.5 text-end font-mono font-black", r.balanceAfter < 0 ? "text-red-600 dark:text-red-400" : "text-slate-800 dark:text-slate-200")}>
                        {fmt(r.balanceAfter)}
                      </td>
                      <td data-label={payHeaders[7]} className="px-3 py-2.5 text-center">
                        <span className="px-2 py-0.5 rounded text-[11px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 whitespace-nowrap">
                          {r.status}
                        </span>
                      </td>
                      <td data-label={payHeaders[8]} className="px-3 py-2.5 text-center">
                        <ViewportActionMenu
                          ariaLabel="Payment Actions"
                          buttonClassName="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
                          trigger={<MoreVertical className="h-4 w-4" />}
                          menuClassName="font-semibold p-0 w-44 shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden"
                        >
                          {(close) => (
                            <div className="py-1">
                              <button
                                type="button"
                                onClick={() => { close(); openPaymentEntry(); }}
                                className="flex w-full items-center px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30 transition"
                              >
                                <WalletCards className="me-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                {t("Payment Entry")}
                              </button>
                              <button
                                type="button"
                                onClick={() => { close(); handlePrint(); }}
                                className="flex w-full items-center px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                              >
                                <Printer className="me-2 h-3.5 w-3.5 text-slate-500" />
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
                    <td data-full="true" colSpan={9} className="px-4 py-8 text-center text-slate-400 font-semibold italic">
                      {loadingPayments ? "…" : t("No payments recorded yet.")}
                    </td>
                  </tr>
                )}
              </tbody>
              {paymentRows.length > 0 && (
                <tfoot>
                  <tr className="bg-emerald-50/60 dark:bg-emerald-950/40 font-black border-t border-emerald-200 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                    <td data-label="" data-full="true" colSpan={4} className="px-3 py-2.5 uppercase">{t("TOTAL CREDIT")}</td>
                    <td data-label={`${t("AMOUNT")} (${currency})`} className="px-3 py-2.5 text-end font-mono">{fmt(totalCreditFC)}</td>
                    <td data-label={payHeaders[5]} className="px-3 py-2.5 text-end font-mono">{fmt(totalCreditLC)}</td>
                    <td data-empty="true" colSpan={3}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* ── TRANSPORT & LOGISTICS DETAILS ──────────────────────── */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              {t("TRANSPORT & LOGISTICS DETAILS")}
            </div>
            <div className="grid grid-cols-2 gap-3 p-4 text-xs sm:grid-cols-5">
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
      </div>
    </SimpleModal>
  );
}

/** A Local Purchase register row (local_purchases), as opposed to a Purchase Booking order. */
function isLocalPurchaseRow(order: any): boolean {
  if (!order) return false;
  return !!(order.goods_name || order.quantity_kgs || order.purchase_account_no || order.journal_entry_id || order.transferred_at || Array.isArray(order.line_items))
    && !order.form_data?.form?.purchaseContractNo;
}

/** Goods lines of a Local Purchase row: its saved line_items, else the single-line columns of the row. */
function localPurchaseGoods(order: any): any[] {
  const lines = Array.isArray(order.line_items) ? order.line_items : Array.isArray(order.lineItems) ? order.lineItems : [];
  const fromLine = (l: any) => {
    const qty = Number(l.quantityCount ?? l.numbers ?? l.quantityKgs ?? 0) || 0;
    const purchase = Number(l.purchaseCost ?? l.amount ?? 0) || 0;
    const spec = [l.brand, l.size, l.qualityDetails].filter((v: any) => v && String(v).trim() && String(v).trim() !== "-").join(" · ");
    return {
      goodsName: l.goodsName || order.goods_name || "—",
      spec: spec || undefined,
      qtyNo: qty,
      grossWeight: Number(l.totalGrossWeight ?? 0) || 0,
      netWeight: Number(l.netWeight ?? 0) || 0,
      coursePrice: Number(l.purchaseRate ?? 0) || 0,
      totalAmount: purchase || (Number(l.finalCost ?? l.finalAed ?? 0) || 0),
      finalAmount: Number(l.finalCost ?? l.finalAed ?? 0) || 0,
    };
  };
  if (lines.length > 0) return lines.map(fromLine);
  if (!order.goods_name) return [];
  return [fromLine({
    goodsName: order.goods_name,
    brand: order.brand,
    size: order.size,
    numbers: order.numbers,
    totalGrossWeight: order.total_gross_weight,
    netWeight: order.net_weight,
    purchaseRate: order.purchase_rate,
    purchaseCost: order.purchase_cost,
    finalCost: order.final_cost,
  })];
}
