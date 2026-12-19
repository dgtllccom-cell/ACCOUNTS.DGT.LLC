/**
 * Purchase Status Journal — pure read model (no DB / React).
 *
 * The journal is a VIEW over the existing P/S General Transfer Journal lane rows (`/api/erp/purchases/lane`). It never writes:
 * transfers, clearance, receiving and stock all stay in their existing screens, so no stock, bill, posting or ledger entry
 * can be created twice from here. This file only groups the lane loads of one bill, works out where the bill stands
 * (in transit / awaiting action / completed), and raises alerts from timestamps the lane already records.
 */

import { LANE_STATUSES, type LaneStatus } from "./lane-rules";

export type LaneRow = Record<string, any>;
export type Tone = "red" | "amber" | "green";
export type Category = "transit" | "awaiting" | "completed";
export type AlertKey = "stale_tracking" | "clearance_overdue" | "receiving_overdue" | "transfer_overdue" | "partial";
export type JournalSource = "purchase_booking" | "local_purchase";

/** No confirmed movement on a moving load for this long → "missing tracking update". */
export const STALE_TRACKING_HOURS = 48;
/** A waiting step (clearance / receiving / transfer) older than this is overdue. */
export const OVERDUE_HOURS = 72;

export const ALERT_KEYS: AlertKey[] = ["stale_tracking", "clearance_overdue", "receiving_overdue", "transfer_overdue", "partial"];
/** Alerts that turn a bill red; "partial" alone keeps it amber. */
const RED_ALERTS: AlertKey[] = ["stale_tracking", "clearance_overdue", "receiving_overdue", "transfer_overdue"];

const MOVING: LaneStatus[] = ["loaded", "in_transit"];
const CLEARANCE: LaneStatus[] = ["customs_pending", "under_clearance"];
const TRANSFER_WAIT: LaneStatus[] = ["arrived", "transfer_pending", "assigned", "customs_cleared"];

export const JOURNAL_SOURCES: JournalSource[] = ["purchase_booking", "local_purchase"];

