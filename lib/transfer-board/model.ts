/**
 * Transfer Payment board — one design for the four transferred-bill pages
 * (Purchase Booking transport payment, Local Purchase, Sales Booking, Local Sales).
 * Pure helpers only: row shape, goods position, panels and filters. Read-only — nothing here posts or changes data.
 */

export type BoardKind = "purchase_booking" | "local_purchase" | "sales_booking" | "local_sales";
/** The transfer page of a bill (DR and CR, checks, goods, Transfer now), the one its own list opens. */
export const transferPageOf = (r: { id: string; kind: BoardKind }): string => {
  const id = encodeURIComponent(r.id);
  return r.kind === "purchase_booking" ? `/dashboard/purchase/purchase-transfer-verification?id=${id}` : r.kind === "local_purchase" ? `/dashboard/purchase/local-purchase?transferBill=${id}`
    : r.kind === "sales_booking" ? `/dashboard/sales/new-sales-booking-order?transferBill=${id}` : `/dashboard/sales/local-sales?transferBill=${id}`;
};
export type BoardViewer = "super" | "country" | "branch";
export type GoodsStage = "pending" | "loading" | "at_sea" | "on_road" | "in_transit" | "in_store" | "out";
export type BoardFilter = "all" | "outstanding" | "paid";

export type BoardPayment = { date: string; kind: string; amount: number; currency: string; ref: string };

export type BoardRow = {
  id: string;
  /** already in the ledger and the Roznamcha */
  posted?: boolean;
  kind: BoardKind;
  bookingNo: string;
  billNo: string;
  superSerial: string;
  countrySerial: string;
  branchSerial: string;
  date: string;
  countryId: string;
  countryName: string;
  branchId: string;
  branchName: string;
  userId: string;
  userName: string;
  purchaseAccount: { name: string; code: string };
  salesAccount: { name: string; code: string };
  goodsName: string;
  /** Owner demo 26-Dec (display only): brand · size, short branch code, user code, the final-currency total and rate. */
  brand?: string;
  size?: string;
  branchCode?: string;
  mainBranchName?: string;
  userCode?: string;
  final?: { currency: string; total: number; rate: number } | null;
  /** How many goods lines the bill has; the row shows the first one. */
  goodsLines?: number;
  /** Sales: lot of the first line, the original sales amount, rate, payment type and the route (display only). */
  lot?: string;
  original?: { currency: string; total: number; rate: number; op: string } | null;
  payType?: string;
  route?: { fromCountry: string; fromPort: string; fromDate: string; toCountry: string; toPort: string; toDate: string } | null;
  unit: string;
  qty: number;
  grossKg: number;
  netKg: number;
  transport: {
    mode: string;
    company: string;
    container: string;
    driver: string;
    mobile: string;
    currency: string;
    payable: number;
    paid: number;
    remaining: number;
    due: string;
    payments: BoardPayment[];
  } | null;
  bill: { currency: string; total: number; advance: number; paid: number; remaining: number };
  goods: { stage: GoodsStage; eta: string; billQty: number; entered: number; goneOut: number; balance: number; pending: number };
  payments: BoardPayment[];
  editHref: string;
};

export const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
export const str = (v: unknown) => (v == null ? "" : typeof v === "string" ? v.trim() : String(v));
export const round2 = (v: number) => Math.round(v * 100) / 100;

/** Payment state of a bill row: a bill is "paid" only when nothing remains on it (and on its transport, when there is one). */
export function isFullyPaid(row: Pick<BoardRow, "bill" | "transport">) {
  const billDone = row.bill.total > 0 ? row.bill.remaining <= 0.005 : true;
  const transportDone = !row.transport || row.transport.payable <= 0 || row.transport.remaining <= 0.005;
  return billDone && transportDone;
}

/**
 * Goods position from real quantities:
 *  entered = quantity received into store / lots, goneOut = quantity issued or loaded out,
 *  balance = still in store, pending = bill quantity not yet entered.
 */
