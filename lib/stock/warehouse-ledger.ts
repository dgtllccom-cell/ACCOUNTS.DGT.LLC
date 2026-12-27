/**
 * Warehouse window as a ledger (owner 27-Dec-2026): date-to-date statement of goods IN / OUT with opening and running balance,
 * a lot-wise view (came in · went out · balance · billed) and the FIFO link of every goods-out to the goods-in receipt(s) of the
 * same lot in the same warehouse. Pure functions only: the screen passes the movements it already loaded.
 *
 * Quantities are never added across units: every balance is kept per unit (BAG, CARTON, UNIT …).
 * Nothing here changes stock — it only reads the movements the Warehouse Account Register API returns.
 */

export type LedgerDirection = "in" | "out" | null;

export interface WarehouseLedgerMovement {
  id: string;
  /** ISO date or timestamp of the movement */
  date: string;
  direction: LedgerDirection;
  quantity: number;
  unit: string | null;
  lotRef: string;
  goodsName?: string;
  detail?: string;
  document?: string;
  containerOrTruck?: string;
}

export interface UnitQty { unit: string; qty: number }

export interface WarehouseLedgerRow<M extends WarehouseLedgerMovement = WarehouseLedgerMovement> {
  movement: M;
  unit: string;
  inQty: number;
  outQty: number;
  /** running balance of this row's unit after this row */
  balance: number;
}

export interface WarehouseLedgerResult<M extends WarehouseLedgerMovement = WarehouseLedgerMovement> {
  opening: UnitQty[];
  rows: WarehouseLedgerRow<M>[];
  totalIn: UnitQty[];
  totalOut: UnitQty[];
  closing: UnitQty[];
}

export interface WarehouseLedgerRange { dateFrom?: string | null; dateTo?: string | null }

const r4 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000;
const day = (iso: string) => String(iso || "").slice(0, 10);
const unitOf = (u: string | null | undefined) => String(u || "").trim().toUpperCase() || "UNIT";

function toList(map: Map<string, number>): UnitQty[] {
  return [...map.entries()].map(([unit, qty]) => ({ unit, qty: r4(qty) }));
}
function add(map: Map<string, number>, unit: string, qty: number) {
  map.set(unit, (map.get(unit) ?? 0) + qty);
}

/** Oldest first; movements on the same timestamp keep the order they were given in. */
export function sortLedgerAscending<M extends WarehouseLedgerMovement>(moves: readonly M[]): M[] {
  return moves.map((m, i) => ({ m, i })).sort((a, b) => String(a.m.date).localeCompare(String(b.m.date)) || a.i - b.i).map((x) => x.m);
}

/**
 * Ledger statement for a date range: opening = everything before From, rows = movements inside the range with a running
 * balance per unit, closing = opening + in − out. A movement without a direction (e.g. a confirmation that moved nothing)
 * is listed with no quantity and leaves the balance unchanged.
 */
export function buildWarehouseLedger<M extends WarehouseLedgerMovement>(moves: readonly M[], range: WarehouseLedgerRange = {}): WarehouseLedgerResult<M> {
  const ordered = sortLedgerAscending(moves);
  const balance = new Map<string, number>();
  const opening = new Map<string, number>();
  const totalIn = new Map<string, number>();
  const totalOut = new Map<string, number>();
  const rows: WarehouseLedgerRow<M>[] = [];
  for (const m of ordered) {
    const d = day(m.date);
    const unit = unitOf(m.unit);
    const q = Math.abs(Number(m.quantity) || 0);
    const signed = m.direction === "in" ? q : m.direction === "out" ? -q : 0;
    if (range.dateTo && d > range.dateTo) continue;
    if (range.dateFrom && d < range.dateFrom) {
      add(opening, unit, signed);
      add(balance, unit, signed);
      continue;
    }
    add(balance, unit, signed);
    if (m.direction === "in") add(totalIn, unit, q);
    if (m.direction === "out") add(totalOut, unit, q);
    rows.push({ movement: m, unit, inQty: m.direction === "in" ? r4(q) : 0, outQty: m.direction === "out" ? r4(q) : 0, balance: r4(balance.get(unit) ?? 0) });
  }
  return { opening: toList(opening).filter((x) => x.qty !== 0), rows, totalIn: toList(totalIn), totalOut: toList(totalOut), closing: toList(balance).filter((x) => x.qty !== 0 || totalIn.has(x.unit) || totalOut.has(x.unit)) };
}

