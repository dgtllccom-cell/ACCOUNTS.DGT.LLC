import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";

export type SalesWorkflowPayment = "invoice" | "credit" | "cash" | "account-transfer";
export type SalesReceiptQueue = "cash" | "account-transfer";

export function salesWorkflowPayment(value: unknown): SalesWorkflowPayment | null {
  const name = String(value ?? "").trim().toLowerCase().replace(/[_-]/g, " ").replace(/\s+/g, " ");
  if (name === "invoice" || name === "invoice payment") return "invoice";
  if (name === "credit" || name === "credit payment") return "credit";
  if (name === "cash" || name === "cash payment") return "cash";
  if (["account transfer", "bank transfer", "transfer account", "transfer payment", "transfer"].includes(name)) return "account-transfer";
  return null;
}

export function salesReceiptQueue(value: unknown): SalesReceiptQueue | undefined {
  return value === "cash" || value === "account-transfer" ? value : undefined;
}

export function salesWorkflowDestination(paymentType: unknown, context: { billNo?: string | null; orderId?: string | null; local?: boolean }) {
  const payment = salesWorkflowPayment(paymentType);
  if (!payment) return null;
  const params = new URLSearchParams();
  if (payment === "invoice") {
    if (!context.orderId) return null;
    params.set("sourceId", context.orderId);
    params.set("module", context.local ? "local_sales" : "sales_booking");
    if (context.billNo) params.set("billNo", context.billNo);
    return { payment, label: "Invoice Register", href: `/dashboard/business-edit-invoice?${params}` };
  }
  if (payment === "cash" || payment === "account-transfer") params.set("payment", payment);
  if (context.billNo) params.set("salesOrderNo", context.billNo);
  const path = payment === "credit" ? "/dashboard/journal/sales-order-payment/credit" : "/dashboard/journal/sales-order-payment/advance";
  // Daily Payment Entry option: Local Sales or Sales Booking (left out when the caller does not know the source).
  if (context.local !== undefined) params.set("source", context.local ? "local" : "booking");
  const label = payment === "credit" ? "Credit Payment / Receipt" : payment === "cash" ? "Cash Payment" : "Account Transfer";
  return { payment, label, href: params.size ? `${path}?${params}` : path };
}

export function matchesSalesReceiptQueue(row: {
  ledger_posting_status?: unknown;
  payment_status?: unknown;
  form_data?: { form?: { paymentType?: unknown; paymentCondition?: unknown }; workflow?: { paymentKind?: unknown } } | null;
}, queue: SalesReceiptQueue) {
  const posted = /^(posted|transferred)$/i.test(String(row.ledger_posting_status ?? ""));
  const settled = /^(completed|paid)$/i.test(String(row.payment_status ?? ""));
  const selected = salesReceiptPaymentKind(row);
  return posted && !settled && selected === queue;
}

type ReviewedSalesSettlement = {
  finalCurrency?: unknown; originalCurrency?: unknown; originalAmount?: unknown; finalAmount?: unknown;
  exchangeRate?: unknown; operator?: unknown; derived?: unknown;
};

export function reviewedSalesSettlement(settlement: ReviewedSalesSettlement | null | undefined) {
  const currency = String(settlement?.finalCurrency ?? "").trim().toUpperCase();
  const original = Number(settlement?.originalAmount);
  const final = Number(settlement?.finalAmount);
  if (!/^[A-Z]{3}$/.test(currency) || ![original, final].every(n => Number.isFinite(n) && n > 0)) return null;
  return { currency, original, final };
}

/** Only offer a foreign currency with a verifiable rate from the original posted bill. */
export function reviewedSalesReceiptCurrencies(settlement: ReviewedSalesSettlement | null | undefined) {
  const approved = reviewedSalesSettlement(settlement);
  if (!approved) return null;
  const original = String(settlement?.originalCurrency ?? "").trim().toUpperCase();
  const rate = Number(settlement?.exchangeRate);
  const operator = settlement?.operator === "/" ? "/" : settlement?.operator === "*" ? "*" : null;
  const originalConverted = operator === "/" ? approved.original / rate : approved.original * rate;
  const foreign: { currency: string; rate: number; operator: "*" | "/" } | null = /^[A-Z]{3}$/.test(original) && original !== approved.currency && operator &&
    Number.isFinite(rate) && rate > 0 && Math.abs(originalConverted - approved.final) <= 0.010001
    ? { currency: original, rate, operator } : null;
  return { local: approved.currency, foreign };
}

// Sales voucher amounts are stored and displayed at two decimal places.
function receiptMinorUnits(amount: number) {
  const scaled = amount * 100;
  const units = Math.round(scaled + Number.EPSILON * Math.abs(scaled));
  return Number.isSafeInteger(units) ? units : NaN;
}