export function goodsPosition(input: {
  billQty: number; entered: number; goneOut: number; inStore?: number | null; loaded?: number; mode?: string; eta?: string; delivered?: boolean;
}) {
  const billQty = Math.max(0, num(input.billQty));
  const entered = Math.max(0, num(input.entered));
  const goneOut = Math.max(0, Math.min(entered || Infinity, num(input.goneOut)));
  const balance = input.inStore != null ? Math.max(0, num(input.inStore)) : Math.max(0, entered - goneOut);
  const pending = Math.max(0, billQty - entered);
  const loaded = Math.max(0, num(input.loaded));
  const mode = str(input.mode).toLowerCase();
  let stage: GoodsStage = "pending";
  if (input.delivered || (entered > 0 && balance <= 0.0001 && goneOut > 0)) stage = "out";
  else if (entered > 0) stage = "in_store";
  else if (loaded > 0) stage = mode.includes("sea") ? "at_sea" : mode.includes("road") || mode.includes("truck") ? "on_road" : "in_transit";
  else if (billQty > 0) stage = "loading";
  return { stage, eta: str(input.eta).slice(0, 10), billQty: round2(billQty), entered: round2(entered), goneOut: round2(goneOut), balance: round2(balance), pending: round2(pending) };
}

/**
 * Local Purchase paid amount — the same rule as GET /api/erp/purchases/local-purchase:
 * paid is actual posted payments; a transfer or credit allocation is never counted as paid.
 */
export function localPurchasePaid(row: {
  finalCost: number; postedPaid: number; postedCount: number; paymentMode: string; status: string; advanceAmount: number; roznamchaEntryId?: string | null;
}) {
  const finalCost = Math.max(0, num(row.finalCost));
  const mode = str(row.paymentMode).toLowerCase();
  const status = str(row.status).toLowerCase();
  const posted = status === "posted" || status === "transferred" || status === "paid";
  if (num(row.postedCount) > 0) return Math.min(finalCost, Math.max(0, num(row.postedPaid)));
  if (mode.includes("credit")) return 0;
  if (["advance", "invoice", "final", "remaining"].some((k) => mode.includes(k))) {
    const adv = Math.max(0, num(row.advanceAmount));
    return posted && adv > 0 ? Math.min(finalCost, adv) : 0;
  }
  if (["cash", "bank", "hawala"].some((k) => mode.includes(k))) return posted && row.roznamchaEntryId ? finalCost : 0;
  return 0;
}

export function filterRows(rows: BoardRow[], filter: BoardFilter, search: string) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    const done = isFullyPaid(r);
    if (filter === "paid" && !done) return false;
    if (filter === "outstanding" && done) return false;
    if (!q) return true;
    return [r.bookingNo, r.billNo, r.superSerial, r.countrySerial, r.branchSerial, r.userName, r.branchName, r.countryName,
      r.purchaseAccount.name, r.purchaseAccount.code, r.salesAccount.name, r.salesAccount.code, r.goodsName,
      r.transport?.company, r.transport?.container, r.transport?.driver, r.transport?.mobile]
      .some((v) => str(v).toLowerCase().includes(q));
  });
}

