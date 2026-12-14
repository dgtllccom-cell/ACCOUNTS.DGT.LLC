import { describe, expect, it } from "vitest";
import {
  checkLocalPurchaseDestination,
  localPurchaseEntryDestinationFields,
  localPurchaseLoadingStats,
} from "@/lib/purchases/local-purchase-loading-entry";
import { remainingLocalPurchaseQuantity } from "@/lib/purchases/local-purchase-loading-rules";
import type { LoadingDestination } from "@/lib/loading/entry-model";

const warehouse = { kind: "warehouse", warehouse: { name: "Al Ras Warehouse", mobile: "+971501234567" } };
const shift = { kind: "shift", shift: { toTruckNo: "TRK-C", toTruckName: "Truck C", toDriverMobile: "0501112222", date: "2026-12-05" } };
const exportSea = { kind: "export", export: { mode: "sea", fields: { containerNo: "MSKU1234567", blNo: "BL-9", portOfUnloading: "Jebel Ali", sealNo: "S1" } } };

describe("Local Purchase loading stats (UI == API)", () => {
  it("counts string-encoded loading_details like the API does, so the panel never offers a quantity the API refuses", () => {
    const entries = [{ loadedQuantity: 300 }, { loadedQuantity: "200" }];
    const asObject = localPurchaseLoadingStats({ numbers: 1000, loading_details: { entries } });
    const asString = localPurchaseLoadingStats({ numbers: 1000, loading_details: JSON.stringify({ entries }) });
    expect(asObject).toMatchObject({ booked: 1000, loaded: 500, remaining: 500 });
    expect(asString).toMatchObject({ booked: 1000, loaded: 500, remaining: 500 });
    expect(asString.remaining).toBe(remainingLocalPurchaseQuantity(1000, 500));
  });

  it("books numbers ?? quantity_kgs (a bill with numbers = 0 is NOT silently re-booked from quantity_kgs)", () => {
    expect(localPurchaseLoadingStats({ numbers: 0, quantity_kgs: 800 }).booked).toBe(0);
    expect(localPurchaseLoadingStats({ numbers: null, quantity_kgs: 800 }).booked).toBe(800);
    expect(localPurchaseLoadingStats({ numbers: "2500" }).booked).toBe(2500);
  });

  it("treats a bill completed by the old Mark Loaded action (no entries) as fully loaded, and survives junk", () => {
    expect(localPurchaseLoadingStats({ numbers: 40, loading_status: "completed", loading_details: {} })).toMatchObject({ loaded: 40, remaining: 0 });
    expect(localPurchaseLoadingStats({ numbers: 40, loading_details: "not json" })).toMatchObject({ loaded: 0, remaining: 40, entries: [] });
    expect(localPurchaseLoadingStats(null)).toMatchObject({ booked: 0, loaded: 0, remaining: 0 });
  });

  it("a shift or export entry still counts its quantity ONCE toward loaded", () => {
    const stats = localPurchaseLoadingStats({
      numbers: 10000,
      loading_details: { entries: [{ loadedQuantity: 3000, destination: warehouse }, { loadedQuantity: 1000, destination: shift }] },
    });
    expect(stats).toMatchObject({ loaded: 4000, remaining: 6000 });
  });
});

