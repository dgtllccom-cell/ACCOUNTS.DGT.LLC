/**
 * Owner rule (2026-12-14): an advance that is short by less than 1 unit of the purchase currency counts as paid in
 * full (e.g. 19,337.00 paid against 19,337.50), so the bill moves on to Remaining Payment. The small difference stays
 * in the bill's outstanding balance and is settled with the remaining payment. This rule is only about which payment
 * page a bill opens on; unlocking Loading still needs the full advance.
 */
export const ADVANCE_SHORTFALL_ALLOWED = 1;

export function isAdvanceShortfallCleared(shortfall: number): boolean {
  return shortfall < ADVANCE_SHORTFALL_ALLOWED;
}
