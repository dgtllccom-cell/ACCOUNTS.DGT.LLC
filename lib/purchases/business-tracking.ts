/**
 * Business tracking: the pure model behind /dashboard/purchase/shipment-tracking (no database, no React).
 *
 * One line is one load on its way: a purchase booking loading, one truck entry of a local purchase, a sales loading, a goods
 * transfer that travels, or a shipment the business handed over to the shipping side. Where it is now is read from what people
 * entered (status in the lane, arrival, receipt, shipment messages). There is no GPS or satellite source, so nothing here is live.
 */
import { parseJsonish } from "@/lib/stock-journal/model";

export type Way = "sea" | "road" | "air" | "rail";
export const WAYS: readonly Way[] = ["sea", "road", "air", "rail"];
export type TrackKind = "purchase" | "local_purchase" | "sale" | "transfer";
export const KINDS: readonly TrackKind[] = ["purchase", "local_purchase", "sale", "transfer"];
export type TrackSource = "booking" | "local" | "sale" | "local_sale" | "transfer" | "shipment";
export type TrackTone = "red" | "yellow" | "done";
export type StepKey = "loaded" | "shifted" | "way" | "stop" | "arrived" | "customs" | "cleared" | "handed" | "received";
export type TrackStep = { key: StepKey; state: "done" | "now" | "later"; place: string; at: string; by: string };
export type TrackMessage = { type: string; at: string; by: string; from: string; to: string; place: string; note: string };
export type TrackLink = { key: "loading" | "bill" | "lane" | "shipment"; href: string };
export type LaneFacts = {
  id: string; /** last real position: the paper steps (handed over, waiting for acceptance) say nothing about where the goods are */ step: string;
  at: string; by: string; place: string; next: string; leg: number; holder: string; waiting: boolean;
};
export type ShipmentEvent = { code: string; name: string; place: string; at: string; by: string; note: string };

export type RawLoad = {
  id: string; source: TrackSource; kind: TrackKind; no: string; loadingNo: string; date: string; party: string; goods: string; qty: number; unit: string; gross: number; net: number;
  way: Way | null; container: string; bl: string; seal: string; vessel: string; voyage: string; truck: string; driver: string; mobile: string; flight: string; awb: string; rail: string; carrier: string;
  from: string; to: string; stops: Array<{ place: string; date: string }>; departure: string; eta: string; loadedBy: string; /** when the loading was typed in, where that is kept */ enteredAt?: string;
  /** the record itself says it left */ left: boolean; arrivedOn: string; customs: "" | "submitted" | "cleared"; customsOn: string;
  /** all of it was received, delivered or sent on */ finished: boolean; finishedOn: string; finishedBy: string; finishedPlace: string; /** a part of it was received */ part: { done: number; of: number } | null;
  shift: { truck: string; mobile: string; date: string } | null; lane: LaneFacts | null; events: ShipmentEvent[];
  country: string; branch: string; links: TrackLink[]; orderId: string; /** shipment number on the shipping side, after a handover */ shipmentNo: string;
};
export type TrackLine = Omit<RawLoad, "left" | "customs" | "customsOn" | "finished" | "finishedOn" | "finishedBy" | "finishedPlace" | "events" | "arrivedOn"> & {
  tone: TrackTone; late: boolean; steps: TrackStep[];
  now: { step: StepKey | "waiting"; place: string; /** the place is where it left from, not where it is */ leftFrom: boolean; at: string; by: string; /** only a date written on the loading says so; nobody confirmed it */ byDate: boolean };
  next: { place: string; step: StepKey | "" };
};

export type Rec = Record<string, any>;
export const rec = (v: unknown): Rec => { const o = typeof v === "string" ? parseJsonish(v) : v; return o && typeof o === "object" && !Array.isArray(o) ? (o as Rec) : {}; };
export const list = (v: unknown): any[] => { const o = typeof v === "string" ? parseJsonish(v) : v; return Array.isArray(o) ? o : []; };
/** Words the loading screens write when a field was left empty. They are not places, trucks or numbers. */
const EMPTY = new Set(["", "-", "—", "pending", "n/a", "origin yard", "customer delivery", "loading facility", "local yard", "local warehouse"]);
export const first = (...v: unknown[]): string => { for (const x of v) { const s = String(x || "").trim(); if (!EMPTY.has(s.toLowerCase())) return s; } return ""; };
export const day = (v: unknown): string => { const m = /^\d{4}-\d{2}-\d{2}/.exec(String(v ?? "")); return m ? m[0] : ""; };
export const num = (v: unknown): number => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
export const key = (v: unknown): string => String(v ?? "").toLowerCase().replace(/[\s\-_/.,]+/g, "");
export const joined = (...v: unknown[]) => [...new Set(v.map((x) => first(x)).filter(Boolean))].join(", ");

