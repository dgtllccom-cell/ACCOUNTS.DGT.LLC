/**
 * Warehouse Stock Register — bill view model (display only, pure, no I/O).
 *
 * Shapes an already-read BillDetail into what the bill view and its A4 print show:
 *   - loadings grouped exactly like the loading entries of the bill (one row per loading, its containers / trucks under it);
 *   - the goods summary (purchased, loaded per loading, loaded so far, not loaded);
 *   - the three summary cards (purchased · as of today · sold & remaining).
 * Nothing here writes stock or changes a stock formula: every figure is a sum of rows the page also shows,
 * so the cards always reconcile with the tables.
 */

import type { BillDetail, GoodsLine, LaneSummary, SaleSummary } from "@/lib/stock/register-detail";

const DASH = "—";
const key = (v: unknown) => String(v ?? "").trim().toLowerCase();
const known = (v: string | undefined | null) => Boolean(v && v.trim() && v.trim() !== DASH);

export type UnitQty = { unit: string; qty: number };
export type LoadState = "received" | "on_the_way" | "pending";
export type GroupState = "received" | "partly_received" | "on_the_way" | "pending";

/** Same rule the register already uses for counted loads (billQuantityGroups): draft / pending / cancelled rows are not loaded stock. */
export const isLiveLoad = (load: Pick<LaneSummary, "status">) => !/draft|pending|cancel|void|reject/i.test(load.status);
const isLiveSale = (sale: Pick<SaleSummary, "status">) => !/draft|cancel|void|reject/i.test(sale.status);

/** A zero-quantity pending header saved by the booking transfer (no container, truck or B/L) is not a loading entry. */
export function isPlaceholderLoad(load: LaneSummary): boolean {
  return !isLiveLoad(load) && !(load.qty ?? 0) && !known(load.container) && !known(load.truck) && !known(load.bl);
}

const RECEIVED = /receiv|arriv|deliver|unload|in_stock|instock|warehouse|stocked|complet|clear|transferred/i;
export function loadState(load: LaneSummary): LoadState {
  if (!isLiveLoad(load)) return "pending";
  if (known(load.receivedAt)) return "received";
  if ([load.status, load.shipmentStatus, load.disposition].some((v) => known(v) && RECEIVED.test(String(v)))) return "received";
  return "on_the_way";
}

export function addQty(list: UnitQty[], unit: string, qty: number | null | undefined): UnitQty[] {
  if (qty === null || qty === undefined || !Number.isFinite(qty)) return list;
  const at = list.find((x) => key(x.unit) === key(unit));
  if (at) at.qty += qty;
  else list.push({ unit, qty });
  return list;
}
const sumKnown = (values: (number | null | undefined)[]): number | null => {
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
};
export const minusQty = (a: UnitQty[], b: UnitQty[]): UnitQty[] => {
  const out = a.map((x) => ({ ...x }));
  for (const y of b) addQty(out, y.unit, -y.qty);
  return out;
};
export const qtyOf = (list: UnitQty[], unit: string) => list.find((x) => key(x.unit) === key(unit))?.qty ?? 0;

export type LoadingGroup = {
  key: string;
  index: number;
  date: string;
  loadingNo: string;
  containers: number;
  trucks: number;
  qty: UnitQty[];
  liveQty: UnitQty[];
  gross: number | null;
  net: number | null;
  from: string;
  to: string;
  state: GroupState;
  children: LaneSummary[];
};

/**
 * A booking loading record often carries no unit of its own; when the bill has exactly one unit, its loads are in that unit.
 * Display only — the stock register's own quantity groups are not touched.
 */
export function fillLoadUnits(loads: LaneSummary[], goods: Pick<GoodsLine, "unit">[]): LaneSummary[] {
  const units = [...new Map(goods.filter((g) => g.unit).map((g) => [key(g.unit), g.unit])).values()];
  if (units.length !== 1) return loads;
  return loads.map((l) => (l.unit ? l : { ...l, unit: units[0] }));
}

const groupKeyOf = (load: LaneSummary) =>
  load.batchKey ? `batch:${key(load.batchKey)}` : known(load.bl) ? `bl:${key(load.bl)}` : `id:${load.id}`;
const joinUnique = (values: string[]) => [...new Set(values.filter(known))].join(" · ") || DASH;

