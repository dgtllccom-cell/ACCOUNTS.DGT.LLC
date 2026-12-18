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

/** Why a posted booking cannot have its accounts corrected here (the caller turns it into a 409). */
export function accountCorrectionBlockers(o: {
  postedPaymentsOtherThanBooking: number; downstream: boolean; loadingRecords: number; sameAccounts: boolean; sameLedgers: boolean;
}): string[] {
  const out: string[] = [];
  if (o.sameLedgers) out.push("SAME_LEDGER");
  if (o.sameAccounts) out.push("NO_CHANGE");
  if (o.postedPaymentsOtherThanBooking > 0) out.push("PAID");
  if (o.downstream) out.push("DOWNSTREAM");
  if (o.loadingRecords > 0) out.push("LOADING");
  return out;
}
