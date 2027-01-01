"use client";

import React from "react";
import { RecordWindow } from "@/components/design/record-view";
import { TransferWindow } from "@/components/bill-check/transfer-window";
import { t } from "@/lib/i18n/ui";
import { localizeUom } from "@/lib/i18n/uom";
import { transferView } from "@/lib/reports/transfer-view";
import { translateHeader } from "@/lib/i18n/table-headers";
import { bookingScopeSerials, groupExactSerials, transferSerialLevels } from "@/lib/sales/sales-transfer-serials";
import { salesPaymentTransferReport } from "@/lib/sales/payment-transfer-report";
import { salesWorkflowDestination } from "@/lib/sales/payment-workflow";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { localTransferReadiness } from "@/lib/sales/local-transfer-readiness";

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
  postBlockedReason = "", onEdit, viewing = false, /** may a transferred bill be edited by this user */ canEdit = false,
}) {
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
    .map(({ kinds, serial }) => [kinds.length > 1 ? `${kinds.join(" / ")} ${tr("Serial No.")}` : tr({ VR: "VR (Voucher) Serial No.", DR: "DR Serial No.", CR: "CR Serial No." }[kinds[0]]), serial]);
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
  const scopeSerials = trace.scopeSerials || {}, bookingSerials = bookingScopeSerials(order, form);
  const serialRows = transferSerialLevels.map(([key, name]) => [[tr(name)], bookingSerials[key] || "—", scopeSerials.voucher?.[key] || "—", scopeSerials.debit?.[key] || "—", scopeSerials.credit?.[key] || "—"]).filter((row) => row.slice(1).some((v) => v !== "—"));

  if (!open) return null;
  const w = (key, english) => t(lang, `rv.${key}`, english);
  const has = (v) => v != null && v !== "" && v !== "—";
  const where = (...v) => v.filter(has).join(", ");
  const unitOf = (u) => localizeUom(lang, String(u || ""));
  const total = goods.length ? sum("totalAmount") : Number(finalAmount) || 0, finalTotal = finalAmount == null ? total : Number(finalAmount);
  const back = total > 0 && finalTotal > 0 ? total / finalTotal : 1; // the bill's own rate, for figures that are saved in the final currency
  const paidFinal = Number(localSale ? localSettlement?.received : confirmation?.paidAmount ?? order.paid_amount) || 0;
  const leftFinal = Number(localSale ? localSettlement?.remaining : confirmation?.remainingAmount ?? order.remaining_amount ?? finalTotal - paidFinal) || 0;
  const percent = Number(form.advancePercent) || 0;
  const day = (value) => { const v = shortDate(value); return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("-") : v || ""; };
  const place = goods.map((item) => goodsWarehouse(item, form, warehouseNames)).find(Boolean);
  const postedAt = transferredAt ? `${transferredAt.toLocaleDateString("en-GB", { timeZone: "Asia/Dubai" }).replace(/\//g, "-")}, ${transferredAt.toLocaleTimeString("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" })}` : "";
  const by = trace.userName || audit.userName || "";
  const country = order.country_name || form.countryName || form.country, branch = order.branch_name || form.branchName;
  const account = (role, name, code, prefix) => ({ role, name, code, rows: [[w("branch", "Branch"), where(form[`${prefix}AccountBranch`], form[`${prefix}AccountCountry`])], [w("contact", "Contact"), where(form[`${prefix}ContactPerson`], form[`${prefix}Phone`])], [w("amount", "Amount"), money(finalAmount, final)]] });
  const view = transferView(w, {
    title, no: booking || "—", date: day(form.salesDate || order.order_date), currency: sales || final, finalCurrency: final || sales, rate: rate.ok ? `${rate.operator === "/" ? "÷" : "×"} ${rate.rate}` : "",
    billRows: [[w("bill_type", "Bill type"), tr(localSale ? "Local Sales" : "Sales Booking")], [w("bill_no", "Bill no."), form.billNo !== booking ? form.billNo : ""], [w("contract_no", "Contract no."), form.salesContractNo], [w("country", "Country"), country], [w("branch", "Branch"), branch], ],
    debit: account(tr("Customer Account (DR)").replace(/\s*\(DR\)/i, ""), debit, debitCode, "customer"), credit: account(tr("Sales Account (CR)").replace(/\s*\(CR\)/i, ""), credit, creditCode, "sales"),
    total, totalFinal: finalTotal, debitFinal: posted && trace.debitCurrency === final ? Number(trace.debitAmount) : null, creditFinal: posted && trace.creditCurrency === final ? Number(trace.creditAmount) : null,
    condition: [form.paymentType, form.paymentCondition || form.paymentTerms].filter((v, i, list) => has(v) && list.indexOf(v) === i).map((v) => tr(String(v))).join(", ") || "—", taxRows: taxLines.map(([label, value]) => [tr(label), value]),
    advance: percent > 0 && !/credit/i.test(String(form.paymentType || "")) ? { percent, amount: (total * percent) / 100, due: day(form.advanceDueDate || form.advancePaymentDate) } : null, paid: paidFinal * back, remaining: leftFinal * back, restDue: day(form.remainingDueDate || form.creditDueDate || form.paymentDueDate || form.dueDate), method: form.paymentAccountName,
    goods: goods.map((item) => ({ name: item.goodsName || item.productName || "", detail: [item.brand, item.packType, item.size, item.grade].filter(has).join(", "), hs: item.hsCode, origin: item.origin, quantity: Number(item.qtyNo ?? item.quantity) || 0, unit: unitOf(item.qtyName || item.unit), gross: Number(item.grossWeight) || 0, net: Number(item.netWeight) || 0, price: has(item.unitPrice ?? item.coursePrice) ? number(item.unitPrice ?? item.coursePrice, 4) : "", amount: Number(item.totalAmount) || 0, final: Number(item.finalAmount) || 0 })),
    from: { place: where(form.loadingPort || form.loadingBorder, form.loadingCountry) || place, date: day(form.loadingDate || loadingRecords[0]?.loadingDate) }, to: { place: where(form.receivedPort || form.receivingPort || form.receivedPortName, form.receivedCountry || form.receivingCountry || form.destinationCountry), date: day(form.receivedDate || form.receivingDate) },
    loadings: loadingRecords.map((r, i) => ({ no: String(r.entryNo || r.loadingNo || i + 1), container: where(r.containerNumber, r.containerType), truck: r.truck ? `${r.truck}${r.truckRegistrationType ? ` (${tr(r.truckRegistrationType === "registered" ? "Registered" : "Temporary")})` : ""}${r.driver ? `, ${r.driver}` : ""}` : r.driver, date: day(r.loadingDate), quantity: Number(r.quantity) || 0, net: Number(r.netWeight) || null, received: day(r.receivedDate) || w("waiting", "Waiting") })),
    loadedQty: loadingRecords.reduce((total, r) => total + (Number(r.quantity) || 0), 0), where: loadingRecords.length ? "" : tr("No loading recorded yet."),
    payments: [], reports: { loading: form.loadingReport, quantity: form.quantityReport, payment: form.paymentReport, final: [localSale ? billReport : "", form.salesReportRemarks || form.orderReportRemarks || form.remarks].filter(has).join("\n") },
    extra: [{ key: "source", title: tr("Warehouse / Stock Source"), table: { cols: [["#"], [tr("Goods Name")], [tr("Lot No.")], [tr("Stock Source")], [tr("Warehouse / Location")], [tr("Available Before"), 1], [tr("This Sale"), 1], [tr("Remaining After"), 1], [tr("Stock Status")]],
      rows: goods.map((item, i) => {
        const sold = Number(item.qtyNo ?? item.quantity), available = item.lotAvailableQty == null || item.lotAvailableQty === "" ? null : Number(item.lotAvailableQty), unit = unitOf(item.qtyName || item.unit), deducted = Boolean(stockAudit?.deducted || data.stockDeducted);
        return [String(i + 1), [item.goodsName || item.productName], goodsLotNo(item) || "—", (goodsStockSource(item) && tr(goodsStockSource(item))) || "—", goodsWarehouse(item, form, warehouseNames) || "—", available == null ? "—" : [number(available, 3), unit], [number(sold, 3), unit],
          available == null || !Number.isFinite(sold) ? "—" : [number(Math.max(0, available - sold), 3), unit], deducted ? { tag: `${tr("Stock deducted")} ✓`, c: "g" } : transferred ? "—" : { tag: tr("Deducted on Transfer"), c: "y" }];
      }) } },
      ...(serialRows.length ? [{ key: "serials", title: tr("Serial Numbers by Scope"), extra: true, table: { cols: [[w("level", "Level")], [tr("Booking")], ["VR"], ["DR"], ["CR"]], rows: serialRows } }] : [])],
    posted: transferred ? { mark: status, unsure: !posted, at: postedAt, by, drNo: trace.debitSerial || trace.voucherNo, crNo: trace.creditSerial || trace.voucherNo } : null,
  });
  const wait = w("after_transfer", "After transfer");
  const side = { title: tr("Business Roznamcha"), say: posted ? w("side_done", "Transferred. The entry is in Business Roznamcha.") : transferred ? status : w("side_wait", "Check the bill, then press Transfer."),
    // verification panel (owner 31-Dec-2026): the checks, the DR / CR the transfer writes and the total
    steps: [
      [w("chk_details", "Booking details completed"), Boolean(booking)],
      [w("chk_dr_customer", "Customer account (DR) matched"), Boolean(debit || debitCode) && !(readiness && readiness.sameAccount)],
      [w("chk_cr_sales", "Sales account (CR) matched"), Boolean(credit || creditCode)],
      [w("chk_goods", "Goods and amount checked"), goods.length > 0 && Number(finalTotal) > 0],
      [posted ? w("chk_posted", "Posted to Business Roznamcha") : w("chk_ready", "Ready to transfer"), posted || Boolean(readiness ? readiness.ready : onPost)],
    ],
    entries: [{ tag: "DR", name: debit || debitCode || "—", code: debitCode, amount: money(finalTotal, final) }, { tag: "CR", name: credit || creditCode || "—", code: creditCode, amount: money(finalTotal, final) }],
    total: { label: w("total_value", "Total transfer amount"), value: money(finalTotal, final) },
    rows: [...(postingReferences.length ? postingReferences : [["DR", wait], ["CR", wait]]), [w("transferred_on", "Transferred on"), postedAt || wait], [w("transferred_by", "Transferred by"), by || wait], [w("branch", "Branch"), where(branch, country)]] };
  // Saved bills open in the transfer page of the four bill types; without a saved bill the record window stays.
  const Window = order.id ? TransferWindow : RecordWindow, bill = order.id ? { viewing, onEdit: onEdit && (!transferred || canEdit) && !(!onPost && !transferred && postBlockedReason) ? onEdit : undefined, bill: { kind: localSale ? "local_sales" : "sales_booking", id: order.id, stamp: `${posted}${confirmation ? "1" : ""}` } } : {};
  const scope = { countryId: order.country_id || form.countryId || null, countryBranchId: order.country_branch_id || form.countryBranchId || null, cityBranchId: order.city_branch_id || form.cityBranchId || null };
  const line = (item) => ({ qty: `${number(item.qtyNo ?? item.quantity, 3)} ${item.qtyName || item.unit || ""}`.trim(), goods: item.goodsName || item.productName || "", warehouse: goodsWarehouse(item, form, warehouseNames) || "—", lot: goodsLotNo(item) || "—" });

  return (
    <Window lang={lang} view={view} side={side} scope={scope} busy={busy} onClose={onClose} formKey={localSale ? "record|local-sales-transfer" : "record|sales-transfer"} testId="sales-transfer" {...bill}
      action={<>
        {destination && <a className="fk pr" style={{ display: "inline-flex", alignItems: "center" }} href={destination.href}>{tr(destination.label)}</a>}
        {posted && <span className="fk dn" role="status" data-testid="sbtr-done" style={{ display: "inline-flex", alignItems: "center" }}>{tr("Transferred")} ✓</span>}
        {/* A booking that cannot be posted yet still shows its Transfer button (closed) with the reason and a way to finish it. */}
        {!onPost && !transferred && !confirmation && postBlockedReason && <>
          {onEdit && <button type="button" className="fk" data-testid="sbtr-edit" onClick={onEdit}>{tr("Open / Edit")}</button>}
          <button type="button" className="fk go" disabled>{tr("Transfer / Post")}</button>
        </>}
        {onPost && !transferred && <button type="button" className="fk go" data-testid="sbtr-post" disabled={busy} onClick={onPost}>{busy ? tr("Processing...") : tr("Transfer / Post")}</button>}
      </>}
      notice={<>
        {error && <div className="sc"><p role="alert" className="wrong">{tr(error)}</p></div>}
        {loadingOrder && <p role="status" data-testid="sbtr-loading" className="nte">{tr("Loading the bill…")}</p>}
        {!onPost && !transferred && !confirmation && postBlockedReason && <p role="status" data-testid="sbtr-post-blocked" className="nte y">{postBlockedReason}</p>}
        {confirmation && <div role="status" className="nte g">
          <b>{fill("Transferred successfully. Roznamcha voucher {voucher}.", { voucher: trace.voucherNo || "—" })}</b>
          {goods.map((item, i) => <span key={i}><bdi>{fill("Stock left {warehouse} (Lot {lot}): {qty} {goods}.", line(item))}</bdi></span>)}
          {!stockAudit?.deducted && goods.some(item => goodsLotNo(item)) && <span>{tr("No stock deduction was recorded for this posting.")}</span>}
        </div>}
        {!confirmation && halfPosted && <p role="status" className="nte y">{tr("This booking was already posted to the Roznamcha; its status was not completed. Do not post it again; ask Accounts to review it.")}</p>}
        {readiness && <div role="status" data-testid="sbtr-readiness" className={`nte ${readiness.ready ? "g" : "y"}`}>
          <b>{readiness.ready ? tr("Ready to transfer") : tr("Complete the checklist first.")}</b>
          <span className="cks">{[["Customer Account (DR)", readiness.accounts], ["Sales Account (CR)", readiness.accounts], ["Goods selected", readiness.goods], ["Final Amount", readiness.amount], ["Bill report written", readiness.bill], ["Stock available", readiness.stock]]
            .map(([label, ok]) => <i key={label} className={ok ? "" : "no"}>{ok ? "✓" : "✗"} {tr(label)}</i>)}</span>
          {readiness.sameAccount && <span data-testid="sbtr-same-account">{t(lang, "jbc.same_account", "Customer account (DR) and sales account (CR) are the same account. Choose the customer, then transfer.")}</span>}
        </div>}
        {!confirmation && !transferred && onPost && goods.length > 0 && <div className="nte y">
          <b>{tr("On Transfer / Post:")}</b>
          {goods.map((item, i) => <span key={i}><bdi>{fill("{qty} {goods} will leave {warehouse} (Lot {lot}).", line(item))}</bdi></span>)}
          <span><bdi>{fill("{customer} will be debited {amount}; {sales} will be credited.", { customer: debit || "—", amount: money(finalAmount, final), sales: credit || "—" })}</bdi></span>
        </div>}
      </>}>
      {(journalUrl || onDocument) && <div className="sc links">{onDocument && <button type="button" className="lnk" onClick={onDocument}>{tr("Sales Booking")}</button>}{journalUrl && <a className="lnk" href={journalUrl} target="_blank" rel="noreferrer">{tr("View Journal")}</a>}</div>}
    </Window>
  );
}
