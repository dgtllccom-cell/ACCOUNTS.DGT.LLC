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

import { buildPurchaseBookingReport } from "@/lib/purchases/booking-report";

describe("booking report remarks in the viewer's language", () => {
  const order = {
    id: "o1",
    form_data: { form: { loadingReport: "Loading at Kashgar", remarks: "Final report" }, goodsEntries: [] },
    translations: { loading_report: { en: "Loading at Kashgar", ur: "کاشغر میں لوڈنگ" }, remarks: { en: "Final report" } },
  };
  it("uses the approved translation for read-only display and keeps the saved text for editing", () => {
    const d = buildPurchaseBookingReport(order, { lang: "ur" });
    expect(d.remarks.loading).toBe("Loading at Kashgar");
    expect(d.remarksDisplay?.loading).toBe("کاشغر میں لوڈنگ");
    expect(d.remarksDisplay?.journal).toBe("Final report"); // no Urdu yet → saved text
  });
  it("English shows the saved text", () => {
    expect(buildPurchaseBookingReport(order, { lang: "en" }).remarksDisplay?.loading).toBe("Loading at Kashgar");
  });
});
