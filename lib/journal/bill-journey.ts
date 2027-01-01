/**
 * Where the goods of a bill are, for the payment lists and the payment page (owner, 1-Jan-2027): loading country, port and date, receiving
 * country, port and date, and one state. Display only. Everything is read from the saved loadings; a bill without a loading shows what its
 * booking plans and says so (`planned`); an arrival that has not happened is marked `expected`. Nothing is made up: a missing value stays "".
 */
import { dmy } from "@/lib/purchases/loading-route";
import { localLoadingLines, localPurchaseLoadingStats } from "@/lib/purchases/local-purchase-loading-entry";
import { parseJsonish } from "@/lib/stock-journal/model";
import type { LoadingRecord } from "@/lib/sales/loading-workflow";

type Row = Record<string, any>;
export type JourneyState = "not_loaded" | "on_the_way" | "arrived";
export type JourneyPlace = { country: string; port: string; date: string };
export type BillJourney = {
  state: JourneyState;
  loading: JourneyPlace & { /** the booking's plan, not a loading */ planned: boolean };
  receiving: JourneyPlace & { /** not arrived yet: the saved arrival date is an expected one */ expected: boolean };
  /** how many loadings the bill has and how many of them arrived; the places above are those of the latest loading */
  loadings: number; arrived: number;
};

const text = (...values: unknown[]) => { for (const v of values) { const s = String(v ?? "").trim(); if (s && !["-", "—", "null", "undefined", "n/a"].includes(s.toLowerCase())) return s; } return ""; };
const iso = (...values: unknown[]) => { for (const v of values) { const s = text(v instanceof Date ? v.toISOString() : v); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); } return ""; };
const num = (v: unknown) => Number(v) || 0;
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** What the booking itself saved for its route, under any of the names the forms have used. */
function plannedRoute(row: Row) {
  const data: Row = parseJsonish(row.form_data) || {}, form: Row = data.form || {}, t: Row = data.transportDetails || data.transport || {};
  return {
    loading: {
      country: text(t.loadingCountry, form.loadingCountry, form.originCountry),
      port: text(t.loadingPort, form.loadingPort, form.loadingBorder, form.airportName, form.originPort, form.exitPort),
      date: iso(t.loadingDate, form.loadingDate, form.expectedLoadingDate),
    },
    receiving: {
      country: text(t.receivingCountry, t.receivedCountry, form.receivedCountry, form.receivingCountry, form.destCountry, form.destinationCountry),
      port: text(t.receivingPort, t.receivedPort, form.receivedPort, form.receivingPort, form.destinationPort, form.destPort),
      date: iso(t.receivedDate, t.arrivalDate, form.receivedDate, form.receivingDate, form.expectedReceivingDate, form.arrivalDate),
    },
  };
}

const loadedOn = (r: Row) => iso(parseJsonish(r.report_payload)?.loadingDate, r.loaded_at);
/** The same rule as the received_loading_count of the orders API. */
const hasArrived = (r: Row) => r.loading_status === "received" || Boolean(r.received_at || r.actual_arrival_date) || (num(r.loaded_quantity) > 0 && num(r.received_quantity) >= num(r.loaded_quantity));
/** A saved loading, not the "nothing loaded yet" line that the loading list makes for a booking, and not a cancelled one. */
const isLoading = (r: Row) => Boolean(r?.id) && !String(r.id).startsWith("synthetic-") && !r.deleted_at && !["cancelled", "draft"].includes(String(r.loading_status ?? ""));