/** One row per loading entry (saved batch, else one B/L, else the single entry), in loading order. */
export function groupBillLoadings(loads: LaneSummary[]): LoadingGroup[] {
  const byKey = new Map<string, LaneSummary[]>();
  for (const load of loads) {
    if (isPlaceholderLoad(load)) continue;
    const k = groupKeyOf(load);
    byKey.set(k, [...(byKey.get(k) ?? []), load]);
  }
  const groups = [...byKey.entries()].map(([k, children]) => {
    const sorted = [...children].sort((a, b) => a.loadingDate.localeCompare(b.loadingDate) || a.loadingNo.localeCompare(b.loadingNo) || a.id.localeCompare(b.id));
    const states = sorted.filter(isLiveLoad).map(loadState);
    const state: GroupState = !states.length ? "pending"
      : states.every((s) => s === "received") ? "received"
      : states.some((s) => s === "received") ? "partly_received" : "on_the_way";
    const batchNo = sorted.find((c) => known(c.batchNo))?.batchNo;
    const first = sorted[0];
    const numbers = sorted.map((c) => c.loadingNo).filter(known).sort();
    const loadingNo = known(batchNo) ? String(batchNo)
      : numbers.length > 1 ? `${numbers[0]} … ${numbers[numbers.length - 1]}` : numbers[0] ?? first.loadingNo;
    return {
      key: k,
      index: 0,
      date: sorted.map((c) => c.loadingDate).filter(known).sort()[0] ?? DASH,
      loadingNo,
      containers: new Set(sorted.map((c) => c.container).filter(known).map(key)).size,
      trucks: new Set(sorted.map((c) => c.truck).filter(known).map(key)).size,
      qty: sorted.reduce<UnitQty[]>((list, c) => addQty(list, c.unit, c.qty), []),
      liveQty: sorted.filter(isLiveLoad).reduce<UnitQty[]>((list, c) => addQty(list, c.unit, c.qty), []),
      gross: sumKnown(sorted.map((c) => c.gross)),
      net: sumKnown(sorted.map((c) => c.net)),
      from: joinUnique(sorted.map((c) => c.loadingPort)),
      to: joinUnique(sorted.map((c) => c.receivingPort)),
      state,
      children: sorted,
    };
  });
  groups.sort((a, b) => a.date.localeCompare(b.date) || a.loadingNo.localeCompare(b.loadingNo) || a.key.localeCompare(b.key));
  return groups.map((g, i) => ({ ...g, index: i + 1 }));
}

export type GoodsSummaryRow = {
  goodsName: string;
  brand: string;
  size: string;
  unit: string;
  purchased: number | null;
  perLoading: number[];
  loaded: number;
  notLoaded: number | null;
  /** true for loads that could not be matched to one goods line of a multi-line bill */
  unmatched?: boolean;
};

/** Goods name, brand, size; loaded per loading entry (live loads only) summed into loaded so far; not loaded = purchased − loaded. */
export function goodsLoadingSummary(goods: GoodsLine[], groups: LoadingGroup[]): GoodsSummaryRow[] {
  const lineFor = (load: LaneSummary): number => {
    if (goods.length === 1) return 0;
    const byName = goods.map((g, i) => ({ g, i })).filter(({ g }) => key(g.goodsName) === key(load.goodsName));
    const byUnit = byName.filter(({ g }) => !g.unit || !load.unit || key(g.unit) === key(load.unit));
    return byUnit.length === 1 ? byUnit[0].i : -1;
  };
  const rows: GoodsSummaryRow[] = goods.map((g) => ({
    goodsName: g.goodsName, brand: g.brand ?? DASH, size: g.size ?? DASH, unit: g.unit,
    purchased: g.qty, perLoading: groups.map(() => 0), loaded: 0, notLoaded: null,
  }));
  const unmatched: GoodsSummaryRow = { goodsName: DASH, brand: DASH, size: DASH, unit: "", purchased: null, perLoading: groups.map(() => 0), loaded: 0, notLoaded: null, unmatched: true };
  const units = new Set<string>();
  groups.forEach((group, gi) => {
    for (const load of group.children.filter(isLiveLoad)) {
      if (load.qty === null) continue;
      const at = lineFor(load);
      const row = at >= 0 ? rows[at] : unmatched;
      if (at < 0) units.add(load.unit);
      row.perLoading[gi] += load.qty;
      row.loaded += load.qty;
    }
  });
  for (const row of rows) row.notLoaded = row.purchased === null ? null : row.purchased - row.loaded;
  if (unmatched.loaded) {
    unmatched.unit = units.size === 1 ? [...units][0] : "";
    rows.push(unmatched);
  }
  return rows;
}

