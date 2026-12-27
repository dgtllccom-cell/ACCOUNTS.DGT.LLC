/**
 * Tracking of the Shipping side, line by line: one line per customer order, and one per transport entry (BL, truck, air, train) that has
 * no order. Everything here is worked out from what people wrote: tracking positions, the marks on the steps of an order, and the status
 * of an entry. Nothing is live and nothing is guessed: a place nobody wrote stays empty.
 */
import { currentStage, orderStages, type OrderStage } from "@/lib/clearing/order-stages";
import { orderWays, transportPlan, type Way } from "@/lib/clearing/transport-plan";
import { MODES, ENTRY_MODES, isBusinessLinked, modeOf, toneOf, type Tone } from "@/lib/shipping/transport-entries";
import { TRACKING_EVENT_CODES, type TrackingEventCode } from "@/lib/types/shipment-tracking";

type Rec = Record<string, any>;
export const TRACK_WAYS = ["by_sea", "by_road", "by_air", "by_rail"] as const satisfies readonly Way[];

/** One written position. `at` is when the goods were there, not when it was typed. */
export type Position = { id: string; at: string; code: TrackingEventCode; place: string; note: string; by: string; eta: string };
/** One vehicle or paper of the goods: a BL with its vessel, a truck with its driver, a flight, a train. */
export type TrackRef = {
  way: Way; entryId: string; doc: string; carrier: string; vessel: string; voyage: string; container: string; truck: string; trailer: string; driver: string; phone: string; hawb: string; seal: string; from: string; to: string; etd: string; eta: string;
};
/** Where the goods are: a written position, a finished step of the order, the step the order waits at, or the status of an entry. */
export type TrackNow = { kind: "position" | "mark" | "step" | "status" | "delivered"; place: string; at: string; by: string; code?: TrackingEventCode; stage?: OrderStage; status?: string };
export type EntryStep = "booked" | "left" | "border" | "arrived" | "cleared" | "delivered";
export type TrackStep = { key: string; state: "done" | "now" | "later"; stage?: OrderStage; step?: EntryStep; place: string; at: string; by: string };
export type TrackLine = {
  id: string; kind: "order" | "entry"; no: string; date: string; orderId: string; orderNo: string; customer: string; exporter: string; importer: string; notify: string; goods: string;
  ways: Way[]; refs: TrackRef[]; from: string; to: string; via: string[]; departure: string; arrival: string; late: boolean; now: TrackNow; next: { place: string; way: Way | "" }; tone: Tone; country: string; branch: string;
};

const str = (v: unknown) => (v == null ? "" : String(v).trim());
export const iso = (v: unknown) => { if (!v) return ""; const d = new Date(v as any); return Number.isNaN(d.getTime()) ? "" : d.toISOString(); };
const day = (v: unknown) => iso(v).slice(0, 10);
const first = (...l: unknown[]) => l.map(str).find(Boolean) ?? "";
/** The same number written with or without spaces, dashes and capitals. */
export const key = (v: unknown) => str(v).toLowerCase().replace(/[\s\-_/.,]+/g, "");
/** An order that has no truck yet is saved with these words in the truck number. */
const plate = (v: unknown) => (/^to be assigned$/i.test(str(v)) ? "" : str(v));

const DELIVERED = new Set<string>(["closed", "empty_returned"]);
/** What has happened by now: a planned or future event is not a place where the goods are. Newest first. */
export const happened = (l: readonly Position[], now = new Date()) => l.filter((p) => p.at && p.at <= now.toISOString()).sort((a, b) => b.at.localeCompare(a.at));

