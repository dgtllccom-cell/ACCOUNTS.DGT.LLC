/**
 * Warehouse Stock Register: purchase-level view and the Destination & Re-Export register. Pure model, no database.
 *
 * Every figure comes from records the ERP already keeps. Nothing is stored here:
 *  - purchase bills and their lot entries come from the Stock Balance Report model (loadBalance): Purchase Booking AND Local Purchase,
 *    with brand, size, lot, purchased and remaining quantity and weights;
 *  - loading entries come from purchase_lane_loads (Purchase Booking and Local Purchase sources only, never sales loads);
 *  - stock transfer entries come from journal_stock_transfers (Stock Journal) and goods_transfers (Goods Transfer Journal).
 *
 * Destination register rule (no double count): a transfer entry is the destination of the goods it moved. A loading entry counts
 * only for what was NOT transferred out of it, under its lane disposition, or as In Transit when it has none.
 */
import type { BalanceBill } from "@/lib/services/stock-balance-report-service";
import { proportional } from "@/lib/stock-balance/model";

export type DestinationCategory = "warehouse" | "re_export" | "local_sale" | "in_transit" | "loading" | "hold";
export const DESTINATION_CATEGORIES: DestinationCategory[] = ["warehouse", "re_export", "local_sale", "in_transit", "loading", "hold"];

/** One purchase_lane_loads row (purchase sources only). */
export type RawLaneLoad = {
  id: string;
  source_type: string;
  source_id: string | null;
  purchase_order_id: string | null;
  local_purchase_id: string | null;
  /** Purchase Booking no. / Local Purchase journal no. */
  purchase_ref_no?: string | null;
  loading_record_no: string | null;
  loading_date: unknown;
  goods_name: string | null;
  loaded_quantity: unknown;
  unit: string | null;
  gross_weight: unknown;
  net_weight: unknown;
  disposition: string | null;
  transfer_destination: string | null;
  destination_text: string | null;
  lane_status: string | null;
  disposition_warehouse_name: string | null;
};

/** One stock transfer, from either journal. `destination` is journal_stock_transfers.destination_type or goods_transfers.purpose. */
export type RawTransfer = {
  id: string;
  journal: "stock" | "goods";
  transfer_no: string | null;
  purchase_order_id: string | null;
  local_purchase_id: string | null;
  loading_record_id: string | null;
  line_key: string | null;
  lot_ref: string | null;
  destination: string | null;
  status: string | null;
  quantity: unknown;
  unit: string | null;
  transfer_date: unknown;
  goods_name: string | null;
  warehouse_name: string | null;
  party_name: string | null;
};

export type Movement = {
  id: string;
  kind: "loading" | "transfer";
  refNo: string;
  date: string;
  goodsName: string;
  brand: string;
  size: string;
  lot: string;
  qty: number;
  unit: string;
  gross: number;
  net: number;
  category: DestinationCategory;
  destination: string;
  status: string;
  /** the loading record (booking) or local purchase (local) this loading came from */
  sourceId: string | null;
};

export type EntryRow = {
  id: string;
  entryNo: string;
  loadingDate: string;
  goodsName: string;
  brand: string;
  size: string;
  lot: string;
  lotName: string;
  lotNo: string;
  qty: number;
  unit: string;
  gross: number;
  net: number;
  loadedQty: number;
  loadedGross: number;
  loadedNet: number;
  destination: string;
  remaining: number;
  remainingGross: number;
  remainingNet: number;
  status: string;
};

export type PurchaseRow = {
  key: string;
  billType: "booking" | "local";
  billId: string;
  purchaseNo: string;
  manualNo: string;
  purchaseDate: string;
  countryName: string;
  branch: string;
  mainBranchCode: string;
  cityBranchCode: string;
  serials: {
    superAdmin: string;
    country: string;
    branch: string;
    entry: string;
  };
  buyerAccount: { name: string; number: string };
  supplierAccount: { name: string; number: string };
  goodsNames: string[];
  unit: string;
  qty: number;
  gross: number;
  net: number;
  loadedQty: number;
  loadedGross: number;
  loadedNet: number;
  loadingDate: string;
  remaining: number;
  remainingGross: number;
  remainingNet: number;
  entries: EntryRow[];
  movements: Movement[];
};

