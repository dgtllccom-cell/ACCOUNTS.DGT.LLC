/**
 * Local Purchase — Transfer & Verification flow (pure rules, no database).
 *
 *   Local Purchase (posted) → Loading (truck) → Warehouse / Export → Stock
 *
 * Every figure is derived from records the ERP already keeps:
 *  - Loading            : local_purchases.loading_details.entries (written by the destination-stage API)
 *  - Warehouse / Export : goods_transfers + lot_stock (Goods Transfer Journal); the rows this page writes carry transport.flow
 * The server validates with the same function the page renders with, so the two can never disagree.
 */
import { parseLoadingDetails } from "@/lib/purchases/local-purchase-destination";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** What a first-leg transfer did with the goods. "stock" = confirmed where the bill's own warehouse already holds them. */
export type FlowKind = "warehouse" | "stock" | "export" | "shortage";

export const EXPORT_PLACE_PREFIX = "Export: ";
export const SHORTAGE_PLACE = "Shortage / Damage";

const EPS = 0.00005;
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const q4 = (v: number) => Math.round(v * 10000) / 10000;

export const isLiveTransfer = (t: Json) => !["cancelled", "returned", "draft"].includes(String(t?.status ?? ""));
export const flowOf = (t: Json): FlowKind | null => (t?.transport?.flow as FlowKind) ?? null;

export type FlowPlace = { warehouseId: string | null; label: string; rack: string };
export type FlowLot = {
  id: string;
  goodsName: string;
  unit: string;
  purchased: number;
  /** still at the purchase location / on the truck: not yet received, exported, sold or written as short */
  pending: number;
  netPerUnit: number;
  grossPerUnit: number;
  source: FlowPlace;
};

export type FlowEvent = {
  id: string;
  kind: "loading" | FlowKind | "other";
  /** received without ever being loaded */
  direct: boolean;
  /** when it was recorded (orders the history) */
  at: string;
  no: string;
  date: string | null;
  qty: number;
  gross: number | null;
  net: number | null;
  status: string;
  note: string;
  by: string;
  truck: string;
  /** goods_transfers.purpose for `other` */
  purpose: string | null;
  fromName: string;
  toName: string;
  /** first goods_transfers id of the group (reverse / receive act on it) */
  transferId: string | null;
  transferIds: string[];
};

export type TransferFlow = {
  lots: FlowLot[];
  purchased: number;
  loaded: number;
  /** may still be loaded on a truck */
  toLoad: number;
  /** loaded and not yet received / exported */
  onTruck: number;
  pending: number;
  /** true once goods were received without ever being loaded */
  direct: boolean;
  stockQty: number;
  exportQty: number;
  shortQty: number;
  stage: "ready" | "loaded" | "complete";
  events: FlowEvent[];
};

/** The place a lot had when the purchase was posted. Third-party and export places are never the start place. */
function startRow(lot: Json, movements: Json[]): Json | null {
  const first = movements.find((m) => m.lot_id === lot.id && m.movement_type === "initial_receipt");
  const wh: string | null = first?.to_warehouse_id ?? null;
  const rows: Json[] = (lot.stock ?? []).filter((r: Json) => r.state === "available" && !r.rack_bin);
  return (
    rows.find((r) =>
      wh
        ? r.warehouse_id === wh
        : !r.warehouse_id && !String(r.location_label ?? "").startsWith(EXPORT_PLACE_PREFIX) && !String(r.location_label ?? "").startsWith("3P: "),
    ) ?? null
  );
}

