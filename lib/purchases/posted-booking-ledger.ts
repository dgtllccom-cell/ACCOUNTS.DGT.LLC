/**
 * Posted booking forms historically put a customer/account UUID in *AccountLedgerId.
 * Never look up by display name/code: codes may repeat between branches. Resolve
 * the explicitly selected account to one active ledger, or accept its exact ledger ID.
 */
type Form = Record<string, unknown>;
export type BookingLedgerSelection = { accountId: string; ledgerReference: string };
export type BookingLedgerCandidate = {
  id: string;
  account_id: string | null;
  enterprise_account_id: string | null;
  is_active: boolean | null;
};
export type BookingLedgerResolution =
  | { ok: true; ledgerId: string }
  | { ok: false; reason: "MISSING" | "AMBIGUOUS" | "MISMATCH" | "INACTIVE" };

export function bookingLedgerUuid(value: unknown): string {
  const id = String(value ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ? id : "";
}

/** Only a changed account/ledger selector is an instruction to move this side. */
export function postedBookingLedgerSelection(
  previous: Form,
  next: Form,
  side: "purchase" | "sales",
): BookingLedgerSelection | null {
  const account = `${side}AccountId`;
  const ledger = `${side}AccountLedgerId`;
  const code = `${side}AccountNo`;
  const changed = (key: string) => String(previous[key] ?? "") !== String(next[key] ?? "");
  if (![account, ledger, code].some(changed)) return null;
  return {
    accountId: bookingLedgerUuid(next[account]),
    // If only the account changed, the unchanged ledger field belongs to the old account.
    ledgerReference: changed(ledger) ? bookingLedgerUuid(next[ledger]) : "",
  };
}

export function resolvePostedBookingLedger(
  selection: BookingLedgerSelection,
  candidates: BookingLedgerCandidate[],
): BookingLedgerResolution {
  const { accountId, ledgerReference } = selection;
  const linkedTo = (row: BookingLedgerCandidate, id: string) =>
    Boolean(id && (row.id === id || row.enterprise_account_id === id || row.account_id === id));

  const direct = ledgerReference ? candidates.find((row) => row.id === ledgerReference) : undefined;
  if (direct) {
    if (accountId && !linkedTo(direct, accountId)) return { ok: false, reason: "MISMATCH" };
    if (direct.is_active === false) return { ok: false, reason: "INACTIVE" };
    return { ok: true, ledgerId: direct.id };
  }

  // A legacy customer UUID is not independently authoritative: use the actual selected
  // account UUID. Never scan accounts by customer UUID or choose the first ledger by age.
  const key = accountId || ledgerReference;
  const linked = candidates.filter((row) => linkedTo(row, key));
  const active = linked.filter((row) => row.is_active !== false);
  if (active.length > 1) return { ok: false, reason: "AMBIGUOUS" };
  if (active.length === 1) return { ok: true, ledgerId: active[0].id };
  return { ok: false, reason: linked.length ? "INACTIVE" : "MISSING" };
}