export type DestinationRow = Movement & { purchaseNo: string; purchaseDate: string; billType: "booking" | "local"; branch: string };

/** Current lot slots, not historical transfer quantities. A null slot marks a managed lot with no positive positions. */
export type CurrentLotPosition = {
  local_purchase_id: string; lot_ref: string; slot_id: string | null; state: string | null;
  quantity: unknown; purchased_quantity: unknown; unit: string; goods_name: string;
  gross_weight_kg: unknown; net_weight_kg: unknown; warehouse_name: string | null;
  location_label: string | null; transfer_no: string | null; position_date: unknown;
};

/** Sanitized endpoint-only projection, without the source bill's ID or details. */
export type ReceivedLotPosition = Pick<CurrentLotPosition,
  "lot_ref" | "quantity" | "purchased_quantity" | "unit" | "goods_name" |
  "gross_weight_kg" | "net_weight_kg" | "warehouse_name" | "transfer_no" | "position_date"
> & { slot_id: string; state: "available" | "in_transit"; purchase_no: string | null };

export type DestinationGroup = {
  category: DestinationCategory;
  destination: string;
  qty: number;
  gross: number;
  net: number;
  rows: DestinationRow[];
};

const DASH = "—";
const num = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const str = (v: unknown): string => String(v ?? "").trim();
const orDash = (v: unknown): string => str(v) || DASH;
function dateOnly(v: unknown): string {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return str(v).slice(0, 10);
}

/** Lane disposition, Stock Journal destination_type or Goods Transfer purpose -> destination category. */
export function categoryOf(value: string | null | undefined): DestinationCategory | null {
  switch (str(value)) {
    case "warehouse":
    case "own_warehouse":
    case "dgt_warehouse":
    case "third_party_warehouse":
      return "warehouse";
    case "re_export":
    case "export":
    case "export_customer":
    case "export_dgt_branch":
      return "re_export";
    case "sale_delivery":
    case "local_sales":
    case "local_sale":
    case "direct_sale":
      return "local_sale";
    case "continue_transit":
      return "in_transit";
    case "hold":
      return "hold";
    default:
      return null;
  }
}

/** Transfers that did not move goods (reversed, cancelled, returned or still a draft) are left out. */
export function isLiveTransfer(t: Pick<RawTransfer, "status">): boolean {
  return !["reversed", "cancelled", "returned", "draft"].includes(str(t.status));
}

function billKey(b: Pick<BalanceBill, "type" | "id">) {
  return `${b.type}:${b.id}`;
}

function laneBillKey(l: RawLaneLoad): string | null {
  if (l.source_type === "purchase_booking" && l.purchase_order_id) return `booking:${l.purchase_order_id}`;
  if (l.source_type === "local_purchase") return `local:${l.local_purchase_id || l.source_id}`;
  return null;
}

function transferBillKey(t: RawTransfer): string | null {
  if (t.purchase_order_id) return `booking:${t.purchase_order_id}`;
  if (t.local_purchase_id) return `local:${t.local_purchase_id}`;
  return null;
}

type Entry = BalanceBill["entries"][number];

/** The lot entry a transfer or loading came from: the loading record (+ line) for a booking, the lot for a local purchase. */
function entryFor(bill: BalanceBill, ref: { loadingRecordId?: string | null; lineKey?: string | null; lotRef?: string | null }): Entry | undefined {
  if (ref.loadingRecordId) {
    const own = bill.entries.filter((e) => e.loadingRecordId === ref.loadingRecordId);
    return (ref.lineKey ? own.find((e) => e.entryId.endsWith(`::${ref.lineKey}`)) : undefined) ?? own[0];
  }
  if (ref.lotRef) return bill.entries.find((e) => e.lotRef === ref.lotRef);
  return bill.type === "local" ? bill.entries[0] : undefined;
}

/**
 * Where the goods physically go: the disposition warehouse, else the lane's destination place. transfer_destination is NOT a place
 * (it names the next workflow queue, e.g. remaining_payment or general_purchase_expenses), so it is never shown as a destination.
 */
function laneDestination(l: RawLaneLoad): string {
  return str(l.disposition_warehouse_name) || str(l.destination_text) || DASH;
}

