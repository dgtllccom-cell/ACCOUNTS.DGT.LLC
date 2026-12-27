/**
 * Stock lot reports — PURE, READ-ONLY regrouping of the Stock Journal rows (docs/stock-journal.md).
 *
 * Input: the scoped `StockJournalRow[]` that GET /api/erp/inventory/journal-stock?stage=all&view=rows already returns.
 * Nothing here writes, posts or keeps stock: physical stock stays in product_inventory_balances + stock_movements.
 *
 *   Quality lot  = goods + brand + size + origin + unit, per branch (a lot collects many bills).
 *   IN           = every quantity that was loaded (Purchase Booking) or bought locally (Local Purchase): all rows except "booking".
 *   OUT          = rows of stage "sold".
 *   Balance      = IN − OUT.
 *   MOVE         = the same quantity changing place (On the way → port at receipt, port → warehouse / store at Confirm Stock).
 *                  Moves are read from the row's own stage and dates; nothing is invented. A move never changes the lot total.
 *   Booking      = booked, not loaded — NOT stock; only the pipeline shows it ("Not loaded").
 */
import type { StockJournalRow } from "@/lib/services/stock-journal-service";

export type LotRow = Pick<
  StockJournalRow,
  | "id" | "sourceType" | "sourceId" | "lineKey" | "stage" | "billNumber" | "date" | "productName" | "brand" | "size" | "origin" | "unit"
  | "quantity" | "bookedQuantity" | "grossWeight" | "netWeight" | "truckOrContainer" | "blNumber" | "loadingRecordId" | "loadingRecordNo"
  | "warehouseName" | "transferId" | "transferNo" | "destinationType" | "customerName" | "salesOrderNo" | "documentRef" | "confirmedAt"
  | "issuedAt" | "countryName" | "branchName" | "supplierName"
> & Partial<Pick<StockJournalRow, "systemBillNumber" | "countryId" | "countryBranchId" | "cityBranchId" | "cityBranchCode" | "mainBranchCode" | "countryCode" | "stockStatus" | "loadingDetail" | "serials" | "issueType">>;

export type PlaceKind = "transit" | "port" | "warehouse" | "store";
export type Place = { key: string; kind: PlaceKind; name: string };
export type WhereKind = PlaceKind | "sold";

const EPS = 0.0001;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (v: unknown) => String(v ?? "").trim();
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);
const q4 = (v: number) => Math.round(v * 10000) / 10000;

export const TRANSIT: Place = { key: "transit", kind: "transit", name: "" };
export const STORE: Place = { key: "store", kind: "store", name: "" };
export const portPlace = (name: string): Place => ({ key: `port:${name.toLowerCase()}`, kind: "port", name });
export const warehousePlace = (name: string): Place => ({ key: `wh:${name.toLowerCase()}`, kind: "warehouse", name });