/** Purchase Booking. `records` may hold the loadings of every bill; `loadingId` keeps to one loading (the Remaining list). */
export function purchaseJourney(row: Row, records: readonly Row[] = [], loadingId?: string): BillJourney {
  const plan = plannedRoute(row);
  const own = [...new Map(records.filter((r) => isLoading(r) && (loadingId ? String(r.id) === String(loadingId) : String(r.purchase_order_id) === String(row.id))).map((r) => [String(r.id), r])).values()]
    .sort((a, b) => (loadedOn(a) || iso(a.created_at)).localeCompare(loadedOn(b) || iso(b.created_at)));
  const last = own[own.length - 1];
  if (!last) {
    // the loading records are not at hand (still on their way, or not open to this user): the bill's own counters keep the state right
    const loadings = Array.isArray(row.loading_quantities) ? row.loading_quantities.length : 0, arrived = num(row.received_loading_count);
    return { state: !loadings ? "not_loaded" : arrived >= loadings ? "arrived" : "on_the_way", loading: { ...plan.loading, planned: true }, receiving: { ...plan.receiving, expected: true }, loadings, arrived };
  }
  const p: Row = parseJsonish(last.report_payload) || {}, saved: Row = p.form || {}, arrived = own.filter(hasArrived).length;
  const here = hasArrived(last), on = here ? iso(last.received_at, last.actual_arrival_date, p.actualArrivalDate) : "";
  return {
    state: arrived >= own.length ? "arrived" : "on_the_way", loadings: own.length, arrived,
    loading: {
      country: text(p.loadingCountry, saved.loadingCountry, plan.loading.country), port: text(p.loadingPort, last.loading_location, last.origin_text, saved.loadingPort, plan.loading.port),
      date: loadedOn(last), planned: false,
    },
    receiving: {
      country: text(p.receivingCountry, p.receivedCountry, saved.receivedCountry, plan.receiving.country), port: text(p.receivingPort, p.receivedPort, last.receiving_location, last.destination_text, saved.receivedPort, plan.receiving.port),
      date: on || iso(last.expected_arrival_date, p.expectedArrivalDate, p.etaDate, p.receivingDate, plan.receiving.date), expected: !on,
    },
  };
}

/** Sales Booking: its loadings are the Sales Loading records; received_date is the day the goods were really received. */
export function salesJourney(row: Row, records: readonly LoadingRecord[] = [], today = todayIso()): BillJourney {
  const plan = plannedRoute(row);
  const own = records.filter((r) => r.sales_order_id === row.id).sort((a, b) => iso(a.loading_date).localeCompare(iso(b.loading_date)) || num(a.entry_no) - num(b.entry_no));
  const last = own[own.length - 1];
  if (!last) return { state: "not_loaded", loading: { ...plan.loading, planned: true }, receiving: { ...plan.receiving, expected: true }, loadings: 0, arrived: 0 };
  const received = (r: LoadingRecord) => { const d = iso(r.received_date); return Boolean(d) && d <= today; };
  const d: Row = last.details || {}, arrived = own.filter(received).length;
  return {
    state: arrived >= own.length ? "arrived" : "on_the_way", loadings: own.length, arrived,
    loading: { country: text(d.loadingCountry, plan.loading.country), port: text(d.loadingPort, d.loadingLocation, plan.loading.port), date: iso(last.loading_date), planned: false },
    receiving: { country: text(d.receivedCountry, d.receivingCountry, plan.receiving.country), port: text(d.receivedPort, d.receivingPort, d.receivingLocation, plan.receiving.port), date: iso(last.received_date) || plan.receiving.date, expected: !received(last) },
  };
}

/** Local bill: loaded or not, and how much of it. A local sale is loaded when a Local Sales loading is saved for it. */
export type LocalLoaded = { state: "no" | "part" | "yes"; loaded: number; booked: number; date: string; place: string };
export function localLoaded(row: Row, side: "purchase" | "sales", records: readonly LoadingRecord[] = []): LocalLoaded {
  if (side === "purchase") {
    const { booked, loaded } = localPurchaseLoadingStats(row), lines = localLoadingLines(row).filter((l) => !l.draft && l.quantity > 0), last = lines[lines.length - 1];
    return { state: loaded <= 0 ? "no" : booked > 0 && loaded < booked - 0.001 ? "part" : "yes", loaded, booked, date: last?.date ?? "", place: last?.from ?? "" };
  }
  const goods: Row[] = (parseJsonish(row.form_data) || {}).goodsEntries ?? [];
  const own = records.filter((r) => r.sales_order_id === row.id), last = own[own.length - 1];
  const booked = (Array.isArray(goods) ? goods : []).reduce((s, g) => s + num(String(g.qtyNo ?? g.quantity ?? g.qty ?? "").replace(/,/g, "")), 0);
  const loaded = own.reduce((s, r) => s + (r.goods ?? []).reduce((a, g) => a + num(g.quantity), 0), 0);
  return { state: !own.length ? "no" : booked > 0 && loaded < booked - 0.001 ? "part" : "yes", loaded, booked, date: iso(last?.loading_date), place: text(last?.details?.loadingLocation, last?.details?.loadingPort) };
}

/** "Country · port, dd/mm/yyyy" in one line, for the bill page. */
export const journeyLine = (p: JourneyPlace) => [[p.country, p.port].filter((x, i, all) => x && all.indexOf(x) === i).join(" · "), p.date ? dmy(p.date) : ""].filter(Boolean).join(", ");
