/**
 * Stock pipeline — full detail of ONE bill (owner 27-Dec-2026: click a bill → centered A4 detail form).
 *
 * PURE and READ-ONLY: it regroups the SAME scoped Stock Journal rows that `buildBillPipelines` turns into the bill's table line,
 * so the detail always adds up to that line:
 *   Σ goods booked      = line Booked
 *   Σ loadings qty      = line Loaded           (one row per loading × container; booking rows → one "Not loaded yet" row = Not loaded)
 *   Σ on-the-way part   = line On the way
 *   Σ received part     = line Received
 *   Σ sold lines        = line Sold
 * Nothing here writes, posts or keeps stock (docs/stock-journal.md).
 */
import { buildBillPipelines, loadingKeyOf, rowWeight, type BillPipeline, type LotRow } from "@/lib/stock-journal/lot-reports";

const EPS = 0.0001;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (v: unknown) => String(v ?? "").trim();
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);
const q4 = (v: number) => Math.round(v * 10000) / 10000;
const RECEIVED = new Set(["receiving", "ready", "available", "reserved", "sold"]);

export type BillGoodsLine = {
  key: string;
  goods: string;
  size: string;
  brand: string;
  origin: string;
  unit: string;
  lotNo: string;
  booked: number;
  gross: number;
  net: number;
};

export type BillLoadingStatus = "received" | "on_the_way" | "part" | "not_loaded";

export type BillLoadingLine = {
  key: string;
  /** loading record no. ("" for a local purchase / not loaded yet) */
  loadingNo: string;
  loadingDate: string | null;
  blNumber: string;
  container: string;
  transportMode: string;
  goods: string;
  qty: number;
  onTheWay: number;
  received: number;
  gross: number;
  net: number;
  loadingPlace: string;
  receivingPlace: string;
  /** the day it reached us (received) — or, while on the way, the expected arrival in `expected` */
  reachedAt: string | null;
  expected: string | null;
  status: BillLoadingStatus;
  localPurchase: boolean;
};

export type BillSoldLine = {
  key: string;
  entryNo: string;
  date: string | null;
  customer: string;
  container: string;
  goods: string;
  qty: number;
};

export type BillDetail = {
  pipeline: BillPipeline;
  supplier: string;
  countryName: string;
  branchName: string;
  goods: BillGoodsLine[];
  loadings: BillLoadingLine[];
  sold: BillSoldLine[];
  totals: { booked: number; loaded: number; notLoaded: number; onTheWay: number; received: number; sold: number; gross: number; net: number };
};

