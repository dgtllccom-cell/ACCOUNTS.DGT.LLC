import { describe, expect, it } from "vitest";
import {
  EXPORT_MODES,
  EXPORT_MODE_FIELDS,
  LENT_ERR,
  blankEntryValues,
  buildDestination,
  destinationReference,
  isLooseMobile,
  normalizeEntryValues,
  normalizeTruckNo,
  parseDestination,
  parseNumber,
  primaryContactOf,
  proportionalWeight,
  remainingOf,
  shiftTargetOf,
  sortNewestFirst,
  stockStatusOf,
  storedEntryFields,
  truckBoard,
  validateDestination,
  validateLoadingEntry,
  type LoadingDestination,
  type LoadingEntryValues,
  type PanelEntry,
} from "@/lib/loading/entry-model";
import { redactLoadingRecord } from "@/lib/purchases/loading-redaction";
import { getUiDictionaries } from "@/lib/i18n/ui";

const TODAY = "2026-12-05";
const wh = (name: string, mobile: string): LoadingDestination => ({ kind: "warehouse", warehouse: { name, mobile } });
const shiftTo = (toTruckNo: string, toTruckName = ""): LoadingDestination => ({
  kind: "shift",
  shift: { toTruckNo, ...(toTruckName ? { toTruckName } : {}), toDriverMobile: "+971500000009" },
});
let seq = 0;
const entry = (over: Partial<PanelEntry> & Pick<PanelEntry, "truckNo" | "quantity">): PanelEntry => ({
  id: `e${++seq}`, loadingDate: "2026-12-02", ...over,
});
const board = (entries: PanelEntry[]) => Object.fromEntries(truckBoard(entries).map((c) => [c.truckNo, c]));

function valid(over: Partial<LoadingEntryValues> = {}): LoadingEntryValues {
  return blankEntryValues(TODAY, {
    truckNo: "DXB 11111", quantity: "3000", warehouseName: "Main Warehouse", warehouseMobile: "+971 50 111 2222", ...over,
  });
}

describe("the brief's worked example (10,000 booked)", () => {
  const e1 = entry({ truckNo: "DXB 11111", truckName: "Truck A", quantity: 3000, destination: wh("Main Warehouse", "+971500000001"), loadingDate: "2026-12-02" });
  const e2 = entry({ truckNo: "DXB 22222", truckName: "Truck B", quantity: 1000, destination: shiftTo("DXB 33333", "Truck C"), loadingDate: "2026-12-03" });

  it("A 3,000 on board, B EMPTY, C 1,000 on board, remaining 6,000", () => {
    const b = board([e1, e2]);
    expect(b["DXB 11111"]).toMatchObject({ onBoard: 3000, empty: false, truckName: "Truck A" });
    expect(b["DXB 22222"]).toMatchObject({ onBoard: 0, empty: true, truckName: "Truck B" });
    expect(b["DXB 33333"]).toMatchObject({ onBoard: 1000, empty: false, truckName: "Truck C" });
    // a shift is an attribute of ONE entry: the quantity is counted once toward "loaded"
    const loaded = [e1, e2].reduce((a, e) => a + e.quantity, 0);
    expect(loaded).toBe(4000);
    expect(remainingOf(10000, loaded)).toBe(6000);
  });

  it("a further entry D 500 shifted to E: D EMPTY, E 500 on board, remaining 5,500", () => {
    const e3 = entry({ truckNo: "DXB 44444", quantity: 500, destination: shiftTo("DXB 55555"), loadingDate: "2026-12-05" });
    const b = board([e1, e2, e3]);
    expect(b["DXB 44444"]).toMatchObject({ onBoard: 0, empty: true });
    expect(b["DXB 55555"]).toMatchObject({ onBoard: 500, empty: false });
    expect(b["DXB 11111"].onBoard).toBe(3000);
    expect(remainingOf(10000, 3000 + 1000 + 500)).toBe(5500);
  });

  it("shows trucks newest activity first and is stable", () => {
    const order = truckBoard([e1, e2]).map((c) => c.truckNo);
    expect(order).toEqual(["DXB 33333", "DXB 22222", "DXB 11111"]);
    expect(truckBoard([e1, e2]).map((c) => c.truckNo)).toEqual(order);
    expect(truckBoard([])).toEqual([]);
  });

  it("lists entries newest first", () => {
    expect(sortNewestFirst([e1, e2]).map((e) => e.truckNo)).toEqual(["DXB 22222", "DXB 11111"]);
    const sameDay = [entry({ truckNo: "X1", quantity: 1, loadingDate: "2026-12-09" }), entry({ truckNo: "X2", quantity: 1, loadingDate: "2026-12-09" })];
    expect(sortNewestFirst(sameDay).map((e) => e.truckNo)).toEqual(["X2", "X1"]); // later stored = newer
  });
});

