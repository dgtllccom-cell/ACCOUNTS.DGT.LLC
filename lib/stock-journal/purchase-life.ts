/**
 * Purchase General Stock — "the full life of one purchase" (owner, 27 Dec 2026): how it was bought, how it came (each loading),
 * where the stock is now, and how it was sold. DISPLAY ONLY: it regroups the rows the scoped Stock Journal read model
 * (loadStockJournal) already returned for ONE bill, plus that bill's history events (getStockHistory). It never computes a stage,
 * a balance or a payment — every quantity below is a sum of quantities the service already assigned to a row.
 */
import type { HistoryEvent, StockJournalRow } from "@/lib/services/stock-journal-service";

const n = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export type LifeGoods = { lineKey: string; name: string; size: string; brand: string; origin: string; unit: string; booked: number; gross: number; net: number };

export type LifeLoadingStatus = "received" | "on_the_way" | "not_loaded";
export type LifeLoading = {
  key: string;
  loadingNo: string;
  date: string | null;
  blNumber: string;
  containers: string[];
  quantity: number;
  unit: string;
  gross: number | null;
  net: number | null;
  loadingPlace: string;
  receivingPlace: string;
  reachedAt: string | null;
  warehouse: string;
  status: LifeLoadingStatus;
};

export type LifeSale = {
  key: string;
  entry: string;
  date: string | null;
  customer: string;
  quantity: number;
  unit: string;
  gross: number | null;
  net: number | null;
  kind: string;
  status: "issued" | "reserved" | "confirmed" | "sold";
};

export type LifeStock = { booked: number; loaded: number; received: number; confirmed: number; available: number; damage: number; shortage: number; outstanding: number; warehouses: string[] };

export type PurchaseLife = {
  rows: StockJournalRow[];
  head: StockJournalRow | null;
  goods: LifeGoods[];
  loadings: LifeLoading[];
  stock: LifeStock;
  sales: LifeSale[];
  /** Local Purchase: its own movements (Goods Transfer Journal) — date, movement, qty, warehouse, reference */
  movements: HistoryEvent[];
};

/** Container / truck identities written in one field ("ABCU123, XYZU456") — each its own box. */
export function splitContainers(v: string | null | undefined): string[] {
  return String(v || "")
    .split(/[,;\n]+|\s\/\s|\s·\s/)
    .map((x) => x.trim())
    .filter((x) => x && x !== "—" && x !== "-");
}

/** A part's share of the line's recorded weight (display only; null when the line has no weight). */
function share(weight: number, qty: number, booked: number): number | null {
  if (!(weight > 0)) return null;
  return booked > 0 ? r4((weight * qty) / booked) : weight;
}

