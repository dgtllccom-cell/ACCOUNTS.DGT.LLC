/**
 * Editing a Sales Booking / Local Sale AFTER it was transferred (posted to the ledger).
 *
 * The posted journal is never rewritten. An edit that changes the bill amount posts ONE adjustment entry for the
 * difference between the same two ledgers (Dr customer / Cr sales when the bill grows, the reverse when it shrinks),
 * and the booking row is updated in the same database transaction. What an edit may not do here is anything that
 * would need stock or an account to move: those stay blocked, with the reason named.
 */

type Row = Record<string, any>;

/** Same roles that may already correct a posted Purchase Booking. */
export function canEditPostedSalesBooking(session: { isSuperAdmin?: boolean | null; roles?: string[] | null }): boolean {
  const roles = session.roles ?? [];
  return Boolean(session.isSuperAdmin || roles.includes("super_admin") || roles.includes("admin") || roles.includes("country_admin"));
}

/** A country admin may correct a posted bill only for this long after it was posted; admin and super admin have no limit. */
export const COUNTRY_ADMIN_POSTED_EDIT_DAYS = 2;

export function postedEditWindowOpen(session: { isSuperAdmin?: boolean | null; roles?: string[] | null }, order: Row, now: Date = new Date()): boolean {
  const roles = session.roles ?? [];
  if (session.isSuperAdmin || roles.includes("super_admin") || roles.includes("admin")) return true;
  if (!roles.includes("country_admin")) return false;
  const postedAt = new Date(order.transfer_date ?? order.transferred_at ?? order.updated_at ?? 0).getTime();
  if (!Number.isFinite(postedAt) || postedAt <= 0) return false;
  return now.getTime() - postedAt <= COUNTRY_ADMIN_POSTED_EDIT_DAYS * 24 * 3600 * 1000;
}

/** A booking whose journal exists, and that is not cancelled. Anything else keeps the normal lock. */
export function isPostedEditCandidate(order: Row): boolean {
  const posted = String(order.ledger_posting_status ?? "").trim().toLowerCase() === "posted";
  const sales = String(order.sales_status ?? "").trim().toLowerCase();
  const cancelled = ["cancelled", "canceled", "void"].includes(sales) || ["cancelled", "canceled"].includes(String(order.ledger_posting_status ?? "").toLowerCase());
  return posted && !cancelled;
}

const norm = (value: unknown) => (value === undefined || value === null || value === "" ? null : String(value));
const sameId = (incoming: unknown, saved: unknown) => incoming === undefined || norm(incoming) === norm(saved);

/** The fields of a goods line that decide which stock it took. */
const STOCK_KEYS = ["qtyNo", "quantity", "goodsId", "goodsName", "selectedLotId", "stockLotNo", "lotNo", "warehouseId", "managedLotId", "saleSource", "stockSource"] as const;

/**
 * A line sold straight off a Purchase Booking lot ("booking" source, no managed or reserved lot). Its quantity is only a
 * booked quantity against the purchase booking: nothing physical is deducted at transfer (the transfer route moves stock
 * only for warehouse / local / in-transit / managed lots), so changing it needs a money adjustment and no stock movement.
 */
export function isBookingOnlyLine(line: Row | null | undefined): boolean {
  if (!line) return false;
  const source = String(line.saleSource ?? line.stockSource ?? "").trim().toLowerCase();
  return source === "booking" && !norm(line.managedLotId) && !norm(line.selectedLotId);
}

export type PostedEditBlocker = "ACCOUNT" | "SCOPE" | "CURRENCY" | "NUMBER" | "STOCK" | "PAID_ABOVE_TOTAL";

