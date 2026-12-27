/**
 * P/S Journal — Lot Stock Report (v4 layout, owner 27-Dec-2026). PURE and DISPLAY ONLY.
 *
 * Reads the lot detail figures (buildPsLotDetailView + summarizeLotQuantityFlow) and shapes them for:
 *   - the 4 compact top cards (Total purchased · Received · On the way · Sold / balance) — they reconcile by construction:
 *       total   = received + on the way + not loaded yet
 *       balance = total − sold − loss/transfer        (= the lot's own Purchase − Sales balance)
 *   - the bill header strip (one line per purchase bill of the lot),
 *   - the "+" expander of a purchased row: one row per loading entry (loading records of a Purchase Booking, or the
 *     warehouse-in moves of a Local Purchase),
 *   - the sold items: RED while a sale is only booked (no loading / dispatch yet), GREEN once its loading is done.
 * Nothing here changes what counts as purchased, sold or remaining.
 */
import {
  collectPurchaseArrivalLines,
  localPurchaseLines,
  normalizeStockUnit,
  type PsArrivalLineStatus,
  type PsBillInfo,
  type PsLotFlowFigure,
  type PsLotQuantityFlow,
  type PsPurchasedDetailItem,
  type PsSaleItem,
} from "@/lib/stock/ps-journal-model";

const EPS = 1e-6;
const q4 = (v: number) => Math.round(v * 10000) / 10000;

const clean = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "—" ? "" : t;
};

function minus(a: PsLotFlowFigure, ...rest: PsLotFlowFigure[]): PsLotFlowFigure {
  const qty: Record<string, number> = { ...a.qty };
  let grossKg = a.grossKg;
  let netKg = a.netKg;
  for (const b of rest) {
    for (const [u, v] of Object.entries(b.qty)) qty[u] = q4((qty[u] ?? 0) - v);
    grossKg = q4(grossKg - b.grossKg);
    netKg = q4(netKg - b.netKg);
  }
  for (const [u, v] of Object.entries(qty)) if (Math.abs(v) < EPS) delete qty[u];
  return { qty, grossKg, netKg };
}

export interface PsLotTopCards {
  /** 1 — everything purchased on this lot (booked) */
  total: PsLotFlowFigure;
  /** 2 — reached us (warehouse / port) */
  received: PsLotFlowFigure;
  /** 3 — loaded, still on the way to us */
  onTheWay: PsLotFlowFigure;
  /** part of total not loaded yet (still with the supplier) */
  notLoaded: PsLotFlowFigure;
  /** 4 — sold (issued / with customers) */
  sold: PsLotFlowFigure;
  lossAndTransfer: PsLotFlowFigure;
  /** 4 — remaining balance = total − sold − loss/transfer */
  balance: PsLotFlowFigure;
}

export function lotTopCards(flow: PsLotQuantityFlow): PsLotTopCards {
  return {
    total: flow.booked,
    received: flow.received,
    onTheWay: flow.inTransit,
    notLoaded: flow.notLoaded,
    sold: flow.sold,
    lossAndTransfer: flow.lossAndTransfer,
    balance: minus(flow.booked, flow.sold, flow.lossAndTransfer),
  };
}

/** One line per purchase bill of the lot (a bill split over several rows shows once). */
export interface PsLotBillLine {
  key: string;
  sourceKind: PsPurchasedDetailItem["sourceKind"];
  entryType: string;
  billNo: string;
  manualBillNo: string;
  date: string | null;
  serials: PsBillInfo["serials"];
  supplierNo: string;
  supplierName: string;
  purchaseAccountNo: string;
  purchaseAccountName: string;
  currency: string;
  amount: number | null;
  finalCurrency: string;
  finalAmount: number | null;
  first: PsPurchasedDetailItem;
}

