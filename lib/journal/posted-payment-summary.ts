/** Read-only payment register. Bill postings are accruals, never cash payments.
 * Monetary values below are derived from verified, balanced Roznamcha vouchers.
 * USD is a reporting value at the bill's original dated DR/CR rate, not a new ledger entry.
 */
export type PaymentArea = "purchase" | "sales";
export type PaymentSource = "booking" | "local";
export type AuditVoucher = {
  id: string; journalId: string | null; role: "bill" | "payment" | "unknown";
  kind: string; date: string | null; postedAt: string | null;
  currency: string | null; debit: number | null; credit: number | null; rate: number | null;
  rateId: string | null; rateEffectiveFrom: string | null; savedRate: number | null; savedUsd: number | null;
  savedSnapshotVerified?: boolean; rateSource?: "historical" | "saved" | "usd" | null;
  debitRate: number | null; creditRate: number | null;
  voucherNo: string | null; appliedOriginal: number | null; paymentAmount: number | null;
  paymentCurrency: string | null; verified: boolean;
};
export type PostedBillInput = {
  id: string; source: PaymentSource; area: PaymentArea; billNo: string; countryId: string | null;
  country: string; branch: string; branchId?: string | null; currency: string; originalCurrency: string;
  originalTotal: number | null; posted: boolean; endorsement: boolean; vouchers: AuditVoucher[];
};
export type PostedBill = PostedBillInput & {
  postingDate: string | null; postedAt: string | null; voucherNo: string | null; rate: number | null;
  total: number | null; paid: number | null; due: number | null;
  totalUsd: number | null; paidUsd: number | null; dueUsd: number | null;
  issues: string[]; payments: (AuditVoucher & { local: number | null; usd: number | null; appliedLocal: number | null })[];
};
const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const close = (a: number, b: number) => Math.abs(a - b) <= 0.005;
const positive = (n: number | null) => n !== null && Number.isFinite(n) && n > 0;
export const usdAtPosting = (amount: number | null, currency: string, rate: number | null) =>
  amount === null || !Number.isFinite(amount) ? null : amount === 0 || currency === "USD" ? amount :
    positive(rate) ? round4(amount / rate!) : null;

/** Both sides must balance in the SAME posted final currency; never count DR + CR. */
export function voucherLocal(v: AuditVoucher, currency: string): number | null {
  if (!v.verified || !v.journalId || !v.postedAt || v.currency !== currency ||
      v.debit === null || v.credit === null || !positive(v.debit) || !positive(v.credit) || !close(v.debit, v.credit)) return null;
  return round4(v.debit);
}
/** Prefer the approved rate known at posting. A legacy gap in daily-rate history can
 * be recovered only from the original validated, balanced journal-side snapshot.
 * In particular, a local-currency rate of 1 may be a legacy placeholder, not FX.
 */