describe("truck board edge cases", () => {
  it("compares trucks through normalizeTruckNo (case, spacing)", () => {
    expect(normalizeTruckNo("  dxb   11111 ")).toBe("DXB 11111");
    const b = board([
      entry({ truckNo: "dxb 11111", quantity: 100 }),
      entry({ truckNo: "DXB  11111", quantity: 50, loadingDate: "2026-12-03" }),
    ]);
    expect(Object.keys(b)).toEqual(["DXB 11111"]);
    expect(b["DXB 11111"].onBoard).toBe(150);
  });

  it("a truck that shifted only part of its load is not empty; one that is refilled is not empty", () => {
    const b = board([
      entry({ truckNo: "T1", quantity: 100, destination: shiftTo("T2") }), // T1 -> 0 (empty)
      entry({ truckNo: "T1", quantity: 40, loadingDate: "2026-12-04", destination: wh("W", "+971500000001") }), // T1 loaded again
    ]);
    expect(b.T1).toMatchObject({ onBoard: 40, empty: false });
    expect(b.T2.onBoard).toBe(100);
  });

  it("a shift to the same truck is a no-op and ignores zero/invalid quantities", () => {
    const b = board([
      entry({ truckNo: "T1", quantity: 10, destination: shiftTo("t1") }),
      entry({ truckNo: "T9", quantity: 0 }),
      entry({ truckNo: "T8", quantity: Number.NaN }),
    ]);
    expect(b.T1).toMatchObject({ onBoard: 10, empty: false });
    expect(b.T9).toBeUndefined();
    expect(b.T8).toBeUndefined();
  });

  it("export and warehouse entries keep goods on the loading truck", () => {
    const b = board([entry({ truckNo: "T1", quantity: 7, destination: { kind: "export", export: { mode: "road", fields: { exportTruckNo: "EXP-1" } } } })]);
    expect(b.T1).toMatchObject({ onBoard: 7, empty: false });
  });

  it("does not drift on decimals", () => {
    const b = board([entry({ truckNo: "T1", quantity: 0.1 }), entry({ truckNo: "T1", quantity: 0.2, loadingDate: "2026-12-03" })]);
    expect(b.T1.onBoard).toBe(0.3);
  });
});

describe("quantity rules", () => {
  it("remaining is booked minus loaded and never negative", () => {
    expect(remainingOf(10000, 0)).toBe(10000);
    expect(remainingOf(10000, 9999.5)).toBe(0.5);
    expect(remainingOf(100, 150)).toBe(0);
    expect(remainingOf(Number.NaN, 5)).toBe(0);
  });

  it("allows several partial entries until remaining is 0, then blocks", () => {
    let loaded = 0;
    for (const q of [3000, 1000, 6000]) {
      const r = remainingOf(10000, loaded);
      expect(validateLoadingEntry(valid({ quantity: String(q) }), { remaining: r }).ok).toBe(true);
      loaded += q;
    }
    expect(remainingOf(10000, loaded)).toBe(0);
    expect(validateLoadingEntry(valid({ quantity: "1" }), { remaining: 0 }).errors.quantity).toBe(LENT_ERR.quantityRange);
  });

  it.each([
    ["6000", true], ["6001", false], ["0", false], ["-5", false], ["abc", false], ["0.5", true], ["6,000", true],
  ])("quantity %s against remaining 6000 -> ok=%s", (q, ok) => {
    const r = validateLoadingEntry(valid({ quantity: q }), { remaining: 6000 });
    expect(!r.errors.quantity).toBe(ok);
    if (!ok) expect(r.errors.quantity).toBe(LENT_ERR.quantityRange);
  });

  it("a blank quantity is 'required' rather than 'out of range'", () => {
    expect(validateLoadingEntry(valid({ quantity: "" }), { remaining: 10 }).errors.quantity).toBe(LENT_ERR.required);
  });

  it("parseNumber tolerates thousands separators and rejects junk", () => {
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber(7)).toBe(7);
    expect(Number.isNaN(parseNumber(""))).toBe(true);
    expect(Number.isNaN(parseNumber("x"))).toBe(true);
  });
});