describe("Local Purchase destination re-validation (server side)", () => {
  it("accepts each valid destination and returns the sanitised object to store", () => {
    for (const raw of [warehouse, shift, exportSea]) {
      const r = checkLocalPurchaseDestination(raw, { truckNo: "TRK-A" });
      expect(r).toMatchObject({ provided: true, ok: true, errors: {}, message: "" });
      expect(r.destination?.kind).toBe(raw.kind);
    }
  });

  it("drops unknown keys so a hand-made payload cannot smuggle extra data into loading_details", () => {
    const r = checkLocalPurchaseDestination({ ...warehouse, evil: "x", warehouse: { ...warehouse.warehouse, price: 5 } }, { truckNo: "TRK-A" });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r.destination)).not.toMatch(/evil|price/);
  });

  it("refuses an incomplete destination with a readable message and the per-field errors", () => {
    // the warehouse mobile is optional at purchase loading; a warehouse with a name only is accepted
    expect(checkLocalPurchaseDestination({ kind: "warehouse", warehouse: { name: "WH" } }, { truckNo: "TRK-A" }).ok).toBe(true);
    const r = checkLocalPurchaseDestination({ kind: "warehouse", warehouse: {} }, { truckNo: "TRK-A" });
    expect(r.ok).toBe(false);
    expect(r.destination).toBeNull();
    expect(r.errors).toHaveProperty(["warehouse.name"]);
    expect(r.message).toBe("Loading destination is incomplete or invalid: warehouse name is required.");

    // Purchase loading: export details are optional (completed at the Sale); a missing mode is still refused.
    const sea = checkLocalPurchaseDestination({ kind: "export", export: { mode: "sea", fields: { sealNo: "S1" } } }, { truckNo: "TRK-A" });
    expect(sea.ok).toBe(true);
    const noMode = checkLocalPurchaseDestination({ kind: "export", export: { fields: {} } }, { truckNo: "TRK-A" });
    expect(noMode.ok).toBe(false);
    expect(Object.keys(noMode.errors)).toEqual(["export.mode"]);
  });

  it("refuses a shift onto the same truck, a bad mobile and a bad date", () => {
    expect(checkLocalPurchaseDestination(shift, { truckNo: "trk-c" }).errors).toHaveProperty(["shift.toTruckNo"]);
    const bad = checkLocalPurchaseDestination({ kind: "shift", shift: { toTruckNo: "B", toDriverMobile: "abc", date: "05/12/2026" } }, { truckNo: "A" });
    expect(Object.keys(bad.errors).sort()).toEqual(["shift.date", "shift.toDriverMobile"]);
  });

  it("refuses junk and null, but treats an ABSENT destination as a legacy call (nothing stored)", () => {
    expect(checkLocalPurchaseDestination("junk", {}).ok).toBe(false);
    expect(checkLocalPurchaseDestination(null, {}).ok).toBe(false);
    expect(checkLocalPurchaseDestination({ kind: "teleport" }, {}).ok).toBe(false);
    expect(checkLocalPurchaseDestination(undefined, {})).toMatchObject({ provided: false, ok: true, destination: null });
  });

  it("reads a string-encoded destination (what an older client or a double-encoded row carries)", () => {
    expect(checkLocalPurchaseDestination(JSON.stringify(warehouse), { truckNo: "A" }).ok).toBe(true);
  });
});

describe("Local Purchase stored entry fields", () => {
  const ctx = { originName: "UAE", billWarehouseName: "Bill WH", shippingMode: "Loading" };

  it("keeps the old defaults when no destination is sent", () => {
    expect(localPurchaseEntryDestinationFields(null, ctx)).toEqual({ blOrContainerNo: "—", transportDetails: "Loading", route: "UAE → Bill WH" });
    expect(localPurchaseEntryDestinationFields(null, {})).toMatchObject({ transportDetails: "Road Transport", route: "Local → Warehouse" });
  });

  it("warehouse: stores the warehouse name for the Warehouse Register, no BL / container", () => {
    const f = localPurchaseEntryDestinationFields(checkLocalPurchaseDestination(warehouse, {}).destination, ctx);
    expect(f).toMatchObject({ blOrContainerNo: "—", warehouseName: "Al Ras Warehouse", route: "UAE → Al Ras Warehouse", destination: { kind: "warehouse" } });
    expect(f.transportDetails).toBe("To warehouse · Al Ras Warehouse · +971501234567");
  });

  it("shift: summarises the new truck and keeps it a pure attribute of the entry", () => {
    const f = localPurchaseEntryDestinationFields(checkLocalPurchaseDestination(shift, { truckNo: "TRK-A" }).destination, ctx);
    expect(f.transportDetails).toBe("Shifted to TRK-C (Truck C) · 0501112222");
    expect(f.route).toBe("UAE → TRK-C");
    expect(f).not.toHaveProperty("warehouseName");
  });

  it("export by sea feeds the register's BL / container columns; the other modes use their own reference", () => {
    const sea = localPurchaseEntryDestinationFields(checkLocalPurchaseDestination(exportSea, {}).destination, ctx);
    expect(sea).toMatchObject({ blOrContainerNo: "MSKU1234567", containerNo: "MSKU1234567", blNo: "BL-9", route: "UAE → Jebel Ali" });
    expect(sea.transportDetails).toBe("Export by sea · BL-9");

    const roadDest: LoadingDestination = { kind: "export", export: { mode: "road", fields: { exportTruckNo: "PK-1", driverMobile: "0300111", destinationCountry: "Pakistan" } } };
    const road = localPurchaseEntryDestinationFields(roadDest, ctx);
    expect(road).toMatchObject({ blOrContainerNo: "PK-1", route: "UAE → Pakistan" });
    const trainDest: LoadingDestination = { kind: "export", export: { mode: "train", fields: { wagonNo: "W7", fromStation: "A", toStation: "B" } } };
    const train = localPurchaseEntryDestinationFields(trainDest, ctx);
    expect(train).toMatchObject({ blOrContainerNo: "W7", route: "UAE → B" });
    const airDest: LoadingDestination = { kind: "export", export: { mode: "air", fields: { awbNo: "176-1", fromAirport: "DXB", toAirport: "KBL" } } };
    const air = localPurchaseEntryDestinationFields(airDest, ctx);
    expect(air).toMatchObject({ blOrContainerNo: "176-1", route: "UAE → KBL" });
  });
});