/** Sums per currency, e.g. [{currency:"AED", amount: 100}, {currency:"USD", amount: 20}] — never adds different currencies. */
export function sumByCurrency<T>(rows: T[], pick: (r: T) => { currency: string; amount: number } | null) {
  const map = new Map<string, number>();
  for (const r of rows) {
    const v = pick(r);
    if (!v || !v.amount) continue;
    const cur = str(v.currency).toUpperCase() || "—";
    map.set(cur, (map.get(cur) ?? 0) + v.amount);
  }
  return [...map.entries()].map(([currency, amount]) => ({ currency, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
}

export type GroupLine = { key: string; label: string; bills: number; totals: { currency: string; amount: number }[]; share: number };

/** Panel 2: Super Admin → country-wise, Country Admin → branch-wise, Branch Admin → user-wise. */
export function groupRows(rows: BoardRow[], viewer: BoardViewer): GroupLine[] {
  const keyOf = (r: BoardRow) => viewer === "super" ? [r.countryId || r.countryName, r.countryName]
    : viewer === "country" ? [r.branchId || r.branchName, r.branchName] : [r.userId || r.userName, r.userName];
  const groups = new Map<string, { label: string; rows: BoardRow[] }>();
  for (const r of rows) {
    const [k, label] = keyOf(r);
    const key = str(k) || "—";
    const g = groups.get(key) ?? { label: str(label) || "—", rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  const max = Math.max(1, ...[...groups.values()].map((g) => g.rows.length));
  return [...groups.entries()]
    .map(([key, g]) => ({ key, label: g.label, bills: g.rows.length, totals: sumByCurrency(g.rows, (r) => ({ currency: r.bill.currency, amount: r.bill.total })), share: g.rows.length / max }))
    .sort((a, b) => b.bills - a.bills || a.label.localeCompare(b.label));
}

export function boardTotals(rows: BoardRow[]) {
  const inTransit: GoodsStage[] = ["at_sea", "on_road", "in_transit"];
  return {
    bills: rows.length,
    billAmount: sumByCurrency(rows, (r) => ({ currency: r.bill.currency, amount: r.bill.total })),
    billRemaining: sumByCurrency(rows, (r) => ({ currency: r.bill.currency, amount: r.bill.remaining })),
    goodsBalance: sumByCurrency(rows, (r) => ({ currency: r.unit, amount: r.goods.balance })),
    goodsInTransit: sumByCurrency(rows.filter((r) => inTransit.includes(r.goods.stage)), (r) => ({ currency: r.unit, amount: r.goods.billQty - r.goods.entered })),
    transportPayable: sumByCurrency(rows, (r) => r.transport ? { currency: r.transport.currency, amount: r.transport.payable } : null),
    transportDue: sumByCurrency(rows, (r) => r.transport ? { currency: r.transport.currency, amount: r.transport.remaining } : null),
    open: rows.filter((r) => !isFullyPaid(r)).length,
  };
}

/** The purchase / bill currencies of the rows, with how many bills each has: the choices of the filter window. */
export function billCurrencies(rows: BoardRow[]) {
  const m = new Map<string, number>();
  for (const r of rows) { const c = str(r.bill.currency).toUpperCase(); if (c) m.set(c, (m.get(c) ?? 0) + 1); }
  return [...m.entries()].map(([currency, bills]) => ({ currency, bills })).sort((a, b) => b.bills - a.bills || a.currency.localeCompare(b.currency));
}
/** Only the bills bought in one currency; "" keeps all. */
export const inCurrency = (r: BoardRow, currency: string) => !currency || str(r.bill.currency).toUpperCase() === currency;

/** pending = nothing paid on the bill yet, partial = some, completed = nothing remains. */
export const billPayState = (r: BoardRow): "pending" | "partial" | "completed" => (r.bill.total > 0 && r.bill.remaining <= 0.005 ? "completed" : r.bill.paid > 0.005 ? "partial" : "pending");

/**
 * One bill as the register cards read it, by the same rule as the Purchase Booking register: the final currency and amount,
 * and what is paid at the bill's own rate. `own` gives the figures in the currency the bill was bought in.
 */
export function boardRegLine(r: BoardRow, own = false) {
  const final = !own && r.final && r.final.currency && r.final.total > 0 ? r.final : null;
  const share = r.bill.total > 0 ? Math.min(1, r.bill.paid / r.bill.total) : 0;
  return {
    country: r.countryName || "—", branch: r.branchName || "—", group: r.userName || "—",
    currency: str(final ? final.currency : r.bill.currency).toUpperCase() || null,
    amount: final ? final.total : r.bill.total,
    paid: final ? round2(final.total * share) : r.bill.paid,
    isPaid: billPayState(r) === "completed",
  };
}
