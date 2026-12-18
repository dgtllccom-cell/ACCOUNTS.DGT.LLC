import { describe, expect, it } from "vitest";
import { actionLinks, changedBillKeys, groupBills, loadAlerts, scopeBills, summarize, viewBills } from "@/lib/purchases/status-journal";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const load = (o: Record<string, unknown>) => ({
  id: `id-${Math.random().toString(36).slice(2)}`, source_type: "purchase_booking", purchase_ref_no: "PB-1", lane_status: "in_transit",
  loaded_quantity: 100, gross_weight: 1000, net_weight: 980, updated_at: hoursAgo(1), loading_date: "2026-12-10",
  country_id: "c-ae", country_branch_id: "m-dxb", city_branch_id: "ci-jaf", country_name: "UAE", ...o,
});

describe("purchase status journal model", () => {
  it("groups loads of one bill and sums quantities and weights", () => {
    const bills = groupBills([load({}), load({ loaded_quantity: 50, gross_weight: 500, net_weight: 490 })], NOW);
    expect(bills).toHaveLength(1);
    expect(bills[0].quantity).toBe(150);
    expect(bills[0].grossWeight).toBe(1500);
    expect(bills[0].netWeight).toBe(1470);
    expect(bills[0].category).toBe("transit");
    expect(bills[0].tone).toBe("green");
  });

  it("ignores sales rows", () => {
    expect(groupBills([load({ source_type: "sales_booking" }), load({ source_type: "local_sales" })], NOW)).toHaveLength(0);
  });

  it("flags a moving load with no update for more than 48 hours, and turns the bill red", () => {
    expect(loadAlerts(load({ updated_at: hoursAgo(50) }), NOW)).toContain("stale_tracking");
    expect(loadAlerts(load({ updated_at: hoursAgo(10) }), NOW)).toEqual([]);
    const [b] = groupBills([load({ updated_at: hoursAgo(60) })], NOW);
    expect(b.tone).toBe("red");
  });

  it("raises overdue clearance, receiving and transfer only after 72 hours", () => {
    expect(loadAlerts(load({ lane_status: "under_clearance", updated_at: hoursAgo(80) }), NOW)).toEqual(["clearance_overdue"]);
    expect(loadAlerts(load({ lane_status: "final_disposition_pending", updated_at: hoursAgo(80) }), NOW)).toEqual(["receiving_overdue"]);
    expect(loadAlerts(load({ lane_status: "arrived", updated_at: hoursAgo(80) }), NOW)).toEqual(["transfer_overdue"]);
    expect(loadAlerts(load({ lane_status: "arrived", updated_at: hoursAgo(20) }), NOW)).toEqual([]);
    expect(loadAlerts(load({ lane_status: "completed", updated_at: hoursAgo(500) }), NOW)).toEqual([]);
  });

  it("keeps a partly received bill open and amber until every load is completed", () => {
    const [b] = groupBills([load({ lane_status: "completed" }), load({ lane_status: "final_disposition_pending" })], NOW);
    expect(b.partial).toBe(true);
    expect(b.category).toBe("awaiting");
    expect(b.tone).toBe("amber");
    expect(b.alerts).toContain("partial");
    const [done] = groupBills([load({ lane_status: "completed" }), load({ lane_status: "completed" })], NOW);
    expect(done.category).toBe("completed");
  });

  it("uses the least advanced open load as the bill status and action target", () => {
    const a = load({ lane_status: "customs_pending" });
    const b = load({ lane_status: "in_transit" });
    const [bill] = groupBills([a, b], NOW);
    expect(bill.status).toBe("in_transit");
    expect(bill.focusId).toBe(b.id);
  });

  it("filters by tab, branch, date range and search, then by view and alert", () => {
    const bills = groupBills([
      load({ purchase_ref_no: "PB-1" }),
      load({ purchase_ref_no: "PB-2", country_id: "c-pk", loading_date: "2026-11-01", goods_name: "Rice" }),
      load({ purchase_ref_no: "LP-9", source_type: "local_purchase" }),
      load({ purchase_ref_no: "PB-3", lane_status: "completed" }),
    ], NOW);
    const base = { source: "purchase_booking" as const, view: "open" as const };
    expect(scopeBills(bills, base).map((b) => b.billNo).sort()).toEqual(["PB-1", "PB-2", "PB-3"]);
    expect(scopeBills(bills, { ...base, countryId: "c-pk" }).map((b) => b.billNo)).toEqual(["PB-2"]);
    expect(scopeBills(bills, { ...base, from: "2026-12-01" }).map((b) => b.billNo).sort()).toEqual(["PB-1", "PB-3"]);
    expect(scopeBills(bills, { ...base, q: "rice" }).map((b) => b.billNo)).toEqual(["PB-2"]);
    const scoped = scopeBills(bills, base);
    expect(viewBills(scoped, { view: "open" }).map((b) => b.billNo).sort()).toEqual(["PB-1", "PB-2"]);
    expect(viewBills(scoped, { view: "completed" }).map((b) => b.billNo)).toEqual(["PB-3"]);
    expect(summarize(scoped).byCategory).toEqual({ transit: 2, awaiting: 0, completed: 1 });
  });

  it("reports which bills changed since the last refresh", () => {
    const bills = groupBills([load({ purchase_ref_no: "PB-1" }), load({ purchase_ref_no: "PB-2" })], NOW);
    expect(changedBillKeys(new Map(), bills)).toEqual([]);
    const prev = new Map(bills.map((b) => [b.key, b.lastUpdate]));
    prev.set(bills[0].key, 1);
    expect(changedBillKeys(prev, bills)).toEqual([bills[0].key]);
  });

  it("sends every action to an existing screen", () => {
    const [b] = groupBills([load({})], NOW);
    const l = actionLinks(b);
    expect(l.transfer).toContain("/dashboard/purchase/purchase-transit-lane?");
    expect(l.transfer).toContain("action=transfer");
    expect(l.tracking).toContain("/dashboard/purchase/shipment-tracking?purchaseLaneId=");
    expect(l.receiving).toBe("/dashboard/purchase/journal-booking-stock");
  });
});