function loadingMovement(l: RawLaneLoad, entry: Entry | undefined): Movement {
  return {
    id: `lane:${l.id}`,
    kind: "loading",
    // a Local Purchase load has no loading record of its own: its journal number identifies it
    refNo: orDash(l.loading_record_no || l.purchase_ref_no),
    date: dateOnly(l.loading_date),
    goodsName: orDash(l.goods_name || entry?.goodsName),
    brand: orDash(entry?.brand),
    size: orDash(entry?.size),
    lot: orDash(entry?.lotNo),
    qty: num(l.loaded_quantity),
    unit: str(l.unit) || entry?.unit || "",
    gross: num(l.gross_weight),
    net: num(l.net_weight),
    category: categoryOf(l.disposition) ?? "in_transit",
    destination: laneDestination(l),
    status: str(l.disposition) || str(l.lane_status) || DASH,
    sourceId: l.source_id,
  };
}

function transferMovement(t: RawTransfer, entry: Entry | undefined): Movement | null {
  const category = categoryOf(t.destination);
  if (!category) return null;
  const qty = num(t.quantity);
  const p = entry?.purchased;
  return {
    id: `${t.journal}:${t.id}`,
    kind: "transfer",
    refNo: orDash(t.transfer_no),
    date: dateOnly(t.transfer_date),
    goodsName: orDash(t.goods_name || entry?.goodsName),
    brand: orDash(entry?.brand),
    size: orDash(entry?.size),
    lot: orDash(entry?.lotNo),
    qty,
    unit: str(t.unit) || entry?.unit || "",
    // a transfer row holds a quantity only: its weight is the lot entry's weight per unit, as in the Stock Balance Report
    gross: p ? proportional(p.gross, qty, p.qty) : 0,
    net: p ? proportional(p.net, qty, p.qty) : 0,
    category,
    destination: str(t.warehouse_name) || str(t.party_name) || DASH,
    status: orDash(t.status),
    sourceId: t.journal === "stock" ? t.loading_record_id : t.local_purchase_id,
  };
}

/**
 * One row per purchase bill (Purchase Booking and Local Purchase), each with its lot entries and every loading and transfer entry made from it.
 * `loadingDates` maps a loading record id to its loading date (Purchase Booking entries).
 */
