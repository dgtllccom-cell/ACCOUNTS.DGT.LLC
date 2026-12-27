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

/** Bill no. per country: WHB-<country ISO>-NNNN (e.g. WHB-PK-0001, WHB-AE-0004); each country numbers its own bills. */
export function warehouseBillNoPrefix(countryIso: string): string {
  const iso = String(countryIso || "").trim().toUpperCase().replace(/[^A-Z]/g, "") || "XX";
  return `WHB-${iso}-`;
}
export function formatWarehouseBillNo(countryIso: string, serial: number): string {
  return `${warehouseBillNoPrefix(countryIso)}${String(Math.max(1, Math.trunc(serial))).padStart(4, "0")}`;
}

/**
 * The bill currency is the warehouse country's own currency — never a default and never converted. The warehouse own ledger
 * and every account the bill posts to must be kept in that same currency.
 */
export function resolveWarehouseBillCurrency(countryCurrency: string | null | undefined, ledgerCurrencies: Array<string | null | undefined>): { currency: string } | { error: "NO_CURRENCY" | "CURRENCY_MISMATCH"; currency?: string } {
  const currency = String(countryCurrency || "").trim().toUpperCase();
  if (!currency) return { error: "NO_CURRENCY" };
  const mismatch = ledgerCurrencies.some((c) => c && String(c).trim() && String(c).trim().toUpperCase() !== currency);
  return mismatch ? { error: "CURRENCY_MISMATCH", currency } : { currency };
}

/* ------------------------------------------------------------------ paid / due */

export interface WarehouseBillForPayment { id: string; billDate: string; billNo: string; totalAmount: number; currency?: string }
export interface WarehousePaymentForBill { date: string; amount: number; reference?: string; currency?: string }

/** Voucher no. of the n-th payment made against a bill on the Warehouse Expenses Bill screen. */
export function warehouseBillPaymentVoucher(billNo: string, serial: number): string {
  return `WHP-${billNo}-${String(Math.max(1, Math.trunc(serial))).padStart(2, "0")}`;
}

/**
 * Paid / due per bill from the Daily Payments on the warehouse account (debits read by loadWarehousePayments).
 * A payment made against a bill on the Warehouse Expenses Bill screen (voucher WHP-<bill no>-NN) goes to that bill first;
 * every other payment on the warehouse account is applied to the oldest bill first.
 */
export function allocateWarehouseBillPayments(bills: WarehouseBillForPayment[], payments: WarehousePaymentForBill[]) {
  // Each currency is reconciled on its own: a PKR payment never pays an AED bill.
  const out = new Map<string, { paid: number; due: number; status: "paid" | "part" | "due" }>();
  const cur = (c?: string) => String(c || "").trim().toUpperCase();
  const currencies = [...new Set(bills.map((b) => cur(b.currency)))];
  for (const c of currencies) {
    const group = bills.filter((b) => cur(b.currency) === c);
    const pays = payments.filter((p) => !c || !cur(p.currency) || cur(p.currency) === c);
    for (const [id, v] of allocateOneCurrency(group, pays)) out.set(id, v);
  }
  return out;
}

function allocateOneCurrency(bills: WarehouseBillForPayment[], payments: WarehousePaymentForBill[]) {
  const ordered = bills.slice().sort((a, b) => a.billDate.localeCompare(b.billDate) || a.billNo.localeCompare(b.billNo));
  const paid = new Map<string, number>(ordered.map((b) => [b.id, 0]));
  let pool = 0;
  for (const p of payments) {
    const amount = Math.max(0, Number(p.amount) || 0);
    const target = p.reference ? ordered.find((b) => p.reference!.startsWith(`WHP-${b.billNo}-`)) : undefined;
    if (!target) { pool += amount; continue; }
    const room = round2(target.totalAmount - (paid.get(target.id) ?? 0));
    const used = Math.min(room, amount);
    paid.set(target.id, round2((paid.get(target.id) ?? 0) + used));
    pool += amount - used;
  }
  pool = round2(pool);
  const out = new Map<string, { paid: number; due: number; status: "paid" | "part" | "due" }>();
  for (const b of ordered) {
    const total = round2(b.totalAmount);
    const extra = round2(Math.min(total - (paid.get(b.id) ?? 0), pool));
    pool = round2(pool - extra);
    const p = round2((paid.get(b.id) ?? 0) + extra);
    const due = round2(total - p);
    out.set(b.id, { paid: p, due, status: due <= 0.004 ? "paid" : p > 0 ? "part" : "due" });
  }
  return out;
}