/* ------------------------------------------------------------------ lot-wise view */

export interface LedgerBill {
  id: string;
  billNo: string;
  currency: string;
  totalAmount: number;
  lotRefs: string[];
  /** amount of this bill that belongs to each lot (rent + handling lines of that lot) */
  lotAmounts?: Record<string, number>;
}

export interface WarehouseLotLedgerLine {
  lotRef: string;
  goodsName: string;
  detail: string;
  unit: string;
  opening: number;
  qtyIn: number;
  qtyOut: number;
  closing: number;
  firstIn: string | null;
  lastOut: string | null;
  bills: Array<{ id: string; billNo: string; currency: string; amount: number }>;
  billedByCurrency: Array<{ currency: string; amount: number }>;
}

/** Per lot: opening, came in, went out and balance in the range, and how much of each warehouse bill covers that lot. */
export function buildWarehouseLotLedger(moves: readonly WarehouseLedgerMovement[], bills: readonly LedgerBill[], range: WarehouseLedgerRange = {}): WarehouseLotLedgerLine[] {
  const lots = new Map<string, WarehouseLotLedgerLine>();
  for (const m of sortLedgerAscending(moves)) {
    const d = day(m.date);
    if (range.dateTo && d > range.dateTo) continue;
    const key = `${m.lotRef || "—"}|${unitOf(m.unit)}`;
    const line = lots.get(key) ?? {
      lotRef: m.lotRef || "—", goodsName: m.goodsName || "", detail: m.detail || "", unit: unitOf(m.unit),
      opening: 0, qtyIn: 0, qtyOut: 0, closing: 0, firstIn: null, lastOut: null, bills: [], billedByCurrency: [],
    };
    if (!line.goodsName && m.goodsName) line.goodsName = m.goodsName;
    if (!line.detail && m.detail) line.detail = m.detail;
    const q = Math.abs(Number(m.quantity) || 0);
    if (m.direction === "in" && (!line.firstIn || d < line.firstIn)) line.firstIn = d;
    if (m.direction === "out" && (!line.lastOut || d > line.lastOut)) line.lastOut = d;
    if (range.dateFrom && d < range.dateFrom) {
      line.opening += m.direction === "in" ? q : m.direction === "out" ? -q : 0;
    } else if (m.direction === "in") line.qtyIn += q;
    else if (m.direction === "out") line.qtyOut += q;
    lots.set(key, line);
  }
  const out: WarehouseLotLedgerLine[] = [];
  for (const line of lots.values()) {
    line.opening = r4(line.opening);
    line.qtyIn = r4(line.qtyIn);
    line.qtyOut = r4(line.qtyOut);
    line.closing = r4(line.opening + line.qtyIn - line.qtyOut);
    if (line.opening === 0 && line.qtyIn === 0 && line.qtyOut === 0 && line.closing === 0) continue;
    const byCur = new Map<string, number>();
    for (const b of bills) {
      if (!b.lotRefs.includes(line.lotRef)) continue;
      const amount = r4(b.lotAmounts?.[line.lotRef] ?? (b.lotRefs.length === 1 ? b.totalAmount : 0));
      line.bills.push({ id: b.id, billNo: b.billNo, currency: String(b.currency || "").toUpperCase(), amount });
      byCur.set(String(b.currency || "").toUpperCase(), (byCur.get(String(b.currency || "").toUpperCase()) ?? 0) + amount);
    }
    line.billedByCurrency = [...byCur.entries()].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }));
    out.push(line);
  }
  return out.sort((a, b) => String(a.firstIn ?? "").localeCompare(String(b.firstIn ?? "")) || a.lotRef.localeCompare(b.lotRef));
}

/* ------------------------------------------------------------------ FIFO: goods out ← goods in */

export interface FifoReceiptLink {
  receiptId: string;
  date: string;
  entryRef: string;
  containerOrTruck: string;
  cameIn: number;
  takenQty: number;
  leftOfReceipt: number;
}

