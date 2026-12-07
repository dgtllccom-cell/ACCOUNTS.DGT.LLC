import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blankEntryValues, buildDestination, storedEntryFields, type LoadingEntryValues } from "@/lib/loading/entry-model";
import {
  allocateLoadings,
  extractPoGoodsLines,
  loadingDestinationOf,
  loadingFactFromRow,
  loadingStockStatus,
  loadingTruckOf,
  receivingFacts,
  shipDetailsOf,
  truckOrContainerOf,
  type LoadingFact,
} from "@/lib/stock-journal/model";

/**
 * The "New Loading Entry" destination (warehouse / shift to another truck / export) is an ATTRIBUTE of the one loading record
 * (report_payload.destination). Journal Booking Stock only DISPLAYS it: current truck in Ship Details + a status chip.
 */

const TODAY = "2026-12-06";
const form = (over: Partial<LoadingEntryValues>) => blankEntryValues(TODAY, { truckNo: "TRK-A", quantity: "1000", ...over });
const destinationOf = (over: Partial<LoadingEntryValues>) => storedEntryFields(form(over)).destination;
const payloadOf = (over: Partial<LoadingEntryValues>) => ({ destination: destinationOf(over) });

const WAREHOUSE = { destinationKind: "warehouse" as const, warehouseName: "Kabul Central", warehouseMobile: "0700000001" };
const SHIFT = { destinationKind: "shift" as const, shiftToTruckNo: "trk-b", shiftToDriverMobile: "0700000002" };
const sea = (fields: Record<string, string> = { containerNo: "MSKU1", blNo: "BL1", portOfUnloading: "Jebel Ali" }) => ({ destinationKind: "export" as const, exportMode: "sea" as const, exportFields: fields });
const road = { destinationKind: "export" as const, exportMode: "road" as const, exportFields: { exportTruckNo: "EXP-1", driverMobile: "0700000003", destinationCountry: "Iran" } };

/** a purchase_loading_records row as the three read models select it */
const row = (over: Record<string, unknown> = {}) => ({
  id: "L1",
  loading_record_no: "PLR-1",
  container_number: "TRK-A",
  vehicle_no: "TRK-A",
  bl_number: "BL-9",
  created_at: "2026-12-01T08:00:00.000Z",
  loaded_at: null,
  loaded_quantity: "3000",
  received_quantity: null,
  damaged_quantity: 0,
  shortage_quantity: 0,
  loading_status: "loaded",
  receiving_warehouse_id: null,
  receiving_goods_id: null,
  report_payload: {},
  ...over,
});

describe("loadingDestinationOf - the destination stored on a loading record", () => {
  it("reads it from an object, a JSON string and a double-encoded string payload", () => {
    const payload = payloadOf(SHIFT);
    expect(loadingDestinationOf(payload)?.kind).toBe("shift");
    expect(loadingDestinationOf(JSON.stringify(payload))?.shift?.toTruckNo).toBe("TRK-B");
    expect(loadingDestinationOf(JSON.stringify(JSON.stringify(payload)))?.kind).toBe("shift");
  });

  it("is null for an older record without one (and for junk) - never throws", () => {
    expect(loadingDestinationOf({})).toBeNull();
    expect(loadingDestinationOf(null)).toBeNull();
    expect(loadingDestinationOf("not json")).toBeNull();
    expect(loadingDestinationOf({ destination: "somewhere" })).toBeNull();
    expect(loadingDestinationOf({ destination: { kind: "teleport" } })).toBeNull();
  });
});

describe("loadingTruckOf - the truck the goods are on NOW", () => {
  it("a record without a destination, a warehouse destination and an export stay on their own truck", () => {
    for (const payload of [{}, payloadOf(WAREHOUSE), payloadOf(sea()), payloadOf(road)]) {
      expect(loadingTruckOf("TRK-A", payload)).toMatchObject({ truckNo: "TRK-A", shiftedFromTruckNo: "" });
    }
  });

  it("a shift moves the goods to the NEW truck and remembers the first one", () => {
    expect(loadingTruckOf("TRK-A", payloadOf(SHIFT))).toMatchObject({ truckNo: "TRK-B", shiftedFromTruckNo: "TRK-A" });
  });

  it("shifting onto the same truck (any spacing / case) is not a shift", () => {
    expect(loadingTruckOf("trk-a", payloadOf({ ...SHIFT, shiftToTruckNo: "TRK-A" }))).toMatchObject({ shiftedFromTruckNo: "" });
  });
});

