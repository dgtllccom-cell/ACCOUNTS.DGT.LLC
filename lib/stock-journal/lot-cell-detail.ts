/**
 * Lot × Warehouse — the detail lines behind ONE clicked number of the matrix. PURE and READ-ONLY (docs/stock-journal.md).
 *
 * A clicked number is always rebuilt from the SAME lot rows that produced it, so the lines always add up to it:
 *   place cell   → what came INTO that place (loading / receiving / local purchase / confirm stock) and what went OUT of it
 *                  (moved on / sold), running balance = the cell. Should the event history not reconcile with the cell (old or
 *                  partial data), the lines fall back to the rows the cell is made of (one line per row, still adding up).
 *   Total IN     → every loading / local purchase of the lot (running total = Total IN).
 *   Sold         → every sale / issue of the lot (running total = Sold).
 *   Lot balance  → every IN and SALE of the lot (moves change the place, not the total).
 * Every line says whether its goods are received (confirmed) or not yet arrived. Nothing here changes a quantity.
 */
import {
  ledger, loadingKeyOf, rowWeight, whereOf, TRANSIT, portPlace, warehousePlace, STORE,
  type Lot, type LotEvent, type LotEventDoc, type LotEventKind, type LotRow, type Place,
} from "./lot-reports";

export type CellColumn = { kind: "place"; placeKey: string } | { kind: "in" } | { kind: "sold" } | { kind: "balance" };

/** received = goods have arrived / are confirmed; on_the_way = not arrived yet; part = part of a loading arrived; sold = left the stock. */
export type LineStatus = "received" | "on_the_way" | "part" | "sold";

export type CellLine = {
  id: string;
  date: string | null;
  kind: LotEventKind;
  doc: LotEventDoc;
  entryNo: string;
  billNumber: string;
  loadingNo: string;
  blNumber: string;
  containers: string[];
  from: Place | null;
  to: Place | null;
  party: string;
  inQty: number;
  outQty: number;
  /** running balance (place / lot balance) or running total (Total IN / Sold) */
  balance: number;
  status: LineStatus;
  /** quantity of this loading still on the way (status "part") */
  pending: number;
  /** when the goods of this line arrived / were confirmed (null = not yet arrived) */
  receivedDate: string | null;
  sourceId: string;
  sourceType: LotRow["sourceType"];
  /** sale lines: local_sales / export / direct_sale …, "" otherwise */
  saleType: string;
  gross: number;
  net: number;
};

export type CellDetail = {
  column: CellColumn;
  lines: CellLine[];
  inTotal: number;
  outTotal: number;
  /** the number that was clicked */
  expected: number;
  /** true when the lines were rebuilt from the cell's rows (the event history did not reconcile) */
  fromRows: boolean;
};

const EPS = 0.0001;
const q4 = (v: number) => Math.round(v * 10000) / 10000;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (v: unknown) => String(v ?? "").trim();
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

/** The value the matrix shows for a column of a lot. */
export function cellValue(lot: Lot, column: CellColumn): number {
  switch (column.kind) {
    case "place": return lot.places.get(column.placeKey)?.qty ?? 0;
    case "in": return lot.inQty;
    case "sold": return lot.outQty;
    case "balance": return lot.balance;
  }
}

/** How much of each Purchase Booking loading of the lot is still on the way. */
function pendingByLoading(rows: LotRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    if (r.sourceType !== "purchase_booking" || r.stage === "booking") continue;
    if (whereOf(r)?.kind !== "transit") continue;
    const k = loadingKeyOf(r);
    m.set(k, q4((m.get(k) ?? 0) + n(r.quantity)));
  }
  return m;
}

function statusOf(e: LotEvent, pending: Map<string, number>): { status: LineStatus; pending: number } {
  if (e.kind === "sale") return { status: "sold", pending: 0 };
  if (e.kind === "move") return { status: "received", pending: 0 };
  if (e.to?.kind !== "transit") return { status: "received", pending: 0 };
  if (e.doc !== "loading") return { status: "on_the_way", pending: e.qty };
  const left = pending.get(e.groupKey) ?? 0;
  if (left <= EPS) return { status: "received", pending: 0 };
  if (left + EPS >= e.qty) return { status: "on_the_way", pending: left };
  return { status: "part", pending: left };
}

/** Arrival date of each Purchase Booking loading (its receiving MOVE). */
function arrivalByLoading(events: LotEvent[]): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const e of events) if (e.doc === "receiving" && e.groupKey && !m.has(e.groupKey)) m.set(e.groupKey, e.date);
  return m;
}