export function laneStatusOf(r: LaneRow): LaneStatus {
  const s = String(r.lane_status ?? "");
  return (LANE_STATUSES as readonly string[]).includes(s) ? (s as LaneStatus) : "loaded";
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function timeOf(v: unknown): number {
  const t = Date.parse(String(v ?? ""));
  return Number.isFinite(t) ? t : NaN;
}

/** The latest time the lane recorded anything about this load. */
export function lastUpdateOf(r: LaneRow): number {
  const t = timeOf(r.updated_at);
  return Number.isFinite(t) ? t : timeOf(r.created_at);
}

/** Alerts for one load, from its status and how long it has sat there (lane timestamps only, nothing estimated). */
export function loadAlerts(r: LaneRow, now: number): AlertKey[] {
  const st = laneStatusOf(r);
  if (st === "completed") return [];
  const last = lastUpdateOf(r);
  if (!Number.isFinite(last)) return [];
  const hours = (now - last) / 3_600_000;
  const out: AlertKey[] = [];
  if (MOVING.includes(st) && hours > STALE_TRACKING_HOURS) out.push("stale_tracking");
  if (CLEARANCE.includes(st) && hours > OVERDUE_HOURS) out.push("clearance_overdue");
  if (st === "final_disposition_pending" && hours > OVERDUE_HOURS) out.push("receiving_overdue");
  if (TRANSFER_WAIT.includes(st) && hours > OVERDUE_HOURS) out.push("transfer_overdue");
  return out;
}

export interface BillGroup {
  key: string;
  source: JournalSource;
  billNo: string;
  loads: LaneRow[];
  /** least advanced open stage of the bill (or "completed") */
  status: LaneStatus;
  category: Category;
  tone: Tone;
  alerts: AlertKey[];
  completedLoads: number;
  partial: boolean;
  date: string;
  loadingNos: string[];
  purchaseAccount: string;
  salesAccount: string;
  blNumbers: string[];
  goods: string;
  unit: string;
  quantity: number;
  grossWeight: number;
  netWeight: number;
  modes: string[];
  location: string;
  countryName: string;
  responsible: string;
  next: string;
  lastUpdate: number;
  countryId: string;
  mainBranchId: string;
  cityBranchId: string;
  ownerLabel: string;
  /** lane id of the least advanced open load — the target of the row actions */
  focusId: string;
}

const uniq = (list: unknown[]): string[] => [...new Set(list.map((v) => String(v ?? "").trim()).filter(Boolean))];
const joinNoName = (no: unknown, name: unknown) => uniq([no, name]).join(" · ");

/** One row per bill: Purchase Booking by its order no., Local Purchase by its bill no. Sales rows are not part of this journal. */
export function groupBills(rows: LaneRow[], now: number): BillGroup[] {
  const map = new Map<string, LaneRow[]>();
  for (const r of rows) {
    if (!JOURNAL_SOURCES.includes(r.source_type)) continue;
    const ref = String(r.purchase_ref_no ?? "").trim();
    const key = `${r.source_type}:${ref || `id:${r.id}`}`;
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  const out: BillGroup[] = [];
  for (const [key, loads] of map) {
    loads.sort((a, b) => String(a.loading_date || a.created_at || "").localeCompare(String(b.loading_date || b.created_at || ""))
      || String(a.loading_record_no || "").localeCompare(String(b.loading_record_no || "")));
    const open = loads.filter((l) => laneStatusOf(l) !== "completed");
    const completedLoads = loads.length - open.length;
    const rank = (l: LaneRow) => LANE_STATUSES.indexOf(laneStatusOf(l));
    const lead = open.length ? [...open].sort((a, b) => rank(a) - rank(b))[0] : loads[loads.length - 1];
    const status: LaneStatus = open.length ? laneStatusOf(lead) : "completed";
    const partial = completedLoads > 0 && open.length > 0;
    const alerts = new Set<AlertKey>();
    for (const l of loads) for (const a of loadAlerts(l, now)) alerts.add(a);
    if (partial) alerts.add("partial");
    const alertList = ALERT_KEYS.filter((a) => alerts.has(a));
    const category: Category = !open.length ? "completed" : MOVING.includes(status) && !partial ? "transit" : "awaiting";
    const tone: Tone = alertList.some((a) => RED_ALERTS.includes(a)) ? "red" : category === "awaiting" ? "amber" : "green";
    const first = loads[0];
    out.push({
      key,
      source: first.source_type,
      billNo: String(first.purchase_ref_no ?? "").trim() || String(first.loading_record_no ?? ""),
      loads,
      status,
      category,
      tone,
      alerts: alertList,
      completedLoads,
      partial,
      date: String(first.loading_date || first.created_at || "").slice(0, 10),
      loadingNos: uniq(loads.map((l) => l.loading_record_no)),
      purchaseAccount: joinNoName(first.dr_no, first.dr_name),
      salesAccount: joinNoName(first.cr_no, first.cr_name),
      blNumbers: uniq(loads.map((l) => l.bl_number)),
      goods: uniq(loads.map((l) => l.goods_name)).join(", "),
      unit: uniq(loads.map((l) => l.unit))[0] ?? "",
      quantity: loads.reduce((a, l) => a + num(l.loaded_quantity), 0),
      grossWeight: loads.reduce((a, l) => a + num(l.gross_weight), 0),
      netWeight: loads.reduce((a, l) => a + num(l.net_weight), 0),
      modes: uniq(loads.map((l) => l.transport_mode)),
      location: String(lead.current_location || lead.origin_text || ""),
      countryName: String(first.country_name || ""),
      responsible: String(lead.owner_agent_name || lead.owner_user_name || ""),
      next: String(lead.expected_location || lead.destination_text || ""),
      lastUpdate: Math.max(...loads.map(lastUpdateOf).filter(Number.isFinite), 0),
      countryId: String(first.country_id || first.owner_country_id || ""),
      mainBranchId: String(first.country_branch_id || first.owner_country_branch_id || ""),
      cityBranchId: String(first.city_branch_id || first.owner_city_branch_id || ""),
      ownerLabel: uniq([first.country_name, first.owner_country_branch_name, first.owner_city_branch_name]).join(" · "),
      focusId: String(lead.id),
    });
  }
  return out.sort((a, b) => b.lastUpdate - a.lastUpdate);
}

export interface JournalFilter {
  source: JournalSource;
  view: "open" | Category;
  alert?: AlertKey | "";
  q?: string;
  countryId?: string;
  mainBranchId?: string;
  cityBranchId?: string;
  /** yyyy-mm-dd, inclusive */
  from?: string;
  to?: string;
}

/** Bills of one tab inside the picked country / branch / date range / search (before the status view and alert). */
export function scopeBills(bills: BillGroup[], f: JournalFilter): BillGroup[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return bills.filter((b) => {
    if (b.source !== f.source) return false;
    if (f.countryId && b.countryId !== f.countryId) return false;
    if (f.mainBranchId && b.mainBranchId !== f.mainBranchId) return false;
    if (f.cityBranchId && b.cityBranchId !== f.cityBranchId) return false;
    if (f.from && b.date && b.date < f.from) return false;
    if (f.to && b.date && b.date > f.to) return false;
    if (q) {
      const hay = [b.billNo, ...b.loadingNos, ...b.blNumbers, b.goods, b.purchaseAccount, b.salesAccount,
        ...b.loads.map((l) => l.container_number), ...b.loads.map((l) => l.truck_number)].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function viewBills(scoped: BillGroup[], f: Pick<JournalFilter, "view" | "alert">): BillGroup[] {
  if (f.alert) return scoped.filter((b) => b.alerts.includes(f.alert as AlertKey));
  return scoped.filter((b) => (f.view === "open" ? b.category !== "completed" : b.category === f.view));
}

export function summarize(scoped: BillGroup[]) {
  const byCategory: Record<Category, number> = { transit: 0, awaiting: 0, completed: 0 };
  const loadsByCategory: Record<Category, number> = { transit: 0, awaiting: 0, completed: 0 };
  const byStatus = Object.fromEntries(LANE_STATUSES.map((s) => [s, 0])) as Record<LaneStatus, number>;
  const byAlert = Object.fromEntries(ALERT_KEYS.map((a) => [a, 0])) as Record<AlertKey, number>;
  const byCountry = new Map<string, { name: string; bills: number; open: number; done: number; qty: number; net: number }>();
  for (const b of scoped) {
    byCategory[b.category]++;
    loadsByCategory[b.category] += b.loads.length;
    byStatus[b.status]++;
    for (const a of b.alerts) byAlert[a]++;
    const k = b.countryId || b.countryName || "—";
    const c = byCountry.get(k) ?? { name: b.countryName || "—", bills: 0, open: 0, done: 0, qty: 0, net: 0 };
    c.bills++;
    if (b.category === "completed") c.done++; else c.open++;
    c.qty += b.quantity;
    c.net += b.netWeight;
    byCountry.set(k, c);
  }
  return {
    total: scoped.length,
    byCategory,
    loadsByCategory,
    byStatus,
    byAlert,
    countries: [...byCountry.entries()].map(([id, c]) => ({ id, ...c })).sort((a, b) => b.bills - a.bills),
    quantity: scoped.reduce((a, b) => a + b.quantity, 0),
    grossWeight: scoped.reduce((a, b) => a + b.grossWeight, 0),
    netWeight: scoped.reduce((a, b) => a + b.netWeight, 0),
  };
}

/** Bills whose latest lane update moved since the previous load — these rows flash on the live screen. */
export function changedBillKeys(previous: Map<string, number>, bills: BillGroup[]): string[] {
  if (!previous.size) return [];
  return bills.filter((b) => (previous.get(b.key) ?? -1) !== b.lastUpdate).map((b) => b.key);
}

/** Existing screens that do the work for each row action. The journal itself writes nothing. */
export function actionLinks(b: BillGroup) {
  const id = encodeURIComponent(b.focusId);
  const lane = "/dashboard/purchase/purchase-transit-lane";
  return {
    details: `${lane}?source=${b.source}&focus=${id}`,
    tracking: `/dashboard/purchase/shipment-tracking?purchaseLaneId=${id}`,
    transfer: `${lane}?source=${b.source}&laneIds=${id}&action=transfer`,
    disposition: `${lane}?source=${b.source}&focus=${id}`,
    receiving: "/dashboard/purchase/journal-booking-stock",
    history: `${lane}?source=${b.source}&focus=${id}`,
  };
}