const CONTAINER = /^[A-Z]{4}\d{6,7}$/i;
/** "By Sea", "Vessel", "by_road", "Truck", "By Train", "flight" ... in one of the four ways; anything else says nothing. */
export function wayOf(v: unknown): Way | null {
  const s = String(v ?? "").toLowerCase().replace(/[_-]+/g, " ");
  if (/\b(rail|railway|train|wagon)\b/.test(s)) return "rail";
  if (/\b(air|flight|plane|airway|air freight)\b/.test(s)) return "air";
  if (/\b(sea|vessel|ship|ocean)\b/.test(s)) return "sea";
  if (/\b(road|truck|lorry)\b/.test(s)) return "road";
  return null;
}
/** The way that was chosen; if none was, the way its own papers show (airway bill, wagon, vessel or BL, container, truck). */
export function wayFrom(said: unknown[], x: Partial<Pick<RawLoad, "awb" | "flight" | "rail" | "vessel" | "bl" | "container" | "truck">>): Way | null {
  for (const v of said) { const w = wayOf(v); if (w) return w; }
  if (x.awb || x.flight) return "air";
  if (x.rail) return "rail";
  if (x.vessel || x.bl) return "sea";
  if (x.truck) return "road";
  return x.container && CONTAINER.test(x.container.replace(/[\s-]/g, "")) ? "sea" : null;
}

const LANE_RANK: Record<string, number> = { loaded: 0, in_transit: 1, arrived: 2, customs_pending: 3, under_clearance: 3, customs_cleared: 4, final_disposition_pending: 4, completed: 5 };
const EVENT_RANK: Record<string, number> = { vessel_departed: 1, transshipment: 1, vessel_voyage_change: 1, arrived: 2, discharged: 2, gate_out: 2 };
const RANK_STEP: StepKey[] = ["loaded", "way", "arrived", "customs", "cleared", "received"];

/** How far the load is: 0 loaded, 1 on the way, 2 arrived, 3 in customs, 4 cleared, 5 received. */
function rankOf(r: RawLoad, today: string): { rank: number; byDate: boolean; event: ShipmentEvent | null } {
  const moves = r.events.filter((e) => e.code in EVENT_RANK).sort((a, b) => b.at.localeCompare(a.at)), event = moves[0] ?? null;
  if (r.finished) return { rank: 5, byDate: false, event: null };
  const lane = r.lane ? LANE_RANK[r.lane.step] ?? 0 : 0;
  // the lane is kept by hand, step by step, and may start a second leg: it decides, unless the shipping side wrote something newer
  if (r.lane && lane > 0) return event && Date.parse(event.at) > Date.parse(r.lane.at) && EVENT_RANK[event.code] >= 1 && lane <= 2 ? { rank: EVENT_RANK[event.code], byDate: false, event } : { rank: lane, byDate: false, event: null };
  const said = Math.max(r.left ? 1 : 0, r.arrivedOn && r.arrivedOn <= today ? 2 : 0, r.part ? 2 : 0, r.customs === "cleared" ? 4 : r.customs === "submitted" ? 3 : 0, event ? EVENT_RANK[event.code] : 0);
  if (said > 0) return { rank: said, byDate: false, event: event && EVENT_RANK[event.code] === said ? event : null };
  return r.departure && r.departure <= today ? { rank: 1, byDate: true, event: null } : { rank: 0, byDate: false, event: null };
}