export function convertReviewedSalesReceipt(settlement: ReviewedSalesSettlement | null | undefined,
  input: { currency: string; amount: number }) {
  const options = reviewedSalesReceiptCurrencies(settlement);
  if (!options || !Number.isFinite(input.amount) || input.amount <= 0) return null;
  const currency = input.currency.trim().toUpperCase();
  const rate = currency === options.local ? 1 : currency === options.foreign?.currency ? options.foreign.rate : null;
  if (rate === null) return null;
  const operator = currency === options.foreign?.currency ? options.foreign.operator : "*";
  const amount = receiptMinorUnits(operator === "/" ? input.amount / rate : input.amount * rate) / 100;
  return Number.isFinite(amount) && amount >= 0.01
    ? { amount, currency: options.local, inputAmount: input.amount, inputCurrency: currency, rate, operator } : null;
}

function reviewedSalesDueUnits(approved: NonNullable<ReturnType<typeof reviewedSalesSettlement>>,
  paidOriginal: number, remainingOriginal: number) {
  if (![paidOriginal, remainingOriginal].every(n => Number.isFinite(n) && n >= 0)
      || Math.abs(paidOriginal + remainingOriginal - approved.original) > 0.01) return NaN;
  return receiptMinorUnits(remainingOriginal * approved.final / approved.original);
}

/** Reviewed bookings keep receivable balances in original bill currency; receipts post in approved final currency. */
export function planSalesWorkflowReceipt(settlement: ReviewedSalesSettlement | null | undefined,
  receipt: { currency: unknown; amount: number; paidOriginal: number; remainingOriginal: number }) {
  const approved = reviewedSalesSettlement(settlement);
  if (!approved || approved.currency !== String(receipt.currency).trim().toUpperCase()
    || !Number.isFinite(receipt.amount) || receipt.amount <= 0) return null;
  const { currency, original, final } = approved;
  // Original bill balances retain their existing storage precision; compare the
  // payable amount and receipt in the posted currency's integer minor units.
  const dueUnits = reviewedSalesDueUnits(approved, receipt.paidOriginal, receipt.remainingOriginal);
  const paymentUnits = receiptMinorUnits(receipt.amount);
  const postingAmount = paymentUnits / 100;
  if (!Number.isFinite(dueUnits) || dueUnits < 1 || paymentUnits < 1 || paymentUnits > dueUnits
      || postingAmount !== receipt.amount) return null;
  if (paymentUnits === dueUnits) return {
    currency, postingAmount,
    paid: Math.round((receipt.paidOriginal + receipt.remainingOriginal) * 10000) / 10000,
    remaining: 0,
  };
  const originalReceipt = Math.round(postingAmount * original / final * 10000) / 10000;
  if (originalReceipt <= 0 || originalReceipt >= receipt.remainingOriginal) return null;
  return {
    currency, postingAmount,
    paid: Math.round((receipt.paidOriginal + originalReceipt) * 10000) / 10000,
    remaining: Math.round((receipt.remainingOriginal - originalReceipt) * 10000) / 10000,
  };
}

type SalesReceiptOrder = {
  ledger_posting_status?: unknown;
  payment_status?: unknown;
  paid_amount?: unknown;
  remaining_amount?: unknown;
  form_data?: {
    form?: { paymentType?: unknown; paymentCondition?: unknown; advancePercent?: unknown };
    workflow?: { paymentKind?: unknown };
    transferTrace?: { settlement?: ReviewedSalesSettlement | null };
  } | null;
};

/**
 * Local Sales bills are posted in one currency at rate 1, so they never get a booking "settlement" at transfer.
 * The shared payment screen and the receipt API both work from a settlement, so for such a bill the equivalent
 * single-currency settlement (bill currency -> same currency, same amount) is derived from the posted bill itself.
 * Nothing is stored: a bill that already carries a settlement is returned untouched, and a bill that is not a
 * posted, single-currency, fully reconciled Local Sales bill gets none (it keeps the existing "paused" behaviour).
 */
type DerivableSalesOrder = SalesReceiptOrder & { currency_code?: unknown; exchange_rate?: unknown; order_total?: unknown };

/** form_data as it must be stored: a settlement that was only derived for this request is never written to the bill. */
export function withoutDerivedSettlement<T extends { transferTrace?: { settlement?: ReviewedSalesSettlement | null } | null } | null | undefined>(formData: T): T {
  const trace = formData?.transferTrace;
  if (!formData || !trace || (trace.settlement as { derived?: unknown } | null | undefined)?.derived !== true) return formData;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { settlement: _derived, ...rest } = trace;
  return { ...formData, transferTrace: rest } as T;
}