function valueVoucherRate(v: AuditVoucher, input: PostedBillInput): AuditVoucher {
  const local = voucherLocal(v, input.currency);
  if (local === null || v.role === "unknown") return { ...v, rate: null, rateSource: null };
  if (input.currency === "USD") return { ...v, rate: 1, rateSource: "usd" };
  if (positive(v.rate)) return { ...v, rateSource: "historical" };
  if (v.savedSnapshotVerified === true && positive(v.savedRate) && v.savedRate !== 1 &&
      positive(v.savedUsd) && close(round4(local / v.savedRate!), v.savedUsd!)) {
    const useDebit = (v.role === "bill") === (input.area === "purchase");
    return { ...v, rate: v.savedRate, rateSource: "saved", rateId: null, rateEffectiveFrom: null,
      debitRate: useDebit ? v.savedRate : null, creditRate: useDebit ? null : v.savedRate };
  }
  return { ...v, rate: null, rateSource: null };
}
export function reconcilePostedBill(input: PostedBillInput, showUsd: boolean): PostedBill {
  const issues = new Set<string>();
  const seen = new Map<string, AuditVoucher>();
  for (const v of input.vouchers) {
    const key = v.journalId || v.id;
    const old = seen.get(key);
    if (old && (old.role !== v.role || old.role === "payment")) issues.add("Unverified voucher");
    if (!old || (!old.verified && v.verified)) seen.set(key, v);
  }
  const vouchers = [...seen.values()].map(v => showUsd ? valueVoucherRate(v, input) : redactVoucherUsd(v));
  const billVouchers = vouchers.filter(v => v.role === "bill");
  const bill = billVouchers.length === 1 ? billVouchers[0] : null;
  const total = bill ? voucherLocal(bill, input.currency) : null;
  if (total === null) issues.add("Unverified bill posting");
  if (vouchers.some(v => v.role === "unknown")) issues.add("Unverified voucher");
  const paymentVouchers = vouchers.filter(v => v.role === "payment");
  const payments = paymentVouchers.map(v => {
    const local = voucherLocal(v, input.currency);
    let appliedLocal = local;
    // Exact purchase allocations use original bill currency. Do not substitute the
    // tender amount when a payment agreed at a different FX rate settles the bill.
    if (local !== null && input.originalCurrency && input.originalCurrency !== input.currency && input.area === "purchase") {
      if (positive(v.appliedOriginal) && positive(input.originalTotal) && total !== null) {
        appliedLocal = round4(v.appliedOriginal! * total / input.originalTotal!);
      } else if (v.paymentCurrency === input.originalCurrency && positive(v.paymentAmount) && positive(input.originalTotal) && total !== null) {
        appliedLocal = round4(v.paymentAmount! * total / input.originalTotal!);
      } else {
        appliedLocal = null; // legacy foreign bill; allocation cannot be verified
      }
    }
    if (local === null || appliedLocal === null) issues.add("Unverified payment allocation");
    return { ...v, local, usd: showUsd ? usdAtPosting(local, input.currency, v.rate) : null, appliedLocal };
  });
  const paymentKnown = !issues.has("Unverified voucher") && payments.every(v => v.appliedLocal !== null);
  let paid = paymentKnown ? round4(payments.reduce((sum, v) => sum + v.appliedLocal!, 0)) : null;
  let due = total !== null && paid !== null ? round4(total - paid) : null;
  if (due !== null && due < -0.005) {
    issues.add("Payment exceeds bill"); paid = null; due = null;
  } else if (due !== null && Math.abs(due) <= 0.005) {
    due = 0; if (total !== null) paid = total;
  }
  const rate = bill && input.currency === "USD" ? 1 : bill?.rate ?? null;
  const totalUsd = showUsd ? usdAtPosting(total, input.currency, rate) : null;
  const paidUsd = showUsd ? usdAtPosting(paid, input.currency, rate) : null;
  // Difference of already rounded amounts so the cards reconcile exactly.
  const dueUsd = showUsd && due !== null && totalUsd !== null && paidUsd !== null ? round4(totalUsd - paidUsd) : null;
  if (showUsd && (totalUsd === null || payments.some(v => v.usd === null))) issues.add("Missing posting rate");
  if (showUsd && bill && totalUsd !== null && bill.savedUsd !== null && !close(bill.savedUsd, totalUsd)) issues.add("Saved USD differs from posting rate");
  return { ...input, vouchers: showUsd ? vouchers : vouchers.map(redactVoucherUsd), postingDate: bill?.date ?? null,
    postedAt: bill?.postedAt ?? null, voucherNo: bill?.voucherNo ?? null, rate: showUsd ? rate : null,
    total, paid, due, totalUsd, paidUsd, dueUsd, issues: [...issues],
    payments: showUsd ? payments : payments.map(p => ({ ...p, ...redactVoucherUsd(p), usd: null })) };
}
function redactVoucherUsd(v: AuditVoucher): AuditVoucher {
  return { ...v, rate: null, rateId: null, rateEffectiveFrom: null, savedRate: null, savedUsd: null, debitRate: null, creditRate: null, savedSnapshotVerified: false, rateSource: null };
}
export function sumVerified(values: readonly (number | null)[]): number | null {
  return values.some(v => v === null || !Number.isFinite(v)) ? null : round4(values.reduce<number>((a, b) => a + b!, 0));
}
export function postedSummary(rows: readonly PostedBill[], showUsd: boolean) {
  // Advance receipts may be posted before the contract itself is transferred. Include
  // them in payment-type totals/history, but not in a posted-bill balance.
  const bills = rows.filter(r => r.posted || r.vouchers.some(v => v.role === "bill"));
  const currencies = new Set(rows.map(r => r.currency).filter(Boolean));
  const currency = showUsd ? "USD" : currencies.size === 1 ? [...currencies][0] : null;
  const total = currency ? sumVerified(bills.map(r => showUsd ? r.totalUsd : r.total)) : null;
  const paid = currency ? sumVerified(bills.map(r => showUsd ? r.paidUsd : r.paid)) : null;
  const due = currency ? sumVerified(bills.map(r => showUsd ? r.dueUsd : r.due)) : null;
  return { currency, total, paid, due, issues: rows.filter(r => r.issues.length).length };
}

