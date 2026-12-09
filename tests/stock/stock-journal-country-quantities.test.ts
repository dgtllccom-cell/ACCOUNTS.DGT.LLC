import { describe, expect, it } from "vitest";
import { stockJournalCountryQuantities } from "@/lib/stock-journal/country-quantities";

describe("Stock Journal quantities by country", () => {
  const row = { countryName: "UAE", countryCode: "AE", branchName: "Dubai", quantity: 1500, unit: "Cartons" };

  it("reconciles 2,500 cartons across branches without recording them as bags or boxes", () => {
    const [uae] = stockJournalCountryQuantities([row, { ...row, branchName: "Sharjah", unit: "carton", quantity: 1000 }]);
    expect(uae).toEqual({ country: "UAE", code: "AE", branch: "", units: [{ unit: "Cartons", quantity: 2500 }] });
  });

  it("separates mixed and unknown units without making up packaging", () => {
    const [uae] = stockJournalCountryQuantities([row, ...["bag", "boxes", "KG", "kg", ""].map((unit) => ({ ...row, unit, quantity: 3 }))]);
    expect(uae.branch).toBe("Dubai");
    expect(uae.units).toEqual(expect.arrayContaining([
      { unit: "Bags", quantity: 3 }, { unit: "Boxes", quantity: 3 }, { unit: "Cartons", quantity: 1500 },
      { unit: "KG", quantity: 6 }, { unit: "—", quantity: 3 },
    ]));
  });
});