export function positionOfEvent(e: Rec): Position | null {
  const at = iso(e.event_time);
  if (!at || e.status === "scheduled" || !TRACKING_EVENT_CODES.includes(e.event_code)) return null;
  // the BL form adds this line itself when only the status was changed. It used to write the port of discharge beside a ship that had just left
  const auto = /^Status updated to /.test(str(e.remarks)), place = auto && !["arrived", "closed"].includes(e.event_code) ? "" : str(e.location_name);
  return { id: str(e.id), at, code: e.event_code, place, note: auto ? "" : str(e.remarks), by: str(e.by_name), eta: day(e.eta) };
}
/** Positions of an entry without an order are kept with the entry itself, in report_payload.tracking. */
export function positionsOfEntry(r: Rec): Position[] {
  const l = r.report_payload?.tracking;
  return (Array.isArray(l) ? (l as Rec[]) : []).filter((p) => p && iso(p.at) && TRACKING_EVENT_CODES.includes(p.code)).map((p) => ({ id: str(p.id), at: iso(p.at), code: p.code, place: str(p.place), note: str(p.note), by: str(p.by), eta: day(p.eta) }));
}

const blank = (way: Way): TrackRef => ({ way, entryId: "", doc: "", carrier: "", vessel: "", voyage: "", container: "", truck: "", trailer: "", driver: "", phone: "", hawb: "", seal: "", from: "", to: "", etd: "", eta: "" });
export function refOfEntry(r: Rec): TrackRef {
  const mode = modeOf(r), x: Rec = r.report_payload?.transport ?? {}, road = mode === "road";
  return {
    ...blank(MODES[mode].way), entryId: str(r.id), doc: str(r.bl_number), carrier: str(r.shipping_line_name), vessel: str(r.vessel_name), voyage: str(r.voyage_number),
    container: road ? str(x.carriedContainer) : mode === "rail" ? first(x.carriedContainer) : str(r.container_number), truck: road || mode === "rail" ? str(r.container_number) : "",
    trailer: str(x.trailerNo), driver: str(x.driverName), phone: str(x.driverPhone), hawb: str(x.hawbNo), seal: str(r.report_payload?.containerLoading?.sealNumber),
    from: str(r.loading_port), to: str(r.discharge_port), etd: day(r.etd), eta: day(r.eta)
  };
}
/** A leg of the order as the older order form saved it. */
function refOfLeg(l: Rec): TrackRef {
  const way = (TRACK_WAYS as readonly string[]).includes(l.transport_mode) ? (l.transport_mode as Way) : "by_sea";
  return {
    ...blank(way), doc: way === "by_air" ? str(l.airway_bill_no) : str(l.bl_number), carrier: first(l.shipping_line_name, l.airline_name, l.railway_operator), vessel: str(l.vessel_name), voyage: first(l.voyage_number, l.flight_number),
    container: first(l.container_number, l.rail_container_number), truck: way === "by_rail" ? str(l.wagon_number) : way === "by_road" ? plate(l.truck_number) : "", driver: way === "by_road" ? str(l.truck_driver_name) : "", phone: way === "by_road" ? str(l.truck_driver_mobile) : "",
    seal: str(l.seal_number), from: first(l.from_location_text, l.port_of_loading), to: first(l.to_location_text, l.port_of_discharge), etd: day(l.etd), eta: day(l.eta)
  };
}
const NUMBERS = ["doc", "container", "truck", "vessel", "voyage", "hawb"] as const;
const hasNumber = (r: TrackRef) => NUMBERS.some((k) => r[k]);
/** Two records speak of the same vehicle when they go the same way and no number of theirs differs. */
const same = (a: TrackRef, b: TrackRef) => a.way === b.way && NUMBERS.every((k) => !a[k] || !b[k] || key(a[k]) === key(b[k]));
function joinRefs(l: TrackRef[]): TrackRef[] {
  const out: TrackRef[] = [];
  for (const r of l.filter(hasNumber)) {
    const at = out.findIndex((x) => same(x, r) && !(x.entryId && r.entryId));
    if (at < 0) out.push({ ...r }); else out[at] = Object.fromEntries(Object.entries(out[at]).map(([k, v]) => [k, v || (r as Rec)[k]])) as TrackRef;
  }
  return out;
}

