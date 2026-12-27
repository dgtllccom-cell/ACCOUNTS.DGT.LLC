import type { ReactNode } from "react";
import { clock as clockOf, day as dayOf } from "@/features/clearing-agent/components/order-cells";
import { stageWords } from "@/features/clearing-agent/components/order-stage-words";
import type { Way } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";
import type { EntryStep, TrackLine, TrackNow, TrackRef } from "@/lib/shipping/tracking-lines";
import { ENTRY_MODES, MODES, statusWord, type Word } from "@/lib/shipping/transport-entries";
import type { TrackingEventCode } from "@/lib/types/shipment-tracking";

/** A date or a time keeps its own order inside Urdu, Arabic, Persian and Pashto lines. */
const ltr = (v: string) => (v ? `\u2066${v}\u2069` : "");
export const clock = (v: unknown) => ltr(clockOf(v)), day = (v: unknown) => ltr(dayOf(v));

/** What a written position says. The same words stand in the table, the messages and the form. */
export const EVENT_WORDS: Record<TrackingEventCode, string> = {
  booking_confirmed: "Booked", empty_picked_up: "Empty container taken", gate_in: "Entered the port", loaded: "Loaded", vessel_departed: "Left", transshipment: "Passing through",
  vessel_voyage_change: "Vessel or voyage changed", arrived: "Arrived", discharged: "Unloaded", gate_out: "Left the port gate", empty_returned: "Empty container returned", closed: "Delivered"
};
const STEP_WORDS: Record<EntryStep, string> = { booked: "Booked", left: "Left", border: "At the border", arrived: "Arrived", cleared: "Customs cleared", delivered: "Delivered" };
export const WAY_WORDS: Record<Way, string> = { by_sea: "Vessel", by_road: "Truck", by_air: "Air", by_rail: "Train" };

export const trackWord = (lang: string) => (k: string, f: string) => t(lang as never, `trks.${k}` as never, f);
export const eventWord = (lang: string, c: TrackingEventCode) => trackWord(lang)(`ev_${c}`, EVENT_WORDS[c]);
export const stepWord = (lang: string, s: EntryStep) => trackWord(lang)(`step_${s}`, STEP_WORDS[s]);
export const wayWord = (lang: string, w: Way) => trackWord(lang)(`way_${w}`, WAY_WORDS[w]);
const plain = (lang: string, w: Word) => t(lang as never, w[0] as never, w[1]);
const modeOfWay = (w: Way) => MODES[ENTRY_MODES.find((m) => MODES[m].way === w) ?? "sea"];

/** The place without its country, for the table; the whole name shows when it is pointed at. */
export const shortPlace = (v: string) => v.split(",")[0].replace(/\s*\([^)]*\)\s*$/, "").replace(/\bInternational Airport\b/, "Airport").trim();

/** Two lines about where the goods are, and everything behind them. */
export function nowWords(lang: string, n: TrackNow): { top: string; below: string; rows: Array<[string, ReactNode]> } {
  const tt = trackWord(lang), what = n.kind === "position" && n.code ? eventWord(lang, n.code) : n.kind === "mark" && n.stage ? stageWords(lang, n.stage).done : n.kind === "step" && n.stage ? stageWords(lang, n.stage).title : n.kind === "delivered" ? tt("ev_closed", "Delivered") : n.status ? plain(lang, statusWord(n.status)) : "";
  const rows: Array<[string, ReactNode]> = [[tt("what", "What happened"), what], [tt("place", "Place"), n.place], [tt("time", "Time"), clock(n.at)], [n.kind === "step" ? tt("work_with", "Work is with") : tt("written_by", "Written by"), n.by], [tt("source", "Source"), n.kind === "position" || n.kind === "mark" ? tt("not_live", "Written by our people, not a live signal") : ""]];
  if (n.kind === "position" || n.kind === "mark") return { top: shortPlace(n.place) || what, below: [n.place ? what : "", clock(n.at)].filter(Boolean).join(", "), rows };
  if (n.kind === "status") return { top: what, below: tt("no_place", "No place written yet"), rows };
  return { top: what || "—", below: [shortPlace(n.place), clock(n.at)].filter(Boolean).join(", "), rows };
}

/** The vehicle of one way: ship and container, truck and driver, flight, train and wagon. */
export function refPair(r: TrackRef): [string, string] {
  const l = r.way === "by_road" ? [r.truck, r.driver, r.container] : r.way === "by_air" ? [r.voyage, r.carrier, r.hawb] : r.way === "by_rail" ? [r.voyage, r.truck, r.container] : [r.vessel, r.container, r.voyage], known = l.filter(Boolean);
  return [known[0] ?? r.carrier, known[1] ?? ""];
}
export function refRows(lang: string, r: TrackRef): Array<[string, ReactNode]> {
  const m = modeOfWay(r.way), w = (k: string, f: string) => t(lang as never, k as never, f), num = (v: string) => (v ? <bdi dir="ltr">{v}</bdi> : "");
  return ([
    [plain(lang, m.doc.word), num(r.doc)], [plain(lang, m.carrier.word), r.carrier], [w("ble.lbl_vessel_name", "Vessel Name"), r.vessel],
    [r.way === "by_air" ? w("tent.flight_no", "Flight No.") : r.way === "by_rail" ? w("tent.train_no", "Train No.") : w("ble.lbl_voyage_number", "Voyage Number"), num(r.voyage)],
    [r.way === "by_rail" ? w("tent.wagon_no", "Wagon No.") : w("tent.truck_no", "Truck No."), num(r.truck)], [w("tent.trailer_no", "Trailer No."), num(r.trailer)], [w("tent.driver_name", "Driver Name"), r.driver], [w("tent.driver_phone", "Driver Phone"), num(r.phone)],
    [w("ble.gt_container_no", "Container No"), num(r.container)], [w("ble.lbl_seal_number", "Seal Number"), num(r.seal)], [w("tent.hawb_no", "House Airway Bill No. (HAWB)"), num(r.hawb)],
    [trackWord(lang)("from", "From"), r.from], [trackWord(lang)("to", "To"), r.to], [w("tent.departure_date", "Departure Date"), day(r.etd)], [w("tent.arrival_date", "Arrival Date"), day(r.eta)]
  ] as Array<[string, ReactNode]>).map(([k, v]) => [k.replace(/\s*\*\s*$/, ""), v] as [string, ReactNode]).filter(([, v]) => v !== "");
}
/** The vehicle to show first: the one of the open tab, else the first that has a number. */
export const mainRef = (l: TrackLine, way: string): TrackRef | undefined => l.refs.find((r) => r.way === way) ?? [...l.refs].sort((a, b) => l.ways.indexOf(a.way) - l.ways.indexOf(b.way))[0];
