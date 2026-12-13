import { describe, expect, it } from "vitest";
import { autoLocalizeName } from "@/lib/i18n/transliteration";

// Spellings the owner saw as broken on the live account / customer screens (2026-12-13).
describe("common names and account words are spelled properly in the viewer's script", () => {
  it.each([
    ["حاجی رشید نمک کھاتہ", "Haji Rashid Namak Khata"],
    ["مرزا مال خرید کھاتہ", "Mirza Maal Purchase Khata"],
    ["عبید اللہ اغا ڈاریی فروٹ", "Obaidullah Agha Dry Fruit"],
    ["حاجی طفیل کاجو کھاتہ", "Haji Tufail Cashew Khata"],
    ["شوکت ولی اینڈ برادرز", "Shaukat Wali & Brothers"],
    ["کیلم اللہ خراچہ اکاونٹ", "Kaleemullah Expense Account"]
  ])("%s -> %s", (saved, english) => {
    expect(autoLocalizeName(saved, "en").text).toBe(english);
  });

  it.each([
    ["Imran", "عمران"],
    ["Yaaqoub Hamdan", "یعقوب حمدان"],
    ["Hidayat Khan", "ہدایت خان"],
    ["Bismillah Khan", "بسم اللہ خان"]
  ])("%s -> %s", (saved, urdu) => {
    expect(autoLocalizeName(saved, "ur").text).toBe(urdu);
  });
});