export function lotBillLines(purchasedItems: PsPurchasedDetailItem[]): PsLotBillLine[] {
  const out = new Map<string, PsLotBillLine>();
  for (const p of purchasedItems) {
    if (p.sourceKind === "unlinked_sale") continue;
    const key = p.purchaseBillId ? `${p.sourceKind}:${p.purchaseBillId}` : p.chunkId;
    if (out.has(key)) continue;
    const b = p.bill;
    const lp = p.localPurchase;
    out.set(key, {
      key,
      sourceKind: p.sourceKind,
      entryType: p.entryType,
      billNo: b?.billNo || p.purchaseBillNo || p.entryRef,
      manualBillNo: b?.manualBillNo || lp?.manualBillNo || "",
      date: b?.date ?? p.date,
      serials: b?.serials ?? { global: null, country: null, branch: null, bill: clean(p.purchaseBillNo) || null },
      supplierNo: clean(lp?.sellerAccountNo) || clean(p.supplierAccountNo),
      supplierName: clean(lp?.sellerAccountName) || clean(p.supplierName),
      purchaseAccountNo: clean(p.purchaseAccountNo),
      purchaseAccountName: clean(p.purchaseAccountName),
      currency: b?.currency ?? "",
      amount: b?.amount ?? null,
      finalCurrency: b?.finalCurrency ?? "",
      finalAmount: b?.finalAmount ?? null,
      first: p,
    });
  }
  return [...out.values()];
}

export type PsLoadingEntryStatus = PsArrivalLineStatus | "in_warehouse";

/** One loading entry of a purchased row (the "+" expander). */
export interface PsLoadingEntryRow {
  key: string;
  status: PsLoadingEntryStatus;
  loadingNo: string;
  loadingDate: string | null;
  /** truck no., else the container / carrier name of the booking with size × count */
  truck: string;
  containerNos: string[];
  seals: string[];
  containerSize: string;
  blNo: string;
  vessel: string;
  from: string;
  to: string;
  unit: string;
  /** null = planned (no quantity loaded yet) */
  qty: number | null;
  grossKg: number | null;
  netKg: number | null;
  receivedDate: string | null;
  expectedDate: string | null;
  inTransitQty: number;
}

const uniq = (xs: string[]) => [...new Set(xs.map((x) => clean(x)).filter(Boolean))];

/** All loading entries of ONE purchased row: Purchase Booking → loading records; Local Purchase → warehouse-in moves. */
export function purchaseLoadingEntries(item: PsPurchasedDetailItem): PsLoadingEntryRow[] {
  const unit = normalizeStockUnit(item.unit);
  if (item.sourceKind === "local_purchase" || item.sourceKind === "opening_stock") {
    const lp = item.localPurchase;
    return localPurchaseLines([item]).map((l) => ({
      key: l.key,
      status: "in_warehouse" as const,
      loadingNo: clean(l.transferNo) || clean(item.loadingNo) || clean(lp?.billNo) || item.entryRef,
      loadingDate: lp?.loadingDate ?? l.date ?? item.date,
      truck: [clean(l.truckNo), clean(lp?.driverName)].filter(Boolean).join(" · "),
      containerNos: uniq(item.containers.map((c) => c.containerNo)).filter((c) => c !== clean(l.truckNo)),
      seals: uniq(item.containers.map((c) => c.seal)),
      containerSize: "",
      blNo: "",
      vessel: clean(lp?.shipmentType),
      from: clean(lp?.sellerAccountName) || clean(item.supplierName),
      to: clean(l.warehouseName),
      unit,
      qty: l.qty,
      grossKg: l.grossKg,
      netKg: l.netKg,
      receivedDate: l.date,
      expectedDate: null,
      inTransitQty: 0,
    }));
  }
  return collectPurchaseArrivalLines([item], item).map((l) => {
    const planned = l.status === "planned";
    const notLoaded = l.status === "not_loaded";
    const size = clean(l.containerSize) || uniq(l.containers.map((c) => c.size))[0] || "";
    const truck =
      clean(l.truckNo) ||
      (planned && clean(l.containerName)
        ? `${clean(l.containerName)}${size ? ` · ${size}` : ""}${l.containerCount && l.containerCount > 1 ? ` × ${l.containerCount}` : ""}`
        : "");
    return {
      key: l.key,
      status: l.status,
      loadingNo: l.loadingNo,
      loadingDate: l.loadingDate,
      truck,
      containerNos: uniq(l.containers.map((c) => c.containerNo)),
      seals: uniq([...l.containers.map((c) => c.seal), clean(l.sealNo)]),
      containerSize: size,
      blNo: l.blNo,
      vessel: clean(l.vesselName),
      from: l.loadingPlace,
      to: l.receivingPlace || l.warehouseName,
      unit,
      qty: planned ? null : l.qty,
      grossKg: planned ? null : l.grossKg,
      netKg: planned ? null : l.netKg,
      receivedDate: notLoaded ? null : l.receivedDate,
      expectedDate: l.expectedArrivalDate,
      inTransitQty: l.inTransitQty,
    };
  });
}