export function buildPurchaseRows(
  bills: BalanceBill[],
  lanes: RawLaneLoad[],
  transfers: RawTransfer[],
  loadingDates: Record<string, string> = {}
): PurchaseRow[] {
  const lanesByBill = new Map<string, RawLaneLoad[]>();
  for (const l of lanes) {
    const k = laneBillKey(l);
    if (k) lanesByBill.set(k, [...(lanesByBill.get(k) ?? []), l]);
  }
  const transfersByBill = new Map<string, RawTransfer[]>();
  for (const t of transfers.filter((row) => row.journal === "goods" ? str(row.status) !== "draft" : isLiveTransfer(row))) {
    const k = transferBillKey(t);
    if (k) transfersByBill.set(k, [...(transfersByBill.get(k) ?? []), t]);
  }

  return bills.map((b) => {
    const key = billKey(b);
    const billLanes = lanesByBill.get(key) ?? [];
    const laneOfEntry = (e: Entry) =>
      b.type === "booking" ? billLanes.find((l) => l.source_id === e.loadingRecordId) : billLanes[0];

    const billLoadedQty = billLanes.reduce((s, l) => s + num(l.loaded_quantity), 0);
    const billLoadedGross = billLanes.reduce((s, l) => s + num(l.gross_weight), 0);
    const billLoadedNet = billLanes.reduce((s, l) => s + num(l.net_weight), 0);
    const billLoadingDates = billLanes.map((l) => dateOnly(l.loading_date)).filter(Boolean).sort().reverse();
    const billLatestLoadingDate = billLoadingDates[0] || "";

    const entries: EntryRow[] = b.entries.map((e) => {
      const lane = laneOfEntry(e);
      const loadingDate = (e.loadingRecordId && loadingDates[e.loadingRecordId]) || (lane ? dateOnly(lane.loading_date) : "");
      const loadedQty = lane ? num(lane.loaded_quantity) : (b.type === "local" ? e.purchased.qty : 0);
      const loadedGross = lane ? num(lane.gross_weight) : (b.type === "local" ? e.purchased.gross : 0);
      const loadedNet = lane ? num(lane.net_weight) : (b.type === "local" ? e.purchased.net : 0);

      return {
        id: e.entryId,
        entryNo: `Entry ${e.entryNo}`,
        loadingDate,
        goodsName: orDash(e.goodsName),
        brand: orDash(e.brand),
        size: orDash(e.size),
        lot: orDash(e.lotNo),
        lotName: orDash(e.lotName || e.lotNo),
        lotNo: orDash(e.lotRef || e.lotNo),
        qty: e.purchased.qty,
        unit: e.unit,
        gross: e.purchased.gross,
        net: e.purchased.net,
        loadedQty,
        loadedGross,
        loadedNet,
        destination: str(e.warehouseName) || (lane ? laneDestination(lane) : DASH),
        remaining: e.remaining.qty,
        remainingGross: e.remaining.gross,
        remainingNet: e.remaining.net,
        status: e.status,
      };
    });

    const movements: Movement[] = [
      ...billLanes.map((l) => loadingMovement(l, b.type === "booking" ? entryFor(b, { loadingRecordId: l.source_id }) : b.entries[0])),
      ...(transfersByBill.get(key) ?? [])
        .map((t) => transferMovement(t, entryFor(b, { loadingRecordId: t.loading_record_id, lineKey: t.line_key, lotRef: t.lot_ref })))
        .filter((m): m is Movement => m !== null),
    ].sort((x, y) => x.date.localeCompare(y.date) || x.refNo.localeCompare(y.refNo));

    const units = [...new Set(b.entries.map((e) => e.unit).filter(Boolean))];
    return {
      key,
      billType: b.type,
      billId: b.id,
      purchaseNo: b.billNo,
      manualNo: b.manualBillNo,
      purchaseDate: b.date ?? "",
      countryName: b.countryName,
      branch: b.branchFullLabel || b.branchName || DASH,
      mainBranchCode: str(b.mainBranchCode) || DASH,
      cityBranchCode: str(b.cityBranchCode) || DASH,
      serials: {
        superAdmin: str(b.serials?.superAdmin) || DASH,
        country: str(b.serials?.country) || DASH,
        branch: str(b.serials?.branch) || DASH,
        entry: str(b.serials?.entry) || DASH,
      },
      buyerAccount: {
        name: str(b.buyerAccountName) || (b.type === "local" ? "Local Purchase" : DASH),
        number: str(b.buyerAccountNo),
      },
      supplierAccount: {
        name: str(b.supplierAccountName || b.purchaseAccountName) || DASH,
        number: str(b.supplierAccountNo || b.purchaseAccountDetails),
      },
      goodsNames: [...new Set(b.entries.map((e) => e.goodsName).filter(Boolean))],
      unit: units.length === 1 ? units[0] : "",
      qty: b.totals.purchased.qty,
      gross: b.totals.purchased.gross,
      net: b.totals.purchased.net,
      loadedQty: b.type === "local" ? b.totals.purchased.qty : billLoadedQty,
      loadedGross: b.type === "local" ? b.totals.purchased.gross : billLoadedGross,
      loadedNet: b.type === "local" ? b.totals.purchased.net : billLoadedNet,
      loadingDate: billLatestLoadingDate || (entries[0]?.loadingDate ?? ""),
      remaining: b.totals.remaining.qty,
      remainingGross: b.totals.remaining.gross,
      remainingNet: b.totals.remaining.net,
      entries,
      movements,
    };
  });
}

/**
 * Destination & Re-Export register: every movement of every purchase, by destination category and destination name.
 * A loading entry counts only for its untransferred remainder (see the rule at the top of this file).
 */
