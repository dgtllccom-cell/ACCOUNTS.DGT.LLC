import { describe, expect, it } from "vitest";
import { buildTransferFlow, receiveProblem } from "@/lib/purchases/local-purchase-transfer-flow";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const lot = (id: string, qty: number, left: number): Json => ({
  id, goods_name: id, unit_name: "Bags", qty_purchased: qty, net_weight_kg: qty * 10, gross_weight_kg: qty * 11,
  stock: [{ state: "available", warehouse_id: null, location_label: "", rack_bin: "", qty: left }],
});
const load = (id: string, qty: number): Json => ({ id, loadedQuantity: qty, loadingNumber: id, createdAt: `2026-12-0${id.slice(-1)}T00:00:00Z` });
const move = (lotId: string, qty: number, flow: string, extra: Json = {}): Json => ({
  id: `${flow}-${lotId}-${qty}`, lot_id: lotId, qty, status: "completed", created_at: "2026-12-05T00:00:00Z", transport: { flow, group: flow, ...extra },
});
const build = (lots: Json[], entries: Json[] = [], transfers: Json[] = [], ld: Json = {}) =>
  buildTransferFlow({ purchase: { loadingDetails: { entries, ...ld } }, lots, transfers, movements: [] });

describe("Local Purchase transfer flow", () => {
  it("a posted bill with nothing loaded is ready, with everything left to load", () => {
    expect(build([lot("A", 100, 100)])).toMatchObject({ stage: "ready", toLoad: 100, onTruck: 0, pending: 100 });
  });

  it("loaded goods wait on the truck until they are received", () => {
    const f = build([lot("A", 100, 100)], [load("L1", 60)]);
    expect(f).toMatchObject({ stage: "loaded", toLoad: 40, onTruck: 60 });
    expect(receiveProblem(f, "warehouse", [{ lotId: "A", qty: 61, shortQty: 0 }])).toMatch(/Only 60/);
    expect(receiveProblem(f, "warehouse", [{ lotId: "A", qty: 55, shortQty: 5 }])).toBeNull();
  });

  it("received + shortage completes the bill and both are counted", () => {
    const f = build([lot("A", 100, 0)], [load("L1", 100)], [move("A", 95, "warehouse"), move("A", 5, "shortage")]);
    expect(f).toMatchObject({ stage: "complete", stockQty: 95, shortQty: 5, pending: 0, onTruck: 0 });
  });

  it("export needs loading first; a warehouse can receive directly", () => {
    const f = build([lot("A", 100, 100)]);
    expect(receiveProblem(f, "export", [{ lotId: "A", qty: 10, shortQty: 0 }])).toMatch(/Load the goods first/);
    expect(receiveProblem(f, "warehouse", [{ lotId: "A", qty: 10, shortQty: 0 }])).toBeNull();
  });

  it("goods received directly do not use up a later truck load", () => {
    const f = build([lot("A", 100, 60)], [load("L1", 60)], [move("A", 40, "warehouse", { direct: true })]);
    expect(f).toMatchObject({ stage: "loaded", onTruck: 60, toLoad: 0 });
  });

  it("refuses a foreign line, a repeated line and an empty request", () => {
    const f = build([lot("A", 100, 100)], [load("L1", 100)]);
    expect(receiveProblem(f, "warehouse", [{ lotId: "X", qty: 1, shortQty: 0 }])).toBeTruthy();
    expect(receiveProblem(f, "warehouse", [{ lotId: "A", qty: 1, shortQty: 0 }, { lotId: "A", qty: 1, shortQty: 0 }])).toBeTruthy();
    expect(receiveProblem(f, "warehouse", [{ lotId: "A", qty: 0, shortQty: 0 }])).toBeTruthy();
  });

  it("a reversed loading stays in the history but no longer counts", () => {
    const f = build([lot("A", 100, 100)], [], [], { reversedEntries: [{ ...load("L1", 100), reversedAt: "2026-12-02" }] });
    expect(f).toMatchObject({ stage: "ready", loaded: 0, toLoad: 100 });
    expect(f.events).toHaveLength(1);
    expect(f.events[0].status).toBe("returned");
  });

  it("one confirmation of two goods lines is one transfer in the history", () => {
    const f = build([lot("A", 10, 0), lot("B", 20, 0)], [load("L1", 30)], [move("A", 10, "warehouse"), move("B", 20, "warehouse")]);
    expect(f.events.map((e) => [e.kind, e.qty])).toEqual([["loading", 30], ["warehouse", 30]]);
  });
});