/** Scope for the third, compact card. Never infer global access from missing client metadata. */
export type PaymentScopeCard = "countries" | "branches" | "branch" | "none";
export function paymentScopeCard(showUsd: boolean, scopeKind: string): PaymentScopeCard {
  if (scopeKind === "none") return "none";
  if (showUsd) return "countries";
  return scopeKind === "country" ? "branches" : scopeKind === "countryBranch" || scopeKind === "cityBranch" ? "branch" : "none";
}

/** Counts and totals use exactly the same posted-bill population as the first card.
 * Advances before bill posting stay in the second card, not in the bill count.
 * Distinct branch identities are retained even if branches share a display name.
 */
export function paymentScopeGroups(rows: readonly PostedBill[], mode: PaymentScopeCard) {
  if (mode !== "countries" && mode !== "branches") return [];
  const byId = new Map<string, PostedBill[]>();
  for (const row of rows) {
    if (!row.posted && !row.vouchers.some(v => v.role === "bill")) continue;
    const country = row.countryId ?? row.country;
    const key = mode === "countries" ? country : country + ":" + (row.branchId ?? row.branch);
    (byId.get(key) ?? byId.set(key, []).get(key)!).push(row);
  }
  return [...byId.entries()].map(([key, list]) => {
    const first = list[0];
    const summary = postedSummary(list, mode === "countries");
    return { key, name: mode === "countries" ? first.country : first.branch, country: first.country,
      count: list.length, total: summary.total, currency: summary.currency };
  }).sort((a,b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Same stable identity used in the server register and existing Daily Payment tables. */
export const postedBillKey = (id: unknown, source: PaymentSource) => source + ":" + String(id ?? "");
export function postedBillIndex(rows: readonly PostedBill[]) {
  return new Map(rows.map(row => [postedBillKey(row.id,row.source),row]));
}
export function verifiedBillStatus(row: PostedBill | undefined): "paid" | "partial" | "unpaid" | "review" {
  if (!row || row.total === null || row.paid === null || row.due === null || row.total <= 0) return "review";
  if (row.due === 0) return "paid";
  return row.paid > 0 ? "partial" : "unpaid";
}
/** Read-only table projection. Do not infer money from planned advances or a cached payment_status. */
export function postedBillFigures(row: PostedBill | undefined) {
  const known = row?.total != null && row.paid != null && row.due != null;
  const originalCurrency = row?.originalCurrency || row?.currency || "";
  const originalTotal = originalCurrency === row?.currency ? row?.total ?? null : row?.originalTotal ?? null;
  const factor = row?.total && originalTotal !== null ? originalTotal / row.total : null;
  return {
    currency: row?.currency || "", originalCurrency, originalTotal,
    total: row?.total ?? null, paid: known ? row!.paid : null, due: known ? row!.due : null,
    totalUsd: row?.totalUsd ?? null, paidUsd: row?.paidUsd ?? null, dueUsd: row?.dueUsd ?? null,
    paidOriginal: known && factor !== null ? round4(row!.paid! * factor) : null,
    dueOriginal: known && factor !== null ? round4(row!.due! * factor) : null,
    status: verifiedBillStatus(row),
  };
}