const toLine = (e: LotEvent, pending: Map<string, number>, arrived: Map<string, string | null>, inQty: number, outQty: number, balance: number): CellLine => {
  const st = statusOf(e, pending);
  const receivedDate = st.status === "on_the_way" ? null
    : e.kind === "in" && e.to?.kind === "transit" ? (arrived.get(e.groupKey) ?? null)
      : e.kind === "sale" ? null : e.date;
  return {
    id: e.id, date: e.date, kind: e.kind, doc: e.doc, entryNo: e.entryNo, billNumber: e.billNumber, loadingNo: e.loadingNo,
    blNumber: e.blNumber, containers: e.containers, from: e.from, to: e.to, party: e.party, inQty, outQty, balance, ...st, receivedDate,
    sourceId: e.sourceId, sourceType: e.sourceType, saleType: e.kind === "sale" ? e.saleType : "", gross: e.gross, net: e.net,
  };
};

/** One line per row the place cell is made of (fallback when the event history does not reconcile). */
function rowLines(lot: Lot, placeKey: string): CellLine[] {
  let bal = 0;
  const out: CellLine[] = [];
  const rows = lot.rows
    .filter((r) => whereOf(r)?.place?.key === placeKey && n(r.quantity) > EPS)
    .sort((a, b) => String(day(a.confirmedAt || a.date) || "9999").localeCompare(String(day(b.confirmedAt || b.date) || "9999")));
  for (const r of rows) {
    const w = whereOf(r)!;
    const qty = q4(n(r.quantity));
    bal = q4(bal + qty);
    const transit = w.kind === "transit";
    const doc: LotEventDoc = r.sourceType === "local_purchase" ? "local_purchase" : transit ? "loading" : r.transferId ? "confirm" : "receiving";
    const from: Place | null = r.sourceType === "local_purchase" ? null
      : transit ? null
        : r.transferId ? portPlace(clean(r.loadingDetail?.receivingPlace)) : TRANSIT;
    out.push({
      id: `ROW:${r.id}`,
      date: day(r.confirmedAt || r.loadingDetail?.receivedAt || r.loadingDetail?.loadedAt || r.date),
      kind: "in",
      doc,
      entryNo: clean(r.transferNo) || clean(r.loadingRecordNo) || clean(r.systemBillNumber) || clean(r.billNumber) || "—",
      billNumber: clean(r.systemBillNumber) || clean(r.billNumber) || "—",
      loadingNo: clean(r.loadingRecordNo),
      blNumber: clean(r.blNumber),
      containers: clean(r.truckOrContainer) ? [clean(r.truckOrContainer)] : [],
      from,
      to: w.place ?? (clean(r.warehouseName) ? warehousePlace(clean(r.warehouseName)) : STORE),
      party: clean(r.supplierName),
      inQty: qty,
      outQty: 0,
      balance: bal,
      status: transit ? "on_the_way" : "received",
      pending: transit ? qty : 0,
      receivedDate: transit ? null : day(r.confirmedAt || r.loadingDetail?.receivedAt || r.date),
      sourceId: r.sourceId,
      sourceType: r.sourceType,
      saleType: "",
      ...rowWeight(r, qty),
    });
  }
  return out;
}

/** The detail lines behind one clicked number (always adding up to it). */
export function cellDetail(lot: Lot, column: CellColumn): CellDetail {
  const pending = pendingByLoading(lot.rows);
  const arrived = arrivalByLoading(lot.events);
  const expected = cellValue(lot, column);
  let lines: CellLine[];
  let fromRows = false;

  if (column.kind === "place") {
    lines = ledger(lot.events, column.placeKey).map((e) => toLine(e, pending, arrived, e.inQty, e.outQty, e.balance));
    const last = lines.length ? lines[lines.length - 1].balance : 0;
    if (Math.abs(last - expected) > EPS) { lines = rowLines(lot, column.placeKey); fromRows = true; }
  } else if (column.kind === "balance") {
    lines = ledger(lot.events).map((e) => toLine(e, pending, arrived, e.inQty, e.outQty, e.balance));
  } else {
    const want: LotEventKind = column.kind === "in" ? "in" : "sale";
    let run = 0;
    lines = lot.events.filter((e) => e.kind === want).map((e) => {
      run = q4(run + e.qty);
      return toLine(e, pending, arrived, want === "in" ? e.qty : 0, want === "sale" ? e.qty : 0, run);
    });
  }

  return {
    column,
    lines,
    inTotal: q4(lines.reduce((s, l) => s + l.inQty, 0)),
    outTotal: q4(lines.reduce((s, l) => s + l.outQty, 0)),
    expected,
    fromRows,
  };
}

/** Matrix summary for the page cards (role-wise grouping is the caller's choice of `groupOf`). */
export type LotSummary = {
  lots: number;
  places: number;
  inQty: number;
  outQty: number;
  balance: number;
  received: number;
  onTheWay: number;
  groups: Array<{ name: string; balance: number; lots: number; sub: number }>;
};

/**
 * Totals of the shown lots. `groupOf` names the 3rd-card group of a lot (country / branch / place), `subOf` the things counted inside a
 * group (branches of a country, warehouses of a branch). With `byPlace`, a lot's balance is split over its places instead.
 */