/** dd/mm/yyyy of an ISO date, "—" when unknown. */
export function fmtDay(v: string | null | undefined): string {
  const d = day(v);
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return v ? String(v) : "—";
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

/** The branch a row belongs to (a lot never mixes branches). */
export function branchScopeOf(r: LotRow): string {
  return clean(r.cityBranchId || r.countryBranchId || r.countryId) || `${clean(r.countryName)}/${clean(r.branchName)}`;
}

/** Quality-lot key: goods + brand + size + origin + unit (case-insensitive), per branch. */
export function lotKeyOf(r: LotRow): string {
  return [r.productName, r.brand, r.size, r.origin, r.unit].map((v) => clean(v).toLowerCase()).concat(branchScopeOf(r)).join("|");
}

const placeOfConfirmed = (r: LotRow): Place => (clean(r.warehouseName) ? warehousePlace(clean(r.warehouseName)) : STORE);
const receivingPlaceOf = (r: LotRow) => clean(r.loadingDetail?.receivingPlace);

/** Where the row's quantity is now (null = booking, not stock; sold rows have left the stock). */
export function whereOf(r: LotRow): { kind: WhereKind; place: Place | null } | null {
  switch (r.stage) {
    case "booking": return null;
    case "sold": return { kind: "sold", place: null };
    case "transit":
      if (r.sourceType === "purchase_booking" && r.stockStatus === "at_port") return { kind: "port", place: portPlace(receivingPlaceOf(r)) };
      return { kind: "transit", place: TRANSIT };
    case "receiving":
    case "ready": return { kind: "port", place: portPlace(receivingPlaceOf(r)) };
    case "available":
    case "reserved": { const p = placeOfConfirmed(r); return { kind: p.kind, place: p }; }
    default: return null;
  }
}

/** Gross / net kg of `qty` units of this row (a Purchase Booking line records the weight of the whole booked line). */
export function rowWeight(r: LotRow, qty: number): { gross: number; net: number } {
  if (r.sourceType === "purchase_booking") {
    const booked = n(r.bookedQuantity);
    if (booked <= EPS) return { gross: 0, net: 0 };
    return { gross: (n(r.grossWeight) * qty) / booked, net: (n(r.netWeight) * qty) / booked };
  }
  // Local Purchase rows already carry their own share of the lot weight.
  const held = n(r.quantity);
  if (held <= EPS) return { gross: 0, net: 0 };
  return { gross: (n(r.grossWeight) * qty) / held, net: (n(r.netWeight) * qty) / held };
}

export type LotEventKind = "in" | "move" | "sale";
export type LotEventDoc = "loading" | "local_purchase" | "receiving" | "confirm" | "sale";
export type LotEvent = {
  id: string;
  date: string | null;
  kind: LotEventKind;
  doc: LotEventDoc;
  entryNo: string;
  billNumber: string;
  sourceType: LotRow["sourceType"];
  blNumber: string;
  containers: string[];
  /** loading record no. behind the entry ("" for local purchases) */
  loadingNo: string;
  /** the purchase bill the entry belongs to (Purchase Booking / Local Purchase id) */
  sourceId: string;
  /** sale entries: how it left (local_sales / export / direct_sale / warehouse issue type), "" otherwise */
  saleType: string;
  /** "<sourceId>|<loadingId>" for Purchase Booking entries (links a loading IN to the rows still on the way), "" otherwise */
  groupKey: string;
  party: string;
  qty: number;
  from: Place | null;
  to: Place | null;
  gross: number;
  net: number;
  /** filled by `ledger()` */
  inQty: number;
  outQty: number;
  balance: number;
};

export type Lot = {
  key: string;
  /** shown as the lot number: the first bill of the lot (a real business number, never invented) */
  lotNo: string;
  date: string | null;
  goods: string;
  brand: string;
  size: string;
  origin: string;
  unit: string;
  countryName: string;
  countryCode: string;
  branchName: string;
  branchCode: string;
  mainBranchCode: string;
  bills: string[];
  rows: LotRow[];
  events: LotEvent[];
  inQty: number;
  outQty: number;
  balance: number;
  gross: number;
  net: number;
  /** current balance per place key */
  places: Map<string, { place: Place; qty: number }>;
  where: Record<PlaceKind, number>;
};

/** One Purchase Booking loading (bill + loading record). */
export const loadingKeyOf = (r: LotRow) => `${r.sourceId}|${r.loadingRecordId || r.id}`;
const billOf = (r: LotRow) => clean(r.systemBillNumber) || clean(r.billNumber) || "—";
const uniq = (xs: string[]) => [...new Set(xs.map(clean).filter(Boolean))];
const KIND_ORDER: Record<LotEventKind, number> = { in: 0, move: 1, sale: 2 };

/** Every IN / MOVE / SALE of one lot, read from its rows (date order, with a running balance). */
export function lotEvents(rows: LotRow[]): LotEvent[] {
  const ev: Omit<LotEvent, "inQty" | "outQty" | "balance">[] = [];
  const base = (r: LotRow) => ({
    billNumber: billOf(r), sourceType: r.sourceType, sourceId: r.sourceId, blNumber: clean(r.blNumber), loadingNo: clean(r.loadingRecordNo),
    saleType: r.stage === "sold" ? clean(r.destinationType) || clean(r.issueType) : "",
    groupKey: r.sourceType === "purchase_booking" ? loadingKeyOf(r) : "",
  });
  const stock = rows.filter((r) => r.stage !== "booking" && n(r.quantity) > EPS);

  // Purchase Booking: one IN per loading (all rows of that loading), one arrival MOVE per loading
  const loadings = new Map<string, LotRow[]>();
  for (const r of stock) {
    if (r.sourceType !== "purchase_booking") continue;
    const k = loadingKeyOf(r);
    (loadings.get(k) ?? loadings.set(k, []).get(k)!).push(r);
  }
  for (const [k, group] of loadings) {
    const f = group[0];
    const ld = group.find((r) => r.loadingDetail)?.loadingDetail ?? null;
    const sum = (xs: LotRow[]) => xs.reduce((s, r) => s + n(r.quantity), 0);
    const w = (xs: LotRow[]) => xs.reduce((a, r) => { const x = rowWeight(r, n(r.quantity)); return { gross: a.gross + x.gross, net: a.net + x.net }; }, { gross: 0, net: 0 });
    const containers = uniq(group.map((r) => r.truckOrContainer));
    ev.push({ id: `IN:${k}`, date: day(ld?.loadedAt || ld?.departureDate || f.date), kind: "in", doc: "loading", entryNo: clean(f.loadingRecordNo) || "—",
      ...base(f), containers, party: clean(f.supplierName), qty: q4(sum(group)), from: null, to: TRANSIT, ...w(group) });
    const arrived = group.filter((r) => whereOf(r)?.kind !== "transit");
    if (arrived.length) {
      ev.push({ id: `ARR:${k}`, date: day(ld?.receivedAt || ld?.arrivalDate || arrived[0].confirmedAt), kind: "move", doc: "receiving",
        entryNo: clean(f.loadingRecordNo) || "—", ...base(f), containers: uniq(arrived.map((r) => r.truckOrContainer)), party: clean(ld?.receivingPlace),
        qty: q4(sum(arrived)), from: TRANSIT, to: portPlace(clean(ld?.receivingPlace)), ...w(arrived) });
    }
  }

  for (const r of stock) {
    const qty = n(r.quantity);
    const w = rowWeight(r, qty);
    const containers = uniq([r.truckOrContainer]);
    const here = r.stage === "transit" ? TRANSIT : placeOfConfirmed(r);
    if (r.sourceType === "local_purchase") {
      ev.push({ id: `LP:${r.id}`, date: day(r.date), kind: "in", doc: "local_purchase", entryNo: clean(r.transferNo) || billOf(r), ...base(r), containers,
        party: clean(r.supplierName), qty, from: null, to: here, ...w });
    } else if (r.transferId && (r.stage === "available" || r.stage === "reserved" || r.stage === "sold")) {
      // Confirm Stock: from the receiving port into a warehouse / the store
      ev.push({ id: `CF:${r.id}`, date: day(r.confirmedAt), kind: "move", doc: "confirm", entryNo: clean(r.transferNo) || "—", ...base(r), containers,
        party: clean(r.warehouseName), qty, from: portPlace(receivingPlaceOf(r)), to: here, ...w });
    }
    if (r.stage === "sold") {
      ev.push({ id: `SALE:${r.id}`, date: day(r.issuedAt || r.confirmedAt || r.date), kind: "sale", doc: "sale",
        entryNo: clean(r.salesOrderNo) || clean(r.documentRef) || clean(r.transferNo) || "—", ...base(r), containers,
        party: clean(r.customerName), qty, from: here, to: null, ...w });
    }
  }

  ev.sort((a, b) => {
    if (a.date !== b.date) { if (!a.date) return 1; if (!b.date) return -1; return a.date < b.date ? -1 : 1; }
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });
  return ledger(ev.map((e) => ({ ...e, inQty: 0, outQty: 0, balance: 0 })));
}

/**
 * Running balance. Without a place: IN adds, SALE takes out, MOVE does nothing (the lot total stays).
 * With a place: what came INTO that place adds, what LEFT it takes out (moves included).
 */
export function ledger(events: LotEvent[], placeKey?: string): LotEvent[] {
  let bal = 0;
  const out: LotEvent[] = [];
  for (const e of events) {
    let inQty = 0, outQty = 0;
    if (!placeKey) { if (e.kind === "in") inQty = e.qty; if (e.kind === "sale") outQty = e.qty; }
    else {
      const into = e.to?.key === placeKey, from = e.from?.key === placeKey;
      if (!into && !from) continue;
      if (into) inQty = e.qty;
      if (from) outQty = e.qty;
    }
    bal = q4(bal + inQty - outQty);
    out.push({ ...e, inQty, outQty, balance: bal });
  }
  return out;
}

/** Group the rows into quality lots (booking rows are not stock and are left out). */
export function buildQualityLots(rows: LotRow[]): Lot[] {
  const map = new Map<string, LotRow[]>();
  for (const r of rows) {
    if (r.stage === "booking" || n(r.quantity) <= EPS) continue;
    const k = lotKeyOf(r);
    (map.get(k) ?? map.set(k, []).get(k)!).push(r);
  }
  const lots: Lot[] = [];
  for (const [key, rs] of map) {
    const byDate = [...rs].sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
    const f = byDate[0];
    const places = new Map<string, { place: Place; qty: number }>();
    const where: Record<PlaceKind, number> = { transit: 0, port: 0, warehouse: 0, store: 0 };
    let inQty = 0, outQty = 0, gross = 0, net = 0;
    for (const r of rs) {
      const q = n(r.quantity);
      inQty += q;
      const w = whereOf(r);
      if (!w) continue;
      if (w.kind === "sold") { outQty += q; continue; }
      where[w.kind] += q;
      const p = w.place!;
      const cur = places.get(p.key) ?? { place: p, qty: 0 };
      cur.qty = q4(cur.qty + q);
      places.set(p.key, cur);
      const x = rowWeight(r, q);
      gross += x.gross; net += x.net;
    }
    const bills = uniq(byDate.map(billOf));
    lots.push({
      key,
      lotNo: bills[0] || "—",
      date: day(f.date),
      goods: clean(f.productName),
      brand: clean(f.brand),
      size: clean(f.size),
      origin: clean(f.origin),
      unit: clean(f.unit),
      countryName: clean(f.countryName),
      countryCode: clean(f.countryCode),
      branchName: clean(f.branchName),
      branchCode: clean(f.cityBranchCode) || clean(f.mainBranchCode),
      mainBranchCode: clean(f.mainBranchCode),
      bills,
      rows: rs,
      events: lotEvents(rs),
      inQty: q4(inQty),
      outQty: q4(outQty),
      balance: q4(inQty - outQty),
      gross, net,
      places,
      where: { transit: q4(where.transit), port: q4(where.port), warehouse: q4(where.warehouse), store: q4(where.store) },
    });
  }
  return lots.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || a.goods.localeCompare(b.goods));
}

