import { describe, expect, it } from "vitest";
import { board, entryLine, linkEntries, matches, orderLine, positionOfEvent, statusAfter, trackingFilters, type Position } from "@/lib/shipping/tracking-lines";

const NOW = new Date("2026-12-27T12:00:00Z");
const order = (over: any = {}) => ({
  id: "o1", order_no: "CL-1", created_at: "2026-12-20T05:00:00Z", status: "completed", current_stage: "completed", customer_name: "Ahmad", transport_mode: "by_sea",
  loading_country_name: "United Arab Emirates", loading_place: "Dubai", exit_border_port_name: "Jebel Ali", receiving_country_name: "Pakistan", receiving_place: "Lahore", entry_border_port_name: "Karachi Port",
  loading_customs_required: false, receiving_customs_required: false, truck_number: "TO BE ASSIGNED", intermediate_stages: [], goods_items: [], ...over
});
const entry = (over: any = {}) => ({ id: "e1", bl_number: "MSC-77 1", shipping_line_name: "MSC", vessel_name: "MSC Anna", voyage_number: "104W", container_number: "MSCU 123456-7", loading_port: "Jebel Ali", discharge_port: "Karachi", etd: "2026-12-20", eta: "2026-12-30", shipment_status: "booked", created_at: "2026-12-19T00:00:00Z", report_payload: { shippingType: "By Sea", exporter: "Seller", importer: "Buyer" }, ...over });
const truck = (over: any = {}) => entry({ id: "t1", bl_number: "CMR-9", container_number: "TKR-55", vessel_name: null, voyage_number: null, report_payload: { shippingType: "By Road", transport: { driverName: "Karim", borderPoint: "Chaman", carriedContainer: "MSCU1234567" } }, loading_port: "Quetta", discharge_port: "Kandahar", ...over });
const at = (place: string, code: any = "transshipment", time = "2026-12-26T10:00:00Z", over: Partial<Position> = {}): Position => ({ id: place + time, at: time, code, place, note: "", by: "Ali", eta: "", ...over });

