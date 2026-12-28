/**
 * The figures of the full-bill screen (purchase booking, sales booking, local purchase, local sale). Pure and read only.
 * Money follows the bill's own rule (multiply or divide by its rate); the entry that MOVED the bill to the ledger is not a payment.
 */
import { bookingGoods, goodsPlace, type BookingLoading, type GoodsPlace } from "@/lib/purchases/booking-position";

const n = (v: unknown) => { const x = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(x) ? x : 0; };
const cents = (v: number) => Math.round(v * 100) / 100;
const iso = (v: unknown) => String(v ?? "").trim().toUpperCase().split(/\s/)[0] || "";

/** Payments only: the booking / transfer posting and cancelled entries are left out. */
export function actualPayments<T extends Record<string, any>>(rows: T[] | null | undefined): T[] {
  return (rows ?? []).filter((p) => String(p.kind ?? "").toLowerCase() !== "booking"
    && !/booking_transfer/i.test(String(p.source_transaction_type ?? ""))
    && !/initial booking transfer/i.test(String(p.narration ?? ""))
    && !["cancelled", "canceled", "reversed", "draft"].includes(String(p.status ?? "").toLowerCase()));
}

/** Oldest first; two payments of one day follow the time they were written, so the balance runs the right way. */
export function inOrder<T extends Record<string, any>>(rows: readonly T[]): T[] {
  const at = (v: unknown) => { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? t : 0; }, date = (p: T) => String(p.entry_date ?? p.payment_date ?? p.created_at ?? "").slice(0, 10);
  return [...rows].sort((a, b) => date(a).localeCompare(date(b)) || at(a.created_at) - at(b.created_at));
}

/** The two accounts of one payment, whichever way its list names them. */
export function paymentAccounts(p: Record<string, any>): Record<"debit" | "credit", { name: string; code: string } | null> {
  const side = (k: "debit" | "credit") => { const name = String(p[`${k}_ledger_name`] ?? p[`${k}_account`]?.name ?? "").trim(), code = String(p[`${k}_ledger_code`] ?? p[`${k}_account`]?.code ?? "").trim(); return name || code ? { name: name || code, code: name ? code : "" } : null; };
  return { debit: side("debit"), credit: side("credit") };
}

export type SettledPayment<T> = { raw: T; fc: number; final: number; balance: number };
export type Settlement<T> = { rows: SettledPayment<T>[]; paidFC: number; paidFinal: number; leftFC: number; leftFinal: number };

/** `final` is the bill's total in the final currency; its ratio to `total` converts a payment that carries no saved counter-amount. */
export function settleBill<T extends Record<string, any>>(payments: T[], bill: { currency: string; finalCurrency: string; total: number; final: number }): Settlement<T> {
  const rate = bill.total > 0 && bill.final > 0 ? bill.final / bill.total : 1;
  let leftFC = bill.total, leftFinal = bill.final;
  const rows = payments.map((raw) => {
    const amount = Math.abs(n(raw.amount ?? raw.payment_amount ?? raw.base_currency_amount));
    const currency = iso(raw.currency_code ?? raw.currency) || bill.currency;
    const inFinal = currency === bill.finalCurrency && currency !== bill.currency;
    const fc = n(raw.applied_purchase_amount) > 0 ? n(raw.applied_purchase_amount) : inFinal ? amount / rate : amount;
    const final = inFinal ? amount : n(raw.base_currency_amount) > 0 && bill.currency !== bill.finalCurrency ? n(raw.base_currency_amount) : fc * rate;
    leftFC = cents(leftFC - fc); leftFinal = cents(leftFinal - final);
    if (Math.abs(leftFinal) < 0.01 && Math.abs(leftFC) <= Math.max(0.01, bill.total * 0.00001)) leftFC = 0; // settled in the final currency: only the rounding of the rate is left
    return { raw, fc: cents(fc), final: cents(final), balance: leftFC };
  });
  return { rows, paidFC: cents(rows.reduce((s, r) => s + r.fc, 0)), paidFinal: cents(rows.reduce((s, r) => s + r.final, 0)), leftFC: Math.max(0, cents(leftFC)), leftFinal: Math.max(0, cents(leftFinal)) };
}

export type FullBillLoading = BookingLoading & { goods?: string | null; gross?: number | null; net?: number | null; reference?: string | null };

export function loadingsOfSales(records: any[] | null | undefined): FullBillLoading[] {
  return (records ?? []).map((r) => {
    const lines: any[] = Array.isArray(r.goods) ? r.goods : [], d = r.details ?? {};
    const sum = (k: string) => lines.reduce((s, g) => s + n(g[k]), 0);
    return { no: `LE-${String(r.entry_no ?? "").padStart(6, "0")}`, container: r.container_number || null, on: r.loading_date || null, quantity: sum("quantity"), gross: sum("gross") || null, net: sum("net") || null,
      goods: [...new Set(lines.map((g) => g.goods || g.goodsName).filter(Boolean))].join(", ") || null, reference: d.bl || d.vehicle || d.truckName || null, received: !!r.received_date, receivedOn: r.received_date || null };
  });
}

export function loadingsOfLocalPurchase(entries: any[] | null | undefined, goods?: string | null): FullBillLoading[] {
  return (entries ?? []).map((e, i) => {
    const on = String(e.receivedDate || e.receivingDate || "") || null;
    return { no: `L${i + 1}`, container: e.truckNo || e.containerNo || null, on: e.loadingDate || null, quantity: n(e.loadedQuantity), gross: n(e.grossWeight) || null, net: n(e.netWeight) || null, goods: e.goodsName || goods || null, reference: e.driverName || null, received: !!on, receivedOn: on };
  });
}

/** Where the goods of a register row are; null when the register did not bring its loadings. */
export function registerPlace(row: Record<string, any>): { place: GoodsPlace; loadings: number; loaded: number; ordered: number } | null {
  const l = row?.loadingSummary;
  if (!l) return null;
  const ordered = bookingGoods(row).reduce((s, g) => s + g.quantity, 0);
  const due = row.remaining_due ?? row.remainingDue;
  const paid = n(row.advance_paid) + n(row.remaining_paid) + n(row.credit_amount);
  return { ordered, loadings: n(l.count), loaded: n(l.quantity), place: goodsPlace({ ordered, loaded: n(l.quantity), loadings: n(l.count), received: n(l.received), settled: due != null && n(due) <= 0.01 && paid > 0 }) };
}