/** Place columns of the lot × place matrix: On the way, each port, each warehouse, then the store. */
export function placeColumns(lots: Lot[]): Place[] {
  const seen = new Map<string, Place>();
  for (const l of lots) for (const { place } of l.places.values()) if (!seen.has(place.key)) seen.set(place.key, place);
  const order: Record<PlaceKind, number> = { transit: 0, port: 1, warehouse: 2, store: 3 };
  return [...seen.values()].sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
}

/* ───────────────────────────── pipeline: one line per bill ───────────────────────────── */

export type Measure = { qty: number; containers: number };
export type BillPipeline = {
  sourceId: string;
  sourceType: LotRow["sourceType"];
  billNumber: string;
  date: string | null;
  lotNos: string[];
  goods: string;
  goodsSub: string;
  unit: string;
  units: string[];
  booked: number;
  loaded: Measure;
  notLoaded: number;
  onTheWay: Measure;
  received: Measure;
  sold: Measure;
  inHand: Measure;
};

const RECEIVED = new Set(["receiving", "ready", "available", "reserved", "sold"]);
const IN_HAND = new Set(["receiving", "ready", "available", "reserved"]);

const measure = (rs: LotRow[]): Measure => ({ qty: q4(rs.reduce((s, r) => s + n(r.quantity), 0)), containers: uniq(rs.map((r) => r.truckOrContainer)).length });