/** Full detail of one bill (`rows` = every scoped row; only rows of `sourceId` are used). */
export function buildBillDetail(rows: LotRow[], sourceId: string, lotNoOf?: (r: LotRow) => string): BillDetail | null {
  const rs = rows.filter((r) => r.sourceId === sourceId);
  if (!rs.length) return null;
  const pipeline = buildBillPipelines(rs, lotNoOf)[0];
  const f = rs[0];

  // goods — one line per bill line (booked = the line's booked quantity, exactly as the pipeline counts it)
  const goodsMap = new Map<string, BillGoodsLine>();
  for (const r of rs) {
    const key = r.lineKey || r.id;
    const isStock = r.stage !== "booking" && n(r.quantity) > EPS;
    const lot = lotNoOf && isStock ? lotNoOf(r) : "";
    const cur = goodsMap.get(key);
    if (!cur) {
      const pb = r.sourceType === "purchase_booking";
      goodsMap.set(key, {
        key, goods: clean(r.productName), size: clean(r.size), brand: clean(r.brand), origin: clean(r.origin), unit: clean(r.unit), lotNo: lot,
        booked: n(r.bookedQuantity),
        // Purchase Booking rows carry the weight of the whole booked line; Local Purchase rows carry their own share (summed below)
        gross: pb ? n(r.grossWeight) : 0, net: pb ? n(r.netWeight) : 0,
      });
    } else if (!cur.lotNo && lot) cur.lotNo = lot;
    if (r.sourceType !== "purchase_booking") {
      const g = goodsMap.get(key)!;
      g.gross += n(r.grossWeight);
      g.net += n(r.netWeight);
    }
  }
  const goods = [...goodsMap.values()].map((g) => ({ ...g, booked: q4(g.booked) }));

  // loadings — one row per loading × container (local purchase: per row); booked-not-loaded → one row
  const stock = rs.filter((r) => r.stage !== "booking" && n(r.quantity) > EPS);
  const groups = new Map<string, LotRow[]>();
  for (const r of stock) {
    const k = r.sourceType === "purchase_booking" ? `${loadingKeyOf(r)}|${clean(r.truckOrContainer)}` : `LP|${r.id}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  const loadings: BillLoadingLine[] = [];
  for (const [key, g] of groups) {
    const a = g[0];
    const ld = g.find((r) => r.loadingDetail)?.loadingDetail ?? null;
    const qty = q4(g.reduce((s, r) => s + n(r.quantity), 0));
    const onTheWay = q4(g.filter((r) => r.stage === "transit").reduce((s, r) => s + n(r.quantity), 0));
    const received = q4(g.filter((r) => RECEIVED.has(r.stage)).reduce((s, r) => s + n(r.quantity), 0));
    const w = g.reduce((acc, r) => { const x = rowWeight(r, n(r.quantity)); return { gross: acc.gross + x.gross, net: acc.net + x.net }; }, { gross: 0, net: 0 });
    const local = a.sourceType !== "purchase_booking";
    const firstConfirmed = g.map((r) => day(r.confirmedAt)).filter(Boolean).sort()[0] ?? null;
    loadings.push({
      key,
      loadingNo: clean(a.loadingRecordNo),
      loadingDate: local ? day(a.date) : day(ld?.loadedAt || ld?.departureDate || a.date),
      blNumber: clean(a.blNumber),
      container: clean(a.truckOrContainer),
      transportMode: clean(ld?.transportMode),
      goods: [...new Set(g.map((r) => clean(r.productName)).filter(Boolean))].join(" · "),
      qty, onTheWay, received,
      gross: w.gross, net: w.net,
      loadingPlace: clean(ld?.loadingPlace),
      receivingPlace: clean(ld?.receivingPlace) || (local ? clean(a.warehouseName) : ""),
      reachedAt: received > EPS ? (local ? day(a.date) : day(ld?.receivedAt) || firstConfirmed) : null,
      expected: onTheWay > EPS ? day(ld?.arrivalDate) : null,
      status: onTheWay <= EPS ? "received" : received <= EPS ? "on_the_way" : "part",
      localPurchase: local,
    });
  }
  loadings.sort((x, y) => String(x.loadingDate || "9999").localeCompare(String(y.loadingDate || "9999")) || x.loadingNo.localeCompare(y.loadingNo) || x.container.localeCompare(y.container));
  if (pipeline.notLoaded > EPS) {
    loadings.push({
      key: "NOT_LOADED", loadingNo: "", loadingDate: null, blNumber: "", container: "", transportMode: "",
      goods: [...new Set(rs.filter((r) => r.stage === "booking").map((r) => clean(r.productName)).filter(Boolean))].join(" · "),
      qty: pipeline.notLoaded, onTheWay: 0, received: 0, gross: 0, net: 0, loadingPlace: "", receivingPlace: "", reachedAt: null, expected: null,
      status: "not_loaded", localPurchase: false,
    });
  }

  // sold / out lines
  const sold: BillSoldLine[] = stock.filter((r) => r.stage === "sold").map((r) => ({
    key: r.id,
    entryNo: clean(r.salesOrderNo) || clean(r.documentRef) || clean(r.transferNo) || "—",
    date: day(r.issuedAt || r.confirmedAt || r.date),
    customer: clean(r.customerName),
    container: clean(r.truckOrContainer),
    goods: clean(r.productName),
    qty: q4(n(r.quantity)),
  })).sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")));

  const loadedRows = loadings.filter((l) => l.status !== "not_loaded");
  return {
    pipeline,
    supplier: clean(f.supplierName),
    countryName: clean(f.countryName),
    branchName: clean(f.branchName),
    goods,
    loadings,
    sold,
    totals: {
      booked: q4(goods.reduce((s, g) => s + g.booked, 0)),
      loaded: q4(loadedRows.reduce((s, l) => s + l.qty, 0)),
      notLoaded: pipeline.notLoaded,
      onTheWay: q4(loadedRows.reduce((s, l) => s + l.onTheWay, 0)),
      received: q4(loadedRows.reduce((s, l) => s + l.received, 0)),
      sold: q4(sold.reduce((s, l) => s + l.qty, 0)),
      gross: goods.reduce((s, g) => s + g.gross, 0),
      net: goods.reduce((s, g) => s + g.net, 0),
    },
  };
}
