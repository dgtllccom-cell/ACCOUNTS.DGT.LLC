import { describe, expect, it } from "vitest";
import { buildLine, carriedBy, countLines, first, lineMatches, wayFrom, wayOf, type RawLoad } from "@/lib/purchases/business-tracking";
import { joinShipments } from "@/lib/services/business-tracking-service";

const TODAY = "2026-12-27";
const load = (x: Partial<RawLoad> = {}): RawLoad => ({
  id: "booking:1", source: "booking", kind: "purchase", no: "PB-1", loadingNo: "LD-1", date: "2026-12-01", party: "Mill", goods: "Rice", qty: 10, unit: "Bags", gross: 0, net: 0, way: "road", container: "", bl: "", seal: "", vessel: "", voyage: "", truck: "TKA-1", driver: "Khan", mobile: "", flight: "", awb: "", rail: "", carrier: "",
  from: "Quetta", to: "Dubai", stops: [], departure: "", eta: "", loadedBy: "Ali", left: false, arrivedOn: "", customs: "", customsOn: "", finished: false, finishedOn: "", finishedBy: "", finishedPlace: "", part: null, shift: null, lane: null, events: [], country: "", branch: "", links: [], orderId: "po", shipmentNo: "", ...x });
const lane = (step: string, x = {}) => ({ id: "l", step, at: "2026-12-20T10:00:00Z", by: "Naseeb", place: "", next: "", leg: 1, holder: "", waiting: false, ...x });
const line = (x: Partial<RawLoad>) => buildLine(load(x), TODAY);
const event = (code: string, at: string, place: string) => ({ code, name: code, place, at, by: "Agent", note: "" });

describe("way of transport", () => {
  it("reads every way of writing it, and does not guess from other words", () => {
    for (const [w, words] of Object.entries({ sea: ["By Sea", "by_sea", "Vessel", "sea"], road: ["By Road", "Truck", "by_road"], air: ["By Air", "air", "Flight"], rail: ["By Rail", "By Train", "train"] })) for (const x of words) expect(wayOf(x)).toBe(w);
    for (const x of ["", null, "Local Market", "Fair price", "Broadway"]) expect(wayOf(x)).toBeNull();
  });
  it("uses the papers when nobody chose a way", () => {
    expect(wayFrom(["Local Market"], { truck: "TKA-1" })).toBe("road");
    expect(wayFrom([null], { awb: "176", truck: "TKA-1" })).toBe("air");
    expect(wayFrom([], { container: "MSCU1234567" })).toBe("sea");
    expect(wayFrom([], { container: "LOT 5" })).toBeNull();
  });
  it("words that stand for an empty field are empty", () => { expect(first("—", "Loading Facility", "pending", "Chaman")).toBe("Chaman"); });
});

describe("where it is now", () => {
  it("loaded only: red, still at the loading place", () => expect(line({})).toMatchObject({ tone: "red", now: { step: "loaded", place: "Quetta", at: "2026-12-01", by: "Ali" }, next: { place: "Dubai", step: "way" } }));
  it("a departure date that has come counts, and is called what it is", () => {
    expect(line({ departure: "2026-12-26" })).toMatchObject({ tone: "yellow", now: { step: "way", place: "Quetta", leftFrom: true, byDate: true, by: "" } });
    expect(line({ departure: "2026-12-28" }).tone).toBe("red");
  });
  it("an expected date never makes a load arrive; it is late", () => expect(line({ departure: "2026-12-10", eta: "2026-12-20" })).toMatchObject({ now: { step: "way" }, late: true }));
  it("names the next stop that is still ahead", () => {
    const stops = [{ place: "Chaman", date: "2026-12-26" }, { place: "Karachi", date: "2026-12-29" }];
    expect(line({ departure: "2026-12-25", stops }).next).toEqual({ place: "Karachi", step: "stop" });
    expect(line({ stops }).next.place).toBe("Chaman");
  });
  it("the lane decides over the dates; a newer shipment message adds the place", () => {
    expect(line({ departure: "2026-12-10", lane: lane("arrived", { place: "Jebel Ali" }) })).toMatchObject({ now: { step: "arrived", place: "Jebel Ali", by: "Naseeb", byDate: false } });
    expect(line({ lane: lane("in_transit"), events: [event("transshipment", "2026-12-22T00:00:00Z", "Salalah")] })).toMatchObject({ now: { step: "way", place: "Salalah", leftFrom: false, by: "Agent" } });
    expect(line({ lane: lane("in_transit"), events: [event("transshipment", "2026-12-18T00:00:00Z", "Salalah")] }).now).toMatchObject({ place: "Quetta", leftFrom: true, by: "Naseeb" });
  });
  it("a load that waits to be accepted has not moved for that", () => expect(line({ lane: lane("loaded", { waiting: true, holder: "Chaman Branch" }) })).toMatchObject({ tone: "red", now: { step: "waiting", place: "Quetta" } }));
  it("a second leg starts where the first ended and does not arrive at the first place again", () => {
    expect(line({ arrivedOn: "2026-12-15", lane: lane("in_transit", { leg: 2, place: "Dubai", next: "Muscat" }) })).toMatchObject({ to: "Muscat", now: { step: "way", place: "Dubai", leftFrom: true } });
    expect(line({ lane: lane("arrived", { leg: 2, place: "Dubai", next: "Muscat" }) }).now.place).toBe("Muscat");
  });
  it("part received is not complete; all received is", () => {
    expect(line({ part: { done: 4, of: 10 } })).toMatchObject({ tone: "yellow", now: { step: "arrived" } });
    const done = line({ finished: true, finishedOn: "2026-12-22", finishedPlace: "Store A" });
    expect(done).toMatchObject({ tone: "done", late: false, now: { step: "received", place: "Store A" }, next: { place: "", step: "" } });
    expect(done.steps.every((s) => s.state === "done")).toBe(true);
  });
  it("shows customs only for a load that has it", () => {
    expect(line({ departure: "2026-12-20" }).steps.map((s) => s.key)).toEqual(["loaded", "way", "arrived", "received"]);
    expect(line({ lane: lane("under_clearance") }).steps.map((s) => `${s.key} ${s.state}`)).toEqual(["loaded done", "way done", "arrived done", "customs now", "cleared later", "received later"]);
  });
});

