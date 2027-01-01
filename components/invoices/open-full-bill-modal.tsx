"use client";

import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeUom } from "@/lib/i18n/uom";
import { billFxOperator, effectiveFxRate } from "@/lib/purchases/fx-operator";
import { actualPayments, inOrder, paymentAccounts, loadingsOfLocalPurchase, loadingsOfSales, settleBill, type FullBillLoading } from "@/lib/purchases/full-bill";
import type { SalesBillFacts } from "@/lib/sales/bill-facts";
import { bookingMoney, goodsPlace, type BookingTransferHistory } from "@/lib/purchases/booking-position";
import type { LedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";
import { localPurchaseLoadingStats } from "@/lib/purchases/local-purchase-loading-entry";
import { day, placeSentence, PURCHASE_BILL_FORM_KEY, renderPurchaseBill } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { currentFormDesign } from "@/features/office-studio/use-form-design";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Printer, FileText, WalletCards, Send } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import type { SupportedLanguage as LanguageCode } from "@/lib/i18n/languages";
import { autoTranslate5Languages } from "@/lib/i18n/multilingual-translator";
import { receiptFormKey, RECEIPT_KINDS, renderBillReceipt, type ReceiptKind, type ReceiptPayment } from "@/lib/reports/purchase-bill/build-bill-receipt";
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

  const [payments, setPayments] = useState<any[]>(initialPayments || []);
  const [loadingPayments, setLoadingPayments] = useState<boolean>(false);
  const s = useErpScreen("fbill", propLang);
  /** the bill's ledger posting, accounts and loadings (purchase booking), or the loadings of a sale; null = not read */
  const [preview, setPreview] = useState<(LedgerTransferPreview & { history?: BookingTransferHistory | null }) | null>(null);
  const [salesLoadings, setSalesLoadings] = useState<FullBillLoading[] | null>(null);
  const isSales = isSalesRow(order);
  /** serials, ledger posting and real goods names of a sale */
  const [facts, setFacts] = useState<SalesBillFacts | null>(null);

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

  useEffect(() => {
    if (!order?.id || !isOpen) return;
    setPreview(null); setSalesLoadings(null);
    if (isLocalPurchaseRow(order)) return; // its loadings are on the row itself
    let alive = true;
    const read = async (url: string) => { const res = await fetch(url, { credentials: "include", cache: "no-store" }); const body = await res.json(); return res.ok !== false && body?.ok ? body.data : null; };
    void (async () => {
      try {
        if (!isSalesRow(order)) { const d = await read(`/api/erp/purchases/orders/${encodeURIComponent(order.id)}/transfer?lang=${encodeURIComponent(activeLang)}`); if (alive && d?.billNo !== undefined) setPreview(d); return; }
        for (const source of ["booking", "local"]) {
          const d = await read(`/api/erp/sales/loading?source=${source}&orderId=${encodeURIComponent(order.id)}`).catch(() => null);
          if (d?.records) { if (alive) setSalesLoadings(loadingsOfSales(d.records)); return; }
        }
      } catch { /* the bill still shows; the loading table says it could not be read */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one read per opened bill, not per refreshed row
  }, [order?.id, isOpen, activeLang]);

  // Fetch live payments for this order
  useEffect(() => {
    if (!order?.id || !isOpen) return;
    // A Local Purchase row is not a purchase order: its payments come with the row (payment_entries); the
    // purchase-order payments endpoint would answer "none" and wipe them.
    if (isLocalPurchaseRow(order) || isSalesRow(order)) setPayments(Array.isArray(initialPayments) ? initialPayments : []);
    if (isLocalPurchaseRow(order)) return;
    const sale = isSalesRow(order);
    let cancelled = false;
    async function loadPayments() {
      setLoadingPayments(true);
      try {
        const res = await fetch(sale ? `/api/erp/sales/orders/${encodeURIComponent(order.id)}/payments?lang=${activeLang}` : `/api/erp/purchases/orders/${order.id}/payments?lang=${activeLang}`, { credentials: "include" });
        const body = await res.json();
        if (body?.ok && body.data?.payments && !cancelled) {
          setPayments(body.data.payments);
          if (sale) setFacts(body.data.bill ?? null);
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
  const savedGoods = lpGoods.length > 0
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
  // goods saved under a purchase number get their real name
  const goodsEntries = !facts?.goods.length ? savedGoods : savedGoods.map((g: any) => { const real = facts.goods.find((x) => x.was.toLowerCase() === String(g.goodsName ?? "").trim().toLowerCase()); return real ? { ...g, goodsName: real.name, spec: [real.brand, real.size, real.origin].filter(Boolean).join(" · ") || g.spec } : g; });

  const poNumber = order.purchase_order_no || order.purchaseBookingOrderNumber
    || (isSales ? order.sales_order_no || order.salesBookingOrderNumber : lpRow ? (order.contract_no || order.journal_serial_no || "—") : `PO-${order.id?.slice(0, 8) || "001"}`);
  const billNumber = form.manualBillNumber || form.billNo || order.purchase_contract_no
    || (lpRow ? (order.manual_bill_no || order.journal_serial_no || "—") : "—");
  const purchaseDate = form.purchaseDate || order.purchaseDate || order.bookingDate || order.loading_date || order.created_at || new Date().toISOString();
  const dateFormatted = new Date(purchaseDate).toLocaleDateString("en-GB");

  const countryName = String(order.countryName || order.countries?.name || form.countryName || "—");
  const branchName = String(order.branchName || order.country_branches?.name || form.branchName || "—");
  const branchCode = String(order.country_branches?.code || form.branchCode || "—");
  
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
  const { debit, credit } = billAccounts(isLocalPurchase ? "local_purchase" : isSales ? "sales_order" : "purchase_order", order);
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
  const totalPurchaseLC = lpFinalTotal > 0 ? lpFinalTotal : totalPurchaseFC * effectiveFxRate(exchangeRate, billFxOperator(order.form_data));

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

  // The entry that moved the bill to the ledger is not a payment, and a cancelled payment is not money.
  const history = preview?.history ?? null;
  const applied = new Map((history?.payments ?? []).map((p) => [p.id, p.applied]));
  const settled = settleBill(
    inOrder(actualPayments(payments).map((p: any) => ({ ...p, applied_purchase_amount: p.applied_purchase_amount ?? applied.get(p.id) ?? null }))),
    { currency: String(billCurrency).toUpperCase(), finalCurrency: String(finalBillCurrency).toUpperCase(), total: billAmount ?? totalPurchaseFC, final: finalBillAmount ?? totalPurchaseLC },
  );
  const { paidFC: totalPaidFC, paidFinal: totalPaidLC, leftFC: remainingFC, leftFinal: remainingLC } = settled;
  const isCompleted = remainingFC <= 0.01 && totalPaidFC > 0;
  const isPartiallyPaid = totalPaidFC > 0 && remainingFC > 0.01;

  // Goods totals
  const sumQty = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.qtyNo || g.quantity || 0), 0);
  const billGrossWt = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.grossWeight || 0), 0);
  const billNetWt = invoiceGoods.reduce((sum: number, g: any) => sum + Number(g.netWeight || 0), 0);
  const sumTotalAmt = totalPurchaseFC;

  const kindName = (k: unknown) => ({ advance: s.tGlobal("btr.advance", "Advance"), remaining: s.tGlobal("btr.remaining", "Remaining"), credit: s.tGlobal("btr.credit", "Credit") } as Record<string, string>)[String(k ?? "").toLowerCase()] ?? (k ? String(k) : "—");
  const paymentSerial = (p: any): string => p.roznamcha_entries?.branch_transaction_serial_number || p.roznamcha_entries?.country_transaction_serial_number || p.branch_serial || p.reference_no || p.source_reference_no || "—";

  // ── loadings ──
  const loadings: FullBillLoading[] | null = lpRow ? loadingsOfLocalPurchase(localPurchaseLoadingStats(order).entries, order.goods_name) : isSales ? salesLoadings : history?.loadings ?? null;
  const unit = localizeUom(activeLang, String(goodsEntries[0]?.qtyName || goodsEntries[0]?.unit || order.quantity_name || ""));
  // a bill saved without weight takes the weight that was really loaded, once all of it is loaded
  const weighed = (k: "gross" | "net", saved: number) => { if (saved > 0 || !loadings?.length) return saved; const all = loadings.reduce((t2, l) => t2 + l.quantity, 0) >= sumQty - 0.001; return all ? loadings.reduce((t2, l) => t2 + Number(l[k] || 0), 0) : saved; };
  const sumGrossWt = weighed("gross", billGrossWt), sumNetWt = weighed("net", billNetWt);
  const loadedQty = (loadings ?? []).reduce((t2, l) => t2 + l.quantity, 0);
  const place = loadings ? goodsPlace({ ordered: sumQty, loaded: loadedQty, loadings: loadings.length, received: loadings.filter((l) => l.received).length, settled: isCompleted }) : null;

  // ── ledger posting (Dr / Cr) ──
  const posted = lpRow ? lpTransferred : preview ? preview.alreadyPosted : ["posted", "transferred"].includes(String(order.ledger_posting_status || "").toLowerCase());
  const posting = history?.posting ?? facts?.posting ?? null;
  const billSerials = history?.billSerials ?? facts?.serials ?? null;
  const postedOn = posting?.postedAt ? day(posting.postedAt) : lpTransferredAt || null;

  const handlePrint = () => {
    // Same sheet as the Purchase Booking register: read from the saved booking, never re-derived here.
    if (preview) { void printWholeBill(); return; }
    void printReceipt("statement", null);
  };
  /** goods, accounts, payments and loadings on the office template; the same document the transfer screen prints */
  const printWholeBill = async () => {
    if (!preview) return;
    const [design, branding] = await Promise.all([currentFormDesign(PURCHASE_BILL_FORM_KEY), resolveDocumentBranding({ countryId: form.countryId || null, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null }, activeLang).catch(() => null)]);
    const make = (o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => renderPurchaseBill({ lang: (o.lang || activeLang) as never, order, preview, history, bill: bookingMoney(order, preview.originalAmount), finalCurrency: String(finalBillCurrency), branding, orientation: o.orientation, design: o.design ?? design });
    printStore.openPrint(make({}), `${s.tGlobal("btr.doc_title", "Purchase bill")} — ${poNumber}`, { lang: activeLang, formKey: PURCHASE_BILL_FORM_KEY, drawsDesign: true, rebuild: (o) => make(o as never) });
  };

  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // the party of the bill stands in only on its own side, when an old payment kept no account
  const accountsOf = (p: any) => { const a = paymentAccounts(p); const party = { name: isSales ? purchaseAccountName : supplierName, code: isSales ? purchaseAccountNo : salesAccountNo }; return { debit: a.debit ?? (isSales ? null : party), credit: a.credit ?? (isSales ? party : null) }; };
  const receiptLines: ReceiptPayment[] = settled.rows.map((r) => { const p = r.raw as any, a = accountsOf(p); return { on: p.entry_date || p.payment_date || p.created_at || null, serial: paymentSerial(p), kind: kindName(p.kind), debit: a.debit?.name || "—", debitNo: a.debit?.code || null, credit: a.credit?.name || "—", creditNo: a.credit?.code || null, amount: r.fc, final: r.final, balance: r.balance, note: p.narration || null }; });
  const printReceipt = async (kind: ReceiptKind, index: number | null) => {
    const [design, branding] = await Promise.all([currentFormDesign(receiptFormKey(kind, isSales)), resolveDocumentBranding({ countryId: form.countryId || order.country_id || null, countryBranchId: form.countryBranchId || order.country_branch_id || null, cityBranchId: form.cityBranchId || order.city_branch_id || null }, activeLang).catch(() => null)]);
    const make = (o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => renderBillReceipt({
      lang: (o.lang || activeLang) as never, kind, sale: isSales, billNo: poNumber, manualNo: billNumber, billDate: purchaseDate, debit: { code: purchaseAccountNo, name: purchaseAccountName }, credit: { code: salesAccountNo, name: salesAccountName },
      currency: String(billCurrency), finalCurrency: String(finalBillCurrency), total: billAmount ?? totalPurchaseFC, finalTotal: finalBillAmount, paid: totalPaidFC, paidFinal: totalPaidLC, left: remainingFC, leftFinal: remainingLC,
      rate: bookingAmounts ? billRateLabel || "—" : `${billFxOperator(order.form_data) === "/" ? "÷" : "×"} ${exchangeRate}`,
      goods: invoiceGoods.map((x: any, k: number) => { const line = bookingAmounts?.lines[k]; const own = Number(x.totalAmount || 0) || Number(x.qtyNo || x.quantity || 0) * Number(x.coursePrice || x.unitPrice || 0); return { name: String(x.goodsName || x.productName || ""), quantity: Number(x.qtyNo || x.quantity || 0), unit: String(x.qtyName || x.unit || ""), gross: Number(x.grossWeight || 0) || (invoiceGoods.length === 1 ? sumGrossWt : 0), net: Number(x.netWeight || 0) || (invoiceGoods.length === 1 ? sumNetWt : 0), amount: line ? line.amount : own, final: line ? line.finalAmount : Number(x.finalAmount || 0) || null }; }),
      payments: receiptLines, loadings, payment: index == null ? null : receiptLines[index], branding, orientation: o.orientation, design: o.design ?? design,
    });
    printStore.openPrint(make({}), `${s.t(`r_${kind}`, "Receipt")} — ${poNumber}`, { lang: activeLang, formKey: receiptFormKey(kind, isSales), drawsDesign: true, rebuild: (o) => make(o as never) });
  };

  const openPaymentEntry = () => {
    if (onOpenPaymentEntry) {
      onOpenPaymentEntry(order);
    } else {
      router.push(`/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=${encodeURIComponent(poNumber)}&source=${/local/i.test(String(order?.order_type || order?.source_type || "")) ? "local" : "booking"}`);
    }
  };

  const statusTone = isCompleted
    ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
    : isPartiallyPaid
    ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
    : "bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300";

  const g = s.tGlobal;
  const amt = (v: number | null, code: string) => (v == null ? "—" : <bdi dir="ltr" className="whitespace-nowrap">{fmt(v)} {code}</bdi>);
  const kv = (rows: Array<[string, React.ReactNode]>) => (
    <dl className="divide-y divide-slate-100 dark:divide-slate-800">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== "—").map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3 py-0.5"><dt className="min-w-[33%] flex-1 text-[12px] text-slate-600 dark:text-slate-400">{k}</dt><dd dir="auto" className="min-w-0 max-w-[67%] break-words text-end text-[13px] font-bold text-slate-900 dark:text-slate-100">{v}</dd></div>)}
    </dl>
  );
  const TONE = { slate: "border-slate-300 [&>h3]:bg-slate-700", blue: "border-blue-300 [&>h3]:bg-blue-700", orange: "border-orange-300 [&>h3]:bg-orange-700", green: "border-emerald-300 [&>h3]:bg-emerald-700", red: "border-red-300 [&>h3]:bg-red-700", violet: "border-violet-300 [&>h3]:bg-violet-700" };
  const card = (id: string, tone: keyof typeof TONE, title: string, body: React.ReactNode, tag?: React.ReactNode) => (
    <section data-testid={`fb-card-${id}`} className={cn("min-w-0 overflow-hidden rounded-lg border bg-white dark:bg-slate-900", TONE[tone])}>
      <h3 className="flex items-center justify-between gap-2 px-3 py-1.5 text-[13px] font-bold text-white"><span>{title}</span>{tag && <span className="rounded bg-white/20 px-1.5 text-[12px]">{tag}</span>}</h3>
      <div className="px-3 py-1.5">{body}</div>
    </section>
  );
  const accountRows = (code: string, name: string, c: NonNullable<BookingTransferHistory["accounts"]["debit"]> | null | undefined): Array<[string, React.ReactNode]> => [
    [t("Account Name"), name], [t("Account No."), <bdi key="c" dir="ltr">{code}</bdi>],
    [g("btr.company", "Company"), c?.company], [g("btr.phone", "Phone"), c?.phone ? <bdi dir="ltr">{c.phone}</bdi> : null],
    [t("Branch"), [c?.branch, c?.city].filter(Boolean).join(", ") || branchName], [t("Currency"), c?.currency || currency],
  ];
  const tableHead = "px-3 py-2 text-start text-[12px] font-bold";
  const tcell = "px-3 py-2 text-[13px]";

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
  const oneMoney = String(billCurrency).toUpperCase() === String(finalBillCurrency).toUpperCase();
  const accountCell = (a: { name: string; code: string } | null) => (a ? <><span className="block font-semibold text-slate-900 dark:text-slate-100">{a.name}</span>{a.code ? <bdi dir="ltr" className="block text-[11.5px] text-slate-600 dark:text-slate-400">{a.code}</bdi> : null}</> : "—");
  const payHeaders = [
    "#", t("DATE"), g("btr.serial_no", "Serial no."), g("btr.type", "Type"), s.t("dr_account", "Debit account (Dr)"), s.t("cr_account", "Credit account (Cr)"),
    `${t("AMOUNT")} (${billCurrency})`, ...(oneMoney ? [] : [`${t("FINAL AMOUNT")} (${finalBillCurrency})`]), `${t("BALANCE AFTER")} (${billCurrency})`,
  ];
  const loadHeaders = ["#", g("btr.loading_no", "Loading no."), g("btr.container", "Container"), s.t("bl_truck", "B/L or truck"), g("btr.goods", "Goods"), g("btr.loading_date", "Loading date"), g("btr.quantity", "Quantity"), t("GROSS WT"), t("NET WT"), g("btr.receiving_date", "Receiving date"), t("STATUS")];

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      className="!my-0 !h-auto !max-h-[94dvh] !w-[min(1240px,96vw)] !max-w-none overflow-hidden !rounded-xl border border-slate-300 bg-slate-100 p-0 shadow-2xl max-[700px]:!h-[100dvh] max-[700px]:!max-h-none max-[700px]:!w-screen max-[700px]:!rounded-none dark:border-slate-700 dark:bg-slate-950 [&>div:first-child]:hidden [&>div:last-child>div]:!space-y-0 [&>div:last-child>div]:!p-0"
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
      <div dir={isRtl ? "rtl" : "ltr"} data-testid="full-bill" className="flex min-h-full flex-col text-slate-800 dark:text-slate-200 font-sans">

        {/* ── HEADER ─────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-2 sm:px-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
                <FileText className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                {translateHeader(activeLang, "Open Full Bill -")} <span className="font-mono text-blue-600 dark:text-blue-400">{poNumber}</span>
              </h2>
              <span className={cn("px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border", statusTone)}>
                {isCompleted ? g("btr.is_complete", "Complete") : isPartiallyPaid ? s.t("partly_paid", "Partly paid") : s.t("unpaid", "Not paid yet")}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{s.t("print_bill", "Print Full Bill Invoice (PDF)")}</span>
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
                <span>{g("common.close", "Close")}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 p-2.5 sm:p-3">

          {/* ── the bill, its two accounts and its money ── */}
          <div className="grid grid-cols-1 gap-2.5 min-[701px]:grid-cols-2 min-[1100px]:grid-flow-col min-[1100px]:auto-cols-fr min-[1100px]:grid-cols-none">
            {card("bill", "slate", isSales ? s.t("sales_bill", "Sales bill") : lpRow ? g("slr.local_purchase", "Local purchase") : t("PURCHASE BOOKING"), kv([
              [t("PO NUMBER"), <bdi key="n" dir="ltr">{poNumber}</bdi>], [t("BILL NUMBER"), <bdi key="b" dir="ltr">{billNumber}</bdi>], [g("btr.date", "Date"), <bdi key="d" dir="ltr">{dateFormatted}</bdi>],
              [isSales ? s.t("customer", "Customer") : t("SELLER NAME"), isSales ? purchaseAccountName : supplierName], [t("Branch"), [countryName, branchName].filter((v) => v && v !== "—").join(" / ")],
              [s.t("serials", "Serials (group / country / branch)"), billSerials && (billSerials.superAdmin || billSerials.country || billSerials.branch) ? <>{[billSerials.superAdmin, billSerials.country, billSerials.branch].filter(Boolean).map((v) => <bdi key={v} dir="ltr" className="block whitespace-nowrap">{v}</bdi>)}</> : null],
            ]))}
            {card("debit", "orange", t("DEBIT ACCOUNT (DR)"), kv(accountRows(purchaseAccountNo, purchaseAccountName, history?.accounts.debit)), "Dr")}
            {card("credit", "green", t("CREDIT ACCOUNT (CR)"), kv(accountRows(salesAccountNo, salesAccountName, history?.accounts.credit)), "Cr")}
            {card("money", "blue", t("BILL SUMMARY"), (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {([
                  [isSales ? s.t("total_sale", "Total sale (bill amount)") : s.t("total_purchase", "Total purchase (bill amount)"), displayAmount(billAmount, billCurrency), displayAmount(finalBillAmount, finalBillCurrency), ""],
                  [t("TOTAL PAID"), `${fmt(totalPaidFC)} ${billCurrency}`, finalBillAmount == null ? "—" : `${fmt(totalPaidLC)} ${finalBillCurrency}`, "text-emerald-700 dark:text-emerald-400"],
                  [t("TOTAL REMAINING"), `${fmt(remainingFC)} ${billCurrency}`, `${t("Local Balance")} ${finalBillAmount == null ? "—" : `${fmt(remainingLC)} ${finalBillCurrency}`}`, remainingFC > 0.01 ? "text-red-700 dark:text-red-400" : "text-emerald-700"],
                ] as Array<[string, string, string, string]>).map(([k, v, f, tone]) => <div key={k} className="flex items-baseline justify-between gap-3 py-1"><span className="text-[12px] text-slate-600 dark:text-slate-400">{k}</span><span className={cn("text-end text-[13px] font-bold tabular-nums", tone)}><bdi className="block">{v}</bdi>{oneMoney ? null : <bdi className="block text-[12px]">{f}</bdi>}</span></div>)}
                {oneMoney ? null : <><div className="flex items-baseline justify-between gap-3 py-1"><span className="text-[12px] text-slate-600 dark:text-slate-400">{t("Exchange Rate")}</span><bdi dir="ltr" className="text-[13px] font-bold">{bookingAmounts ? billRateLabel || "—" : `${billFxOperator(order.form_data) === "/" ? "÷" : "×"} ${exchangeRate}`}</bdi></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-[12px] text-slate-600 dark:text-slate-400">{s.t("final_converted", "Final Converted")} ({finalBillCurrency})</span><bdi className="text-[13px] font-bold text-blue-700 dark:text-blue-400">{displayAmount(finalBillAmount, finalBillCurrency)}</bdi></div></>}
              </div>
            ), billCurrency)}
          </div>

          {/* ── its goods, loading, route and ledger posting ── */}
          <div className="grid grid-cols-1 gap-2.5 min-[701px]:grid-cols-2 min-[1100px]:grid-flow-col min-[1100px]:auto-cols-fr min-[1100px]:grid-cols-none">
            {card("goods", "violet", s.t("goods_weight", "Goods and weight"), kv([
              [g("btr.quantity", "Quantity"), <bdi key="q">{sumQty.toLocaleString()} {unit}</bdi>], [t("GROSS WT"), `${sumGrossWt.toLocaleString()} KG`], [t("NET WT"), `${sumNetWt.toLocaleString()} KG`], [s.t("goods_lines", "Goods entries"), String(invoiceGoods.length)],
            ]))}
            {card("loading", place === "received" || place === "final" ? "green" : "red", g("btr.where", "Where is this bill now?"), <>
              <p data-testid="fb-place" className={cn("rounded px-2 py-1 text-[13px] font-bold", place === "received" || place === "final" ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800")}>{place ? placeSentence(activeLang, place, { loadings: 0, loaded: 0, ordered: 0, unit: "" }) : loadingPayments ? "…" : s.t("loading_unread", "The loadings could not be read.")}</p>
              {place && kv([[s.t("loaded", "Loaded"), <bdi key="l">{loadedQty.toLocaleString()} {unit}</bdi>], [s.t("left_to_load", "Left to load"), <bdi key="r">{Math.max(0, sumQty - loadedQty).toLocaleString()} {unit}</bdi>], [g("btr.loading_entries", "Loading entries"), String(loadings?.length ?? 0)]])}
            </>)}
            {lpRow && !(form.loadingCountry || form.loadingPort || order.loading_date) ? null : card("route", "blue", s.t("route", "Route and dates"), kv([
              [g("btr.st_loading", "Loading"), [form.loadingCountry || form.originCountry, form.loadingPort || form.loadingBorder].filter(Boolean).join(", ")], [g("btr.loading_date", "Loading date"), day(form.loadingDate || order.loading_date || null)],
              [g("btr.receiving", "Receiving"), [form.receivedCountry || form.destinationCountry, form.receivedPort || form.receivingPort].filter(Boolean).join(", ")], [g("btr.receiving_date", "Receiving date"), day(form.receivedDate || order.receiving_date || null)],
              [t("Payment Condition"), form.paymentType || order.payment_mode],
            ]))}
            {card("posting", posted ? "green" : "red", s.t("posting", "Transferred to ledger (Dr / Cr)"), <>
              <p className={cn("rounded px-2 py-1 text-[13px] font-bold", posted ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800")}>{posted ? <>{g("btr.ev_posted", "Transferred to ledger")}{postedOn ? <> · <bdi dir="ltr">{postedOn}</bdi></> : null}</> : g("btr.ev_waiting", "Waiting for transfer")}</p>
              {kv([
                [`Dr · ${purchaseAccountName}`, posted ? amt(preview?.baseAmount ?? finalBillAmount, finalBillCurrency) : "—"], [`Cr · ${salesAccountName}`, posted ? amt(preview?.baseAmount ?? finalBillAmount, finalBillCurrency) : "—"],
                [s.t("serials", "Serials (group / country / branch)"), posting ? <bdi dir="ltr">{[posting.superAdminSerial, posting.countrySerial, posting.branchSerial].map((v) => v || "—").join(" / ")}</bdi> : null],
                [s.t("posted_by", "Transferred by"), posting?.postedBy],
              ])}
            </>)}
          </div>

          {/* ── GOODS & WEIGHTS DETAILS ────────────────────────────── */}
          <div className="overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
            <h3 className="bg-violet-700 px-3 py-1.5 text-[13px] font-bold text-white">{s.t("goods_details", "Goods and weight details")}</h3>
            <table className="ofb-table w-full border-collapse text-xs text-start">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-700 font-bold text-[12px] border-b border-slate-200 dark:border-slate-800">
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
                  const only = invoiceGoods.length === 1;
                  const gross = Number(g.grossWeight || 0) || (only ? sumGrossWt : 0);
                  const net = Number(g.netWeight || 0) || (only ? sumNetWt : 0);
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
                      <td data-label={goodsHeaders[2]} className="px-3 py-2 text-end text-[13px] tabular-nums">{qty.toLocaleString()}</td>
                      <td data-label={goodsHeaders[3]} className="px-3 py-2 text-end text-[13px] tabular-nums">{gross.toLocaleString()}</td>
                      <td data-label={goodsHeaders[4]} className="px-3 py-2 text-end text-[13px] tabular-nums">{net.toLocaleString()}</td>
                      <td data-label={goodsHeaders[5]} className="px-3 py-2 text-end text-[13px] tabular-nums">{bookingAmounts && line ? displayNumber(line.price) : price.toFixed(2)}</td>
                      <td data-label={goodsHeaders[6]} className="px-3 py-2 text-end text-[13px] tabular-nums font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineAmount)}</td>
                      <td data-label={goodsHeaders[7]} className="px-3 py-2 text-end text-[13px] tabular-nums font-bold text-slate-900 dark:text-slate-100">{displayNumber(lineFinalAmount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/60 font-black border-t border-slate-200 dark:border-slate-800">
                  <td data-label="" data-full="true" colSpan={2} className="px-3 py-2.5 uppercase text-slate-700 dark:text-slate-300">{t("TOTAL")}</td>
                  <td data-label={goodsHeaders[2]} className="px-3 py-2 text-end text-[13px] tabular-nums">{sumQty.toLocaleString()}</td>
                  <td data-label={goodsHeaders[3]} className="px-3 py-2 text-end text-[13px] tabular-nums">{sumGrossWt.toLocaleString()}</td>
                  <td data-label={goodsHeaders[4]} className="px-3 py-2 text-end text-[13px] tabular-nums">{sumNetWt.toLocaleString()}</td>
                  <td data-empty="true" className="px-3 py-2.5"></td>
                  <td data-label={goodsHeaders[6]} className="px-3 py-2 text-end text-[13px] tabular-nums text-emerald-600 dark:text-emerald-400">{displayNumber(billAmount)}</td>
                  <td data-label={goodsHeaders[7]} className="px-3 py-2 text-end text-[13px] tabular-nums text-emerald-600 dark:text-emerald-400">{displayNumber(bookingAmounts ? finalBillAmount : sumTotalAmt)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* ── loadings ── */}
          <section data-testid="fb-loadings" className="order-last overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
            <h3 className="bg-orange-700 px-3 py-1.5 text-[13px] font-bold text-white">{g("btr.loading_entries", "Loading entries")} ({loadings?.length ?? 0})</h3>
            <table data-no-cards className="ofb-table w-full border-collapse">
              <thead><tr className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{loadHeaders.map((h, i) => <th key={i} className={cn(tableHead, i >= 6 && i <= 8 && "!text-end")}>{h}</th>)}</tr></thead>
              <tbody>
                {!loadings?.length && <tr><td data-full="true" colSpan={loadHeaders.length} className="px-3 py-4 text-center text-[13px] font-semibold text-slate-600">{loadings ? g("btr.no_loadings", "Nothing is loaded on this bill yet.") : s.t("loading_unread", "The loadings could not be read.")}</td></tr>}
                {(loadings ?? []).map((l, i) => {
                  const cells: React.ReactNode[] = [i + 1, l.no, l.container || "—", l.reference || "—", l.goods || "—", day(l.on), `${l.quantity.toLocaleString()} ${unit}`, l.gross ? l.gross.toLocaleString() : "—", l.net ? l.net.toLocaleString() : "—", l.received ? day(l.receivedOn) : "—", l.received ? g("btr.is_received", "Received") : s.t("on_way", "Not received yet")];
                  return <tr key={i} className="border-t border-slate-200 dark:border-slate-800">{cells.map((c, k) => <td key={k} data-label={loadHeaders[k]} className={cn(tcell, k >= 6 && k <= 8 && "text-end tabular-nums", k === 10 && "font-bold", k === 10 && (l.received ? "text-emerald-700" : "text-red-700"))}><bdi>{c}</bdi></td>)}</tr>;
                })}
              </tbody>
            </table>
          </section>

          {/* ── payments: one row each; the transfer entry is in its own card above ── */}
          <section data-testid="fb-payments" className="overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-700 px-3 py-1.5 text-white">
              <h3 className="text-[13px] font-bold">{g("btr.payment_entries", "Payment entries")} ({settled.rows.length})</h3>
              <button type="button" onClick={openPaymentEntry} className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-white px-3 text-[12px] font-bold text-emerald-800 hover:bg-emerald-50"><WalletCards className="h-4 w-4" />{t("Payment Entry")}</button>
            </div>
            <table data-no-cards className="ofb-table w-full border-collapse">
              <thead><tr className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{payHeaders.map((h, i) => <th key={i} className={cn(tableHead, i >= 6 && "!text-end")}>{h}</th>)}<th className={`${tableHead} !text-center`}>{s.t("receipt", "Receipt")}</th></tr></thead>
              <tbody>
                {!settled.rows.length && <tr><td data-full="true" colSpan={payHeaders.length + 1} className="px-3 py-4 text-center text-[13px] font-semibold text-slate-600">{loadingPayments ? "…" : g("btr.no_payments", "No payment has been made on this bill yet.")}</td></tr>}
                {settled.rows.map((r, i) => {
                  const p = r.raw as any;
                  const cells: React.ReactNode[] = [i + 1, day(p.entry_date || p.payment_date || p.created_at || null), paymentSerial(p), kindName(p.kind), accountCell(accountsOf(p).debit), accountCell(accountsOf(p).credit), fmt(r.fc), ...(oneMoney ? [] : [fmt(r.final)]), fmt(r.balance)];
                  return <tr key={p.id || i} className="border-t border-slate-200 dark:border-slate-800">{cells.map((c, k) => <td key={k} data-label={payHeaders[k]} title={k === 2 ? p.narration || undefined : undefined} className={cn(tcell, k >= 6 && "text-end font-bold tabular-nums")}><bdi>{c}</bdi></td>)}
                    <td data-label={s.t("receipt", "Receipt")} className="px-3 py-1 text-center">
                      <ViewportActionMenu ariaLabel={`${s.t("receipt", "Receipt")} ${i + 1}`} trigger={<span className="inline-flex items-center gap-1.5 text-[12px] font-bold"><Printer className="h-4 w-4" />{s.t("receipt", "Receipt")}</span>} buttonClassName="inline-flex min-h-8 items-center rounded-md border border-emerald-700 px-2.5 text-emerald-800 hover:bg-emerald-50" menuClassName="w-64 overflow-hidden rounded-lg border border-slate-200 bg-white p-0 shadow-xl">
                        {(close) => <div className="py-1">{RECEIPT_KINDS.map((k) => <button key={k} type="button" data-testid={`receipt-${k}`} onClick={() => { close(); void printReceipt(k, i); }} className="flex min-h-10 w-full items-center gap-2.5 px-3.5 text-start text-[13px] font-semibold text-slate-800 hover:bg-slate-100"><Printer className="h-4 w-4 text-emerald-700" />{s.t(`r_${k}`, "Receipt")}</button>)}</div>}
                      </ViewportActionMenu>
                    </td></tr>;
                })}
              </tbody>
              {settled.rows.length > 0 && <tfoot><tr className="border-t-2 border-emerald-700 bg-emerald-50 font-bold text-emerald-900"><td data-full="true" colSpan={6} className={tcell}>{t("TOTAL PAID")}</td><td data-label={payHeaders[6]} className={`${tcell} text-end tabular-nums`}>{fmt(totalPaidFC)}</td>{oneMoney ? null : <td data-label={payHeaders[7]} className={`${tcell} text-end tabular-nums`}>{fmt(totalPaidLC)}</td>}<td data-label={payHeaders[payHeaders.length - 1]} className={`${tcell} text-end tabular-nums`}>{fmt(remainingFC)}</td><td data-empty="true" /></tr></tfoot>}
            </table>
          </section>

        </div>
      </div>
    </SimpleModal>
  );
}

/** A Sales Booking / Local Sale order. */
function isSalesRow(order: any): boolean {
  return !!(order?.sales_order_no || order?.salesBookingOrderNumber);
}

/** A Local Purchase register row (local_purchases), as opposed to a Purchase Booking order. */
function isLocalPurchaseRow(order: any): boolean {
  if (!order || isSalesRow(order)) return false;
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