export type BillSummaryCards = {
  purchased: { qty: UnitQty[]; gross: number | null; net: number | null };
  loaded: UnitQty[];
  received: UnitQty[];
  onTheWay: UnitQty[];
  notLoaded: UnitQty[];
  withCustomers: UnitQty[];
  sold: UnitQty[];
  shortage: UnitQty[];
  remaining: UnitQty[];
  /** the stock register's own remaining figure, when it holds a complete lot record for every unit */
  stockRemaining: UnitQty[] | null;
};

const DELIVERED = /deliver|dispatch|issue|complet|ship/i;
const NOT_DELIVERED = /un|not|pend|partial_pend/i;
const saleLines = (sale: SaleSummary): { unit: string; qty: number | null }[] =>
  sale.quantityLines?.length ? sale.quantityLines : [{ unit: sale.unit, qty: sale.qty }];

/**
 * The three cards. Identities that always hold (per unit):
 *   loaded = received + on the way;  not loaded = purchased − loaded;  remaining = purchased − sold − shortage.
 */
export function billSummaryCards(detail: Pick<BillDetail, "goods" | "loads" | "sales" | "quantityGroups">): BillSummaryCards {
  const purchasedQty = detail.goods.reduce<UnitQty[]>((list, g) => addQty(list, g.unit, g.qty), []);
  const live = fillLoadUnits(detail.loads, detail.goods).filter((l) => !isPlaceholderLoad(l) && isLiveLoad(l));
  const loaded = live.reduce<UnitQty[]>((list, l) => addQty(list, l.unit, l.qty), []);
  const received = live.filter((l) => loadState(l) === "received").reduce<UnitQty[]>((list, l) => addQty(list, l.unit, l.qty), []);
  const onTheWay = live.filter((l) => loadState(l) !== "received").reduce<UnitQty[]>((list, l) => addQty(list, l.unit, l.qty), []);
  const sales = (detail.sales ?? []).filter(isLiveSale);
  const sold = sales.flatMap(saleLines).reduce<UnitQty[]>((list, l) => addQty(list, l.unit, l.qty), []);
  const withCustomers = sales.filter((s) => DELIVERED.test(s.deliveryStatus) && !NOT_DELIVERED.test(s.deliveryStatus))
    .flatMap(saleLines).reduce<UnitQty[]>((list, l) => addQty(list, l.unit, l.qty), []);
  const shortage = (detail.quantityGroups ?? []).reduce<UnitQty[]>((list, g) => (g.shortage ? addQty(list, g.unit, g.shortage) : list), []);
  const groups = detail.quantityGroups ?? [];
  const stockRemaining = groups.length && groups.every((g) => g.remaining !== null)
    ? groups.map((g) => ({ unit: g.unit, qty: g.remaining as number })) : null;
  for (const list of [loaded, received, onTheWay, sold, withCustomers, shortage]) {
    for (const p of purchasedQty) if (!list.some((x) => key(x.unit) === key(p.unit))) list.push({ unit: p.unit, qty: 0 });
  }
  return {
    purchased: { qty: purchasedQty, gross: sumKnown(detail.goods.map((g) => g.gross)), net: sumKnown(detail.goods.map((g) => g.net)) },
    loaded, received, onTheWay,
    notLoaded: minusQty(purchasedQty, loaded).filter((x) => purchasedQty.some((p) => key(p.unit) === key(x.unit))),
    withCustomers, sold, shortage,
    remaining: minusQty(minusQty(purchasedQty, sold), shortage).filter((x) => purchasedQty.some((p) => key(p.unit) === key(x.unit))),
    stockRemaining,
  };
}

export const fmtNum = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? DASH : n.toLocaleString("en-US", { maximumFractionDigits: 3 });

/** "700 CARTONS · 10 BAGS" — units are data, shown as recorded. */
export function qtyText(list: UnitQty[], unitLabel: (u: string) => string = (u) => u): string {
  if (!list.length) return DASH;
  return [...list].sort((a, b) => a.unit.localeCompare(b.unit)).map((x) => `${fmtNum(x.qty)}${x.unit ? ` ${unitLabel(x.unit)}` : ""}`).join(" · ");
}

export function billLinks(detail: Pick<BillDetail, "billType" | "id" | "purchaseNo">) {
  return detail.billType === "booking"
    ? { bill: `/dashboard/purchase/purchase-order/view?id=${encodeURIComponent(detail.id)}`,
        loading: `/dashboard/purchase/loading-form?purchaseOrderNo=${encodeURIComponent(detail.purchaseNo)}` }
    : { bill: `/dashboard/purchase/local-purchase/${encodeURIComponent(detail.id)}`,
        loading: "/dashboard/purchase/local-purchase-loading" };
}
