import { describe, expect, it } from "vitest";
import { SCREEN_WORDS } from "@/lib/i18n/screen-words";
import { translateScreenText } from "@/lib/i18n/screen-text";

describe("screen words table", () => {
  const rows = SCREEN_WORDS.split("\n").filter((line) => line.trim());

  it("has English plus four non-empty translations on every line", () => {
    for (const row of rows) {
      const parts = row.split("|");
      expect(parts.length, row).toBe(5);
      for (const part of parts) expect(part.trim().length, row).toBeGreaterThan(0);
    }
  });

  it("has no duplicate English entry", () => {
    const seen = new Set<string>();
    for (const row of rows) {
      const key = row.split("|")[0].replace(/\s+/g, " ").trim().toUpperCase();
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it("translates form labels in every language and leaves English alone", () => {
    expect(translateScreenText("fa", "Save Changes")).toBe("ذخیره تغییرات");
    expect(translateScreenText("ur", "Remaining Due")).toBe("باقی واجب");
    expect(translateScreenText("ar", "Walnut Kernel")).toBe("لب الجوز");
    expect(translateScreenText("ps", "Delete Variety")).toBe("ډول ړنګ کړئ");
    expect(translateScreenText("en", "Save Changes")).toBe("Save Changes");
  });
});
