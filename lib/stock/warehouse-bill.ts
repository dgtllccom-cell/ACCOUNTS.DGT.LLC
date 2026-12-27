/**
 * Warehouse Bill — pure model (owner design 27-Dec-2026, demo block "WHB").
 *
 * Rent is charged per lot ONLY for the days the goods were really inside the warehouse within the bill period.
 * When the quantity of a lot changes (goods in, partial sale / dispatch) a new stretch starts on that day.
 *   rent = units × rate × days ÷ periodDays
 *   units      = quantity (Carton / Bag, per piece) or quantity × CBM per unit (CBM)
 *   periodDays = days in the month of the bill's From date (Monthly) or 10 (Every 10 days)
 * A movement takes effect on its own date: goods that come in on the 12th are charged from the 12th; goods that go out on
 * the 18th are no longer charged from the 18th.
 *
 * No database access here — the API route loads the real lot movements (same source as the Warehouse Account Register,
 * lib/stock/warehouse-register-lots.ts) and passes them in.
 */
import { round2, round4 } from "@/lib/stock/warehouse-charges";

export type WarehouseBillPeriodType = "monthly" | "ten_days";
export type WarehouseBillBasis = "piece" | "cbm";
export type WarehouseBillKind = "cold" | "dry";

export interface WarehouseBillLot {
  lotId: string;
  lotRef: string;
  goodsName: string;
  /** size · brand · origin (data, shown under the goods name) */
  detail: string;
  unit: string;
  /** purchase bill the lot came in by (data) */
  purchaseBillNo: string;
  /** CBM of one unit; null when the data has no CBM (the user types it on the bill) */
  cbmPerUnit: number | null;
}

export interface WarehouseBillMovement {
  lotId: string;
  /** business date YYYY-MM-DD */
  date: string;
  /** + goods in, − goods out */
  qty: number;
  direction: "in" | "out";
  entryNo: string;
}

export interface WarehouseBillOptions {
  periodType: WarehouseBillPeriodType;
  dateFrom: string;
  dateTo: string;
  basis: WarehouseBillBasis;
  rate: number;
  includeHandling: boolean;
  handlingInRate: number;
  handlingOutRate: number;
  /** CBM per unit typed by the user, by lot id (overrides missing data only when the data has none) */
  cbmOverrides?: Record<string, number>;
}

export interface WarehouseBillRentLine {
  lotId: string;
  lotRef: string;
  goodsName: string;
  detail: string;
  unit: string;
  purchaseBillNo: string;
  firstInDate: string | null;
  from: string;
  /** last day charged, or null when the goods are still inside at the end of the period */
  to: string | null;
  days: number;
  qty: number;
  cbm: number | null;
  units: number;
  rate: number;
  amount: number;
}

export interface WarehouseBillHandlingLine {
  date: string;
  entryNo: string;
  direction: "in" | "out";
  lotId: string;
  lotRef: string;
  goodsName: string;
  unit: string;
  qty: number;
  units: number;
  rate: number;
  amount: number;
}

export interface WarehouseBillStockLine {
  lotId: string;
  lotRef: string;
  goodsName: string;
  detail: string;
  unit: string;
  opening: number;
  qtyIn: number;
  qtyOut: number;
  closing: number;
  closingCbm: number | null;
}

