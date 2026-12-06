import { describe, expect, it } from "vitest";
import {
  billLedger, billTotals, containerPayload, copyShipping, draftFromRecord, emptyContainer, emptyStep1, goodsWeight,
  isSeaContainerNo, loadingNo, remainingByLine, suggestNet, validateContainers, validateStep1,
} from "@/lib/sales/load-details-model";

const step1 = { ...emptyStep1(), loadingCountry: "Vietnam", loadingPort: "Cat Lai", receivedCountry: "Pakistan", receivedPort: "Karachi", loadingDate: "2026-12-04", bl: "BL1", blDate: "2026-12-04", vessel: "MSC ANNA" };
const keys = (issues: { key: string }[]) => issues.map((i) => i.key);

describe("Sales Load Details — step 1 (brief §3)", () => {
  it("passes a complete By Sea step", () => expect(validateStep1(step1)).toEqual([]));
  it("requires B/L, B/L date and vessel only By Sea", () => {
    const sea = keys(validateStep1({ ...step1, bl: "", blDate: "", vessel: "" }));
    expect(sea).toEqual(expect.arrayContaining(["sld.e_bl", "sld.e_bl_date", "sld.e_vessel"]));
    expect(validateStep1({ ...step1, transportMode: "By Road", bl: "", blDate: "", vessel: "" })).toEqual([]);
  });
  it("refuses a receiving date before loading, arrival before departure, and entry count outside 1–5", () => {
    expect(keys(validateStep1({ ...step1, receivedDate: "2026-12-01" }))).toContain("sld.e_received_before");
    expect(keys(validateStep1({ ...step1, departureDate: "2026-12-10", expectedArrival: "2026-12-09" }))).toContain("sld.e_arrival_before");
    expect(keys(validateStep1({ ...step1, entryCount: 6 }))).toContain("sld.e_entry_count");
  });
});

describe("Sales Load Details — step 2 (brief §4)", () => {
  const ok = { ...emptyContainer(0), quantity: "500", containerNo: "caau 8020851", seal: "S1", gross: "10950", tare: "950", net: "10000" };
  const ctx = { transportMode: "By Sea", remainingByLine: new Map([[0, 800]]), takenContainers: new Set<string>() };
  it("accepts a valid container (container number normalised to upper case)", () => {
    expect(validateContainers([ok], ctx)).toEqual([]);
    expect(isSeaContainerNo("caau8020851")).toBe(true);
  });
  it("checks format, duplicates in this loading and in earlier loadings", () => {
    expect(keys(validateContainers([{ ...ok, containerNo: "ABC123" }], ctx))).toContain("sld.e_container_format");
    expect(keys(validateContainers([ok, { ...ok, quantity: "1" }], ctx))).toContain("sld.e_container_twice");
    expect(keys(validateContainers([ok], { ...ctx, takenContainers: new Set(["CAAU8020851"]) }))).toContain("sld.e_container_used");
  });
  it("requires seal, quantity > 0, and gross − tare = net", () => {
    const issues = keys(validateContainers([{ ...ok, seal: "", quantity: "0", net: "9000" }], ctx));
    expect(issues).toEqual(expect.arrayContaining(["sld.e_seal", "sld.e_quantity", "sld.e_weights"]));
  });
  it("blocks a total above Remaining to Load across containers", () => {
    const two = [ok, { ...ok, containerNo: "MSKU1234567", quantity: "301" }];
    const issue = validateContainers(two, ctx).find((i) => i.key === "sld.e_over_remaining");
    expect(issue?.values).toEqual({ remaining: 800 });
  });
});

describe("Sales Load Details — totals, ledger, edit and copy (brief §5, §7)", () => {
  const records = [
    { id: "a", entry_no: 1, loading_date: "2026-12-01", container_number: "C1", goods: [{ line: 0, quantity: 500, gross: 1, net: 1 }] },
    { id: "b", entry_no: 2, loading_date: "2026-12-04", container_number: "C2", goods: [{ line: 0, quantity: 800, gross: 1, net: 1 }] },
  ];
  it("contract 1,300 − 500 − 800 → remaining 0, Loaded, 100 %", () => {
    expect(billTotals(1300, records)).toEqual({ contract: 1300, loaded: 1300, remaining: 0, percent: 100, status: "loaded" });
    expect(billTotals(1300, records.slice(0, 1)).status).toBe("partial");
    expect(billTotals(1300, []).status).toBe("pending");
  });
  it("lists every entry with the balance after it", () => {
    expect(billLedger(1300, [...records].reverse()).map((r) => [r.entryNo, r.balanceAfter])).toEqual([["LE-000001", 800], ["LE-000002", 0]]);
    expect(loadingNo(12)).toBe("LE-000012");
  });
  it("frees the edited loading's old quantity (limit = remaining + old)", () => {
    expect(remainingByLine([{ line: 0, quantity: 1300 }], records).get(0)).toBe(0);
    expect(remainingByLine([{ line: 0, quantity: 1300 }], records, "b").get(0)).toBe(800);
  });
  it("copy shipping keeps B/L, vessel, voyage, line and ports; draftFromRecord restores container fields", () => {
    const details = { bl: "BL9", blDate: "2026-12-04", vessel: "V", voyage: "024E", shippingLine: "MSC", loadingPort: "Cat Lai", receivedPort: "Karachi", transportMode: "By Sea", seal: "S9", tare: "950" };
    const copied = copyShipping(details, "2026-12-04");
    expect([copied.bl, copied.vessel, copied.voyage, copied.shippingLine, copied.loadingPort, copied.receivedPort]).toEqual(["BL9", "V", "024E", "MSC", "Cat Lai", "Karachi"]);
    const draft = draftFromRecord({ container_number: "C2", container_type: "40 FT", loading_date: "2026-12-04", received_date: null, details, goods: [{ line: 0, quantity: 800, gross: 10950, net: 10000 }] });
    expect(draft.containers[0]).toMatchObject({ containerNo: "C2", seal: "S9", tare: "950", quantity: "800" });
  });
  it("builds the API payload and helpers", () => {
    const p = containerPayload(step1, { ...emptyContainer(0), quantity: "5", containerNo: "caau8020851", seal: " S ", gross: "10", tare: "2", net: "8" });
    expect(p).toMatchObject({ containerNumber: "CAAU8020851", seal: "S", tare: "2", items: [{ line: 0, quantity: 5, gross: 10, net: 8 }] });
    expect(suggestNet("10950", "950")).toBe("10000");
    expect(goodsWeight(10, 25, 0.5)).toBe(245);
  });
});