export function summarizeLots(lots: Lot[], opts: { groupOf?: (l: Lot) => string; subOf?: (l: Lot) => string[]; byPlace?: (p: Place) => string } = {}): LotSummary {
  const places = new Set<string>();
  const groups = new Map<string, { balance: number; lots: Set<string>; sub: Set<string> }>();
  const g = (name: string) => groups.get(name) ?? groups.set(name, { balance: 0, lots: new Set(), sub: new Set() }).get(name)!;
  let inQty = 0, outQty = 0, balance = 0, onTheWay = 0;
  for (const l of lots) {
    inQty += l.inQty; outQty += l.outQty; balance += l.balance; onTheWay += l.where.transit;
    for (const { place, qty } of l.places.values()) {
      if (qty > EPS) places.add(place.key);
      if (opts.byPlace && qty > EPS) { const x = g(opts.byPlace(place)); x.balance += qty; x.lots.add(l.key); }
    }
    if (!opts.byPlace && opts.groupOf) {
      const x = g(opts.groupOf(l));
      x.balance += l.balance; x.lots.add(l.key);
      for (const s of opts.subOf?.(l) ?? []) if (s) x.sub.add(s);
    }
  }
  return {
    lots: lots.length,
    places: places.size,
    inQty: q4(inQty),
    outQty: q4(outQty),
    balance: q4(balance),
    received: q4(balance - onTheWay),
    onTheWay: q4(onTheWay),
    groups: [...groups.entries()].map(([name, v]) => ({ name, balance: q4(v.balance), lots: v.lots.size, sub: v.sub.size }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* ───────────────────────────── status filter + purchase cell ───────────────────────────── */

/** Status filter of the page: Confirmed (received, incl. in warehouse) · Loading (loaded, not shipped) · On the way · In warehouse · Sold. */
export type RowStatus = "loading" | "on_the_way" | "confirmed" | "warehouse" | "sold";
export type StatusFilter = "all" | RowStatus;
export const STATUS_FILTERS: StatusFilter[] = ["all", "confirmed", "loading", "on_the_way", "warehouse", "sold"];

/** Where a stock row stands (null = booking, not stock). Read from the row's own stage / stock status, never invented. */
export function rowStatus(r: LotRow): RowStatus | null {
  switch (r.stage) {
    case "booking": return null;
    case "sold": return "sold";
    case "transit": return r.stockStatus === "loaded" ? "loading" : "on_the_way";
    case "receiving":
    case "ready": return "confirmed";
    case "available":
    case "reserved": return "warehouse";
    default: return null;
  }
}

/** The rows a status filter keeps ("confirmed" = every received row, the ones in a warehouse / store included). */
export function filterRowsByStatus<T extends LotRow>(rows: T[], f: StatusFilter): T[] {
  if (f === "all") return rows;
  return rows.filter((r) => {
    const st = rowStatus(r);
    return f === "confirmed" ? st === "confirmed" || st === "warehouse" : st === f;
  });
}

export type LotBill = {
  sourceId: string;
  billNumber: string;
  date: string | null;
  sourceType: LotRow["sourceType"];
  /** the bill's four serials: global (super admin), country, branch and the bill's own code */
  serials: { global: string; country: string; branch: string; code: string };
  supplier: string;
};

/** The purchase bills of a lot (Purchase Booking and Local Purchase), oldest first. */
export function lotBills(lot: Pick<Lot, "rows">): LotBill[] {
  const m = new Map<string, LotBill>();
  for (const r of lot.rows) {
    const bill = clean(r.systemBillNumber) || clean(r.billNumber) || "—";
    if (!m.has(r.sourceId)) {
      m.set(r.sourceId, {
        sourceId: r.sourceId, billNumber: bill, date: day(r.date), sourceType: r.sourceType, supplier: clean(r.supplierName),
        serials: { global: clean(r.serials?.superAdmin), country: clean(r.serials?.country), branch: clean(r.serials?.branch), code: clean(r.serials?.entry) || bill },
      });
    }
  }
  return [...m.values()].sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")) || a.billNumber.localeCompare(b.billNumber));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The lot's own reference: Local Purchase lot refs when it has any, else the lot number (its first bill). */
export function lotRefs(lot: Pick<Lot, "rows" | "lotNo">): string[] {
  const refs = [...new Set(lot.rows.filter((r) => r.sourceType === "local_purchase").map((r) => clean(r.lineKey)).filter((k) => k && !UUID.test(k)))];
  return refs.length ? refs : [lot.lotNo];
}

/** The sale entries that make a lot's Sold quantity (one per sale / issue), oldest first. */
export function saleEntries(lot: Pick<Lot, "events">): Array<{ entryNo: string; date: string | null; qty: number; party: string }> {
  return lot.events.filter((e) => e.kind === "sale").map((e) => ({ entryNo: e.entryNo, date: e.date, qty: e.qty, party: e.party }));
}
