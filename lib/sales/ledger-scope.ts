import { isSalesBookingEditLocked } from "./booking-edit-state";
import { isLocalSalesFormData } from "./local-sales-source";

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

/** Account Master categories of a party that can be sold to: Customers (C), Customer / Trade (S), Purchase & Sales party (P/S), and a
 * Business clearing agent (AG): owner rule 2-Jan-2027, goods are also sold to the agent, on the same account his clearing bills use. */
const CUSTOMER_CATEGORIES = new Set(["c", "s", "p/s", "customer", "ag"]);

/**
 * A customer account for the Local / International Sales Customer (Dr) picker: an Account Master party set up as a customer
 * (category C, S, P/S, AG or Customer), or an asset / liability account linked to a Customer record. Cash, bank, expense,
 * capital and supplier-only (P) accounts are not customers.
 */
export function isCustomerAccount(account: { category?: string | null; customerId?: string | null; kind?: string | null } | null | undefined): boolean {
  if (!account) return false;
  if (CUSTOMER_CATEGORIES.has(String(account.category || "").trim().toLowerCase())) return true;
  return Boolean(account.customerId) && ["asset", "liability"].includes(String(account.kind || "").toLowerCase());
}

/** Local warehouse delivery may debit a warehouse Account Master without reclassifying it as a customer.
 * The international/customer rule is unchanged, and warehouse accounts must match the selling Business scope.
 */
export function isLocalSalesDebitAccount(
  account: (BookingScope & { category?: string | null; customerId?: string | null; kind?: string | null; operationalDomain?: string | null }) | null | undefined,
  deliveryType: string,
  sellingScope: BookingScope,
): boolean {
  if (!account || !["business", "both"].includes(account.operationalDomain || "business")) return false;
  if (isCustomerAccount(account)) return true;
  const category = String(account.category || "").trim().toLowerCase();
  return deliveryType === "warehouse_transfer" && ["wh", "warehouse"].includes(category) && accountInBookingScope(account, sellingScope);
}

/** Only a wholly unassigned, unposted Local Sales draft is eligible for a scope repair.
 * The route additionally verifies both original account/ledger records and the branch in the database. */
export function canRepairMissingLocalSalesScope(superAdmin: boolean, before: Parameters<typeof isSalesBookingEditLocked>[0] & {
  country_id?: string | null; country_branch_id?: string | null; city_branch_id?: string | null;
}): boolean {
  return superAdmin && !before.country_id && !before.country_branch_id && !before.city_branch_id
    && String(before.sales_status || "").toLowerCase() === "draft"
    && isLocalSalesFormData(before.form_data) && !isSalesBookingEditLocked(before);
}

/** A draft saved with its country and country branch but no city branch (e.g. before the branch existed) may be given that missing
 * city branch once. It never moves an assigned branch: the route verifies in the database that the city branch belongs to the
 * booking's own country branch. */
export function canFillMissingCityBranch(before: Parameters<typeof isSalesBookingEditLocked>[0] & {
  country_id?: string | null; country_branch_id?: string | null; city_branch_id?: string | null;
}, incoming: { countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null }): boolean {
  return !!before.country_id && !!before.country_branch_id && !before.city_branch_id
    && !!incoming.cityBranchId
    && (incoming.countryId === undefined || incoming.countryId === before.country_id)
    && (incoming.countryBranchId === undefined || incoming.countryBranchId === before.country_branch_id)
    && String(before.sales_status || "").toLowerCase() === "draft"
    && !isSalesBookingEditLocked(before);
}