export function buildLine(r: RawLoad, today: string): TrackLine {
  const { rank, byDate, event } = rankOf(r, today), lane = r.lane, secondLeg = Boolean(lane && lane.leg > 1);
  const from = secondLeg ? first(lane!.place, r.from) : r.from, to = secondLeg ? first(lane!.next, r.to) : r.to;
  const laneSays = Boolean(lane) && !event && rank > 0 && LANE_RANK[lane!.step] === rank;
  const at = rank === 5 ? first(r.finishedOn, laneSays && lane!.at) : event ? event.at : laneSays ? lane!.at : rank === 0 ? r.date : rank === 1 ? r.departure : rank === 2 ? r.arrivedOn : r.customsOn;
  const by = rank === 5 ? first(r.finishedBy, laneSays && lane!.by) : event ? event.by : laneSays ? lane!.by : rank === 0 ? r.loadedBy : "";
  const place = rank === 5 ? first(r.finishedPlace, to) : event?.place ? event.place : rank >= 2 ? first(!secondLeg && laneSays && lane!.place, to) : from;
  // the dates written on the loading belong to the first leg
  const departure = secondLeg ? day(lane!.at) : r.departure, eta = secondLeg ? "" : r.eta;
  const stops = secondLeg ? [] : r.stops.filter((x) => x.place);
  const aheadStop = rank === 0 ? stops[0] : rank === 1 ? stops.find((x) => x.date && x.date > today) : undefined;

  // the steps: only those this load really has
  const steps: TrackStep[] = [], add = (k: StepKey, own: number, p: string, when = "", who = "") => steps.push({ key: k, state: rank > own ? "done" : rank === own ? "now" : "later", place: p, at: when, by: who });
  add("loaded", 0, r.from, r.date, r.loadedBy);
  if (r.shift) steps.push({ key: "shifted", state: rank > 0 || !r.shift.date || r.shift.date <= today ? "done" : "later", place: r.shift.truck, at: r.shift.date, by: "" });
  add("way", 1, from, rank === 1 ? at : departure, rank === 1 ? by : "");
  for (const x of stops) steps.push({ key: "stop", state: rank >= 2 ? "done" : "later", place: x.place, at: x.date, by: "" });
  add("arrived", 2, to, rank === 2 ? at : rank < 2 ? eta : secondLeg ? "" : r.arrivedOn, rank === 2 ? by : "");
  if (r.customs || (lane && (rank === 3 || rank === 4) && laneSays)) { add("customs", 3, "", rank === 3 ? at : "", rank === 3 ? by : ""); add("cleared", 4, "", rank === 4 ? at : r.customsOn, rank === 4 ? by : ""); }
  steps.push({ key: "received", state: rank === 5 ? "done" : "later", place: rank === 5 ? first(r.finishedPlace, to) : first(r.finishedPlace), at: rank === 5 ? at : "", by: rank === 5 ? by : "" });
  // whoever has it now stands between what is done and what is still ahead
  if (lane?.holder) { const ahead = steps.findIndex((x) => x.state === "later"); steps.splice(ahead < 0 ? steps.length - 1 : ahead, 0, { key: "handed", state: lane.waiting && rank < 5 ? "now" : "done", place: lane.holder, at: "", by: "" }); }

  const nextStep: StepKey | "" = rank === 5 ? "" : rank === 0 ? "way" : aheadStop ? "stop" : rank === 1 ? "arrived" : rank === 3 ? "cleared" : "received";
  const { left: _l, customs: _c, customsOn: _co, finished: _f, finishedOn: _fo, finishedBy: _fb, finishedPlace: _fp, events: _e, arrivedOn: _a, ...own } = r;
  return {
    ...own, to, departure, eta, steps, tone: rank === 0 ? "red" : rank === 5 ? "done" : "yellow", late: rank < 2 && Boolean(eta) && eta < today,
    now: { step: lane?.waiting && rank < 5 && rank !== 1 ? "waiting" : RANK_STEP[rank], place, leftFrom: rank === 1 && !event?.place, at, by, byDate },
    next: { place: rank === 5 ? "" : aheadStop ? aheadStop.place : rank < 2 ? to : first(lane && !secondLeg && lane.next !== to && lane.next), step: nextStep },
  };
}

/** Everything a person may type to find a load; spaces, dashes and capitals do not matter. */
export function lineMatches(r: RawLoad, q: string): boolean {
  const k = key(q);
  return !k || [r.no, r.loadingNo, r.shipmentNo, r.party, r.goods, r.container, r.bl, r.seal, r.vessel, r.voyage, r.truck, r.shift?.truck, r.driver, r.mobile, r.flight, r.awb, r.rail, r.carrier, r.from, r.to, r.lane?.holder].some((v) => key(v).includes(k));
}

/** What carries the load, main word and second word, for the four ways. */
export function carriedBy(l: Pick<TrackLine, "way" | "vessel" | "voyage" | "container" | "bl" | "truck" | "driver" | "flight" | "awb" | "rail" | "shift">): [string, string] {
  if (l.way === "sea") return [joined(l.vessel, l.voyage) || l.container || l.bl, l.vessel || l.voyage ? l.container || l.bl : l.container ? l.bl : ""];
  if (l.way === "air") return [l.flight || l.awb, l.flight ? l.awb : ""];
  if (l.way === "rail") return [l.rail || l.container, l.rail ? l.container : ""];
  return [l.shift?.truck || l.truck || l.container, l.driver];
}

const byWayAndKind = { sea: 0, road: 0, air: 0, rail: 0 };
export function countLines(lines: Array<Pick<TrackLine, "way" | "kind" | "tone">>) {
  const ways = { all: lines.length, ...byWayAndKind }, kinds: Record<TrackKind, number> = { purchase: 0, local_purchase: 0, sale: 0, transfer: 0 }, tones: Record<TrackTone, number> = { red: 0, yellow: 0, done: 0 };
  for (const l of lines) { if (l.way) ways[l.way]++; kinds[l.kind]++; tones[l.tone]++; }
  return { ways, kinds, tones };
}
