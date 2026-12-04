/**
 * Purchase Booking "Transferred" status — decided ONLY from verified posting evidence.
 *
 * The Purchase Booking register used to call a bill "Transferred" when ANY one of many flags was truthy
 * (status "completed"/"posted", workflow.isTransferred, a stored timestamp, a roznamcha id…). Those are
 * lifecycle / form metadata, not proof of a posting: on a copy of the data 179 of 198 bills it called
 * "Transferred" had no verified booking posting at all.
 *
 * A booking is VERIFIED-transferred only when its ONE live `kind = 'booking'` payment is posted AND is linked to
 * a non-deleted, posted Roznamcha entry that carries the booking-transfer source, an actual posted timestamp, all
 * three authoritative serials and balanced Dr/Cr lines — the same conventions the transfer itself asserts
 * (assertPostedRoznamchaTrace / assertBalancedPostedLines in lib/services/posting-verification.ts).
 *
 * Three states, never inferred from one another:
 *   verified   → "Transferred"
 *   none       → "No Transfer": the evidence lookup SUCCEEDED, found no live booking payment, and nothing else
 *                claims a transfer
 *   unverified → "Transfer not verified": missing/failed lookup, a payment that does not check out (unposted or
 *                cancelled entry, missing serial, unbalanced, duplicate), or a legacy "transferred" flag with no
 *                booking posting behind it. It is never silently turned into Transferred OR No Transfer.
 *
 * Pure (no I/O) so it is unit-testable; the route supplies the rows.
 */

export type TransferEvidenceState = "verified" | "none" | "unverified";

/** What the register receives per booking — the minimum needed to render the cell, no journal data of anyone else. */
export type TransferEvidence = { state: TransferEvidenceState; postedAt: string | null };

/** One LIVE (deleted_at is null) `kind = 'booking'` payment of an order and the Roznamcha entry it points to. */
export type BookingPaymentEvidenceRow = {
  orderId: string;
  paymentStatus: string | null;
  entryId: string | null;
  entryStatus: string | null;
  entryDeleted: boolean;
  entryPostedAt: string | null;
  entrySourceType: string | null;
  entryCountryId: string | null;
  orderCountryId: string | null;
  superAdminSerial: string | null;
  countrySerial: string | null;
  branchSerial: string | null;
  debitTotal: number | null;
  creditTotal: number | null;
};

/** Legacy markers that SAY "transferred" but are not proof. Used only to avoid calling such a bill "No Transfer". */
export type LegacyTransferClaim = {
  ledgerPostingStatus?: string | null;
  workflowTransferStatus?: string | null;
  roznamchaEntryId?: string | null;
  hasTransferAudit?: boolean;
};

export const BOOKING_TRANSFER_SOURCE_TYPE = "purchase_booking_transfer";
const BALANCE_TOLERANCE = 0.01;

const low = (v: unknown) => String(v ?? "").trim().toLowerCase();
const has = (v: unknown) => String(v ?? "").trim().length > 0;

/** True when legacy metadata claims a transfer (strong markers only — "Completed" is NOT one). */
export function claimsLegacyTransfer(c: LegacyTransferClaim | null | undefined): boolean {
  if (!c) return false;
  const lps = low(c.ledgerPostingStatus);
  return lps === "posted" || lps === "transferred"
    || low(c.workflowTransferStatus) === "transferred"
    || has(c.roznamchaEntryId)
    || c.hasTransferAudit === true;
}

/** Does this single payment+entry pair prove a booking posting? */
export function isVerifiedBookingPosting(r: BookingPaymentEvidenceRow): boolean {
  if (low(r.paymentStatus) !== "posted") return false;
  if (!r.entryId || r.entryDeleted) return false;
  if (low(r.entryStatus) !== "posted" || !has(r.entryPostedAt)) return false;
  if (low(r.entrySourceType) !== BOOKING_TRANSFER_SOURCE_TYPE) return false;
  if (!has(r.superAdminSerial) || !has(r.countrySerial) || !has(r.branchSerial)) return false;
  const debit = Number(r.debitTotal);
  const credit = Number(r.creditTotal);
  if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit <= 0 || Math.abs(debit - credit) > BALANCE_TOLERANCE) return false;
  // scope-compatible: when both sides name a country they must be the same one
  if (has(r.entryCountryId) && has(r.orderCountryId) && r.entryCountryId !== r.orderCountryId) return false;
  return true;
}

/** Decide one order from its live booking payments (already limited to that order). */
export function classifyOrderTransfer(rows: BookingPaymentEvidenceRow[], legacy?: LegacyTransferClaim | null): TransferEvidence {
  if (rows.length === 0) {
    // Lookup succeeded and found no booking posting. If metadata still claims a transfer that is CONFLICTING evidence:
    // it may be a legitimate older posting, so do not call it "No Transfer" either.
    return { state: claimsLegacyTransfer(legacy) ? "unverified" : "none", postedAt: null };
  }
  if (rows.length > 1) return { state: "unverified", postedAt: null }; // the DB allows one live booking payment — more is a reconciliation case
  const only = rows[0];
  return isVerifiedBookingPosting(only)
    ? { state: "verified", postedAt: only.entryPostedAt }
    : { state: "unverified", postedAt: null };
}

/**
 * Build the per-order result for a list of orders.
 * `rows === null` means the evidence lookup FAILED (or timed out): every order is "unverified" — never "none".
 */
export function buildTransferEvidenceMap(
  orders: Array<{ id: string; legacy?: LegacyTransferClaim | null }>,
  rows: BookingPaymentEvidenceRow[] | null,
): Map<string, TransferEvidence> {
  const out = new Map<string, TransferEvidence>();
  if (rows === null) {
    for (const o of orders) out.set(o.id, { state: "unverified", postedAt: null });
    return out;
  }
  const byOrder = new Map<string, BookingPaymentEvidenceRow[]>();
  for (const r of rows) {
    const list = byOrder.get(r.orderId);
    if (list) list.push(r); else byOrder.set(r.orderId, [r]);
  }
  for (const o of orders) out.set(o.id, classifyOrderTransfer(byOrder.get(o.id) ?? [], o.legacy));
  return out;
}

/** Pull the legacy claim markers out of a stored purchase_orders row (works for the PG and Supabase row shapes). */
export function legacyClaimFromOrderRow(row: any): LegacyTransferClaim {
  let fd = row?.form_data ?? {};
  if (typeof fd === "string") { try { fd = JSON.parse(fd); } catch { fd = {}; } }
  const workflow = (fd && typeof fd === "object" ? fd.workflow : null) ?? {};
  const form = (fd && typeof fd === "object" ? fd.form : null) ?? {};
  return {
    ledgerPostingStatus: row?.ledger_posting_status ?? null,
    workflowTransferStatus: workflow.transferStatus ?? null,
    roznamchaEntryId: form.roznamchaEntryId ?? null,
    hasTransferAudit: Boolean(form.transferAudit),
  };
}