export function buildTransferFlow(journal: { purchase: Json; lots: Json[]; transfers: Json[]; movements: Json[] }): TransferFlow {
  const { purchase } = journal;
  const transfers = journal.transfers ?? [];
  const live = transfers.filter(isLiveTransfer);

  const lots: FlowLot[] = (journal.lots ?? []).map((l) => {
    const purchased = num(l.qty_purchased);
    const moved = live.filter((t) => t.lot_id === l.id && flowOf(t)).reduce((a, t) => a + num(t.qty), 0);
    const row = startRow(l, journal.movements ?? []);
    const pending = Math.max(0, q4(Math.min(num(row?.qty), purchased - moved)));
    return {
      id: l.id,
      goodsName: String(l.goods_name ?? ""),
      unit: String(l.unit_name ?? ""),
      purchased,
      pending: pending <= EPS ? 0 : pending,
      netPerUnit: purchased > 0 ? num(l.net_weight_kg) / purchased : 0,
      grossPerUnit: purchased > 0 ? num(l.gross_weight_kg) / purchased : 0,
      source: { warehouseId: row?.warehouse_id ?? null, label: row?.location_label ?? "", rack: row?.rack_bin ?? "" },
    };
  });

  const ld = parseLoadingDetails(purchase?.loadingDetails);
  const entries: Json[] = Array.isArray(ld.entries) ? ld.entries : [];
  const lotTotal = q4(lots.reduce((a, l) => a + l.purchased, 0));
  const purchased = lotTotal || num(purchase?.numbers);
  const pending = lots.length ? q4(lots.reduce((a, l) => a + l.pending, 0)) : purchased;
  const loaded = q4(entries.reduce((a, e) => a + num(e?.loadedQuantity), 0));
  // What left the truck: everything gone from the start place, except goods received without ever being loaded.
  const directQty = live.filter((t) => t.transport?.direct === true).reduce((a, t) => a + num(t.qty), 0);
  const gone = Math.max(0, q4(purchased - pending - directQty));
  const onTruck = loaded > 0 ? Math.max(0, q4(Math.min(pending, loaded - gone))) : 0;
  const toLoad = Math.max(0, q4(pending - onTruck));
  const sumFlow = (...k: FlowKind[]) => q4(live.filter((t) => k.includes(flowOf(t) as FlowKind)).reduce((a, t) => a + num(t.qty), 0));

  const undone: Json[] = Array.isArray(ld.reversedEntries) ? ld.reversedEntries : [];
  const events: FlowEvent[] = [...undone, ...entries].map((e, i) => ({
    id: `loading:${e?.id ?? i}`,
    kind: "loading",
    direct: false,
    at: String(e?.createdAt ?? e?.loadingDate ?? ""),
    no: String(e?.loadingNumber ?? ""),
    date: e?.loadingDate ?? e?.createdAt ?? null,
    qty: num(e?.loadedQuantity),
    gross: e?.grossWeight == null ? null : num(e.grossWeight),
    net: e?.netWeight == null ? null : num(e.netWeight),
    status: e?.reversedAt ? "returned" : "completed",
    note: String(e?.remarks ?? ""),
    by: String(e?.responsibleUser ?? ""),
    truck: e?.truckNo && e.truckNo !== "—" ? String(e.truckNo) : "",
    purpose: null,
    fromName: "",
    toName: String(e?.transferTo ?? ""),
    transferId: null,
    transferIds: [],
  }));

  // One confirmation of a multi-item bill writes one row per lot: shown as one transfer.
  const lotById = new Map(lots.map((l) => [l.id, l]));
  const groups = new Map<string, Json[]>();
  for (const t of [...transfers].reverse()) {
    const f = flowOf(t);
    const key = f ? `${f}:${t.transport?.group ?? t.id}:${t.status}` : t.id;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  for (const [key, rows] of groups) {
    const t = rows[0];
    const weigh = (per: "netPerUnit" | "grossPerUnit", own: string) =>
      rows.reduce((a, r) => a + (r.transport?.[own] != null ? num(r.transport[own]) : num(r.qty) * (lotById.get(r.lot_id)?.[per] ?? 0)), 0);
    events.push({
      id: key,
      kind: flowOf(t) ?? "other",
      direct: t.transport?.direct === true,
      at: t.created_at ? new Date(t.created_at).toISOString() : "",
      no: String(t.transfer_no ?? ""),
      date: t.transport?.date ?? t.created_at ?? null,
      qty: q4(rows.reduce((a, r) => a + num(r.qty), 0)),
      gross: weigh("grossPerUnit", "grossWt"),
      net: weigh("netPerUnit", "netWt"),
      status: String(t.status ?? ""),
      note: String(t.notes ?? ""),
      by: String(t.created_by_name ?? ""),
      truck: String(t.transport?.truck ?? ""),
      purpose: t.purpose ?? null,
      fromName: String(t.source_warehouse_name || t.source_location_label || ""),
      toName: String(t.dest_warehouse_name || t.transport?.place || t.provider_name || ""),
      transferId: t.id,
      transferIds: rows.map((r) => r.id),
    });
  }

  events.sort((a, b) => a.at.localeCompare(b.at));
  return {
    lots,
    purchased,
    loaded,
    toLoad,
    onTruck,
    pending,
    direct: directQty > EPS,
    stockQty: sumFlow("warehouse", "stock"),
    exportQty: sumFlow("export"),
    shortQty: sumFlow("shortage"),
    stage: lots.length > 0 && pending <= EPS ? "complete" : onTruck > EPS ? "loaded" : "ready",
    events,
  };
}

export type ReceiveItem = { lotId: string; qty: number; shortQty: number };

/** Why a receive / export request cannot be saved (null = it can). */
export function receiveProblem(flow: TransferFlow, kind: Exclude<FlowKind, "shortage">, items: ReceiveItem[]): string | null {
  const seen = new Set<string>();
  let total = 0;
  for (const i of items) {
    const lot = flow.lots.find((l) => l.id === i.lotId);
    if (!lot) return "One of the goods lines does not belong to this bill.";
    if (seen.has(i.lotId)) return "The same goods line was sent twice.";
    seen.add(i.lotId);
    if (!(i.qty >= 0) || !(i.shortQty >= 0)) return "Quantities cannot be negative.";
    if (i.qty + i.shortQty > lot.pending + EPS) return `Only ${lot.pending} ${lot.unit} of ${lot.goodsName} is left to transfer.`;
    total += i.qty + i.shortQty;
  }
  if (!(total > 0)) return "Enter the quantity to transfer.";
  if (flow.loaded > 0) {
    if (total > flow.onTruck + EPS) return `Only ${flow.onTruck} is in Loading. Load the rest first.`;
  } else if (kind === "export") {
    return "Load the goods first, then send them for export.";
  }
  return null;
}
