import { describe, expect, it } from "vitest";
import { divideSummary, divideUnitLabel } from "@/lib/purchases/divide-summary";

describe("divideSummary", () => {
  it("expresses net weight in the pricing unit (2,500 cartons × 10 kg priced per ton → 25 MT)", () => {
    expect(divideSummary([{ divideType: "D/Ton", divideWeight: 1000, netWeight: 25000 }])).toEqual({ qty: 25, unit: "MT" });
  });

  it("adds lines that share the first line's unit and skips others", () => {
    expect(divideSummary([
      { divideType: "D/Ton", divideWeight: 1000, netWeight: 10000 },
      { divideType: "D/Ton", divideWeight: 1000, netWeight: 5500 },
      { divideType: "D/Maund", divideWeight: 40, netWeight: 400 },
    ])).toEqual({ qty: 15.5, unit: "MT" });
  });

  it("returns null when no divide weight was saved", () => {
    expect(divideSummary([{ divideType: "", divideWeight: 0, netWeight: 100 }])).toBeNull();
    expect(divideSummary(undefined)).toBeNull();
  });

  it("labels units", () => {
    expect(divideUnitLabel("D/KGs")).toBe("KG");
    expect(divideUnitLabel("D/Maund")).toBe("Maund");
    expect(divideUnitLabel("D/Pack")).toBe("Pack");
  });
});
