import { describe, expect, it } from "vitest";
import { cleanSalesUnit, linePricing, lotBalance, parseSalesUnit, salesUnitCode } from "@/lib/sales/booking-options";

describe("sales booking options", () => {
  it("keeps a packing unit as one readable value and reads it back", () => {
    const unit = { name: "BAGS", netKg: 50, grossKg: 50.25 };
    expect(salesUnitCode(unit)).toBe("BAGS · 50 / 50.25 kg");
    expect(parseSalesUnit("BAGS · 50 / 50.25 kg")).toEqual(unit);
    expect(parseSalesUnit("BAGS")).toBeNull();
  });
  it("refuses a unit without a name or weight, or lighter gross than net", () => {
    expect(cleanSalesUnit({ name: "", net: 50, gross: "" })).toEqual({ error: "name" });
    expect(cleanSalesUnit({ name: "bags", net: 0, gross: "" })).toEqual({ error: "name" });
    expect(cleanSalesUnit({ name: "bags", net: 50, gross: 49 })).toEqual({ error: "gross" });
    expect(cleanSalesUnit({ name: " jute  bags ", net: "50", gross: "" })).toEqual({ unit: { name: "JUTE BAGS", netKg: 50, grossKg: 50 } });
  });
  it("shows what the price was divided by", () => {
    expect(linePricing({ priceBasis: "ton", netWeight: 108000 })).toMatchObject({ basis: "ton", divisor: 1000, divided: 108 });
    expect(linePricing({ priceBasis: "custom", divideKgs: 40, netWeight: 400 })).toMatchObject({ basis: "custom", divisor: 40, divided: 10 });
  });
  it("counts this booking once: added while it is open, already inside once posted", () => {
    expect(lotBalance({ total: 100, sold: 20, own: 30, posted: false })).toEqual({ sold: 50, balance: 50 });
    expect(lotBalance({ total: 100, sold: 50, own: 30, posted: true })).toEqual({ sold: 50, balance: 50 });
  });
});