describe("proportional weight", () => {
  it("is the quantity's share of the bill weight, to 2 dp", () => {
    expect(proportionalWeight(6000, 10000, 10000)).toBe(6000);
    expect(proportionalWeight(1, 3, 10)).toBe(3.33);
    expect(proportionalWeight(500, 10000, 10500)).toBe(525);
  });
  it("is 0 when it cannot be computed", () => {
    expect(proportionalWeight(5, 0, 100)).toBe(0);
    expect(proportionalWeight(5, -1, 100)).toBe(0);
    expect(proportionalWeight(0, 10, 100)).toBe(0);
    expect(proportionalWeight(Number.NaN, 10, 100)).toBe(0);
    expect(proportionalWeight(5, 10, 0)).toBe(0);
  });
});

describe("validateLoadingEntry — common fields", () => {
  it("accepts a complete warehouse entry", () => {
    expect(validateLoadingEntry(valid(), { remaining: 6000 })).toEqual({ ok: true, errors: {} });
  });

  it("requires truck number and loading date; validates date, weights and driver mobile", () => {
    const r = validateLoadingEntry(valid({ truckNo: "  ", loadingDate: "", grossWeight: "-3", netWeight: "x", driverMobile: "abc" }), { remaining: 6000 });
    expect(r.ok).toBe(false);
    expect(r.errors).toMatchObject({ truckNo: LENT_ERR.required, loadingDate: LENT_ERR.required, grossWeight: LENT_ERR.number, netWeight: LENT_ERR.number, driverMobile: LENT_ERR.mobile });
    expect(validateLoadingEntry(valid({ loadingDate: "2026-02-31" }), { remaining: 9 }).errors.loadingDate).toBe(LENT_ERR.date);
  });

  it("weights and driver mobile are optional", () => {
    expect(validateLoadingEntry(valid({ grossWeight: "", netWeight: "", driverMobile: "", driverName: "" }), { remaining: 6000 }).ok).toBe(true);
  });

  it("loose mobile check", () => {
    for (const ok of ["+971 50 123 4567", "0501234567", "(050) 123-4567"]) expect(isLooseMobile(ok)).toBe(true);
    for (const bad of ["", "12", "abc", "+9", "1".repeat(16)]) expect(isLooseMobile(bad)).toBe(false);
    // zeros only = the number is not known (owner 31-Dec-2026): accepted so the loading can be completed
    for (const unknown of ["0", "00", "0000"]) expect(isLooseMobile(unknown)).toBe(true);
  });
});