/** RED = booked (sales booking / local sale entered, no loading or dispatch yet) · GREEN = loading done / dispatched / delivered. */
export type PsSaleLoadState = "booked" | "loaded";

export function saleLoadState(si: Pick<PsSaleItem, "customerStage" | "loadingId" | "containers" | "loadings">): PsSaleLoadState {
  if (si.customerStage === "delivered" || si.customerStage === "on_way_to_customer") return "loaded";
  if (si.loadingId) return "loaded";
  // containers only exist on a sale once a sales loading record (container / truck) was saved for it
  if ((si.containers ?? []).length > 0) return "loaded";
  if ((si.loadings ?? []).some((l) => (l.containers ?? []).length > 0)) return "loaded";
  return "booked";
}

/** One loading entry of a sale (the "+" expander of a sold row). */
export interface PsSaleLoadingRow {
  key: string;
  loadingNo: string;
  loadingDate: string | null;
  containerNo: string;
  seal: string;
  size: string;
  blNo: string;
  takenFrom: string;
  warehouseName: string;
  warehouseId: string | null;
  unit: string;
  qty: number;
  grossKg: number;
  netKg: number;
  receivedDate: string | null;
}

export function saleLoadingEntries(si: PsSaleItem): PsSaleLoadingRow[] {
  const unit = normalizeStockUnit(si.unit);
  const loadings = si.loadings ?? [];
  const firstLd = loadings[0];
  const containers = si.containers ?? [];
  if (containers.length > 0) {
    return containers.map((c, i) => ({
      key: `${si.id}:c${i}`,
      loadingNo: clean(c.loadingNo) || clean(si.loadingNo) || "",
      loadingDate: c.loadingDate ?? null,
      containerNo: clean(c.containerNo),
      seal: clean(c.seal),
      size: clean(c.size),
      blNo: clean(c.blNo) || clean(si.blNo),
      takenFrom: clean(firstLd?.takenFromPurchaseRef) || clean(si.linkedPurchaseNo),
      warehouseName: clean(firstLd?.warehouseName) || clean(si.warehouseName),
      warehouseId: firstLd?.warehouseId ?? si.warehouseId ?? null,
      unit: normalizeStockUnit(c.unit || unit),
      qty: c.qty,
      grossKg: c.grossKg,
      netKg: c.netKg,
      receivedDate: c.receivedDate ?? null,
    }));
  }
  return loadings.map((ld, i) => ({
    key: `${si.id}:l${i}`,
    loadingNo: clean(si.loadingId ? si.loadingNo : "") || "",
    loadingDate: si.loadingId ? ld.date : null,
    containerNo: si.loadingId ? clean(ld.containerNo) : "",
    seal: "",
    size: "",
    blNo: si.loadingId ? clean(si.blNo) : "",
    takenFrom: clean(ld.takenFromPurchaseRef),
    warehouseName: clean(ld.warehouseName),
    warehouseId: ld.warehouseId,
    unit,
    qty: ld.qty,
    grossKg: ld.grossKg,
    netKg: ld.netKg,
    receivedDate: null,
  }));
}