/** The first words of a stop or a position: "Karachi Port, Pakistan" is found by "karachi port". */
const head = (v: string) => key(v.split(",")[0]);
function near(place: string, stop: string | undefined): 0 | 1 | 2 {
  const p = head(place), s = head(stop ?? "");
  if (!p || !s) return 0;
  return p === s ? 2 : Math.min(p.length, s.length) >= 4 && (p.includes(s) || s.includes(p)) ? 1 : 0;
}
/** Index of the last step that lies behind the goods, from the newest written place. The last way is behind them only when they are delivered. */
function reachedBy(stages: OrderStage[], at: Position | undefined): number {
  if (!at?.place) return -1;
  let best = -1, score = 0;
  stages.forEach((s, i) => {
    if (s.kind !== "move") return;
    const here = near(at.place, s.from), there = s.last || at.code === "vessel_departed" ? 0 : near(at.place, s.to);
    if (there >= score && there) { score = there; best = i; }
    if (here > score) { score = here; best = i - 1; }
  });
  return best;
}
const isMark = (s: OrderStage) => s.done && Boolean(s.at) && (s.kind === "move" || s.kind === "customs");

function orderView(o: Rec, positions: Position[], entries: Rec[]) {
  const stages = orderStages(o), moves = stages.filter((s) => s.kind === "move"), last = positions.find((p) => p.place || p.code !== "vessel_voyage_change"); // a changed vessel or date without a place says nothing about where it is
  const delivered = DELIVERED.has(last?.code ?? "") || (moves.length > 0 && !currentStage(stages)) || /delivered|cancelled/i.test(str(o.status));
  const reached = reachedBy(stages, last), behind = (i: number) => delivered || stages.slice(i).some((s) => s.done && s.kind !== "order") || stages[i].done || i <= reached;
  const at = stages.findIndex((_, i) => !behind(i)), now = at < 0 ? null : stages[at];
  const steps: TrackStep[] = stages.map((s, i) => ({ key: s.key, state: behind(i) ? "done" : i === at ? "now" : "later", stage: s, place: s.kind === "move" ? s.to ?? "" : s.place, at: s.done ? iso(s.at) : "", by: s.done ? s.by ?? "" : "" }));
  const mark = stages.filter(isMark).sort((a, b) => iso(b.at).localeCompare(iso(a.at)))[0], markAt = iso(mark?.at);
  const begun = stages.some((s) => s.done && s.key !== "order") || positions.some((p) => p.code !== "booking_confirmed" && (p.place || p.code !== "vessel_voyage_change")) || entries.some((r) => toneOf(r.shipment_status) !== "red");
  const tone: Tone = delivered ? "done" : begun ? "yellow" : "red";
  const place: TrackNow = delivered ? { kind: "delivered", place: /cancelled/i.test(str(o.status)) ? "" : moves.at(-1)?.to || str(o.receiving_place) || str(o.receiving_country_name), at: [last?.at ?? "", markAt].sort().at(-1)!, by: last && last.at >= markAt ? last.by : mark?.by ?? "" }
    : last && last.at >= markAt ? { kind: "position", place: last.place, at: last.at, by: last.by, code: last.code }
    : mark ? { kind: "mark", place: mark.kind === "move" ? mark.to ?? "" : mark.place, at: markAt, by: mark.by ?? "", stage: mark }
    : { kind: "step", place: now ? (now.kind === "move" ? now.from ?? "" : now.place) : "", at: "", by: now?.who ?? "", stage: now ?? undefined };
  const ahead = delivered ? undefined : steps.find((s) => s.state !== "done" && s.stage!.kind === "move") ?? steps.find((s) => s.state !== "done" && s.stage!.kind === "customs");
  return { steps, tone, now: place, next: { place: ahead?.place ?? "", way: ahead?.stage?.way ?? ("" as const) } };
}