/** What this edit would change that cannot be done by a money adjustment alone. Empty = the edit is allowed. */
export function postedEditBlockers(before: Row, body: Row): PostedEditBlocker[] {
  const out = new Set<PostedEditBlocker>();
  const savedForm = before.form_data?.form ?? {};
  const form = body.formData?.form ?? {};

  if (!sameId(body.customerAccountId, before.customer_account_id) || !sameId(body.customerLedgerId, before.customer_ledger_id)) out.add("ACCOUNT");
  for (const key of ["customerAccountId", "customerAccountLedgerId", "salesAccountId", "salesAccountLedgerId", "customerAccountNo", "salesAccountNo"]) {
    if (form[key] !== undefined && norm(form[key]) !== norm(savedForm[key])) out.add("ACCOUNT");
  }
  if (!sameId(body.countryId, before.country_id) || !sameId(body.countryBranchId, before.country_branch_id) || !sameId(body.cityBranchId, before.city_branch_id)
    || !sameId(body.destCountryId, before.dest_country_id) || !sameId(body.destCountryBranchId, before.dest_country_branch_id) || !sameId(body.destCityBranchId, before.dest_city_branch_id)) out.add("SCOPE");
  if (body.currencyCode !== undefined && norm(body.currencyCode) !== norm(before.currency_code) && norm(body.currencyCode) !== norm(before.original_currency_code)) out.add("CURRENCY");
  if (!sameId(body.salesOrderNo, before.sales_order_no)) out.add("NUMBER");

  const saved: Row[] = Array.isArray(before.form_data?.goodsEntries) ? before.form_data.goodsEntries : [];
  const next: Row[] | undefined = Array.isArray(body.formData?.goodsEntries) ? body.formData.goodsEntries : undefined;
  if (next) {
    if (next.length !== saved.length) out.add("STOCK");
    else next.forEach((line, i) => {
      const quantityMayChange = isBookingOnlyLine(saved[i]) && isBookingOnlyLine(line);
      for (const key of STOCK_KEYS) {
        if (quantityMayChange && (key === "qtyNo" || key === "quantity")) continue;
        const a = key === "qtyNo" || key === "quantity" ? (line?.[key] === undefined ? null : Number(line[key])) : norm(line?.[key]);
        const b = key === "qtyNo" || key === "quantity" ? (saved[i]?.[key] === undefined ? null : Number(saved[i][key])) : norm(saved[i]?.[key]);
        if (a !== b) out.add("STOCK");
      }
    });
  }
  const onlyBookingLines = saved.length > 0 && saved.every(isBookingOnlyLine);
  if (body.quantity !== undefined && Number(body.quantity) !== Number(before.quantity) && !onlyBookingLines) out.add("STOCK");

  const total = body.orderTotal === undefined ? Number(before.order_total) : Number(body.orderTotal);
  if (Number(before.paid_amount || 0) > total + 0.005) out.add("PAID_ABOVE_TOTAL");
  return [...out];
}

/** The transfer evidence an edit must never overwrite, however the screen sent the form back. */
const PROTECTED_FORM_KEY = /^(transfer|isTransferred|stockDeducted|journal|posted|lastRoznamcha|lastPayment)/i;
const PROTECTED_TOP = ["workflow", "lastPaymentTrace", "stockDeducted", "stockDeductionAudit", "transferVerification"] as const;

/** Merges the edited form into the saved one, keeping every transfer / posting trace exactly as saved. */
export function mergePostedFormData(savedData: Row | null | undefined, incoming: Row | null | undefined): Row {
  const saved = savedData ?? {};
  const merged: Row = { ...saved, ...(incoming ?? {}) };
  const savedForm = saved.form ?? {};
  const form: Row = { ...savedForm, ...(incoming?.form ?? {}) };
  for (const key of Object.keys(savedForm)) if (PROTECTED_FORM_KEY.test(key)) form[key] = savedForm[key];
  merged.form = form;
  for (const key of PROTECTED_TOP) if (saved[key] !== undefined) merged[key] = saved[key];
  return merged;
}

export function paymentStateAfterEdit(newTotal: number, paid: number) {
  const remaining = Math.max(0, Math.round((newTotal - paid) * 10_000) / 10_000);
  const status = paid > 0 ? (remaining <= 0.01 ? "completed" : "partial") : "pending";
  return { remaining, status };
}
