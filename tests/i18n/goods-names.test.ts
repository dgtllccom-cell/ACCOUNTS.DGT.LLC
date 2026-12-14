import { describe, expect, it } from "vitest";
import { localizeGoods } from "@/lib/i18n/transliteration";

describe("goods names in five languages", () => {
  it("translates the goods saved in English", () => {
    expect(localizeGoods("Walnut Kernel", "fa")).toBe("مغز گردو");
    expect(localizeGoods("Cashew Kernel", "ur")).toBe("کاجو گری");
    expect(localizeGoods("Pistachio Kernel", "ar")).toBe("لب الفستق");
    expect(localizeGoods("Black Matpe", "ps")).toBe("تور ماش");
  });

  it("translates each name of a combined bill and keeps English as saved", () => {
    expect(localizeGoods("Walnut In Shell + Walnut Kernel", "fa")).toBe("گردو با پوست + مغز گردو");
    expect(localizeGoods("Walnut Kernel · Black Matpe", "en")).toBe("Walnut Kernel · Black Matpe");
    expect(localizeGoods(null, "fa")).toBe("");
  });
});