describe("list helpers", () => {
  it("finds by truck, also the one it was moved to", () => { const r = load({ shift: { truck: "LHR 99", mobile: "", date: "" } }); expect(lineMatches(r, "lhr-99")).toBe(true); expect(lineMatches(r, "tka1")).toBe(true); expect(lineMatches(r, "xyz")).toBe(false); });
  it("says what carries it", () => { expect(carriedBy(load({ way: "sea", vessel: "ANNA", voyage: "26W", container: "C1" }))).toEqual(["ANNA, 26W", "C1"]); expect(carriedBy(load({ way: "air", flight: "EK 1", awb: "176" }))).toEqual(["EK 1", "176"]); expect(carriedBy(load({ way: "rail", rail: "W9" }))).toEqual(["W9", ""]); expect(carriedBy(load())).toEqual(["TKA-1", "Khan"]); });
  it("counts ways, kinds and colours", () => expect(countLines([line({}), line({ way: null, kind: "sale" }), line({ way: "air", finished: true })])).toEqual({ ways: { all: 3, sea: 0, road: 1, air: 1, rail: 0 }, kinds: { purchase: 2, local_purchase: 0, sale: 1, transfer: 0 }, tones: { red: 2, yellow: 0, done: 1 } }));
  it("puts a handed-over shipment on its own container, and alone when it cannot tell which load it is", () => {
    const h = (c: string) => ({ id: "s", no: "CO-1", source: "purchase_orders", sourceId: "po", containers: [c], raw: load({ id: "shipment:s", vessel: "ANNA" }), events: [event("arrived", "2026-12-20T00:00:00Z", "Sohar")] });
    const two = () => [load({ id: "booking:1", container: "MSCU 1" }), load({ id: "booking:2", container: "MSCU 2" })];
    const joined = joinShipments(two(), [h("mscu2")]);
    expect(joined).toHaveLength(2); expect(joined[1]).toMatchObject({ shipmentNo: "CO-1", vessel: "ANNA" }); expect(joined[0].shipmentNo).toBe("");
    expect(joinShipments(two(), [h("other")])).toHaveLength(3);
    expect(joinShipments([load()], [h("other")])).toHaveLength(1);
  });
});

describe("steps", () => {
  it("the first leg's dates are not shown as the second leg's", () => {
    const l = line({ departure: "2026-12-01", eta: "2026-12-10", arrivedOn: "2026-12-11", lane: lane("in_transit", { leg: 2, place: "Dubai", next: "Muscat" }) });
    expect(l).toMatchObject({ departure: "2026-12-20", eta: "", late: false });
    expect(l.steps.find((x) => x.key === "arrived")).toMatchObject({ state: "later", place: "Muscat", at: "" });
  });
  it("who has the load stands between what is done and what is ahead", () => expect(line({ lane: lane("arrived", { holder: "Chaman Branch" }) }).steps.map((x) => x.key)).toEqual(["loaded", "way", "arrived", "handed", "received"]));
});
