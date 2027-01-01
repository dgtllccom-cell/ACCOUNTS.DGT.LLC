/**
 * The money of one Purchase Booking as every list must show it (owner, 1-Jan-2027: "the real data must come").
 * Total, paid and balance are in the bill's own currency; the final figures are in the final (branch) currency.
 * `order_total` is saved in the final currency while the paid columns are in the bill's currency, and `remaining_due` starts in the final
 * currency until the first payment, so these columns are never mixed here. Display only, no posting reads this.
 */
import { resolvePurchaseAmounts } from "@/lib/services/purchase-calculation-service";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round = (x: number) => Math.round(x * 100) / 100;

export type BookingBillMoney = {
  currency: string; total: number; advance: number; paid: number; due: number;
  finalCurrency: string; final: number; paidFinal: number; dueFinal: number;
  state: "completed" | "partial" | "pending";
};

/** What was really paid on the bill: advance, remaining and credit payments together. */
export const bookingPaid = (row: Row | null | undefined) => num(row?.advance_paid) + num(row?.remaining_paid) + num(row?.credit_amount);

export function bookingBillMoney(row: Row): BookingBillMoney {
  const a = resolvePurchaseAmounts(row as Parameters<typeof resolvePurchaseAmounts>[0]);
  const total = num(row.purchaseAmount) || num(row.totalPurchaseAmount) || a.totalPurchaseFC;
  const savedFinal = num(row.finalAmount) || (Array.isArray(row.form_data?.goodsEntries) ? row.form_data.goodsEntries.reduce((s: number, g: Row) => s + num(g.finalAmount), 0) : 0);
  const final = savedFinal || (total > 0 ? total * a.exchangeRate : 0);
  const paid = bookingPaid(row), due = Math.max(0, round(total - paid)), share = total > 0 ? Math.min(1, paid / total) : 0;
  return {
    currency: a.purchaseCurrency, total, advance: num(row.advance_paid), paid, due,
    finalCurrency: a.localCurrency, final, paidFinal: round(final * share), dueFinal: round(final * (1 - share)),
    state: total > 0 && due <= 0.05 ? "completed" : paid > 0.05 ? "partial" : "pending",
  };
}