export function buildDestinationGroups(
  purchases: PurchaseRow[],
  positions: CurrentLotPosition[] = [],
  receivedPositions: ReceivedLotPosition[] = [],
): DestinationGroup[] {
  const groups = new Map<string, DestinationGroup>();
  const positionsByBill = new Map<string, CurrentLotPosition[]>();
  for (const row of positions) {
    const group = positionsByBill.get(row.local_purchase_id);
    if (group) group.push(row);
    else positionsByBill.set(row.local_purchase_id, [row]);
  }
  const countedSlots = new Set<string>();
  const add = (p: Pick<PurchaseRow, "purchaseNo" | "purchaseDate" | "billType" | "branch">, m: Movement) => {
    const k = `${m.category}|${m.destination}`;
    const g = groups.get(k) ?? { category: m.category, destination: m.destination, qty: 0, gross: 0, net: 0, rows: [] };
    g.qty += m.qty;
    g.gross += m.gross;
    g.net += m.net;
    g.rows.push({ ...m, purchaseNo: p.purchaseNo, purchaseDate: p.purchaseDate, billType: p.billType, branch: p.branch });
    groups.set(k, g);
  };
  for (const p of purchases) {
    const current = p.billType === "local" ? positionsByBill.get(p.billId) : undefined;
    if (current) {
      for (const row of current) {
        const qty = num(row.quantity);
        if (!row.slot_id || qty <= 0 || countedSlots.has(row.slot_id)) continue;
        const category: DestinationCategory | null =
          row.state === "available" ? (row.warehouse_name ? "warehouse" : "hold") :
          row.state === "in_transit" ? "in_transit" : row.state === "loading" ? "loading" :
          row.state === "sold" ? "local_sale" : row.state === "exported" ? "re_export" : null;
        if (!category) continue; // Reservations are not available stock.
        countedSlots.add(row.slot_id);
        add(p, {
          id: `position:${row.slot_id}`, kind: row.state === "loading" ? "loading" : "transfer",
          refNo: orDash(row.transfer_no), date: dateOnly(row.position_date), goodsName: orDash(row.goods_name),
          brand: DASH, size: DASH, lot: row.lot_ref, qty, unit: row.unit,
          gross: proportional(num(row.gross_weight_kg), qty, num(row.purchased_quantity)),
          net: proportional(num(row.net_weight_kg), qty, num(row.purchased_quantity)),
          category, destination: str(row.warehouse_name || row.location_label) || DASH,
          status: orDash(row.state), sourceId: p.billId,
        });
      }
      continue; // A historical dispatch, correction, or receipt is never another available quantity.
    }
    const transfers = p.movements.filter((m) => m.kind === "transfer" && isLiveTransfer(m));
    for (const m of transfers) add(p, m);
    for (const m of p.movements.filter((x) => x.kind === "loading")) {
      // what was transferred out of this loading: by loading record (booking), or anything moved from the bill (local purchase)
      const moved = transfers
        .filter((t) => (p.billType === "local" ? true : Boolean(m.sourceId) && t.sourceId === m.sourceId))
        .reduce((sum, t) => sum + t.qty, 0);
      const rest = m.qty - moved;
      if (rest <= 1e-6) continue;
      add(p, rest === m.qty ? m : { ...m, qty: rest, gross: proportional(m.gross, rest, m.qty), net: proportional(m.net, rest, m.qty) });
    }
  }
  for (const row of receivedPositions) {
    const qty = num(row.quantity);
    if (!row.slot_id || qty <= 0 || countedSlots.has(row.slot_id)) continue;
    const category = row.state === "in_transit" ? "in_transit" : row.state === "available" && row.warehouse_name ? "warehouse" : null;
    if (!category) continue;
    countedSlots.add(row.slot_id);
    add({ purchaseNo: orDash(row.purchase_no), purchaseDate: "", billType: "local", branch: DASH }, {
      id: `position:${row.slot_id}`, kind: "transfer",
      refNo: orDash(row.transfer_no), date: dateOnly(row.position_date), goodsName: orDash(row.goods_name),
      brand: DASH, size: DASH, lot: row.lot_ref, qty, unit: row.unit,
      gross: proportional(num(row.gross_weight_kg), qty, num(row.purchased_quantity)),
      net: proportional(num(row.net_weight_kg), qty, num(row.purchased_quantity)),
      category, destination: orDash(row.warehouse_name), status: row.state, sourceId: null,
    });
  }
  const order = (c: DestinationCategory) => DESTINATION_CATEGORIES.indexOf(c);
  return [...groups.values()].sort((a, b) => order(a.category) - order(b.category) || a.destination.localeCompare(b.destination));
}

/** Quantity per destination category, for the summary cards. */
export function destinationTotals(groups: DestinationGroup[]): Record<DestinationCategory, number> {
  const t = { warehouse: 0, re_export: 0, local_sale: 0, in_transit: 0, loading: 0, hold: 0 } as Record<DestinationCategory, number>;
  for (const g of groups) t[g.category] += g.qty;
  return t;
}