describe("destination rules", () => {
  it("warehouse needs a name and a mobile", () => {
    const r = validateDestination(valid({ warehouseName: "", warehouseMobile: "" }));
    expect(r.errors).toEqual({ "warehouse.name": LENT_ERR.required, "warehouse.mobile": LENT_ERR.required });
    expect(validateDestination(valid({ warehouseMobile: "no" })).errors["warehouse.mobile"]).toBe(LENT_ERR.mobile);
    expect(validateDestination(valid({ warehouseOther: true, warehouseName: "Free text godown" })).ok).toBe(true);
  });

  it("shift needs a different new truck, a driver mobile, and a valid date", () => {
    const base = { destinationKind: "shift" as const, shiftToTruckNo: "DXB 33333", shiftToDriverMobile: "+971500000009" };
    expect(validateDestination(valid(base)).ok).toBe(true);
    expect(validateDestination(valid({ ...base, shiftToTruckNo: "" })).errors["shift.toTruckNo"]).toBe(LENT_ERR.required);
    expect(validateDestination(valid({ ...base, shiftToTruckNo: " dxb  11111 " })).errors["shift.toTruckNo"]).toBe(LENT_ERR.sameTruck);
    expect(validateDestination(valid({ ...base, shiftToDriverMobile: "" })).errors["shift.toDriverMobile"]).toBe(LENT_ERR.required);
    expect(validateDestination(valid({ ...base, shiftToDriverMobile: "zz" })).errors["shift.toDriverMobile"]).toBe(LENT_ERR.mobile);
    expect(validateDestination(valid({ ...base, shiftDate: "tomorrow" })).errors["shift.date"]).toBe(LENT_ERR.date);
    expect(validateDestination(valid({ ...base, shiftDate: "" })).ok).toBe(true); // defaults to the loading date
  });

  it.each(EXPORT_MODES)("export by %s requires exactly its required fields", (mode) => {
    const specs = EXPORT_MODE_FIELDS[mode];
    const empty = validateDestination(valid({ destinationKind: "export", exportMode: mode, exportFields: {} }));
    expect(Object.keys(empty.errors).sort()).toEqual(specs.filter((f) => f.required).map((f) => `export.${f.key}`).sort());
    const filled: Record<string, string> = {};
    for (const f of specs) filled[f.key] = f.kind === "mobile" ? "+971500000009" : `${f.key}-1`;
    expect(validateDestination(valid({ destinationKind: "export", exportMode: mode, exportFields: filled })).ok).toBe(true);
  });

  it("the documented required fields per mode", () => {
    const req = (m: keyof typeof EXPORT_MODE_FIELDS) => EXPORT_MODE_FIELDS[m].filter((f) => f.required).map((f) => f.key);
    expect(req("sea")).toEqual(["containerNo", "blNo", "portOfUnloading"]);
    expect(req("road")).toEqual(["exportTruckNo", "driverMobile", "destinationCountry"]);
    expect(req("train")).toEqual(["wagonNo", "fromStation", "toStation"]);
    expect(req("air")).toEqual(["awbNo", "fromAirport", "toAirport"]);
  });

  it("an export road driver mobile must look like a phone number", () => {
    const r = validateDestination(valid({ destinationKind: "export", exportMode: "road", exportFields: { exportTruckNo: "E1", driverMobile: "x", destinationCountry: "Oman" } }));
    expect(r.errors).toEqual({ "export.driverMobile": LENT_ERR.mobile });
  });

  it("fields of another export mode are ignored", () => {
    const r = validateDestination(valid({ destinationKind: "export", exportMode: "air", exportFields: { containerNo: "C1", blNo: "B1" } }));
    expect(Object.keys(r.errors).sort()).toEqual(["export.awbNo", "export.fromAirport", "export.toAirport"]);
  });

  it("validates the STORED destination too (server side) and rejects a missing/unknown one", () => {
    expect(validateDestination(wh("Main", "+971500000001"), { truckNo: "T1" }).ok).toBe(true);
    expect(validateDestination(shiftTo("t1"), { truckNo: "T1" }).errors["shift.toTruckNo"]).toBe(LENT_ERR.sameTruck);
    expect(validateDestination(null).errors["destination.kind"]).toBe(LENT_ERR.required);
    expect(validateDestination({ kind: "export" }).errors["export.mode"]).toBe(LENT_ERR.required);
    expect(validateDestination({ kind: "teleport" } as unknown as LoadingDestination).ok).toBe(false);
  });

  it("validateLoadingEntry includes the destination errors", () => {
    const r = validateLoadingEntry(valid({ warehouseName: "" }), { remaining: 6000 });
    expect(r.ok).toBe(false);
    expect(r.errors["warehouse.name"]).toBe(LENT_ERR.required);
  });
});

