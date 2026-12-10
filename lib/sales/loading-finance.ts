import { salesPaymentTransferReport } from "@/lib/sales/payment-transfer-report";

/**
 * Sales Loading — read-only money picture of a booking and of each loading (owner 09-Dec-2026).
 *
 * Loading stays an OPERATIONAL step: nothing here posts, changes a payable/receivable or blocks loading. It only shows,
 * next to the quantities, what the bill is worth (purchase/original currency and final currency), what was received
 * (advance + other receipts) and what remains — for the whole bill and for each loading's share of it.
 *
 * A loading's share is pro-rata to its quantity: 1,300 of 1,300 cartons = 100% of the bill; 2 of 10 containers = 20%.
 */
export type LoadingFinance = {
  finalCurrency: string;
  /** Purchase / original currency — only for viewers allowed to see exchange rates. */
  originalCurrency: string | null;
  rate: number | null;
  operator: "*" | "/";
  billFinal: number | null;
  billOriginal: number | null;
  received: number | null;
  advance: number | null;
  remaining: number | null;
};

export type LoadingShare = {
  percent: number;
  value: number | null;
  received: number | null;
  advance: number | null;
  remaining: number | null;
  valueOriginal: number | null;
  receivedOriginal: number | null;
  advanceOriginal: number | null;
  remainingOriginal: number | null;
};

const money = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);

/** Bill-level figures from the same source the Sales registers use (`salesPaymentTransferReport`). */
export function orderLoadingFinance(order: Record<string, unknown>, opts: { viewFinancials: boolean; viewFx: boolean }): LoadingFinance | null {
  if (!opts.viewFinancials) return null;
  const r = salesPaymentTransferReport(order as never);
  const finalCurrency = String(r.finalCurrency || "").toUpperCase();
  if (!finalCurrency) return null;
  const originalCurrency = r.originalCurrency ? String(r.originalCurrency).toUpperCase() : null;
  const showFx = opts.viewFx && !!originalCurrency && originalCurrency !== finalCurrency;
  return {
    finalCurrency,
    originalCurrency: showFx ? originalCurrency : null,
    rate: showFx && r.rate != null && Number.isFinite(r.rate) ? r.rate : null,
    operator: r.operator === "/" ? "/" : "*",
    billFinal: money(r.finalAmount),
    billOriginal: showFx ? money(r.originalAmount) : null,
    received: money(r.received),
    advance: money(r.advance),
    remaining: money(r.remaining),
  };
}

/** Final → original currency, using the bill's own rate and operator. */
function toOriginal(fin: LoadingFinance, finalAmount: number | null): number | null {
  if (finalAmount == null || !fin.originalCurrency) return null;
  if (fin.billFinal && fin.billOriginal != null && fin.billFinal !== 0) return money((finalAmount * fin.billOriginal) / fin.billFinal);
  if (!fin.rate || fin.rate <= 0) return null;
  const factor = fin.operator === "/" ? 1 / fin.rate : fin.rate; // final = original × factor
  return money(finalAmount / factor);
}

/** One loading's pro-rata share of the bill: value, received (incl. advance) and remaining, in both currencies. */
export function loadingShare(fin: LoadingFinance | null, contractQty: number, loadedQty: number): LoadingShare | null {
  if (!fin) return null;
  const total = Number(contractQty) || 0;
  const qty = Number(loadedQty) || 0;
  if (total <= 0) return null;
  const ratio = Math.min(1, Math.max(0, qty / total));
  const part = (n: number | null) => (n == null ? null : money(n * ratio));
  const value = part(fin.billFinal);
  const received = part(fin.received);
  const advance = part(fin.advance);
  const remaining = value != null && received != null ? money(Math.max(0, value - received)) : part(fin.remaining);
  return {
    percent: Math.round(ratio * 10000) / 100,
    value, received, advance, remaining,
    valueOriginal: toOriginal(fin, value),
    receivedOriginal: toOriginal(fin, received),
    advanceOriginal: toOriginal(fin, advance),
    remainingOriginal: toOriginal(fin, remaining),
  };
}
