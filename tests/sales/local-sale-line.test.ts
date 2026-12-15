import { describe, expect, it } from "vitest";
import { basisDivisor, billedQty, lineWeights, perUnit } from "@/lib/sales/local-sale-line";

describe("local sale line math", () => {
  it("takes per-unit weights from the lot and totals them by quantity", () => {
    // LOT-2612-000016: 1,000 cartons, gross 10,200 kg, net 10,000 kg
    expect(perUnit(10200, 1000)).toBe(10.2);
    expect(perUnit(10000, 1000)).toBe(10);
    expect(lineWeights(100, 10.2, 10)).toEqual({ grossKg: 1020, netKg: 1000 });
  });

  it("divides total net KG by the price basis", () => {
    expect(billedQty({ qty: 100, netKg: 1000, priceBasis: "unit" })).toBe(100);
    expect(billedQty({ qty: 100, netKg: 1000, priceBasis: "kg" })).toBe(1000);
    expect(billedQty({ qty: 100, netKg: 1000, priceBasis: "ton" })).toBe(1);
    expect(billedQty({ qty: 100, netKg: 1000, priceBasis: "custom", divisor: 10 })).toBe(100);
    expect(billedQty({ qty: 100, netKg: 1000, priceBasis: "custom", divisor: 0 })).toBe(0);
    expect(billedQty({ qty: 7, netKg: 70 })).toBe(7);
  });

  it("knows the KG of each basis", () => {
    expect(basisDivisor("unit")).toBe(0);
    expect(basisDivisor("kg")).toBe(1);
    expect(basisDivisor("ton")).toBe(1000);
    expect(basisDivisor("custom", 40)).toBe(40);
  });
});