/** Booked → loaded → on the way → received → sold → in hand, per bill. `lotNoOf` maps a row to its quality-lot number. */
export function buildBillPipelines(rows: LotRow[], lotNoOf?: (r: LotRow) => string): BillPipeline[] {
  const map = new Map<string, LotRow[]>();
  for (const r of rows) (map.get(r.sourceId) ?? map.set(r.sourceId, []).get(r.sourceId)!).push(r);
  const out: BillPipeline[] = [];
  for (const [sourceId, rs] of map) {
    const f = rs[0];
    const bookedByLine = new Map<string, number>();
    for (const r of rs) if (!bookedByLine.has(r.lineKey || r.id)) bookedByLine.set(r.lineKey || r.id, n(r.bookedQuantity));
    const stock = rs.filter((r) => r.stage !== "booking" && n(r.quantity) > EPS);
    const loaded = measure(stock);
    const notLoaded = q4(rs.filter((r) => r.stage === "booking").reduce((s, r) => s + n(r.quantity), 0));
    const goods = uniq(rs.map((r) => r.productName));
    out.push({
      sourceId,
      sourceType: f.sourceType,
      billNumber: billOf(f),
      date: day(f.date),
      lotNos: lotNoOf ? uniq(stock.map(lotNoOf)) : [],
      goods: goods.join(" · "),
      goodsSub: uniq(rs.flatMap((r) => [r.size, r.brand, r.origin])).join(" · "),
      unit: uniq(rs.map((r) => r.unit))[0] ?? "",
      units: uniq(rs.map((r) => r.unit)),
      booked: q4([...bookedByLine.values()].reduce((s, v) => s + v, 0)),
      loaded,
      notLoaded,
      onTheWay: measure(stock.filter((r) => r.stage === "transit")),
      received: measure(stock.filter((r) => RECEIVED.has(r.stage))),
      sold: measure(stock.filter((r) => r.stage === "sold")),
      inHand: measure(stock.filter((r) => IN_HAND.has(r.stage))),
    });
  }
  return out.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || a.billNumber.localeCompare(b.billNumber));
}

/** Received register (one line per received row) and On the way register (one line per transit row). */
export function receivedRows(rows: LotRow[]): LotRow[] {
  return rows.filter((r) => RECEIVED.has(r.stage) && n(r.quantity) > EPS);
}
export function onTheWayRows(rows: LotRow[]): LotRow[] {
  return rows.filter((r) => r.stage === "transit" && n(r.quantity) > EPS);
}

/** Load every scoped Stock Journal row, page by page (the API caps one page at 2,000 rows). */
export async function fetchAllJournalRows(lang: string, fetcher: typeof fetch = fetch): Promise<StockJournalRow[]> {
  const all: StockJournalRow[] = [];
  for (let page = 1; page <= 50; page++) {
    const params = new URLSearchParams({ stage: "all", view: "rows", page: String(page), limit: "2000", lang });
    const res = await fetcher(`/api/erp/inventory/journal-stock?${params}`, { credentials: "include", cache: "no-store" });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) throw new Error("load failed");
    const rows: StockJournalRow[] = Array.isArray(body.data?.rows) ? body.data.rows : [];
    all.push(...rows);
    const totalPages = Number(body.data?.pagination?.totalPages) || 1;
    if (page >= totalPages || rows.length === 0) break;
  }
  return all;
}