export interface WarehouseBillResult {
  periodDays: number;
  rentLines: WarehouseBillRentLine[];
  handlingLines: WarehouseBillHandlingLine[];
  stockLines: WarehouseBillStockLine[];
  rentAmount: number;
  handlingAmount: number;
  totalAmount: number;
  /** lots that need a CBM per unit before a CBM bill can be charged */
  lotsMissingCbm: string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** inclusive day count from a to b */
export function daysBetweenInclusive(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
}

export function daysInMonthOf(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Default period for a bill: the whole month of `anchor` (Monthly) or 10 days starting at `anchor` (Every 10 days). */
export function defaultWarehouseBillPeriod(periodType: WarehouseBillPeriodType, anchor: string): { dateFrom: string; dateTo: string } {
  if (periodType === "ten_days") return { dateFrom: anchor, dateTo: addDays(anchor, 9) };
  const first = `${anchor.slice(0, 7)}-01`;
  return { dateFrom: first, dateTo: `${anchor.slice(0, 7)}-${String(daysInMonthOf(anchor)).padStart(2, "0")}` };
}

export function warehouseBillPeriodDays(periodType: WarehouseBillPeriodType, dateFrom: string): number {
  return periodType === "ten_days" ? 10 : daysInMonthOf(dateFrom);
}

function cbmFor(lot: WarehouseBillLot, overrides?: Record<string, number>): number | null {
  if (lot.cbmPerUnit != null && Number.isFinite(lot.cbmPerUnit) && lot.cbmPerUnit > 0) return lot.cbmPerUnit;
  const typed = overrides?.[lot.lotId];
  return typed != null && Number.isFinite(typed) && typed > 0 ? typed : null;
}

export function calculateWarehouseBill(lots: WarehouseBillLot[], movements: WarehouseBillMovement[], opts: WarehouseBillOptions): WarehouseBillResult {
  if (!isIsoDate(opts.dateFrom) || !isIsoDate(opts.dateTo) || opts.dateTo < opts.dateFrom) {
    throw new Error("INVALID_PERIOD");
  }
  const periodDays = warehouseBillPeriodDays(opts.periodType, opts.dateFrom);
  const rate = Math.max(0, Number(opts.rate) || 0);
  const isCbm = opts.basis === "cbm";
  const rentLines: WarehouseBillRentLine[] = [];
  const handlingLines: WarehouseBillHandlingLine[] = [];
  const stockLines: WarehouseBillStockLine[] = [];
  const lotsMissingCbm: string[] = [];

  const byLot = new Map<string, WarehouseBillMovement[]>();
  for (const m of movements) {
    if (!isIsoDate(m.date)) continue;
    const list = byLot.get(m.lotId) ?? [];
    list.push(m);
    byLot.set(m.lotId, list);
  }

  for (const lot of lots) {
    const mv = (byLot.get(lot.lotId) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const signed = (m: WarehouseBillMovement) => (m.direction === "in" ? Math.abs(m.qty) : -Math.abs(m.qty));
    const opening = Math.max(0, mv.filter((m) => m.date < opts.dateFrom).reduce((s, m) => s + signed(m), 0));
    const inside = mv.filter((m) => m.date >= opts.dateFrom && m.date <= opts.dateTo);
    const qtyIn = inside.filter((m) => m.direction === "in").reduce((s, m) => s + Math.abs(m.qty), 0);
    const qtyOut = inside.filter((m) => m.direction === "out").reduce((s, m) => s + Math.abs(m.qty), 0);
    const closing = Math.max(0, opening + qtyIn - qtyOut);
    const cbm = cbmFor(lot, opts.cbmOverrides);
    const firstIn = mv.find((m) => m.direction === "in")?.date ?? null;

    if (opening === 0 && inside.length === 0) continue; // nothing in this warehouse during the period

    if (isCbm && cbm == null) lotsMissingCbm.push(lot.lotId);
    stockLines.push({
      lotId: lot.lotId, lotRef: lot.lotRef, goodsName: lot.goodsName, detail: lot.detail, unit: lot.unit,
      opening: round4(opening), qtyIn: round4(qtyIn), qtyOut: round4(qtyOut), closing: round4(closing),
      closingCbm: cbm == null ? null : round4(closing * cbm),
    });

    // Stretches: quantity per day, changes take effect on their own date.
    const changeByDate = new Map<string, number>();
    for (const m of inside) changeByDate.set(m.date, (changeByDate.get(m.date) ?? 0) + signed(m));
    const changeDates = [...changeByDate.keys()].sort();
    let qty = opening;
    let cursor = opts.dateFrom;
    const flush = (endInclusive: string, stillInAtEnd: boolean) => {
      if (qty <= 0 || endInclusive < cursor) return;
      const days = daysBetweenInclusive(cursor, endInclusive);
      const units = isCbm ? (cbm == null ? 0 : qty * cbm) : qty;
      rentLines.push({
        lotId: lot.lotId, lotRef: lot.lotRef, goodsName: lot.goodsName, detail: lot.detail, unit: lot.unit,
        purchaseBillNo: lot.purchaseBillNo, firstInDate: firstIn, from: cursor, to: stillInAtEnd ? null : endInclusive,
        days, qty: round4(qty), cbm: isCbm ? (cbm == null ? null : round4(qty * cbm)) : null, units: round4(units), rate,
        amount: round2((units * rate * days) / periodDays),
      });
    };
    for (const d of changeDates) {
      if (d > cursor) flush(addDays(d, -1), false);
      if (d > cursor) cursor = d;
      qty = Math.max(0, qty + (changeByDate.get(d) ?? 0));
    }
    flush(opts.dateTo, true);

    if (opts.includeHandling) {
      for (const m of inside) {
        const q = Math.abs(m.qty);
        const units = isCbm ? (cbm == null ? 0 : q * cbm) : q;
        const r = Math.max(0, Number(m.direction === "in" ? opts.handlingInRate : opts.handlingOutRate) || 0);
        handlingLines.push({
          date: m.date, entryNo: m.entryNo, direction: m.direction, lotId: lot.lotId, lotRef: lot.lotRef,
          goodsName: lot.goodsName, unit: lot.unit, qty: round4(q), units: round4(units), rate: r, amount: round2(units * r),
        });
      }
    }
  }

  handlingLines.sort((a, b) => a.date.localeCompare(b.date) || a.entryNo.localeCompare(b.entryNo));
  const rentAmount = round2(rentLines.reduce((s, l) => s + l.amount, 0));
  const handlingAmount = round2(handlingLines.reduce((s, l) => s + l.amount, 0));
  return { periodDays, rentLines, handlingLines, stockLines, rentAmount, handlingAmount, totalAmount: round2(rentAmount + handlingAmount), lotsMissingCbm };
}

/** Bill no. — same shape as formatWarehouseInvoiceNo (WHI-YYMM-NNNN) with the WHB prefix of the Warehouse Bill. */
export function formatWarehouseBillNo(dateFrom: string, serial: number): string {
  const [y = "2026", m = "01"] = dateFrom.split("-");
  return `WHB-${y.slice(-2)}${m.padStart(2, "0")}-${String(Math.max(1, Math.trunc(serial))).padStart(4, "0")}`;
}

/* ------------------------------------------------------------------ paid / due */

export interface WarehouseBillForPayment { id: string; billDate: string; billNo: string; totalAmount: number }
export interface WarehousePaymentForBill { date: string; amount: number }

/**
 * Paid / due per bill from the normal Daily Payments on the warehouse account (debits read by loadWarehousePayments),
 * applied to the oldest bill first.
 */
export function allocateWarehouseBillPayments(bills: WarehouseBillForPayment[], payments: WarehousePaymentForBill[]) {
  let pool = round2(payments.reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0));
  const ordered = bills.slice().sort((a, b) => a.billDate.localeCompare(b.billDate) || a.billNo.localeCompare(b.billNo));
  const out = new Map<string, { paid: number; due: number; status: "paid" | "part" | "due" }>();
  for (const b of ordered) {
    const total = round2(b.totalAmount);
    const paid = round2(Math.min(total, pool));
    pool = round2(pool - paid);
    const due = round2(total - paid);
    out.set(b.id, { paid, due, status: due <= 0.004 ? "paid" : paid > 0 ? "part" : "due" });
  }
  return out;
}

/* ------------------------------------------------------------------ Business Roznamcha posting */

export const WAREHOUSE_BILL_SOURCE_MODULE = "warehouse_bill";
/** Registered invoice type: shown as "Warehouse Invoice" in the Roznamcha reports (roz.entry_type_wh_invoice). */
export const WAREHOUSE_BILL_SOURCE_TYPE = "warehouse_invoice";
export const WAREHOUSE_BILL_INVOICE_NAME = "Warehouse Invoice";

export interface WarehouseBillPostingInput {
  billId: string;
  billNo: string;
  billDate: string;
  dateFrom: string;
  dateTo: string;
  totalAmount: number;
  currency: string;
  warehouseName: string;
  debitLedger: { id: string; scope: string | null };
  creditLedger: { id: string; scope: string | null };
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
}

const BRANCH_SCOPES = new Set(["branch", "country_branch", "main_branch", "city_branch"]);

/** The roznamcha type the two ledgers can both post under (posting.ts isLedgerScopeCompatible). */
export function roznamchaTypeForLedgers(scopes: Array<string | null>): "super_admin" | "country" | "branch" {
  if (scopes.some((s) => s === "super_admin")) return "super_admin";
  if (scopes.every((s) => s && BRANCH_SCOPES.has(s))) return "branch";
  return "country";
}

const dmy = (iso: string) => (isIsoDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);

/**
 * ONE Business Roznamcha entry for ONE bill: DR = the account chosen on the bill, CR = the warehouse own account.
 * sourceTransactionId = bill id → the unique source index on roznamcha_entries makes a second entry impossible.
 */
export function buildWarehouseBillRoznamchaPayload(input: WarehouseBillPostingInput) {
  const amount = round2(input.totalAmount);
  if (!(amount > 0)) throw new Error("ZERO_AMOUNT");
  if (input.debitLedger.id === input.creditLedger.id) throw new Error("SAME_ACCOUNT");
  if (!input.currency) throw new Error("NO_CURRENCY");
  const period = `${dmy(input.dateFrom)} – ${dmy(input.dateTo)}`;
  const details = `Warehouse rent + handling · ${input.warehouseName} · ${period}`;
  return {
    mode: "post" as const,
    type: roznamchaTypeForLedgers([input.debitLedger.scope, input.creditLedger.scope]),
    countryId: input.countryId ?? undefined,
    countryBranchId: input.countryBranchId ?? undefined,
    cityBranchId: input.cityBranchId ?? undefined,
    entryDate: input.billDate,
    journalNo: input.billNo,
    voucherNo: input.billNo,
    referenceNo: input.billNo,
    narration: details,
    sourceModule: WAREHOUSE_BILL_SOURCE_MODULE,
    sourceTransactionType: WAREHOUSE_BILL_SOURCE_TYPE,
    sourceTransactionId: input.billId,
    sourceReferenceNo: input.billNo,
    roznamchaCategory: "business" as const,
    originalLanguage: "en" as const,
    paymentDetails: {
      roznamchaCategory: "business",
      invoiceType: WAREHOUSE_BILL_INVOICE_NAME,
      invoiceName: WAREHOUSE_BILL_INVOICE_NAME,
      invoiceNumber: input.billNo,
      purpose: details,
    },
    lines: [
      { ledgerId: input.debitLedger.id, debit: amount, credit: 0, currency: input.currency, exchangeRate: 1, description: details, paymentEntryType: "transfer" as const },
      { ledgerId: input.creditLedger.id, debit: 0, credit: amount, currency: input.currency, exchangeRate: 1, description: "Warehouse bill payable", paymentEntryType: "transfer" as const },
    ],
  };
}

/** Exactly-once decision for "Make bill": never post a bill twice. */
export function decideWarehouseBillPosting(bill: { roznamchaEntryId: string | null }, existingEntryId: string | null): { action: "already_posted" | "link_existing" | "post"; entryId: string | null } {
  if (bill.roznamchaEntryId) return { action: "already_posted", entryId: bill.roznamchaEntryId };
  if (existingEntryId) return { action: "link_existing", entryId: existingEntryId };
  return { action: "post", entryId: null };
}
