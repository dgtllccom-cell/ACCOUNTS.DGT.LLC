/**
 * The one scope rule for Sales Booking accounts: an account may be used by a booking only when every location level it is
 * tied to (country, main branch, city branch) is the booking's own. A level left empty on the account is shared by all.
 * The transfer route enforces the same rule in SQL (SALES_LEDGER_SCOPE); the wizard uses this to offer only valid accounts.
 * A level the booking has not chosen yet is not compared here: the server still decides.
 */
export type BookingScope = { countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null };

export function accountInBookingScope(
  account: (BookingScope & { operationalDomain?: string | null }) | null | undefined,
  booking: BookingScope,
): boolean {
  if (!account) return false;
  if (!["business", "both"].includes(account.operationalDomain || "business")) return false;
  return (["countryId", "countryBranchId", "cityBranchId"] as const)
    .every((level) => !account[level] || !booking[level] || account[level] === booking[level]);
}
