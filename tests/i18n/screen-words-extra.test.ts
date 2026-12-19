import { describe, it, expect } from "vitest";
import { registerScreenWords, translateScreenText } from "@/lib/i18n/screen-text";
import { SCREEN_WORDS_EXTRA } from "@/lib/i18n/screen-words-extra";

describe("whole-ERP screen wording", () => {
  registerScreenWords(SCREEN_WORDS_EXTRA);

  it("has all four languages for every entry", () => {
    for (const [english, words] of Object.entries(SCREEN_WORDS_EXTRA)) {
      expect(words.length, english).toBe(4);
      for (const word of words) expect(word.trim(), english).not.toBe("");
    }
  });

  it("translates labels that start with a number or an icon, and long sentences", () => {
    for (const lang of ["ur", "ar", "fa", "ps"]) {
      for (const english of ["1. Select Registered Customer", "📎 Documents · View / Download", "Please fill all required fields before saving."]) {
        expect(translateScreenText(lang, english), `${lang} ${english}`).not.toBe(english);
      }
    }
  });

  it("keeps English for English viewers and leaves unknown data alone", () => {
    expect(translateScreenText("en", "Download")).toBe("Download");
    expect(translateScreenText("ur", "Ahmed Khan Traders 4471")).toBe("Ahmed Khan Traders 4471");
  });
});