export function orderLine(o: Rec, legs: Rec[], entries: Rec[], positions: Position[], today = new Date()): { line: TrackLine; steps: TrackStep[] } {
  const seen = happened(positions, today), view = orderView(o, seen, entries), plan = transportPlan(o);
  const refs = joinRefs([...entries.map(refOfEntry), ...legs.map(refOfLeg), ...plan.map((p) => ({ ...blank(p.way), doc: first(p.carrier.blNo, p.carrier.waybillNo), vessel: str(p.carrier.vessel), voyage: p.way === "by_air" ? str(p.carrier.carriageNo) : "", container: str(p.carrier.containerNo), truck: p.way === "by_rail" ? str(p.carrier.carriageNo) : plate(p.carrier.truckNumber), carrier: str(p.carrier.company), driver: str(p.carrier.driverName), phone: str(p.carrier.driverMobile), seal: str(p.carrier.sealNo), from: p.from, to: p.to }))]);
  // a truck to the port counts as a truck to follow only when it has a number
  const legWays = legs.map((l) => l.transport_mode).filter((w): w is Way => (TRACK_WAYS as readonly string[]).includes(w)), ways = new Set<Way>([...(plan.length || !legWays.length ? orderWays(o) : []), ...legWays, ...refs.map((r) => r.way)]);
  const firstLeg = refs[0], arrival = first(seen.find((p) => p.eta)?.eta, day(o.receiving_date), ...legs.map((l) => day(l.eta)).reverse(), ...entries.map((r) => day(r.eta)));
  const goods = (Array.isArray(o.goods_items) ? (o.goods_items as Rec[]) : []).map((g) => str(g?.goodsName)).filter(Boolean);
  return {
    steps: view.steps,
    line: {
      id: str(o.id), kind: "order", no: str(o.order_no), date: day(o.order_date || o.created_at), orderId: str(o.id), orderNo: str(o.order_no), customer: str(o.customer_name), exporter: str(o.exporter_name), importer: first(o.importer_name, o.consignee_name), notify: str(o.notify_party_name), goods: goods.join(", ") || str(o.goods_name),
      ways: TRACK_WAYS.filter((w) => ways.has(w)), refs, from: first(plan[0]?.from, legs[0] && refOfLeg(legs[0]).from, o.loading_port_name, o.loading_country_name), to: first(plan.at(-1)?.to, legs.at(-1) && refOfLeg(legs.at(-1)!).to, o.destination_port_name, o.receiving_country_name), via: plan.slice(0, -1).map((p) => p.to).filter(Boolean),
      departure: first(day(o.loading_date), day(o.expected_loading_date), day(legs[0]?.etd), firstLeg?.etd), arrival, late: isLate(arrival, view.tone, today), now: view.now, next: view.next, tone: view.tone, country: str(o.branch_country), branch: str(o.branch_name)
    }
  };
}