describe("Ship Details / Truck-or-Container show the CURRENT truck", () => {
  const fact = (over: Record<string, unknown>) => loadingFactFromRow(row(over));

  it("unshifted: container, truck and B/L, each once", () => {
    const f = fact({ container_number: "MSKU1234567", vehicle_no: "TRK-A" });
    expect(shipDetailsOf(f)).toBe("MSKU1234567 · TRK-A · BL-9");
    expect(truckOrContainerOf(f)).toBe("MSKU1234567");
  });

  it("a truck-only load (container column repeats the truck) is not printed twice", () => {
    const f = fact({});
    expect(shipDetailsOf(f)).toBe("TRK-A · BL-9");
    expect(truckOrContainerOf(f)).toBe("TRK-A");
  });

  it("shifted: the new truck replaces the old one - the old truck must not appear beside it", () => {
    const f = fact({ report_payload: payloadOf(SHIFT) });
    expect(f.truckNo).toBe("TRK-B");
    expect(f.vehicleNo).toBe("TRK-A"); // the stored column is untouched
    expect(shipDetailsOf(f)).toBe("TRK-B · BL-9");
    expect(truckOrContainerOf(f)).toBe("TRK-B");
  });

  it("shifted with a REAL container: the container stays, the truck becomes the new one", () => {
    const f = fact({ container_number: "MSKU1234567", report_payload: payloadOf(SHIFT) });
    expect(shipDetailsOf(f)).toBe("MSKU1234567 · TRK-B · BL-9");
  });

  it("says a dash when the loading has nothing", () => {
    expect(shipDetailsOf({ containerNo: "", vehicleNo: "", blNumber: "" })).toBe("—");
  });
});

describe("loadingStockStatus - Loaded / In transit / At port / In warehouse (display only)", () => {
  const status = (over: Record<string, unknown>, ctx?: { received?: boolean }) => loadingStockStatus(loadingFactFromRow(row(over)), ctx);

  it("an older record with no destination keeps saying In transit (what the Journal always said)", () => {
    expect(status({})).toBe("in_transit");
  });

  it("warehouse: Loaded until it has left, In transit once dispatched", () => {
    expect(status({ report_payload: payloadOf(WAREHOUSE) })).toBe("loaded");
    expect(status({ report_payload: payloadOf(WAREHOUSE), loading_status: "dispatched" })).toBe("in_transit");
  });

  it("a shift is In transit (on its new truck)", () => {
    expect(status({ report_payload: payloadOf(SHIFT) })).toBe("in_transit");
  });

  it("export: sea is At port until it departs; road is In transit", () => {
    expect(status({ report_payload: payloadOf(sea()) })).toBe("at_port");
    expect(status({ report_payload: payloadOf(sea()), loading_status: "in_transit" })).toBe("in_transit");
    expect(status({ report_payload: payloadOf(road) })).toBe("in_transit");
  });

  it("only a RECEIVED row is In warehouse - a planned warehouse never is", () => {
    expect(status({ report_payload: payloadOf(WAREHOUSE) }, { received: true })).toBe("in_warehouse");
    expect(status({ report_payload: payloadOf(WAREHOUSE) })).not.toBe("in_warehouse");
  });
});

describe("the destination never changes a stage, a quantity or the receiving warehouse", () => {
  const { lines } = extractPoGoodsLines({ form: { goodsName: "Almond", qtyNo: 10000, qtyName: "BOXES" } });
  const facts = (payload: unknown, status = "loaded"): LoadingFact[] => [loadingFactFromRow(row({ report_payload: payload, loading_status: status }))];

  it("allocateLoadings / receivingFacts give the same chunks with and without a destination", () => {
    const plain = allocateLoadings(lines, facts({}));
    for (const over of [WAREHOUSE, SHIFT, sea(), road]) {
      const withDest = allocateLoadings(lines, facts(payloadOf(over)));
      expect(withDest.chunks).toEqual(plain.chunks);
      expect(withDest.overLoaded).toEqual(plain.overLoaded);
    }
    expect(plain.chunks[0]).toMatchObject({ loaded: 3000, inTransit: 3000 });
    expect(receivingFacts(facts(payloadOf(SHIFT))[0])).toEqual(receivingFacts(facts({})[0]));
  });

  it("a shift or export does not put quantity anywhere else: the loading stays 3,000 in transit", () => {
    for (const over of [SHIFT, sea(), road]) {
      const { chunks } = allocateLoadings(lines, facts(payloadOf(over)));
      expect(chunks).toHaveLength(1);
      expect(chunks[0].inTransit).toBe(3000);
      expect(chunks[0].receivedGood).toBe(0);
    }
  });

  it("a planned warehouse is NOT receiving_warehouse_id, and the loading is never turned into 'received'", () => {
    const f = loadingFactFromRow(row({ report_payload: payloadOf(WAREHOUSE) }));
    expect(f.receivingWarehouseId).toBeNull();
    expect(f.loadingStatus).toBe("loaded");
    expect(f.received).toBeNull();
    expect(receivingFacts(f).legacyReceived).toBe(false);
  });
});

