/**
 * Read-only projection of the authoritative Remaining Due API. Do not calculate
 * a loading's payable amount from the whole purchase contract or from a
 * fabricated proportional price. The payment POST route uses these same
 * saved loadings and `loadedPayable` limits.
 */
export type RemainingDueLoading = {
  id: string;
  loadingNo?: string | null;
  container?: string | null;
  quantity?: number | string | null;
  grossWeightKg?: number | string | null;
  netWeightKg?: number | string | null;
  value?: number | string | null;
  advanceAllocated?: number | string | null;
  paid?: number | string | null;
  outstanding?: number | string | null;
  complete?: boolean;
};

export type RemainingDueBill = {
  id: string;
  currency?: string | null;
  exchangeRate?: number | string | null;
  loadings?: RemainingDueLoading[];
};

const number = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Settled loadings must not be offered for another Remaining payment. */
export function payableRemainingLoadings(bill?: RemainingDueBill | null) {
  return (bill?.loadings ?? []).filter(
    (row) => !!row.id && !row.complete && number(row.outstanding) > 0.05
  );
}

/** One link can carry several loading ids (a whole loading ENTRY = its containers): "id1,id2". */
export function splitLoadingIds(raw: string | null | undefined): string[] {
  return Array.from(new Set(String(raw || "").split(",").map((x) => x.trim()).filter(Boolean)));
}

export type RemainingEntryMember = { id: string; loadingNo: string; outstanding: number };

/**
 * `includeSettled`: a loading that is already paid can be opened to see, print or correct its entries; nothing more can be paid on it.
 * `memberIds`: the containers of ONE loading entry. They are paid as one entry: the totals are summed here, and the payment is later
 * split per container (`splitAcrossMembers`) because the server ties every Remaining payment to one saved loading.
 */
export function remainingLoadingEntry(bill: RemainingDueBill | null | undefined, loadingId: string | null | undefined, includeSettled = false, memberIds?: string[]) {
  if (!loadingId || !bill) return null;
  const pool = includeSettled ? bill.loadings ?? [] : payableRemainingLoadings(bill);
  const wanted = memberIds && memberIds.length > 1 && memberIds.includes(String(loadingId)) ? memberIds : [String(loadingId)];
  const rows = wanted.map((id) => pool.find((item) => String(item.id) === String(id))).filter(Boolean) as RemainingDueLoading[];
  const row = rows.find((r) => String(r.id) === String(loadingId)) || rows[0];
  if (!row) return null;
  const sum = (pick: (r: RemainingDueLoading) => unknown) => rows.reduce((s, r) => s + Math.max(0, number(pick(r))), 0);
  const weight = (pick: (r: RemainingDueLoading) => unknown) => (rows.some((r) => pick(r) != null) ? sum(pick) : null);
  return {
    id: String(row.id),
    loadingNo: rows.length > 1 ? Array.from(new Set(rows.map((r) => String(r.loadingNo || r.container || r.id)))).join(" + ") : String(row.loadingNo || row.container || row.id),
    quantity: sum((r) => r.quantity),
    grossWeightKg: weight((r) => r.grossWeightKg),
    netWeightKg: weight((r) => r.netWeightKg),
    value: sum((r) => r.value),
    advanceAllocated: sum((r) => r.advanceAllocated),
    remainingPaid: sum((r) => r.paid),
    outstanding: sum((r) => r.outstanding),
    currency: String(bill.currency || "").toUpperCase(),
    exchangeRate: number(bill.exchangeRate) > 0 ? number(bill.exchangeRate) : null,
    memberIds: rows.map((r) => String(r.id)),
    members: rows.map((r): RemainingEntryMember => ({ id: String(r.id), loadingNo: String(r.loadingNo || r.container || r.id), outstanding: Math.max(0, number(r.outstanding)) })),
  };
}

/**
 * Splits one payment (in the bill currency) over the containers of an entry, in order, each up to what it still owes, so paying the whole
 * outstanding gives every container exactly its own share. Parts have 4 decimals; the rounding rest goes to the last container that is paid.
 */
export function splitAcrossMembers(members: RemainingEntryMember[], amount: number): Array<{ id: string; amount: number }> {
  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  const open = members.filter((m) => m.outstanding > 0.00005);
  if (open.length <= 1) return [{ id: (open[0] || members[0])?.id ?? "", amount: round4(amount) }];
  const totalOwed = open.reduce((s, m) => s + m.outstanding, 0);
  if (amount >= totalOwed - 0.00005) return open.map((m) => ({ id: m.id, amount: round4(m.outstanding) }));
  const parts: Array<{ id: string; amount: number }> = [];
  let left = round4(amount);
  for (const m of open) {
    if (left <= 0.00005) break;
    const part = Math.min(left, round4(m.outstanding));
    parts.push({ id: m.id, amount: round4(part) });
    left = round4(left - part);
  }
  return parts;
}