export function withEffectiveSalesSettlement<T extends DerivableSalesOrder>(order: T): T {
  if (!order || reviewedSalesSettlement(order.form_data?.transferTrace?.settlement)) return order;
  if (!isLocalSalesFormData(order.form_data) || !/^(posted|transferred)$/i.test(String(order.ledger_posting_status ?? ""))) return order;
  const currency = String(order.currency_code ?? "").trim().toUpperCase();
  const total = Number(order.order_total);
  const rate = order.exchange_rate == null || order.exchange_rate === "" ? 1 : Number(order.exchange_rate);
  const formRate = Number((order.form_data?.form as unknown as { exchangeRate?: unknown } | undefined)?.exchangeRate ?? 1);
  const paid = Number(order.paid_amount);
  const due = Number(order.remaining_amount);
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isFinite(total) || total <= 0 || Math.abs(rate - 1) > 1e-9
      || (Number.isFinite(formRate) && formRate > 1) || ![paid, due].every(n => Number.isFinite(n) && n >= 0)
      || Math.abs(paid + due - total) > 0.01) return order;
  const settlement = { originalCurrency: currency, originalAmount: total, finalCurrency: currency, finalAmount: total, exchangeRate: 1, operator: "*" as const, derived: true as const };
  const form_data = { ...(order.form_data ?? {}), transferTrace: { ...(order.form_data?.transferTrace ?? {}), settlement } };
  return { ...order, form_data } as T;
}

/** Amount payable in the verified final currency; null means the saved balances cannot be verified. */
export function reviewedSalesPayableAmount(order: SalesReceiptOrder): number | null {
  const approved = reviewedSalesSettlement(order.form_data?.transferTrace?.settlement);
  if (!approved || order.paid_amount == null || order.remaining_amount == null) return null;
  const units = reviewedSalesDueUnits(approved, Number(order.paid_amount), Number(order.remaining_amount));
  return Number.isFinite(units) ? units / 100 : null;
}

export function salesReceiptPaymentKind(order: SalesReceiptOrder) {
  const form = order.form_data?.form;
  return salesWorkflowPayment(order.form_data?.workflow?.paymentKind) ?? salesWorkflowPayment(form?.paymentType || form?.paymentCondition);
}

/** Advance already posted against this bill counts toward the target; it is never collected again. */
export function linkedSalesAdvanceReceipt(order: SalesReceiptOrder) {
  const payment = salesReceiptPaymentKind(order);
  if (payment || !/^(posted|transferred)$/i.test(String(order.ledger_posting_status ?? "")) ||
      /^(paid|completed)$/i.test(String(order.payment_status ?? ""))) return null;
  const approved = reviewedSalesSettlement(order.form_data?.transferTrace?.settlement);
  const percent = Number(order.form_data?.form?.advancePercent ?? 0);
  const paid = Number(order.paid_amount);
  const due = Number(order.remaining_amount);
  if (!approved || !Number.isFinite(percent) || percent <= 0 || percent > 100 ||
      !Number.isFinite(paid) || paid < 0 || !Number.isFinite(due) || due <= 0) return null;
  const outstandingOriginal = Math.min(due, approved.original * percent / 100 - paid);
  const limit = receiptMinorUnits(outstandingOriginal * approved.final / approved.original) / 100;
  return outstandingOriginal > 0 && limit >= 0.01 ? { kind: "advance", queue: undefined, limit } as const : null;
}

/** Final is a reconciliation page, not a second payment kind. */
export function linkedSalesBalanceReceipt(order: SalesReceiptOrder) {
  if (!/^(posted|transferred)$/i.test(String(order.ledger_posting_status ?? "")) ||
      /^(paid|completed)$/i.test(String(order.payment_status ?? ""))) return null;
  const due = Number(order.remaining_amount);
  if (!Number.isFinite(due) || due <= 0) return null;
  const payment = salesReceiptPaymentKind(order);
  if (payment === "cash" || payment === "account-transfer") return { kind: "remaining", queue: payment } as const;
  if (payment === "credit") return { kind: "credit", queue: undefined } as const;
  if (payment === "invoice") return { kind: "remaining", queue: undefined } as const;
  const approved = reviewedSalesSettlement(order.form_data?.transferTrace?.settlement);
  const advancePercent = Number(order.form_data?.form?.advancePercent ?? 0);
  const paid = Number(order.paid_amount ?? 0);
  if (!approved || !Number.isFinite(advancePercent) || advancePercent < 0 || advancePercent > 100 ||
      (advancePercent > 0 && (!Number.isFinite(paid) || paid + 0.01 < approved.original * advancePercent / 100))) return null;
  return { kind: "remaining", queue: undefined } as const;
}

export const SALES_RECEIPT_INVOICE_TYPES: readonly string[] = ["commercial_invoice", "export_invoice", "tax_invoice"];

export function salesInvoiceReceiptHref(invoice: { id: string; sourceId?: string; sourceTable?: string; sourceModule: string; status: string; docType: string; txnKind: string }) {
  if (invoice.txnKind !== "sales" || invoice.sourceTable !== "sales_orders" ||
      (invoice.sourceModule !== "sales_booking" && invoice.sourceModule !== "local_sales") ||
      invoice.status !== "finalized" || !SALES_RECEIPT_INVOICE_TYPES.includes(invoice.docType) ||
      !invoice.sourceId) return null;
  return `/dashboard/journal/sales-order-payment/remaining?${new URLSearchParams({
    orderId: invoice.sourceId, invoiceId: invoice.id, source: invoice.sourceModule === "local_sales" ? "local" : "booking",
  })}`;
}