describe("which entry belongs to which order", () => {
  it("by its link, by the order written in it, by its leg or by the BL number of a leg; Business records never", () => {
    const l = linkEntries([order()], [{ id: "leg1", order_id: "o1", bl_number: "HL 500" }], [
      entry({ id: "a", order_id: "o1" }), truck({ id: "b", report_payload: { shippingType: "By Road", orderId: "o1" } }), truck({ id: "c", report_payload: { shippingType: "By Road", orderNo: "cl-1" } }), entry({ id: "d", leg_id: "leg1" }), entry({ id: "e", bl_number: "hl-500" }),
      entry({ id: "alone" }), entry({ id: "hidden", report_payload: { shippingType: "By Sea", orderId: "an-order-this-login-does-not-see" } }), entry({ id: "p", purchase_order_id: "x" }), entry({ id: "s", sales_order_id: "x" }), entry({ id: "l", loading_record_id: "x", order_id: "o1" })
    ]);
    expect(l.linked.get("o1")!.map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(l.alone.map((r) => r.id)).toEqual(["alone", "hidden"]);
  });
});

describe("where an order is", () => {
  it("a completed order entry is not a delivered shipment", () => {
    const { line } = orderLine(order(), [], [], [], NOW);
    expect(line.tone).toBe("yellow"); expect(line.now).toMatchObject({ kind: "step", stage: { key: "move-to-port" } });
  });
  it("not started is red; its entries bring their numbers and ways", () => {
    const { line } = orderLine(order({ status: "pending", current_stage: "booking" }), [], [entry(), truck()], [], NOW);
    expect(line).toMatchObject({ tone: "red", ways: ["by_sea", "by_road"], from: "Dubai, United Arab Emirates", to: "Lahore, Pakistan" });
    expect(line.refs).toHaveLength(2);
    expect(line.refs[1]).toMatchObject({ truck: "TKR-55", driver: "Karim" });
  });
  it("one vehicle known twice is one, two trucks stay two", () => {
    const { line } = orderLine(order(), [{ transport_mode: "by_sea", container_number: "MSCU1234567", vessel_name: "" }], [entry(), truck(), truck({ id: "t2", bl_number: "CMR-10", container_number: "TKR-56" })], [], NOW);
    expect(line.refs.map((r) => r.truck || r.container)).toEqual(["MSCU 123456-7", "TKR-55", "TKR-56"]);
  });
  it("the newest written place moves the steps and names the next place", () => {
    const { line, steps } = orderLine(order(), [], [], [at("Jebel Ali", "vessel_departed", "2026-12-22T10:00:00Z"), at("Karachi Port", "arrived")], NOW);
    expect(line.now).toMatchObject({ kind: "position", place: "Karachi Port", by: "Ali", code: "arrived" });
    expect(steps.map((s) => [s.key, s.state])).toEqual([["order", "done"], ["truck", "done"], ["goods", "done"], ["move-to-port", "done"], ["move-leg-0", "done"], ["move-from-port", "now"]]);
    expect(line.next).toEqual({ place: "Lahore, Pakistan", way: "by_road" });
  });
  it("a ship that left its port is on its way, not there", () => {
    expect(orderLine(order(), [], [], [at("Jebel Ali", "vessel_departed")], NOW).line.next).toEqual({ place: "Karachi Port", way: "by_sea" });
  });
  it("a step finished later than the last position is the newer news", () => {
    const o = order({ progress: { "move-to-port": { at: "2026-12-26T18:00:00Z", by: "Sara" } } });
    expect(orderLine(o, [], [], [at("Dubai")], NOW).line.now).toMatchObject({ kind: "mark", place: "Jebel Ali", by: "Sara" });
  });
  it("arrived at the last place is not yet delivered; delivered ends it", () => {
    expect(orderLine(order(), [], [], [at("Lahore", "arrived")], NOW).line.tone).toBe("yellow");
    const { line, steps } = orderLine(order(), [], [], [at("Lahore", "closed")], NOW);
    expect(line).toMatchObject({ tone: "done", now: { kind: "delivered", place: "Lahore, Pakistan" }, next: { place: "" } });
    expect(steps.every((s) => s.state === "done")).toBe(true);
  });
  it("a planned or future event is not where the goods are", () => {
    expect(positionOfEvent({ id: "1", event_code: "arrived", event_time: "2026-12-20", status: "scheduled" })).toBeNull();
    expect(orderLine(order(), [], [], [at("Karachi Port", "arrived", "2027-01-05T00:00:00Z")], NOW).line.now.kind).toBe("step");
  });
  it("the line the BL form writes by itself does not put a ship that left at the port of discharge", () => {
    expect(positionOfEvent({ id: "1", event_code: "vessel_departed", event_time: "2026-12-20", status: "completed", location_name: "Karachi", remarks: "Status updated to in_transit" })).toMatchObject({ place: "", note: "" });
  });
});

describe("an entry without an order", () => {
  it("shows its status until a place is written", () => {
    expect(entryLine(entry(), NOW).line).toMatchObject({ tone: "red", now: { kind: "status", status: "booked", place: "" }, next: { place: "Karachi", way: "by_sea" } });
  });
  it("passes its border and arrives; a written place colours it", () => {
    const r = truck({ shipment_status: "in_transit", report_payload: { shippingType: "By Road", transport: { borderPoint: "Chaman" }, tracking: [at("Quetta", "vessel_departed", "2026-12-25T00:00:00Z")] } });
    expect(entryLine(r, NOW).line.next.place).toBe("Chaman");
    r.report_payload.tracking.push(at("Chaman"));
    const { line, steps } = entryLine(r, NOW);
    expect(line).toMatchObject({ tone: "yellow", now: { place: "Chaman" }, next: { place: "Kandahar" } });
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "now", "later", "later"]);
  });
  it("late only while it is running; cancelled goes to the bottom without a next place", () => {
    expect(entryLine(entry({ eta: "2026-12-26" }), NOW).line.late).toBe(true);
    expect(entryLine(entry({ eta: "2026-12-26", shipment_status: "delivered" }), NOW).line).toMatchObject({ late: false, tone: "done", now: { kind: "delivered", place: "Karachi" } });
    expect(entryLine(entry({ shipment_status: "cancelled" }), NOW).line).toMatchObject({ tone: "done", now: { status: "cancelled" }, next: { place: "" } });
  });
  it("its status only moves forward", () => {
    expect([statusAfter("draft", "vessel_departed"), statusAfter("arrived", "transshipment"), statusAfter("cleared", "arrived"), statusAfter("in_transit", "closed"), statusAfter("cancelled", "arrived"), statusAfter("booked", "loaded")]).toEqual(["in_transit", "arrived", "cleared", "delivered", "cancelled", "booked"]);
  });
});

describe("the table", () => {
  const lines = [entryLine(entry({ shipment_status: "delivered" }), NOW).line, entryLine(truck({ shipment_status: "in_transit" }), NOW).line, orderLine(order({ status: "pending", current_stage: "x" }), [], [truck({ id: "t9", container_number: "ZZ-1", report_payload: { shippingType: "By Road" } })], [], NOW).line];
  it("counts every tab, red first and finished last; an order of two ways stands under both", () => {
    const b = board(lines, {});
    expect(b.counts).toEqual({ all: 3, by_sea: 2, by_road: 2, by_air: 0, by_rail: 0 });
    expect(b.rows.map((l) => l.tone)).toEqual(["red", "yellow", "done"]);
    expect(board(lines, { way: "by_road", tone: "yellow" })).toMatchObject({ total: 1, tones: { red: 1, yellow: 1, done: 0 } });
  });
  it("finds every number however it is written", () => {
    for (const q of ["mscu1234567", "msc anna", "104w", "msc771", "MSC-77 1"]) expect(matches(lines[0], q), q).toBe(true);
    for (const q of ["tkr55", "karim", "cmr 9", "chaman"]) expect(matches(lines[1], q), q).toBe(true);
    expect(matches(lines[2], "ZZ1")).toBe(true); expect(matches(lines[0], "tkr55")).toBe(false); expect(matches(lines[0], "--")).toBe(false);
  });
  it("understands the links of the menu and the dashboards", () => {
    expect(trackingFilters({ type: "vessel" }).initialWay).toBe("by_sea"); expect(trackingFilters({ tab: "trucks", id: "7", q: "a" })).toMatchObject({ initialWay: "by_road", initialId: "7", initialQuery: "a" });
    expect(trackingFilters({ status: "completed" }).initialTone).toBe("done"); expect(trackingFilters({ status: "all" }).initialTone).toBe("");
  });
});