export function buildPurchaseLife(all: StockJournalRow[], sourceId: string, events: HistoryEvent[] = []): PurchaseLife {
  const rows = all.filter((r) => r.sourceId === sourceId);
  const head = rows[0] ?? null;
  const isLocal = head?.sourceType === "local_purchase";

  // goods lines (one per booked line / lot)
  const goodsMap = new Map<string, LifeGoods>();
  for (const r of rows) {
    const k = r.lineKey || r.productName || r.id;
    const cur = goodsMap.get(k);
    if (!cur) {
      goodsMap.set(k, { lineKey: k, name: r.productName, size: r.size, brand: r.brand, origin: r.origin || r.countryName, unit: r.unit, booked: n(r.bookedQuantity), gross: n(r.grossWeight), net: n(r.netWeight) });
    } else if (isLocal) {
      // a lot split across states: each state row carries its own weight share — add them back up
      cur.gross = r4(cur.gross + n(r.grossWeight));
      cur.net = r4(cur.net + n(r.netWeight));
    }
  }
  const goods = [...goodsMap.values()];
  const bookedOf = (lineKey: string) => goodsMap.get(lineKey)?.booked ?? 0;
  const lineWeight = (lineKey: string) => goodsMap.get(lineKey) ?? null;

  // loadings: one chunk per (loading × line); every stage row of a chunk repeats the same loaded / received / damage figures
  const chunks = new Map<string, StockJournalRow>();
  for (const r of rows) if (r.loadingRecordId) {
    const k = `${r.loadingRecordId}|${r.lineKey}`;
    if (!chunks.has(k)) chunks.set(k, r);
  }
  const loadMap = new Map<string, LifeLoading>();
  for (const r of chunks.values()) {
    const d = r.loadingDetail ?? null;
    const id = r.loadingRecordId!;
    const cur = loadMap.get(id);
    const received = n(r.receivedQuantity) > 0 || n(r.damagedQuantity) > 0 || n(r.shortageQuantity) > 0 || !!d?.receivedAt;
    if (!cur) {
      loadMap.set(id, {
        key: id,
        loadingNo: r.loadingRecordNo || "",
        date: d?.loadedAt || d?.createdAt || null,
        blNumber: r.blNumber || "",
        containers: splitContainers(r.truckOrContainer),
        quantity: n(r.loadedQuantity),
        unit: r.unit,
        gross: d?.grossWeight ?? null,
        net: d?.netWeight ?? null,
        loadingPlace: d?.loadingPlace || "",
        receivingPlace: d?.receivingPlace || "",
        reachedAt: d?.receivedAt || (d && !d.arrivalExpected ? d.arrivalDate : null) || null,
        warehouse: r.warehouseName || "",
        status: received ? "received" : "on_the_way",
      });
    } else {
      cur.quantity = r4(cur.quantity + n(r.loadedQuantity));
      if (received) cur.status = "received";
    }
  }
  const loadings = [...loadMap.values()].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  // what is booked and not loaded yet (the Booking Stock rows)
  const notLoaded = r4(rows.filter((r) => r.stage === "booking" && !isLocal).reduce((s, r) => s + n(r.quantity), 0));
  if (notLoaded > 0) {
    loadings.push({ key: "not-loaded", loadingNo: "", date: null, blNumber: "", containers: [], quantity: notLoaded, unit: head?.unit || "", gross: null, net: null, loadingPlace: "", receivingPlace: "", reachedAt: null, warehouse: "", status: "not_loaded" });
  }

  // stock now
  const sum = (pred: (r: StockJournalRow) => boolean, f: (r: StockJournalRow) => number) => r4(rows.filter(pred).reduce((s, r) => s + f(r), 0));
  const chunkRows = [...chunks.values()];
  const stock: LifeStock = isLocal
    ? {
        booked: r4(goods.reduce((s, g) => s + g.booked, 0)),
        loaded: 0,
        received: sum((r) => r.stage !== "transit" && r.stage !== "booking", (r) => n(r.quantity)),
        confirmed: sum((r) => r.stage === "available" || r.stage === "reserved" || r.stage === "sold", (r) => n(r.quantity)),
        available: sum((r) => r.stage === "available", (r) => n(r.quantity)),
        damage: 0,
        shortage: 0,
        outstanding: sum((r) => r.stage === "transit" || r.stage === "booking", (r) => n(r.quantity)),
        warehouses: [...new Set(rows.map((r) => r.warehouseName || "").filter(Boolean))],
      }
    : {
        booked: r4(goods.reduce((s, g) => s + g.booked, 0)),
        loaded: r4(chunkRows.reduce((s, r) => s + n(r.loadedQuantity), 0)),
        received: r4(chunkRows.reduce((s, r) => s + n(r.receivedQuantity), 0)),
        confirmed: sum((r) => !!r.transferId, (r) => n(r.quantity)),
        available: sum((r) => r.stage === "available", (r) => n(r.quantity)),
        damage: r4(chunkRows.reduce((s, r) => s + n(r.damagedQuantity), 0)),
        shortage: r4(chunkRows.reduce((s, r) => s + n(r.shortageQuantity), 0)),
        outstanding: r4(chunkRows.reduce((s, r) => s + n(r.outstandingQuantity), 0)),
        warehouses: [...new Set(rows.map((r) => r.warehouseName || "").filter(Boolean))],
      };

  // how it was sold: each confirmation that left / was reserved for a sale (Purchase Booking), each sold lot part (Local Purchase)
  const sales: LifeSale[] = [];
  for (const r of rows) {
    if (isLocal) {
      if (r.stage !== "sold") continue;
      sales.push({ key: r.id, entry: r.transferNo || r.lineKey || "", date: null, customer: r.customerName || "", quantity: n(r.quantity), unit: r.unit, gross: n(r.grossWeight) || null, net: n(r.netWeight) || null, kind: "", status: "sold" });
      continue;
    }
    if (!r.transferId) continue;
    if (r.stage !== "sold" && r.stage !== "reserved" && !r.customerName && !r.salesOrderNo) continue;
    const w = lineWeight(r.lineKey);
    sales.push({
      key: r.id,
      entry: [r.transferNo, r.salesOrderNo, r.documentRef].filter(Boolean).join(" · "),
      date: r.issuedAt || r.confirmedAt,
      customer: r.customerName || "",
      quantity: n(r.quantity),
      unit: r.unit,
      gross: w ? share(w.gross, n(r.quantity), bookedOf(r.lineKey)) : null,
      net: w ? share(w.net, n(r.quantity), bookedOf(r.lineKey)) : null,
      kind: r.issueType || r.destinationType || "",
      status: r.stage === "sold" ? (r.issuedAt ? "issued" : "sold") : r.stage === "reserved" ? "reserved" : "confirmed",
    });
  }
  sales.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  const movements = isLocal ? events.filter((e) => e.type === "lot_move" || e.type === "booking") : [];
  return { rows, head, goods, loadings, stock, sales, movements };
}
