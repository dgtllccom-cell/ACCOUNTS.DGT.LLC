import { describe, expect, it } from "vitest";
import { translateNarrationText } from "@/lib/i18n/narration-translate";

const line = "Sales Bill: SO-00000024 | Goods: Cumin Seeds | Qty: 40 CARTONS | Gross WT: 410 KG | Bank: Mashreq Bank | No: DGT-SO24-R1 | Exchange Rate: 1 | Receipt Amount: 316.8";

describe("translateNarrationText", () => {
  it("is unchanged in English", () => {
    expect(translateNarrationText(line, "en")).toBe(line);
  });
  it("renders the fixed labels in the viewer's language and keeps codes and numbers as saved", () => {
    for (const lang of ["ur", "ar", "fa", "ps"]) {
      const out = translateNarrationText(line, lang);
      expect(out).not.toMatch(/Sales Bill|Goods:|Qty:|Gross WT|Exchange Rate|Receipt Amount/);
      expect(out).toContain("SO-00000024");
      expect(out).toContain("DGT-SO24-R1");
      expect(out).toContain("316.8");
    }
  });
});