/**
 * Link every goods-out to the goods-in receipt(s) of the same lot (and unit) in this warehouse, oldest receipt first.
 * A goods-out without a lot reference cannot be linked and gets no entry.
 */
export function linkWarehouseOutsToReceiptsFifo(moves: readonly WarehouseLedgerMovement[]): Record<string, FifoReceiptLink[]> {
  const queues = new Map<string, Array<{ m: WarehouseLedgerMovement; cameIn: number; left: number }>>();
  const links: Record<string, FifoReceiptLink[]> = {};
  for (const m of sortLedgerAscending(moves)) {
    if (!m.lotRef) continue;
    const key = `${m.lotRef}|${unitOf(m.unit)}`;
    const q = Math.abs(Number(m.quantity) || 0);
    if (m.direction === "in") {
      const list = queues.get(key) ?? [];
      list.push({ m, cameIn: q, left: q });
      queues.set(key, list);
      continue;
    }
    if (m.direction !== "out" || !(q > 0)) continue;
    let need = q;
    const taken: FifoReceiptLink[] = [];
    for (const rec of queues.get(key) ?? []) {
      if (need <= 0) break;
      if (rec.left <= 0) continue;
      const take = Math.min(rec.left, need);
      rec.left = r4(rec.left - take);
      need = r4(need - take);
      taken.push({ receiptId: rec.m.id, date: rec.m.date, entryRef: rec.m.document || "—", containerOrTruck: rec.m.containerOrTruck || "—", cameIn: r4(rec.cameIn), takenQty: r4(take), leftOfReceipt: rec.left });
    }
    if (taken.length) links[m.id] = taken;
  }
  return links;
}

/* ------------------------------------------------------------------ bills numbered per warehouse */

/** "Bill 1, Bill 2, Bill 3 …" in the order the bills of one warehouse were made (bill date, then bill no.). */
export function numberWarehouseBills<B extends { id: string; billDate?: string | null; dateFrom?: string | null; billNo: string }>(bills: readonly B[]): Array<B & { seq: number }> {
  return bills
    .map((b) => b)
    .sort((a, b) => String(a.billDate || a.dateFrom || "").localeCompare(String(b.billDate || b.dateFrom || "")) || a.billNo.localeCompare(b.billNo))
    .map((b, i) => ({ ...b, seq: i + 1 }));
}

/** "dd/mm/yy" for compact ledger cells. */
export function shortDay(iso: string | null | undefined): string {
  const d = String(iso || "");
  return /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : d || "—";
}

/** "2,100 BAG · 400 CARTON" */
export function formatUnitQty(list: readonly UnitQty[], fmt: (n: number) => string = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 3 })): string {
  return list.length ? list.map((x) => `${fmt(x.qty)} ${x.unit}`).join(" · ") : "0";
}

/**
 * The warehouse bill that covers a movement: a bill of the same lot whose period holds the movement date; else the latest
 * bill of that lot (a goods-in before the period is still billed for the days it stayed). Null when no bill has the lot.
 */
export function billForMovement<B extends { lotRefs: string[]; dateFrom?: string | null; dateTo?: string | null }>(bills: readonly B[], lotRef: string, day: string): B | null {
  if (!lotRef) return null;
  const ofLot = bills.filter((b) => b.lotRefs.includes(lotRef));
  if (!ofLot.length) return null;
  const covering = ofLot.find((b) => (!b.dateFrom || day >= b.dateFrom) && (!b.dateTo || day <= b.dateTo));
  if (covering) return covering;
  return ofLot.slice().sort((a, b) => String(b.dateTo || "").localeCompare(String(a.dateTo || "")))[0] ?? null;
}

/** Filter inside one warehouse account: lot, goods name, quality / brand / size, document — every word must match. */
export function filterLedgerMoves<M extends WarehouseLedgerMovement>(moves: readonly M[], text: string): M[] {
  const words = String(text || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return moves.slice();
  return moves.filter((m) => {
    const hay = [m.lotRef, m.goodsName, m.detail, m.document, m.containerOrTruck].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