const RANK: Record<string, number> = { in_transit: 1, arrived: 2, cleared: 3, delivered: 4 };
export function entryLine(r: Rec, today = new Date()): { line: TrackLine; steps: TrackStep[] } {
  const mode = modeOf(r), way = MODES[mode].way, p: Rec = r.report_payload ?? {}, ref = refOfEntry(r), status = str(r.shipment_status).toLowerCase() || "draft", seen = happened(positionsOfEntry(r), today), last = seen[0], border = mode === "road" ? str(p.transport?.borderPoint) : "";
  const cancelled = status === "cancelled", rank = Math.max(RANK[status] ?? (toneOf(status) === "done" ? 4 : toneOf(status) === "yellow" ? 1 : 0), 0), crossed = border && (rank > 1 || seen.some((x) => near(x.place, border)));
  const tone: Tone = toneOf(status) === "red" && seen.some((x) => x.code !== "booking_confirmed") ? "yellow" : toneOf(status);
  const list: Array<{ step: EntryStep; place: string; done: boolean; at: string; by: string }> = [
    { step: "booked", place: "", done: !cancelled && (status !== "draft" || seen.length > 0), at: "", by: "" },
    { step: "left", place: ref.from, done: rank >= 1, ...when(seen, ["vessel_departed"]) },
    ...(border ? [{ step: "border" as const, place: border, done: Boolean(crossed), at: seen.find((x) => near(x.place, border))?.at ?? "", by: seen.find((x) => near(x.place, border))?.by ?? "" }] : []),
    { step: "arrived", place: ref.to, done: rank >= 2, ...when(seen, ["arrived", "discharged"]) },
    { step: "cleared", place: ref.to, done: rank >= 3, at: "", by: "" }, { step: "delivered", place: ref.to, done: rank >= 4, ...when(seen, ["closed", "empty_returned"]) }
  ];
  const at = cancelled ? -1 : list.findIndex((s) => !s.done);
  const ahead = cancelled || rank >= 2 ? "" : !crossed && border && rank === 1 ? border : ref.to, arrival = first(seen.find((x) => x.eta)?.eta, ref.eta);
  return {
    steps: list.map((s, i) => ({ key: s.step, step: s.step, place: s.place, at: s.at, by: s.by, state: s.done ? "done" : i === at ? "now" : "later" })),
    line: {
      id: str(r.id), kind: "entry", no: str(r.bl_number), date: day(r.created_at), orderId: "", orderNo: str(p.orderNo), customer: "", exporter: str(p.exporter), importer: str(p.importer), notify: str(p.notifyParty),
      goods: (Array.isArray(p.goodsItems) ? (p.goodsItems as Rec[]) : []).map((g) => str(g?.goodsName)).filter(Boolean).join(", "), ways: [way], refs: [ref], from: ref.from, to: ref.to, via: border ? [border] : [], departure: ref.etd, arrival, late: isLate(arrival, tone, today),
      now: rank >= 4 && !cancelled ? { kind: "delivered", place: ref.to, at: last?.at ?? "", by: last?.by ?? "" } : last && !cancelled ? { kind: "position", place: last.place, at: last.at, by: last.by, code: last.code } : { kind: "status", place: "", at: "", by: "", status },
      next: { place: ahead, way: ahead ? way : "" }, tone, country: str(r.branch_country), branch: str(r.branch_name)
    }
  };
}
const when = (l: Position[], codes: string[]) => { const p = [...l].reverse().find((x) => codes.includes(x.code)); return { at: p?.at ?? "", by: p?.by ?? "" }; };
const isLate = (arrival: string, tone: Tone, today: Date) => Boolean(arrival) && tone !== "done" && arrival < today.toISOString().slice(0, 10);

/** The status an entry moves on to by a written position: forward only, and never out of cancelled. "Cleared" is said by the customs work, not by a place. */
export function statusAfter(status: string | null | undefined, code: TrackingEventCode): string {
  const now = str(status).toLowerCase() || "draft", to = code === "booking_confirmed" ? "booked" : code === "closed" ? "delivered" : code === "arrived" || code === "discharged" || code === "gate_out" || code === "empty_returned" ? "arrived" : code === "vessel_departed" || code === "transshipment" ? "in_transit" : "", order = ["draft", "booked", "in_transit", "arrived", "cleared", "delivered"];
  return to && order.includes(now) && order.indexOf(to) > order.indexOf(now) ? to : str(status) || "draft";
}

/** Which order an entry belongs to: its own link, the order written in it, the leg it hangs on, or a leg that carries the same BL number. */
export function orderOfEntry(r: Rec, orders: { byId: ReadonlySet<string>; byNo: ReadonlyMap<string, string>; byLeg: ReadonlyMap<string, string>; byBl: ReadonlyMap<string, string> }): string {
  for (const id of [r.order_id, r.report_payload?.orderId]) if (id && orders.byId.has(str(id))) return str(id);
  return orders.byLeg.get(str(r.leg_id)) ?? orders.byNo.get(key(r.report_payload?.orderNo)) ?? (modeOf(r) === "sea" ? orders.byBl.get(key(r.bl_number)) : undefined) ?? "";
}
export function linkEntries(orders: readonly Rec[], legs: readonly Rec[], entries: readonly Rec[]) {
  const byBl = new Map(legs.filter((l) => key(l.bl_number)).map((l) => [key(l.bl_number), str(l.order_id)])), index = { byId: new Set(orders.map((o) => str(o.id))), byNo: new Map(orders.filter((o) => key(o.order_no)).map((o) => [key(o.order_no), str(o.id)])), byLeg: new Map(legs.map((l) => [str(l.id), str(l.order_id)])), byBl };
  const linked = new Map<string, Rec[]>(), alone: Rec[] = [];
  for (const r of entries) { if (isBusinessLinked(r)) continue; const id = orderOfEntry(r, index); if (id) linked.set(id, [...(linked.get(id) ?? []), r]); else alone.push(r); }
  return { linked, alone };
}

