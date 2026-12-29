import { describe, expect, it } from "vitest";
import { printLabel } from "@/lib/i18n/print-label";

describe("printLabel (print/PDF fixed words come from the central dictionary)", () => {
  it("keeps English as is", () => {
    expect(printLabel("Account Code", "en")).toBe("Account Code");
  });
  it("renders fixed report words in every language, never letter-by-letter", () => {
    for (const lang of ["ur", "ar", "fa", "ps"]) {
      for (const label of ["Operating Entity", "Grand Totals", "Generated Date & Time", "Confidential Enterprise Statement"]) {
        const out = printLabel(label, lang);
        expect(out).not.toBe(label);
        expect(out).not.toMatch(/[A-Za-z]{3,}/);
      }
    }
    expect(printLabel("Operating Entity", "ur")).toBe("آپریٹنگ ادارہ");
  });
  it("leaves unknown text (names, data) untouched", () => {
    expect(printLabel("Mateen Khan Afghistan Dry Foods", "ur")).toBe("Mateen Khan Afghistan Dry Foods");
    expect(printLabel("-", "ur")).toBe("-");
  });
});
