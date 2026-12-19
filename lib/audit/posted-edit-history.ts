/** One line of the "Edit history" list shown under a posted (transferred) bill. */
export type PostedEditRow = {
  at: string;
  by: string | null;
  kind: "amount" | "accounts";
  from: number | null;
  to: number | null;
  delta: number | null;
  currency: string | null;
  reason: string | null;
  serial: string | null;
};

type Row = Record<string, any>;
const num = (value: unknown): number | null => {
  const n = Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(n) ? null : n;
};
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const byNewest = (a: PostedEditRow, b: PostedEditRow) => String(b.at).localeCompare(String(a.at));

/** Sales Booking / Local Sales: the trail saved on the bill (`form_data.postedEdits`). */
export function salesEditHistory(trail: unknown, currency: string | null): PostedEditRow[] {
  if (!Array.isArray(trail)) return [];
  return trail
    .filter((entry): entry is Row => Boolean(entry) && typeof entry === "object")
    .map((entry) => ({
      at: String(entry.at ?? ""),
      by: text(entry.by),
      kind: "amount" as const,
      from: num(entry.fromTotal),
      to: num(entry.toTotal),
      delta: num(entry.delta),
      currency,
      reason: text(entry.reason),
      serial: null,
    }))
    .sort(byNewest);
}

/** Purchase Booking: the audit records written by the booking edit and the account correction. */
export function purchaseEditHistory(rows: Row[]): PostedEditRow[] {
  const out: PostedEditRow[] = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const at = String(row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at ?? "");
    const after = (row.after && typeof row.after === "object" ? row.after : {}) as Row;
    const before = (row.before && typeof row.before === "object" ? row.before : {}) as Row;
    if (row.action === "purchase_booking.account_correction") {
      out.push({ at, by: text(row.actor_id), kind: "accounts", from: null, to: null, delta: num(after.amount),
        currency: text(after.currency), reason: text(after.reason), serial: text(after.serial) });
      continue;
    }
    if (row.action !== "purchase_booking.edit") continue;
    const from = num(before.order?.order_total);
    const to = num(after.order?.order_total);
    const adjustment = (after.adjustment && typeof after.adjustment === "object" ? after.adjustment : null) as Row | null;
    // A save that changed neither the amount nor the ledger is not a correction worth listing.
    if (!adjustment && (from === null || to === null || Math.abs(to - from) < 0.005)) continue;
    out.push({ at, by: text(row.actor_id), kind: "amount", from, to,
      delta: num(adjustment?.delta) ?? (from !== null && to !== null ? Math.round((to - from) * 10_000) / 10_000 : null),
      currency: text(adjustment?.currency) ?? text(after.order?.currency_code), reason: text(after.reason), serial: text(adjustment?.serial) });
  }
  return out.sort(byNewest);
}
