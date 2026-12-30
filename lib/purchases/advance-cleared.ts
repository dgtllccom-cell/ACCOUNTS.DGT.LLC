/**
 * Rounding differences in an advance. The small difference is never written off: it stays in the bill's outstanding
 * balance and is settled with the remaining payment.
 *  - Payment page a bill opens on (owner rule 2026-12-14): short by less than 1 unit of the purchase currency counts as
 *    paid (19,337.00 against 19,337.50).
 *  - Owner request 2026-12-30: instalments entered as round figures leave a little more on large bills (500 PKR on
 *    48,127,500 PKR, 5 USD on 303,125 USD), so 0.002 % of the required advance is also allowed, on both the payment page
 *    and the Loading gate. On ordinary amounts that is only cents, so Loading otherwise still needs the full advance.
 */
export const ADVANCE_SHORTFALL_ALLOWED = 1;
export const ADVANCE_ROUNDING_RATIO = 0.00002;

export function isAdvanceShortfallCleared(shortfall: number, requiredAdvance = 0): boolean {
  return shortfall < Math.max(ADVANCE_SHORTFALL_ALLOWED, requiredAdvance * ADVANCE_ROUNDING_RATIO);
}

export function isAdvanceClearedForLoading(shortfall: number, requiredAdvance: number): boolean {
  return shortfall <= Math.max(0.01, requiredAdvance * ADVANCE_ROUNDING_RATIO);
}