/** Totals of a bills list, per currency (never added across currencies). */
export function sumWarehouseBillsByCurrency(bills: Array<{ currency: string; totalAmount: number; paid: number; due: number }>) {
  const m = new Map<string, { count: number; total: number; paid: number; due: number }>();
  for (const b of bills) {
    const k = String(b.currency || "").toUpperCase();
    const cur = m.get(k) ?? { count: 0, total: 0, paid: 0, due: 0 };
    m.set(k, { count: cur.count + 1, total: round2(cur.total + b.totalAmount), paid: round2(cur.paid + b.paid), due: round2(cur.due + b.due) });
  }
  return [...m.entries()].map(([currency, v]) => ({ currency, ...v }));
}

/* ------------------------------------------------------------------ Business Roznamcha posting */

export const WAREHOUSE_BILL_SOURCE_MODULE = "warehouse_bill";
/** Registered invoice type: shown as "Warehouse Expenses Bill" in the Roznamcha reports (roz.entry_type_wh_expenses_bill). */
export const WAREHOUSE_BILL_SOURCE_TYPE = "warehouse_expenses_bill";
/** Payment of a bill (Daily Cash Roznamcha → Warehouse Expenses Bill → Pay): DR warehouse own ledger, CR cash / bank. */
export const WAREHOUSE_BILL_PAYMENT_SOURCE_TYPE = "warehouse_expenses_bill_payment";
export const WAREHOUSE_BILL_INVOICE_NAME = "Warehouse Expenses Bill";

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

export interface WarehouseBillPaymentInput {
  paymentId: string;
  billNo: string;
  voucherNo: string;
  paymentDate: string;
  amount: number;
  due: number;
  currency: string;
  warehouseName: string;
  warehouseLedger: { id: string; scope: string | null };
  paidFromLedger: { id: string; scope: string | null };
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
}

/** Pay a Warehouse Expenses Bill: DR = warehouse own ledger (clears the payable), CR = the cash / bank account paid from. */
export function buildWarehouseBillPaymentPayload(input: WarehouseBillPaymentInput) {
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new Error("ZERO_AMOUNT");
  if (amount > round2(input.due) + 0.004) throw new Error("OVER_DUE");
  if (input.warehouseLedger.id === input.paidFromLedger.id) throw new Error("SAME_ACCOUNT");
  if (!input.currency) throw new Error("NO_CURRENCY");
  const details = `Warehouse Expenses Bill payment · ${input.billNo} · ${input.warehouseName}`;
  return {
    mode: "post" as const,
    type: roznamchaTypeForLedgers([input.warehouseLedger.scope, input.paidFromLedger.scope]),
    countryId: input.countryId ?? undefined,
    countryBranchId: input.countryBranchId ?? undefined,
    cityBranchId: input.cityBranchId ?? undefined,
    entryDate: input.paymentDate,
    journalNo: input.voucherNo,
    voucherNo: input.voucherNo,
    referenceNo: input.billNo,
    narration: details,
    sourceModule: WAREHOUSE_BILL_SOURCE_MODULE,
    sourceTransactionType: WAREHOUSE_BILL_PAYMENT_SOURCE_TYPE,
    sourceTransactionId: input.paymentId,
    sourceReferenceNo: input.billNo,
    originalLanguage: "en" as const,
    paymentDetails: { invoiceType: WAREHOUSE_BILL_INVOICE_NAME, invoiceName: WAREHOUSE_BILL_INVOICE_NAME, invoiceNumber: input.billNo, purpose: details },
    lines: [
      { ledgerId: input.warehouseLedger.id, debit: amount, credit: 0, currency: input.currency, exchangeRate: 1, description: details, paymentEntryType: "transfer" as const },
      { ledgerId: input.paidFromLedger.id, debit: 0, credit: amount, currency: input.currency, exchangeRate: 1, description: details, paymentEntryType: "transfer" as const },
    ],
  };
}

/** Exactly-once decision for "Make bill": never post a bill twice. */
export function decideWarehouseBillPosting(bill: { roznamchaEntryId: string | null }, existingEntryId: string | null): { action: "already_posted" | "link_existing" | "post"; entryId: string | null } {
  if (bill.roznamchaEntryId) return { action: "already_posted", entryId: bill.roznamchaEntryId };
  if (existingEntryId) return { action: "link_existing", entryId: existingEntryId };
  return { action: "post", entryId: null };
}

/* ------------------------------------------------------------------ per-lot amounts of a saved bill */

