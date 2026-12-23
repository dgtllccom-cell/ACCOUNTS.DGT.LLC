import { describe, expect, it } from "vitest";
import { canonicalOptionKey, normalizeOptionText } from "@/lib/master-data/option-master-normalize";

describe("Option Masters duplicate normalization", () => {
  it("trims and collapses repeated whitespace cleanly", () => {
    expect(normalizeOptionText("  By   Road   and   By   Sea  ")).toBe("By Road and By Sea");
    expect(normalizeOptionText("\t  FOB \n")).toBe("FOB");
  });

  it("produces identical canonical keys regardless of case or extra spaces", () => {
    const variants = ["FOB", "fob", "  Fob  ", "  FOB\t"];
    const keys = new Set(variants.map(canonicalOptionKey));
    expect(keys.size).toBe(1);
    expect([...keys][0]).toBe("fob");
  });

  it("treats multi-word entries with extra spaces as duplicates", () => {
    expect(canonicalOptionKey("Advance   +   Balance")).toBe(canonicalOptionKey("advance + balance"));
    expect(canonicalOptionKey("Trailer   40FT")).toBe(canonicalOptionKey("  trailer 40ft "));
  });
});