describe("buildDestination / storedEntryFields", () => {
  it("warehouse keeps the master id only when it is not 'Other'", () => {
    expect(buildDestination(valid({ warehouseId: "w-1" })).warehouse).toEqual({ id: "w-1", name: "Main Warehouse", mobile: "+971 50 111 2222" });
    expect(buildDestination(valid({ warehouseId: "w-1", warehouseOther: true })).warehouse).toEqual({ name: "Main Warehouse", mobile: "+971 50 111 2222", other: true });
  });

  it("shift defaults its date to the loading date and upper-cases the new truck", () => {
    const d = buildDestination(valid({ destinationKind: "shift", shiftToTruckNo: "dxb 3", shiftToDriverMobile: "+971500000009", shiftDate: "" }));
    expect(d).toEqual({ kind: "shift", shift: { toTruckNo: "DXB 3", toDriverMobile: "+971500000009", date: TODAY } });
  });

  it("export keeps only the chosen mode's known, non-empty fields", () => {
    const d = buildDestination(valid({ destinationKind: "export", exportMode: "sea", exportFields: { containerNo: " C1 ", blNo: "B1", sealNo: "", awbNo: "leak" } }));
    expect(d).toEqual({ kind: "export", export: { mode: "sea", fields: { containerNo: "C1", blNo: "B1" } } });
  });

  it("storedEntryFields returns exactly the extra keys a module stores on the entry", () => {
    const f = storedEntryFields(valid({ truckId: "t-1", truckName: " Truck A ", driverMobile: " +971500000001 " }));
    expect(f).toEqual({
      truckId: "t-1", truckName: "Truck A", driverMobile: "+971500000001",
      destination: { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971 50 111 2222" } },
    });
    expect(Object.keys(storedEntryFields(valid()))).toEqual(["destination"]);
  });

  it("normalizeEntryValues trims and normalises truck numbers", () => {
    const n = normalizeEntryValues(valid({ truckNo: " dxb  1 ", driverName: "  Ali  ", exportFields: { blNo: " B1 " } }));
    expect(n).toMatchObject({ truckNo: "DXB 1", driverName: "Ali", exportFields: { blNo: "B1" } });
  });

  it("destinationReference gives the headline reference", () => {
    expect(destinationReference(wh("Main", "1"))).toBe("Main");
    expect(destinationReference(shiftTo("t3"))).toBe("T3");
    expect(destinationReference({ kind: "export", export: { mode: "sea", fields: { containerNo: "C1", blNo: "B9" } } })).toBe("B9");
    expect(destinationReference({ kind: "export", export: { mode: "air", fields: { awbNo: "176-1" } } })).toBe("176-1");
    expect(destinationReference(null)).toBe("");
  });
});

describe("parseDestination", () => {
  const stored = buildDestination(valid({ destinationKind: "export", exportMode: "train", exportFields: { wagonNo: "W1", fromStation: "A", toStation: "B" } }));

  it("round-trips an object and a string-encoded (even double-encoded) value", () => {
    expect(parseDestination(stored)).toEqual(stored);
    expect(parseDestination(JSON.stringify(stored))).toEqual(stored);
    expect(parseDestination(JSON.stringify(JSON.stringify(stored)))).toEqual(stored);
  });

  it("tolerates missing keys", () => {
    expect(parseDestination({ kind: "warehouse" })).toEqual({ kind: "warehouse" });
    expect(parseDestination({ kind: "shift", shift: {} })).toEqual({ kind: "shift", shift: {} });
    expect(parseDestination({ kind: "export" })).toEqual({ kind: "export" });
    expect(parseDestination({ kind: "export", export: { mode: "sea" } })).toEqual({ kind: "export", export: { mode: "sea", fields: {} } });
  });

  it("returns null for junk", () => {
    for (const bad of [null, undefined, "", "not json", "[1]", 5, [], { kind: "teleport" }, { warehouse: {} }]) expect(parseDestination(bad)).toBeNull();
  });

  it("drops unknown keys so it can sanitise client input", () => {
    const d = parseDestination({ kind: "export", evil: 1, export: { mode: "air", fields: { awbNo: "1", fromAirport: "A", toAirport: "B", blNo: "x" } } });
    expect(d).toEqual({ kind: "export", export: { mode: "air", fields: { awbNo: "1", fromAirport: "A", toAirport: "B" } } });
    expect(parseDestination({ kind: "warehouse", warehouse: { name: "W", mobile: "1", other: "true", secret: "x" } })).toEqual({ kind: "warehouse", warehouse: { name: "W", mobile: "1", other: true } });
  });

  it("normalises the shift target truck number", () => {
    expect(parseDestination({ kind: "shift", shift: { toTruckNo: " dxb 3 ", toDriverMobile: "1" } })).toEqual({ kind: "shift", shift: { toTruckNo: "DXB 3", toDriverMobile: "1" } });
  });
});

describe("primaryContactOf (warehouse master contact_number)", () => {
  it("reads the first value of the JSON array the warehouse form writes", () => {
    expect(primaryContactOf('[{"type":"mobile","value":"+971500000001"},{"type":"phone","value":"2"}]')).toBe("+971500000001");
    expect(primaryContactOf([{ value: "+93700000000" }])).toBe("+93700000000");
    expect(primaryContactOf("+971500000002")).toBe("+971500000002");
  });
  it("is empty when nothing usable", () => {
    for (const bad of [null, undefined, "", "[]", "{bad", "[{}]", {}, true]) expect(primaryContactOf(bad)).toBe("");
  });
});

describe("stockStatusOf — display-only mapping", () => {
  const exp = (mode: "sea" | "road" | "train" | "air"): LoadingDestination => ({ kind: "export", export: { mode, fields: {} } });

  it("no destination -> loaded", () => {
    expect(stockStatusOf({})).toBe("loaded");
    expect(stockStatusOf({ destination: null })).toBe("loaded");
  });
  it("warehouse -> in_warehouse only once received", () => {
    expect(stockStatusOf({ destination: wh("W", "1") })).toBe("loaded");
    expect(stockStatusOf({ destination: wh("W", "1") }, { departed: true })).toBe("in_transit");
    expect(stockStatusOf({ destination: wh("W", "1") }, { received: true })).toBe("in_warehouse");
  });
  it("shift -> in_transit", () => {
    expect(stockStatusOf({ destination: shiftTo("T2") })).toBe("in_transit");
  });
  it("export by sea / air / train -> at_port until it departs, then in_transit", () => {
    for (const m of ["sea", "air", "train"] as const) {
      expect(stockStatusOf({ destination: exp(m) })).toBe("at_port");
      expect(stockStatusOf({ destination: exp(m) }, { departed: true })).toBe("in_transit");
    }
  });
  it("export by road -> in_transit", () => {
    expect(stockStatusOf({ destination: exp("road") })).toBe("in_transit");
  });
});

describe("stored keys survive the Booking financial-field redaction", () => {
  it("no operational key of the stored shape is stripped for a login without financial access", () => {
    const everyExportField: Record<string, Record<string, string>> = {};
    for (const mode of EXPORT_MODES) everyExportField[mode] = Object.fromEntries(EXPORT_MODE_FIELDS[mode].map((f) => [f.key, "x"]));
    const payload = {
      truckId: "t", truckName: "n", driverName: "d", driverMobile: "m", loadingDate: "2026-12-01", quantity: 1, grossWeight: 1, netWeight: 1, remarks: "r", goodsKey: "g",
      destination: {
        kind: "warehouse",
        warehouse: { id: "i", name: "n", mobile: "m", other: true },
        shift: { toTruckNo: "t", toTruckName: "n", toDriverMobile: "m", date: "d" },
        export: { mode: "sea", fields: Object.assign({}, ...Object.values(everyExportField)) },
      },
    };
    const out = redactLoadingRecord({ report_payload: payload }) as { report_payload: typeof payload };
    expect(out.report_payload).toEqual(payload);
  });
});

describe("dictionary coverage for every key the model hands to the UI", () => {
  const dicts = getUiDictionaries();
  const keys = [
    ...Object.values(LENT_ERR),
    ...EXPORT_MODES.flatMap((m) => EXPORT_MODE_FIELDS[m].map((f) => f.labelKey)),
  ];
  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s has every lent.* key referenced by the model", (lang) => {
    const missing = keys.filter((k) => !(dicts[lang] as Record<string, string>)[k]);
    expect(missing).toEqual([]);
  });
});

