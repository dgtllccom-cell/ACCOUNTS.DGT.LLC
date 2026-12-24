"use client";

import React, { useId } from "react";
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Banknote, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { translateHeader } from "@/lib/i18n/table-headers";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { bookingScopeSerials, groupExactSerials } from "@/lib/sales/sales-transfer-serials";
import { salesPaymentTransferReport } from "@/lib/sales/payment-transfer-report";
import { SalesTransferScopeSerials } from "./sales-transfer-scope-serials";
import { salesWorkflowDestination } from "@/lib/sales/payment-workflow";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { localTransferReadiness } from "@/lib/sales/local-transfer-readiness";

function ReportSection({ title, entries, children, className = "", green = false }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white ${className}`}>
      <h3 className={`px-3 py-1.5 text-xs font-black uppercase ${green ? "bg-emerald-700 text-white" : "bg-gradient-to-r from-blue-200 to-blue-50 text-blue-950"}`}>{title}</h3>
      {entries && <dl className="divide-y divide-slate-200 px-3 py-1">
        {entries.map(([label, value, printOnly]) => (
          <div key={label} hidden={printOnly || undefined} style={printOnly ? { display: "none" } : undefined} data-print-only={printOnly ? "" : undefined} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 py-1">
            <dt className="font-semibold text-slate-600">{label}</dt>
            <dd className="break-words font-bold"><bdi>{value ?? "—"}</bdi></dd>
          </div>
        ))}
      </dl>}
      {children}
    </section>
  );
}

const SOURCE_LABELS = { lot: "Managed Lot", managed: "Managed Lot", warehouse: "Warehouse", local: "Local Stock", in_transit: "In Transit", export: "Warehouse" };

/** Lot number without the "@location" suffix the lot picker appends. */
export function goodsLotNo(item = {}) {
  return String(item.stockLotNo || item.lotNo || item.lotRef || "").split("@")[0].trim();
}

/** Where the goods line's stock physically leaves from: saved name → "@location" of the lot → resolved id → booking default. */
export function goodsWarehouse(item = {}, form = {}, warehouseNames = {}) {
  const lot = String(item.stockLotNo || item.lotNo || "");
  const fromLot = lot.includes("@") ? lot.slice(lot.indexOf("@") + 1).trim() : "";
  return String(item.warehouse || item.warehouseName || fromLot || warehouseNames[item.warehouseId] || warehouseNames[item.managedWarehouseId]
    || form.warehouseName || "").trim();
}

export function goodsStockSource(item = {}) {
  const key = String(item.saleSource || item.stockSource || item.stockGroup || "").toLowerCase();
  return SOURCE_LABELS[key] || (key ? key : "");
}

/** A transfer that posted its payment before the atomic transfer existed but never finished its status. */
export function isHalfPostedSalesTransfer(order = {}) {
  const wf = order.form_data?.workflow || {};
  return Boolean(String(wf.transferPostedPaymentId || "").trim())
    && !["posted", "transferred", "reversed"].includes(String(order.ledger_posting_status || "").toLowerCase())
    && wf.transferStatus !== "transferred";
}

export function SalesBookingTransferReport({
  open, onClose, form = {}, goods = [], order = {}, confirmation, busy = false, error, onPost, onDocument, lang = "en", localSale = false,
  postBlockedReason = "", onEdit,
}) {
  const printId = useId();
  const tr = label => translateHeader(lang, label);
  const title = tr(localSale ? "Local Sales Transfer Verification Report" : "Sales Booking Transfer Verification Report");
  const data = order.form_data || {};
  const trace = confirmation?.transferVerification || data.transferVerification || {};
  const audit = form.transferAudit || {};
  const posted = [confirmation?.ledgerPostingStatus, order.ledger_posting_status].includes("posted");
  const halfPosted = !confirmation && isHalfPostedSalesTransfer(order);
  const transferred = posted || halfPosted || order.ledger_posting_status === "transferred" || data.workflow?.transferStatus === "transferred";
  const status = posted ? tr("Transferred / Completed") : halfPosted ? tr("Posted — status incomplete") : transferred ? tr("Transferred") : tr("Awaiting Transfer");
  const warehouseNames = order.warehouseNames || {};
  const loadingRecords = Array.isArray(order.loadingRecords) ? order.loadingRecords : [];
  const stockAudit = confirmation?.stockDeductionAudit || data.stockDeductionAudit || null;
  const fill = (template, values) => Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(value ?? "—"), tr(template));
  const journalId = trace.journalId || data.lastPaymentTrace?.roznamchaEntryId;
  const journalScope = order.city_branch_id || form.cityBranchId ? "branch"
    : order.country_branch_id || order.country_id || form.countryBranchId || form.countryId ? "country" : "super-admin";
  const journalUrl = posted && journalId ? `/dashboard/roznamcha/${journalScope}?entryId=${encodeURIComponent(journalId)}` : null;
  const cur = getBookingCurrencies(form);
  const sales = cur.sales || order.currency_code || trace.debitCurrency || "";
  const final = cur.final || trace.debitCurrency || order.final_currency || order.currency_code || "";
  const rate = cur.rate;
  // the bill is still being read: show that instead of a report full of dashes
  const loadingOrder = open && !order.id && !confirmation && !error;
  const shortDate = (value) => { const v = String(value || ""); return /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v || null; };
  const number = (value, digits = 2) => value == null || value === "" || !Number.isFinite(Number(value))
    ? "—" : new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(Number(value));
  const money = (value, currency) => value == null ? "—" : `${currency} ${number(value)}`;
  const sum = key => goods.reduce((total, item) => total + (Number(item[key]) || 0), 0);
  const finalAmount = order.order_total ?? (goods.length ? sum("finalAmount") : null);
  const postingReferences = groupExactSerials([["VR", trace.voucherNo], ["DR", trace.debitSerial], ["CR", trace.creditSerial]])
    .map(({ kinds, serial }) => {
      const label = kinds.length > 1 ? `${kinds.join(" / ")} ${tr("Serial No.")}`
        : tr({ VR: "VR (Voucher) Serial No.", DR: "DR Serial No.", CR: "CR Serial No." }[kinds[0]]);
      const code = <code className="break-all font-mono text-[10px] font-semibold">{serial}</code>;
      return [label, journalUrl ? <a href={journalUrl} className="text-blue-700 underline decoration-blue-200" target="_blank" rel="noreferrer">{code}</a> : code];
    });
  const transferredAt = (trace.postedAt || audit.transferDate) ? new Date(trace.postedAt || audit.transferDate) : null;
  const booking = confirmation?.salesOrderNo || order.sales_order_no || form.salesOrderNo;
  const destination = posted ? salesWorkflowDestination(form.paymentType || form.paymentCondition, {
    orderId: confirmation?.salesOrderId || order.id,
    billNo: booking,
    local: isLocalSalesFormData({ form }),
  }) : null;
  const debit = form.customerAccountName || order.customer_name;
  const credit = form.salesAccountName;
  const debitCode = form.customerAccountNo;
  const creditCode = form.salesAccountNo;
  const section = (name, entries, props = {}) => <ReportSection title={tr(name)} entries={entries.map(([label, value, printOnly]) => [tr(label), value || value === 0 ? value : null, printOnly])} {...props} />;
  const cell = "border-b border-slate-200 px-2 py-1.5 text-start";
  const localSettlement = localSale ? salesPaymentTransferReport(order) : null;
  const debitAmount = posted && trace.debitCurrency ? money(trace.debitAmount, trace.debitCurrency) : null;
  const creditAmount = posted && trace.creditCurrency ? money(trace.creditAmount, trace.creditCurrency) : null;
  // Local Sales: what the Transfer needs, shown before it is pressed (and why it may be closed).
  // only once the bill's own data has loaded: before that every item would flash as missing
  const readiness = localSale && !transferred && !confirmation && order.form_data ? localTransferReadiness(order) : null;
  // VAT / tax as saved on the bill (totals.tax); shown beside the taxable amount so the final amount can be followed.
  const taxAmount = Number(data.totals?.tax);
  const hasTax = Number.isFinite(taxAmount) && taxAmount > 0;
  const taxRates = [...new Set(goods.map(item => Number(item.vatRate)).filter(rate => rate > 0))];
  const taxLines = hasTax ? [
    ["Taxable Amount", money(data.totals?.subtotal ?? (finalAmount != null ? Number(finalAmount) - taxAmount : null), final)],
    [taxRates.length ? `${tr("VAT Amount")} (${taxRates.map(rate => `${number(rate, 2)}%`).join(", ")})` : "VAT Amount", money(taxAmount, final)],
  ] : [];
  const billReport = String(data.reports?.bill ?? form.billReport ?? "").trim();
  const previewSummary = [
    [ArrowDownLeft, "Customer Account (DR)", [debitCode, debit].filter(Boolean).join(" · "), debitAmount, "text-blue-700 dark:text-blue-300"],
    [ArrowUpRight, "Sales Account (CR)", [creditCode, credit].filter(Boolean).join(" · "), creditAmount, "text-violet-700 dark:text-violet-300"],
    [Banknote, "Final Amount", money(finalAmount, final), rate.ok ? `${sales} ${rate.operator === "/" ? "÷" : "×"} ${number(rate.rate, 6)} → ${final}` : null, "text-emerald-700 dark:text-emerald-300"],
  ];

  return (
    <Dialog open={open} onOpenChange={next => { if (!next && !busy) onClose(); }}>
      <DialogContent aria-describedby={undefined} dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"}
        className="flex h-[96dvh] max-w-[min(98vw,90rem)] flex-col gap-0 overflow-hidden p-0 [&>button]:text-white"
      >
        <div className="flex items-center gap-3 bg-gradient-to-r from-blue-950 to-blue-700 px-4 py-3 pe-12 text-white">
          <FileText className="size-6 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-sm font-extrabold sm:text-lg">{title}</DialogTitle>
            <bdi className="mt-1 inline-flex max-w-full break-all rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-100">{booking || "—"}</bdi>
          </div>
          <span className={`rounded-full px-2 py-1 text-center text-xs font-bold ${posted ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950"}`}>{status}</span>
        </div>
        {error && <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">{tr(error)}</p>}
        {loadingOrder && <p role="status" data-testid="sbtr-loading" className="bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-900">{tr("Loading the bill…")}</p>}
        {confirmation && <div role="status" className="space-y-0.5 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          <p className="font-bold">{fill("Transferred successfully. Roznamcha voucher {voucher}.", { voucher: trace.voucherNo || "—" })}</p>
          {goods.map((item, i) => <p key={i}><bdi>{fill("Stock left {warehouse} (Lot {lot}): {qty} {goods}.", {
            warehouse: goodsWarehouse(item, form, warehouseNames) || "—", lot: goodsLotNo(item) || "—",
            qty: `${number(item.qtyNo ?? item.quantity, 3)} ${item.qtyName || item.unit || ""}`.trim(), goods: item.goodsName || item.productName || "",
          })}</bdi></p>)}
          {!stockAudit?.deducted && goods.some(item => goodsLotNo(item)) && <p>{tr("No stock deduction was recorded for this posting.")}</p>}
        </div>}
        {!confirmation && halfPosted && <p role="status" className="bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
          {tr("This booking was already posted to the Roznamcha; its status was not completed. Do not post it again; ask Accounts to review it.")}
        </p>}
        {readiness && <div role="status" data-testid="sbtr-readiness" className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm ${readiness.ready ? "bg-emerald-50 text-emerald-950" : "bg-amber-50 text-amber-950"}`}>
          <strong>{readiness.ready ? tr("Ready to transfer") : tr("Complete the checklist first.")}</strong>
          {[["Customer Account (DR)", readiness.accounts], ["Sales Account (CR)", readiness.accounts], ["Goods selected", readiness.goods], ["Final Amount", readiness.amount], ["Bill report written", readiness.bill], ["Stock available", readiness.stock]]
            .map(([label, ok]) => <span key={label} className={`inline-flex items-center gap-1 font-semibold ${ok ? "text-emerald-800" : "text-red-700"}`}><span aria-hidden="true">{ok ? "✓" : "✗"}</span>{tr(label)}</span>)}
        </div>}
        {!confirmation && !transferred && onPost && goods.length > 0 && <div className="space-y-0.5 bg-amber-50 px-4 py-2 text-sm text-amber-950">
          <p className="font-bold">{tr("On Transfer / Post:")}</p>
          {goods.map((item, i) => <p key={i}><bdi>{fill("{qty} {goods} will leave {warehouse} (Lot {lot}).", {
            qty: `${number(item.qtyNo ?? item.quantity, 3)} ${item.qtyName || item.unit || ""}`.trim(), goods: item.goodsName || item.productName || "",
            warehouse: goodsWarehouse(item, form, warehouseNames) || "—", lot: goodsLotNo(item) || "—",
          })}</bdi></p>)}
          <p><bdi>{fill("{customer} will be debited {amount}; {sales} will be credited.", { customer: debit || "—", amount: money(finalAmount, final), sales: credit || "—" })}</bdi></p>
        </div>}
        <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-2.5 sm:p-4 dark:bg-slate-950">
          <dl className="mx-auto mb-3 grid max-w-[88rem] grid-cols-2 gap-2 lg:grid-cols-3">
            {previewSummary.map(([Icon, label, value, detail, tint]) => (
              <div key={label} className="min-w-0 rounded-lg border bg-card px-3 py-2 last:col-span-2 lg:last:col-span-1">
                <dt className={`flex items-center gap-1.5 text-xs font-bold ${tint}`}><Icon className="size-4 shrink-0" aria-hidden="true" />{tr(label)}</dt>
                <dd className="mt-1 break-words text-sm font-extrabold"><bdi>{value || "—"}</bdi></dd>
                {detail && <dd className="mt-0.5 text-xs text-muted-foreground"><bdi>{detail}</bdi></dd>}
              </div>
            ))}
          </dl>
          <div id={printId} className="mx-auto max-w-[88rem] space-y-3 text-xs text-slate-900" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"}>
            <header className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white p-3">
              <strong className="text-lg text-blue-950">{form.branchCompanyName || form.salesCompanyName || order.branch_name || form.branchName || "—"}</strong>
              <div className="text-end"><div>{order.branch_name || form.branchName || "—"}</div><div>{order.country_name || form.countryName || form.country || "—"}</div></div>
            </header>
            <div hidden style={{ display: "none" }} data-print-only="" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-blue-950 px-3 py-2 text-white">
              <h2 className="text-sm font-bold">{title}</h2>
              <bdi>{booking || "—"} · {form.salesDate || order.order_date || "—"}</bdi>
              <strong className={posted ? "rounded bg-emerald-700 px-2 py-1" : "rounded bg-slate-700 px-2 py-1"}>{status}</strong>
            </div>
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
              {/* Left side, as on Step 5: verify the booking and see its transfer to the Business Roznamcha */}
              <aside data-testid="sbtr-left" className="grid gap-3 lg:sticky lg:top-0">
                {section("Booking Details", [["Booking No.", booking], ["Bill No.", form.billNo || booking], ["Customer (DR)", debit], ["Sales Account (CR)", credit], ["Payment Type", form.paymentType], ["Final Amount", money(finalAmount, final)], ["Status", status]])}
                {section("Transfer & Posting Details", [
                  ["Roznamcha", tr("Business Roznamcha")],
                  ["Business Ledger", posted ? tr("Posted") : "—"], ["Business Roznamcha", posted ? tr("Posted") : "—"],
                  ...postingReferences,
                  ["Transfer Date", transferredAt ? transferredAt.toLocaleDateString(lang, { timeZone: "Asia/Dubai" }) : null],
                  ["Transfer Time", transferredAt ? transferredAt.toLocaleTimeString(lang, { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" }) : null],
                  ["Transferred By", trace.userName || audit.userName], ["Final Status", status, true],
                ], { green: true })}
                {!posted && <p className="px-1 text-[11px] text-slate-600">{tr("Serial numbers, date, time and user fill in automatically after Transfer.")}</p>}
                <SalesTransferScopeSerials serials={trace.scopeSerials} booking={bookingScopeSerials(order, form)} lang={lang} />
                {section("Posting Summary", [["Debit Account", debitCode], ["Debit Amount", debitAmount], ["Credit Account", creditCode], ["Credit Amount", creditAmount], ["Final Currency", final], ...taxLines, ["Final Amount", money(finalAmount, final)]])}
              </aside>
              <div className="grid gap-3 sm:grid-cols-2">
                {section("Booking Information", [["Sales Booking No.", booking, true], ["Booking Date", shortDate(form.salesDate || order.order_date)], ["Booking Type", tr(localSale ? "Local Sales" : "Sales Booking")], ["Sales Order Ref", form.salesContractNo || form.billNo]])}
                {section("Accounts (DR / CR)", [["Customer Account (DR)", debit], ["Account No. (DR)", debitCode], ["Sales Account (CR)", credit], ["Account No. (CR)", creditCode]])}
                {section("Customer / Sender (DR)", [["Account Name", debit], ["Country / Branch", [form.customerAccountCountry, form.customerAccountBranch].filter(Boolean).join(" / ")], ["Contact Person", form.customerContactPerson], ["Contact No.", form.customerPhone]])}
                {section("Receiver / Sales (CR)", [["Account Name", credit], ["Country / Branch", [form.salesAccountCountry, form.salesAccountBranch].filter(Boolean).join(" / ")], ["Contact Person", form.salesContactPerson], ["Contact No.", form.salesPhone]])}
                <ReportSection title={tr("Warehouse / Stock Source")} className="sm:col-span-2">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px]">
                      <thead className="bg-blue-50"><tr>{["#", "Goods Name", "Lot No.", "Stock Source", "Warehouse / Location", "Available Before", "This Sale", "Remaining After", "Stock Status"].map(label => <th className={cell} key={label} scope="col">{tr(label)}</th>)}</tr></thead>
                      <tbody>{goods.map((item, i) => {
                        const sold = Number(item.qtyNo ?? item.quantity);
                        const available = item.lotAvailableQty == null || item.lotAvailableQty === "" ? null : Number(item.lotAvailableQty);
                        const unit = item.qtyName || item.unit || "";
                        const deducted = Boolean(stockAudit?.deducted || data.stockDeducted);
                        return <tr key={i}>{[i + 1, item.goodsName || item.productName, goodsLotNo(item), goodsStockSource(item) && tr(goodsStockSource(item)),
                          goodsWarehouse(item, form, warehouseNames), available == null ? null : `${number(available, 3)} ${unit}`, `${number(sold, 3)} ${unit}`,
                          available == null || !Number.isFinite(sold) ? null : `${number(Math.max(0, available - sold), 3)} ${unit}`,
                          deducted ? `${tr("Stock deducted")} ✓` : transferred ? "—" : tr("Deducted on Transfer"),
                        ].map((value, col) => <td className={cell} key={col}><bdi>{value || "—"}</bdi></td>)}</tr>;
                      })}</tbody>
                    </table>
                  </div>
                </ReportSection>
                <ReportSection title={tr("Goods Details")} className="sm:col-span-2">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px]">
                      <thead className="bg-blue-50"><tr>{["#", "Goods Name", "Lot Name", "Brand", "Origin", "HS Code", "Packing", "Size / Grade", "Qty (Unit)", "Gross Weight (KG)", "Net Weight (KG)", "Unit Price", "Exchange Rate", "Sales Amount", "Final Amount"].map(label => <th className={cell} key={label} scope="col">{tr(label)}</th>)}</tr></thead>
                      <tbody>{goods.map((item, i) => (
                        <tr key={i}>{[i + 1, item.goodsName || item.productName, goodsLotNo(item), item.brand, item.origin, item.hsCode, item.packType, [item.size, item.grade].filter(Boolean).join(" / "), `${number(item.qtyNo ?? item.quantity, 3)} ${item.qtyName || item.unit || ""}`, number(item.grossWeight, 3), number(item.netWeight, 3), item.unitPrice ?? item.coursePrice ?? null, item.exchangeRate ? `${(item.op || item.operator) === "/" ? "÷" : "×"} ${item.exchangeRate}` : "—", money(item.totalAmount, item.salesCurrency || sales), money(item.finalAmount, item.secondaryCurrency || final)].map((value, col) => <td className={cell} key={col}><bdi>{value || value === 0 ? (col === 11 ? number(value, 4) : value) : "—"}</bdi></td>)}</tr>
                      ))}</tbody>
                      
                    </table>
                  </div>
                </ReportSection>
                {section("Loading & Route Information", [["Loading Country", form.loadingCountry], ["Loading Port", form.loadingPort || form.loadingBorder], ["Loading Date", form.loadingDate || loadingRecords[0]?.loadingDate], ["Received Country", form.receivedCountry || form.receivingCountry || form.destinationCountry], ["Received Port", form.receivedPort || form.receivingPort || form.receivedPortName], ["Receiving Date", form.receivedDate || form.receivingDate], ["Ship Type", form.shippingMode || form.shipmentType], ["Container Size", form.containerSize || form.containerType], ["Container Count", loadingRecords.length || form.containerCount], ["Container No.", loadingRecords.map(r => r.containerNumber).join(", ") || form.containerNumbers || form.containerNo]])}
                {section("Payment Information", [["Payment Type", form.paymentType], ["Payment Condition", form.paymentCondition || form.paymentTerms], ["Sales Currency", sales], ["Exchange Rate", rate.ok ? `${sales} ${rate.operator === "/" ? "÷" : "×"} ${rate.rate} → ${final}` : null], ...taxLines, ["Final Amount", money(finalAmount, final)], ["Paid Amount", money(localSale ? localSettlement?.received : confirmation?.paidAmount ?? order.paid_amount, final)], ["Remaining Amount", money(localSale ? localSettlement?.remaining : confirmation?.remainingAmount ?? order.remaining_amount, final)], ["Payment Account", form.paymentAccountName]])}
                <ReportSection title={tr("Loading Records")} className="sm:col-span-2">
                  {loadingRecords.length === 0 ? <p className="p-3 text-slate-600">{tr("No loading recorded yet.")}</p> : <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px]">
                      <thead className="bg-blue-50"><tr>{["#", "Container No.", "Container Type", "Truck No.", "Driver", "Loading Date", "Received Date", "Qty", "Net Wt (KG)"].map(label => <th className={cell} key={label} scope="col">{tr(label)}</th>)}</tr></thead>
                      <tbody>{loadingRecords.map((record, i) => <tr key={record.containerNumber + i}>{[i + 1, record.containerNumber, record.containerType, record.truck && `${record.truck}${record.truckRegistrationType ? ` (${tr(record.truckRegistrationType === "registered" ? "Registered" : "Temporary")})` : ""}`, record.driver, record.loadingDate, record.receivedDate, number(record.quantity, 3), number(record.netWeight, 3)].map((value, col) => <td className={cell} key={col}><bdi>{value || value === 0 ? value : "—"}</bdi></td>)}</tr>)}</tbody>
                      <tfoot className="bg-amber-50 font-bold"><tr><th colSpan={7} className={cell} scope="row">{tr("Total")}</th>
                        <td className={cell}>{number(loadingRecords.reduce((s, r) => s + (Number(r.quantity) || 0), 0), 3)}</td>
                        <td className={cell}>{number(loadingRecords.reduce((s, r) => s + (Number(r.netWeight) || 0), 0), 3)}</td></tr></tfoot>
                    </table>
                  </div>}
                </ReportSection>
                {localSale && billReport && <ReportSection title={tr("Bill Report")} className="sm:col-span-2"><p className="whitespace-pre-wrap break-words p-3 text-sm font-semibold leading-relaxed">{billReport}</p></ReportSection>}
                {section("Accounting Posting (Transfer Result)", [["Debit", debitAmount], ["Credit", creditAmount]])}
                <ReportSection title={tr("Remarks")}><p className="whitespace-pre-wrap break-words p-3">{form.salesReportRemarks || form.remarks || "—"}</p></ReportSection>
              </div>
            </div>
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t bg-card px-3 py-2.5">
            <Button type="button" size="sm" variant="outline" onClick={() => printDomFragmentViaModal(printId, title, { lang, orientation: "portrait" })}>
              <Printer aria-hidden="true" />{tr("Print / PDF")}
            </Button>
            {/* A booking that cannot be posted yet still shows its Transfer button (disabled) with the reason and a way to finish it. */}
            {!onPost && !transferred && !confirmation && postBlockedReason && <>
              <span role="status" data-testid="sbtr-post-blocked" className="me-auto text-xs font-semibold text-amber-800 dark:text-amber-300">{postBlockedReason}</span>
              {onEdit && <Button type="button" size="sm" variant="outline" data-testid="sbtr-edit" onClick={onEdit}>{tr("Open / Edit")}</Button>}
              <Button type="button" size="sm" className="bg-emerald-700 text-white" disabled><ArrowRightLeft aria-hidden="true" />{tr("Transfer / Post")}</Button>
            </>}
            {onPost && !transferred && <Button type="button" size="sm" className="bg-emerald-700 text-white hover:bg-emerald-800" disabled={busy} onClick={onPost}>
              <ArrowRightLeft aria-hidden="true" />{busy ? tr("Processing...") : tr("Transfer / Post")}
            </Button>}
            {posted && onDocument && <Button type="button" size="sm" className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={onDocument}>{tr("Sales Booking")}</Button>}
            {destination && <Button asChild size="sm" variant="outline"><a href={destination.href}>{tr(destination.label)}</a></Button>}
            {journalUrl && <Button asChild size="sm"><a href={journalUrl} target="_blank" rel="noreferrer">{tr("View Journal")}</a></Button>}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
