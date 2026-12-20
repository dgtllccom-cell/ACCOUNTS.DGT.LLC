import { roundBookingAmount } from "@/lib/purchases/booking-edit-totals";

export type CorrectionLine = { ledgerId: string; side: "debit" | "credit"; amount: number };

/**
 * Journal lines that move a posted booking's `amount` from its current Purchase (DR) / Payable (CR) ledgers to new ones.
 * Only the side that changes is touched: a changed debit account moves DR from the old to the new ledger
 * (DR new, CR old); a changed credit account moves CR (DR old, CR new). Returns [] when nothing changes.
 */
export function accountCorrectionLines(
  current: { debit: string; credit: string },
  next: { debit: string; credit: string },
  amount: number,
): CorrectionLine[] {
  const value = roundBookingAmount(amount);
  if (!(value > 0)) return [];
  const lines: CorrectionLine[] = [];
  if (next.debit !== current.debit) {
    lines.push({ ledgerId: next.debit, side: "debit", amount: value }, { ledgerId: current.debit, side: "credit", amount: value });
  }
  if (next.credit !== current.credit) {
    lines.push({ ledgerId: current.credit, side: "debit", amount: value }, { ledgerId: next.credit, side: "credit", amount: value });
  }
  return lines;
}

export type PaymentLineLike = Record<string, any>;
export type PaymentMoveLine = CorrectionLine & { currency: string; usdRate: number };

/**
 * Journal lines that move one posted payment's debit leg from the old Payable ledger to the new one, in the payment's own
 * currency(ies). Returns null when the payment does not debit the old payable ledger (or also credits it), so it cannot be
 * moved safely and the whole correction must be refused.
 */
export function paymentMoveLines(oldLedger: string, newLedger: string, lines: PaymentLineLike[]): PaymentMoveLine[] | null {
  const onOld = lines.filter((line) => String(line.ledger_id) === oldLedger);
  if (!onOld.length || onOld.some((line) => Number(line.credit) !== 0)) return null;
  const byCurrency = new Map<string, { amount: number; usdRate: number }>();
  for (const line of onOld) {
    const currency = String(line.currency).toUpperCase();
    const entry = byCurrency.get(currency) ?? { amount: 0, usdRate: Number(line.usd_rate || 1) };
    entry.amount += Number(line.debit);
    byCurrency.set(currency, entry);
  }
  const out: PaymentMoveLine[] = [];
  for (const [currency, { amount, usdRate }] of byCurrency) {
    const value = roundBookingAmount(amount);
    if (!(value > 0)) return null;
    out.push({ ledgerId: newLedger, side: "debit", amount: value, currency, usdRate }, { ledgerId: oldLedger, side: "credit", amount: value, currency, usdRate });
  }
  return out;
}

/**
 * Why a posted booking cannot have its accounts corrected here (the caller turns it into a 409).
 * Posted payments no longer block a correction: a Payable (CR) change moves their debit leg too, but only when every posted
 * payment is really in the ledger (`unverifiedPayments`), because a payment that is not cannot be moved.
 */
export function accountCorrectionBlockers(o: {
  unverifiedPayments: number; creditChanges: boolean; downstream: boolean; loadingRecords: number; sameAccounts: boolean; sameLedgers: boolean;
}): string[] {
  const out: string[] = [];
  if (o.sameLedgers) out.push("SAME_LEDGER");
  if (o.sameAccounts) out.push("NO_CHANGE");
  if (o.creditChanges && o.unverifiedPayments > 0) out.push("PAYMENT_NOT_IN_LEDGER");
  if (o.downstream) out.push("DOWNSTREAM");
  if (o.loadingRecords > 0) out.push("LOADING");
  return out;
}