describe("shiftTargetOf (the one 'goods moved onto another truck' rule)", () => {
  const shift = (to: string): LoadingDestination => ({ kind: "shift", shift: { toTruckNo: to } } as LoadingDestination);
  it("returns the normalised new truck only for a shift to a DIFFERENT truck", () => {
    expect(shiftTargetOf(shift("trk b"), "TRK-A")).toBe(normalizeTruckNo("trk b"));
    expect(shiftTargetOf(shift("TRK-A"), "trk-a")).toBe("");
    expect(shiftTargetOf(shift(""), "TRK-A")).toBe("");
  });
  it("is empty for a warehouse, an export, or no destination", () => {
    expect(shiftTargetOf({ kind: "warehouse", warehouse: { name: "Main" } } as LoadingDestination, "TRK-A")).toBe("");
    expect(shiftTargetOf({ kind: "export", export: { mode: "road", fields: { exportTruckNo: "TRK-X" } } }, "TRK-A")).toBe("");
    expect(shiftTargetOf(null, "TRK-A")).toBe("");
    expect(shiftTargetOf(undefined, "TRK-A")).toBe("");
  });
});

describe("registered vs temporary trucks", () => {
  it("treats a truck with a Truck Master id as registered and a typed-in number as temporary (older entries too)", async () => {
    const { truckKindOf, truckBoard } = await import("@/lib/loading/entry-model");
    expect(truckKindOf({ truckNo: "DXB 1", truckId: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b" })).toBe("registered");
    expect(truckKindOf({ truckNo: "DXB 1" })).toBe("temporary");
    expect(truckKindOf({ truckNo: "—" })).toBe("none");
    const board = truckBoard([
      { id: "1", truckNo: "A 1", truckId: "x", loadingDate: "2026-12-01", quantity: 5 },
      { id: "2", truckNo: "B 2", loadingDate: "2026-12-02", quantity: 3 },
    ]);
    expect(board.find((c) => c.truckNo.startsWith("A"))?.registered).toBe(true);
    expect(board.find((c) => c.truckNo.startsWith("B"))?.registered).toBeUndefined();
  });
});
