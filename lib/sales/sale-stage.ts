/**
 * Where a sales bill is now: every bill stays in the registers and shows its step, until its money is fully received (final).
 * Read only. The facts come from the bill's own posting, its loading records and its posted receipts.
 */
export type SaleStepKey = "booked" | "posted" | "receipt" | "loaded" | "delivered" | "paid";
export type SaleStep = { key: SaleStepKey; done: boolean; at?: string | null; by?: string | null };
export type SaleFacts = {
  status?: string | null; paymentStatus?: string | null; ledger_posting_status?: string | null; createdAt?: string | null; createdByName?: string | null;
  form_data?: any; loading?: { records: number; received: number; firstAt?: string | null; lastAt?: string | null } | null;
  finance?: { finalCurrency: string; billFinal: number | null; received: number | null; remaining: number | null } | null;
};
const low = (v: unknown) => String(v ?? "").trim().toLowerCase();

export function saleCancelled(r: SaleFacts): boolean { return /cancel|revers/.test(`${low(r.status)} ${low(r.ledger_posting_status)}`); }

export function saleSteps(r: SaleFacts): SaleStep[] {
  const data = r.form_data ?? {}, form = data.form ?? {}, posted = ["posted", "transferred"].includes(low(r.ledger_posting_status));
  const received = Number(r.finance?.received) || 0, bill = Number(r.finance?.billFinal) || 0;
  // money is final only by posted receipts: nothing left of a bill that is in the ledger
  const paid = posted && (r.finance && r.finance.remaining != null ? bill > 0 && r.finance.remaining <= 0.009 : low(r.paymentStatus) === "completed");
  const advance = low([data.transferTrace?.paymentKind, form.paymentType, form.paymentCondition, data.paymentType].filter(Boolean).join(" ")).includes("advance");
  const l = r.loading, loaded = (l?.records ?? 0) > 0;
  return [
    { key: "booked", done: true, at: r.createdAt, by: r.createdByName && r.createdByName !== "-" ? r.createdByName : null },
    { key: "posted", done: posted },
    ...(advance ? [{ key: "receipt" as const, done: paid || (posted && received > 0) }] : []),
    { key: "loaded", done: loaded, at: l?.firstAt },
    { key: "delivered", done: loaded && l!.received >= l!.records, at: loaded && l!.received >= l!.records ? l?.lastAt : null },
    { key: "paid", done: paid }
  ];
}
export type SaleStage = "posted" | "receipt" | "loaded" | "delivered" | "paid" | "final" | "cancelled";
/** The step the bill waits at; "final" once all its money is received. */
export function saleStage(r: SaleFacts): SaleStage {
  if (saleCancelled(r)) return "cancelled";
  const steps = saleSteps(r);
  if (steps.find((s) => s.key === "paid")!.done) return "final";
  return (steps.find((s) => !s.done)?.key ?? "paid") as SaleStage;
}