/** Amount of a saved bill that belongs to each lot: its rent lines + handling lines of that lot (from lines_json). */
export function warehouseBillLotAmounts(lines: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  let parsed: unknown = lines;
  if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { parsed = null; } }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as { rentLines?: unknown; handlingLines?: unknown; chargeLines?: unknown };
  // a bill made line by line keeps its charge lines; older bills have rent + handling lines
  const lists = Array.isArray(obj.chargeLines) && obj.chargeLines.length ? [obj.chargeLines] : [obj.rentLines, obj.handlingLines];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const l of list as Array<{ lotRef?: unknown; amount?: unknown }>) {
      const ref = String(l?.lotRef ?? "").trim();
      if (!ref) continue;
      out[ref] = round2((out[ref] ?? 0) + (Number(l?.amount) || 0));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ why "Make bill" cannot run (shown, never silent) */

export type WarehouseBillBlocker =
  | "NO_WAREHOUSE" | "MIGRATION_PENDING" | "NO_CURRENCY" | "NO_WAREHOUSE_ACCOUNT" | "ALREADY_POSTED"
  | "NO_GOODS" | "NO_RATE" | "ZERO_AMOUNT" | "CBM_MISSING" | "NO_DEBIT_ACCOUNT" | "SAME_ACCOUNT";

/**
 * The first reason the bill cannot be made yet, or null when "Make bill" may post. The screen shows this reason in words
 * instead of a silently disabled button (owner 27-Dec-2026: "the bill is still closed").
 */
export function warehouseBillMakeBlocker(input: {
  hasData: boolean;
  tableMissing?: boolean;
  currency?: string | null;
  ownLedgerId?: string | null;
  alreadyPosted?: boolean;
  rentLineCount: number;
  stockLineCount: number;
  rate: number;
  handlingInRate?: number;
  handlingOutRate?: number;
  includeHandling?: boolean;
  totalAmount: number;
  basis: WarehouseBillBasis;
  lotsMissingCbm: number;
  debitLedgerId?: string | null;
}): WarehouseBillBlocker | null {
  if (!input.hasData) return "NO_WAREHOUSE";
  if (input.tableMissing) return "MIGRATION_PENDING";
  if (!String(input.currency || "").trim()) return "NO_CURRENCY";
  if (!input.ownLedgerId) return "NO_WAREHOUSE_ACCOUNT";
  if (input.alreadyPosted) return "ALREADY_POSTED";
  if (input.rentLineCount === 0 && input.stockLineCount === 0) return "NO_GOODS";
  if (input.basis === "cbm" && input.lotsMissingCbm > 0) return "CBM_MISSING";
  const anyRate = (Number(input.rate) || 0) > 0 || (input.includeHandling && ((Number(input.handlingInRate) || 0) > 0 || (Number(input.handlingOutRate) || 0) > 0));
  if (!anyRate) return "NO_RATE";
  if (!(round2(input.totalAmount) > 0)) return "ZERO_AMOUNT";
  if (!input.debitLedgerId) return "NO_DEBIT_ACCOUNT";
  if (input.debitLedgerId === input.ownLedgerId) return "SAME_ACCOUNT";
  return null;
}

/* ------------------------------------------------------------------ charge lines (entry screen: line 1, 2, 3 … then Save bill) */

export type WarehouseBillChargeKind = "rent" | "handling_in" | "handling_out";

export interface WarehouseBillChargeLine {
  id: string;
  kind: WarehouseBillChargeKind;
  /** lot reference, or "*" for all lots of the warehouse */
  lotRef: string;
  goodsName: string;
  unit: string;
  dateFrom: string;
  dateTo: string;
  basis: WarehouseBillBasis;
  /** pieces, or CBM when basis = cbm */
  qty: number;
  rate: number;
  /** filled by computeWarehouseBillChargeLine (never trusted from the client) */
  days?: number;
  periodDays?: number;
  amount?: number;
}

/**
 * Amount of one charge line. Rent = qty × rate × days ÷ period days (days = From…To inclusive, period days = the month of From for
 * a monthly bill, 10 for a 10-day bill). Handling (goods in / out) = qty × rate.
 */
export function computeWarehouseBillChargeLine(line: WarehouseBillChargeLine, periodType: WarehouseBillPeriodType): Required<WarehouseBillChargeLine> {
  const qty = Math.max(0, Number(line.qty) || 0);
  const rate = Math.max(0, Number(line.rate) || 0);
  const valid = isIsoDate(line.dateFrom) && isIsoDate(line.dateTo) && line.dateTo >= line.dateFrom;
  const days = valid ? daysBetweenInclusive(line.dateFrom, line.dateTo) : 0;
  const periodDays = isIsoDate(line.dateFrom) ? warehouseBillPeriodDays(periodType, line.dateFrom) : 30;
  const amount = line.kind === "rent" ? round2((qty * rate * days) / periodDays) : round2(qty * rate);
  return { ...line, qty: round4(qty), rate, days, periodDays, amount, goodsName: line.goodsName ?? "", unit: line.unit ?? "" };
}

/** Totals of the lines: rent, handling, bill total (= sum of lines). */
export function totalWarehouseBillChargeLines(lines: WarehouseBillChargeLine[], periodType: WarehouseBillPeriodType) {
  const done = lines.map((l) => computeWarehouseBillChargeLine(l, periodType));
  const rentAmount = round2(done.filter((l) => l.kind === "rent").reduce((s, l) => s + l.amount, 0));
  const handlingAmount = round2(done.filter((l) => l.kind !== "rent").reduce((s, l) => s + l.amount, 0));
  return { lines: done, rentAmount, handlingAmount, totalAmount: round2(rentAmount + handlingAmount) };
}

/** "Fill lines from stock": one rent line per lot stretch (and one handling line per goods in / out) from the automatic bill. */
export function warehouseBillLinesFromCalc(calc: WarehouseBillResult, basis: WarehouseBillBasis, newId: () => string): WarehouseBillChargeLine[] {
  const rent = calc.rentLines.map((l) => ({
    id: newId(), kind: "rent" as const, lotRef: l.lotRef, goodsName: l.goodsName, unit: basis === "cbm" ? "CBM" : l.unit,
    dateFrom: l.from, dateTo: l.to ?? l.from, basis, qty: basis === "cbm" ? (l.cbm ?? 0) : l.qty, rate: l.rate,
  }));
  // a stretch "still in" at the end of the period runs to the period end
  for (let i = 0; i < rent.length; i++) if (calc.rentLines[i].to == null) rent[i].dateTo = addDays(calc.rentLines[i].from, calc.rentLines[i].days - 1);
  const handling = calc.handlingLines.map((l) => ({
    id: newId(), kind: (l.direction === "in" ? "handling_in" : "handling_out") as WarehouseBillChargeKind, lotRef: l.lotRef, goodsName: l.goodsName,
    unit: basis === "cbm" ? "CBM" : l.unit, dateFrom: l.date, dateTo: l.date, basis, qty: basis === "cbm" ? l.units : l.qty, rate: l.rate,
  }));
  return [...rent, ...handling];
}

/** Charge lines → the snapshot shapes the A4 bill prints (rent table + handling table). */
export function chargeLinesToPrintLines(lines: Array<Required<WarehouseBillChargeLine>>): { rentLines: WarehouseBillRentLine[]; handlingLines: WarehouseBillHandlingLine[] } {
  return {
    rentLines: lines.filter((l) => l.kind === "rent").map((l) => ({
      lotId: l.lotRef, lotRef: l.lotRef, goodsName: l.goodsName, detail: "", unit: l.unit, purchaseBillNo: "", firstInDate: null,
      from: l.dateFrom, to: l.dateTo, days: l.days, qty: l.basis === "cbm" ? 0 : l.qty, cbm: l.basis === "cbm" ? l.qty : null, units: l.qty, rate: l.rate, amount: l.amount,
    })),
    handlingLines: lines.filter((l) => l.kind !== "rent").map((l) => ({
      date: l.dateFrom, entryNo: "", direction: l.kind === "handling_in" ? "in" as const : "out" as const, lotId: l.lotRef, lotRef: l.lotRef,
      goodsName: l.goodsName, unit: l.unit, qty: l.qty, units: l.qty, rate: l.rate, amount: l.amount,
    })),
  };
}

/** Why "Save bill" (line-by-line entry) cannot post yet, or null. Shown in words next to the button. */
export function warehouseBillLinesBlocker(input: {
  hasData: boolean; tableMissing?: boolean; currency?: string | null; ownLedgerId?: string | null; alreadyPosted?: boolean;
  lineCount: number; totalAmount: number; debitLedgerId?: string | null;
}): "NO_WAREHOUSE" | "MIGRATION_PENDING" | "NO_CURRENCY" | "NO_WAREHOUSE_ACCOUNT" | "ALREADY_POSTED" | "NO_LINES" | "ZERO_AMOUNT" | "NO_DEBIT_ACCOUNT" | "SAME_ACCOUNT" | null {
  if (!input.hasData) return "NO_WAREHOUSE";
  if (input.tableMissing) return "MIGRATION_PENDING";
  if (!String(input.currency || "").trim()) return "NO_CURRENCY";
  if (!input.ownLedgerId) return "NO_WAREHOUSE_ACCOUNT";
  if (input.alreadyPosted) return "ALREADY_POSTED";
  if (input.lineCount === 0) return "NO_LINES";
  if (!(round2(input.totalAmount) > 0)) return "ZERO_AMOUNT";
  if (!input.debitLedgerId) return "NO_DEBIT_ACCOUNT";
  if (input.debitLedgerId === input.ownLedgerId) return "SAME_ACCOUNT";
  return null;
}