/** Everything a person may type into the search: all numbers of all ways, the parties and the places. */
export function matches(l: TrackLine, q: string): boolean {
  const words = q.trim().toLowerCase(), k = key(q);
  if (!words) return true;
  const all = [l.no, l.orderNo, l.customer, l.exporter, l.importer, l.notify, l.goods, l.from, l.to, ...l.via, l.now.place, l.branch, ...l.refs.flatMap((r) => [r.doc, r.carrier, r.vessel, r.voyage, r.container, r.truck, r.trailer, r.driver, r.phone, r.hawb, r.seal, r.from, r.to])];
  return all.some((v) => v.toLowerCase().includes(words) || (k !== "" && key(v).includes(k)));
}
const TONES: Record<Tone, number> = { red: 0, yellow: 1, done: 2 };
export type TrackCounts = Record<"all" | (typeof TRACK_WAYS)[number], number>;
export type TrackBoard = { rows: TrackLine[]; total: number; counts: TrackCounts; tones: Record<Tone, number> };
/** The page of the register: counts of the tabs follow the search, counts of the colours follow the search and the tab. An order that goes by two ways stands under both. */
export function board(lines: readonly TrackLine[], f: { q?: string; way?: string; tone?: string; limit?: number }): TrackBoard {
  const found = lines.filter((l) => matches(l, f.q ?? "")), way = (TRACK_WAYS as readonly string[]).includes(f.way ?? "") ? (f.way as Way) : "", here = found.filter((l) => !way || l.ways.includes(way)), shown = here.filter((l) => !f.tone || l.tone === f.tone);
  return {
    rows: [...shown].sort((a, b) => TONES[a.tone] - TONES[b.tone] || b.date.localeCompare(a.date) || b.no.localeCompare(a.no)).slice(0, f.limit ?? 300), total: shown.length,
    counts: { all: found.length, ...(Object.fromEntries(TRACK_WAYS.map((w) => [w, found.filter((l) => l.ways.includes(w)).length])) as Omit<TrackCounts, "all">) },
    tones: { red: here.filter((l) => l.tone === "red").length, yellow: here.filter((l) => l.tone === "yellow").length, done: here.filter((l) => l.tone === "done").length }
  };
}
export const entryPage = (way: Way) => MODES[ENTRY_MODES.find((m) => MODES[m].way === way) ?? "sea"].href;

export type TrackingParams = Record<string, string | string[] | undefined>;
/** What the links of the dashboards and the menu ask for, in the words of this page. */
export function trackingFilters(p: TrackingParams): { initialId: string; initialQuery: string; initialWay: Way | ""; initialTone: Tone | "" } {
  const one = (k: string) => { const v = p[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; }, tab = one("mode") || one("tab") || one("type"), status = one("status");
  const way: Way | "" = (TRACK_WAYS as readonly string[]).includes(tab) ? (tab as Way) : /^(vessels?|containers?|sea)$/.test(tab) ? "by_sea" : /^(trucks?|road)$/.test(tab) ? "by_road" : tab === "air" ? "by_air" : /^(train|rail)$/.test(tab) ? "by_rail" : "";
  return { initialId: one("id"), initialQuery: one("q"), initialWay: way, initialTone: !status || status === "all" ? "" : /^(booking|pending|red)$/.test(status) ? "red" : /^(completed|delivered|done)$/.test(status) ? "done" : "yellow" };
}