describe("loadingFactFromRow - the ONE builder behind all three read models", () => {
  // the mapping toLoadingFact / the P/S journal / the stock balance report each wrote by hand before
  const legacy = (p: any): LoadingFact => ({
    id: p.id,
    no: p.loading_record_no || "",
    containerNo: p.container_number || "",
    vehicleNo: p.vehicle_no || "",
    blNumber: p.bl_number || "",
    createdAt: new Date(p.created_at).toISOString(),
    loadedAt: p.loaded_at ? new Date(p.loaded_at).toISOString() : null,
    loaded: Number(p.loaded_quantity ?? 0),
    received: p.received_quantity == null ? null : Number(p.received_quantity),
    damaged: Number(p.damaged_quantity ?? 0),
    shortage: Number(p.shortage_quantity ?? 0),
    loadingStatus: p.loading_status || "",
    receivingWarehouseId: p.receiving_warehouse_id || null,
    receivingGoodsId: p.receiving_goods_id || null,
    customsStatus: "not_recorded",
    customsSource: "none",
    payload: p.report_payload,
  });

  it("keeps every existing field exactly as before for a record without a destination", () => {
    const r = row({ loaded_at: new Date("2026-12-02T10:00:00Z"), received_quantity: "2500", damaged_quantity: "10", shortage_quantity: "5", receiving_warehouse_id: "W1", receiving_goods_id: "G1" });
    const { truckNo, shiftedFromTruckNo, destination, ...base } = loadingFactFromRow(r);
    expect(base).toEqual(legacy(r));
    expect(truckNo).toBe("TRK-A");
    expect(shiftedFromTruckNo).toBe("");
    expect(destination).toBeNull();
  });

  it("carries the customs result the Stock Journal passes in; the other screens keep 'not recorded'", () => {
    expect(loadingFactFromRow(row())).toMatchObject({ customsStatus: "not_recorded", customsSource: "none" });
    expect(loadingFactFromRow(row(), { status: "cleared", source: "clearing_order" })).toMatchObject({ customsStatus: "cleared", customsSource: "clearing_order" });
  });

  it("an unreadable created_at does not crash the screen", () => {
    expect(loadingFactFromRow(row({ created_at: "garbage" })).createdAt).toBe("");
  });

  it("the stored destination is kept verbatim for the dashboard", () => {
    expect(loadingFactFromRow(row({ report_payload: payloadOf(WAREHOUSE) })).destination).toEqual(buildDestination(form(WAREHOUSE)));
  });
});

describe("Journal Booking Stock, the P/S journal and the Stock Balance report cannot disagree", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const stockJournal = read("lib/services/stock-journal-service.ts");
  const psJournal = read("lib/services/ps-stock-journal-service.ts");
  const balance = read("lib/services/stock-balance-report-service.ts");

  it("all three build their LoadingFact with loadingFactFromRow - no private copy of the mapping is left", () => {
    for (const src of [stockJournal, psJournal, balance]) {
      expect(src).toContain("loadingFactFromRow(");
      expect(src).not.toMatch(/vehicleNo:\s*(?:str\()?p\.vehicle_no/);
    }
  });

  it("Journal Booking Stock and the P/S journal show the current truck through the shared helpers", () => {
    expect(stockJournal).toContain("shipDetailsOf(lf)");
    expect(stockJournal).toContain("truckOrContainerOf(lf)");
    expect(psJournal).toContain("truckOrContainerOf(");
    expect(stockJournal).not.toMatch(/\[lf\.containerNo, lf\.vehicleNo, lf\.blNumber\]/);
  });

  it("the status chip is attached only to the loaded rows it describes and never feeds the stage rules", () => {
    expect(stockJournal).toContain("stockStatus: loadingStockStatus(lf)");
    expect(stockJournal).toContain("stockStatus: loadingStockStatus(lf, { received: true })");
    const model = read("lib/stock-journal/model.ts");
    const allocate = model.slice(model.indexOf("export function receivingFacts"), model.indexOf("export function confirmationStage"));
    expect(allocate.length).toBeGreaterThan(500); // really sliced receivingFacts + allocateLoadings
    expect(allocate).not.toMatch(/destination|stockStatus|loadingStockStatus|loadingTruckOf|.truckNo/);
  });
});
