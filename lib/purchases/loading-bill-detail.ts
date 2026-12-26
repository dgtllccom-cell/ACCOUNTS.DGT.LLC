/**
 * Purchase Loading Booking — one bill (detail view): the money tiles and the per-loading amounts.
 * Display only. Every figure comes from the single purchase calculation source (resolvePurchaseAmounts /
 * resolveLoadingProportions); nothing here posts, saves or changes a formula.
 */
import { bookingCurrencies } from "@/lib/purchases/booking-currency";
import { billFxOperator } from "@/lib/purchases/fx-operator";
import { resolveLoadingProportions, resolvePurchaseAmounts, type PurchaseAmounts } from "@/lib/services/purchase-calculation-service";

type Rec = Record<string, any>;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const text = (...vals: unknown[]) => {
  for (const v of vals) {
    const s = String(v ?? "").trim();
    if (s) return s;
  }
  return "";
};

/** Bill figures for the six tiles. `null` = not available on this bill (the screen shows "—"). */
export type BillDetailMoney = {
  amounts: PurchaseAmounts;
  purchaseCurrency: string;
  finalCurrency: string;
  rate: number;
  /** how the bill converts: "× 3.675" or "÷ 280" (the rate as typed on the bill) */
  rateLabel: string;
  totalQty: number;
  total: number | null;
  final: number | null;
  advancePercent: number | null;
  advance: number | null;
  advanceFinal: number | null;
  paid: number | null;
  paidFinal: number | null;
  advanceRemaining: number | null;
  advanceRemainingFinal: number | null;
  billRemaining: number | null;
  billRemainingFinal: number | null;
};

/**
 * The bill's money as the payment model computes it (resolvePurchaseAmounts): total purchase in the purchase currency,
 * final = × exchange rate, required advance = total × advance %, advance paid = purchase_orders.advance_paid,
 * bill remaining = total − advance paid (− remaining paid − credit, when the row carries them).
 */
export function billDetailMoney(poRow: Rec | null | undefined, opts: { finalCurrencyFallback?: string; purchaseCurrencyFallback?: string; totalQty?: number } = {}): BillDetailMoney {
  const order = poRow || {};
  const amounts = resolvePurchaseAmounts(order as any);
  const cur = bookingCurrencies(order, (order.form_data?.form || {}) as Rec);
  const purchaseCurrency = text(cur.purchase, opts.purchaseCurrencyFallback, amounts.purchaseCurrency, "USD");
  const finalCurrency = text(cur.final, opts.finalCurrencyFallback, amounts.localCurrency);
  const rate = amounts.exchangeRate || 1;
  const op = billFxOperator(order.form_data);
  const typed = num(order.exchange_rate || order.form_data?.form?.exchangeRate) || rate;
  const rateLabel = `${op === "/" && rate !== 1 ? "÷" : "×"} ${(op === "/" && rate !== 1 ? typed : rate).toLocaleString("en-US", { maximumFractionDigits: 6 })}`;
  const has = amounts.totalPurchaseFC > 0;
  const pct = has && amounts.advancePercent > 0 ? amounts.advancePercent : null;
  const paidKnown = has && order.advance_paid != null && order.advance_paid !== "";
  return {
    amounts,
    purchaseCurrency,
    finalCurrency,
    rate,
    rateLabel,
    totalQty: num(opts.totalQty) || amounts.totalQuantity,
    total: has ? amounts.totalPurchaseFC : null,
    final: has ? amounts.totalPurchaseLC : null,
    advancePercent: pct,
    advance: pct != null ? amounts.advanceAmountFC : null,
    advanceFinal: pct != null ? amounts.advanceAmountLC : null,
    paid: paidKnown ? amounts.paidAdvanceFC : null,
    paidFinal: paidKnown ? amounts.paidAdvanceLC : null,
    advanceRemaining: pct != null && paidKnown ? amounts.remainingAdvanceFC : null,
    advanceRemainingFinal: pct != null && paidKnown ? amounts.remainingAdvanceLC : null,
    billRemaining: has ? amounts.remainingPurchaseFC : null,
    billRemainingFinal: has ? amounts.remainingPurchaseLC : null,
  };
}

/** Amounts of one loading (or one container): its quantity share of the bill. */
export type LoadingShareAmounts = {
  purchase: number | null;
  final: number | null;
  advance: number | null;
  advanceFinal: number | null;
  paid: number | null;
  paidFinal: number | null;
  remaining: number | null;
  remainingFinal: number | null;
};

/**
 * This loading's share (resolveLoadingProportions — the payment model's quantity basis):
 *   share = loaded qty / bill qty · purchase = bill total × share · final = purchase × rate
 *   advance = required advance × share · advance paid = bill advance paid × share (= purchase × paid / total)
 *   remaining = purchase − advance paid.
 */
export function loadingShareAmounts(money: BillDetailMoney, qty: number): LoadingShareAmounts {
  if (money.total == null || money.totalQty <= 0) {
    return { purchase: null, final: null, advance: null, advanceFinal: null, paid: null, paidFinal: null, remaining: null, remainingFinal: null };
  }
  const p = resolveLoadingProportions(money.amounts, num(qty), money.totalQty);
  const share = money.totalQty > 0 ? num(qty) / money.totalQty : 0;
  const paid = money.paid != null ? money.paid * share : null;
  const paidFinal = paid != null ? paid * money.rate : null;
  return {
    purchase: p.loadedPurchaseFC,
    final: p.loadedPurchaseLC,
    advance: money.advancePercent != null ? p.loadedAdvanceFC : null,
    advanceFinal: money.advancePercent != null ? p.loadedAdvanceLC : null,
    paid,
    paidFinal,
    remaining: Math.max(0, p.loadedPurchaseFC - (paid ?? 0)),
    remainingFinal: Math.max(0, p.loadedPurchaseLC - (paidFinal ?? 0)),
  };
}

/**
 * One loading ENTRY = the container rows saved together (one New Loading save writes one row per container).
 * Rows are grouped by a stored loading no. when there is one, else by B/L no. + loading date; a row without either stays alone.
 * Order = first appearance. `keyOf` lets another screen (Sales Loading) give its own entry key with the same grouping.
 */
export function groupLoadingEntries<T extends Rec>(rows: T[], keyOf?: (row: T) => string): Array<{ key: string; rows: T[] }> {
  const map = new Map<string, T[]>();
  for (const r of rows || []) {
    const p: Rec = r?.report_payload || {};
    const no = text(p.loadingNo, r.loading_no);
    const bl = text(r.bl_number, p.blNumber);
    const date = text(p.loadingDate, String(r.loaded_at || "").slice(0, 10));
    const key = keyOf ? keyOf(r) : no ? `no:${no}` : bl ? `bl:${bl}|${date}` : `id:${String(r.id)}`;
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return Array.from(map.entries()).map(([key, list]) => ({ key, rows: list }));
}
