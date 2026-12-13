import { describe, expect, it } from "vitest";
import { tData } from "@/features/i18n/purchase-journal-translations";
import { autoLocalizeName } from "@/lib/i18n/transliteration";

const show = (name: string, lang: string) => autoLocalizeName(name, lang).text;
const ARABIC_SCRIPT = /[؀-ۿ]/;

describe("account names in the viewer's language", () => {
  it("reads Urdu account names in English letters", () => {
    expect(show("شاہ فیصل کا کا بزنس کھاتہ", "en")).toBe("Shah Faisal Ka Ka Business Khata");
    expect(show("رضوان پراچہ پلی خرید کھاتہ", "en")).toBe("Rizwan Paracha Pali Purchase Khata");
    expect(show("فقیر محمد روڈ پارکنگ کرایہ", "en")).toBe("Faqir Muhammad Road Parking Kiraya");
  });

  it("writes English names in Urdu, Arabic, Persian and Pashto letters", () => {
    for (const lang of ["ur", "ar", "fa", "ps"]) {
      for (const name of ["SUN FOODS STAR", "Chaman Shipping Line", "Yaaqoub Hamdan"]) expect(show(name, lang)).toMatch(ARABIC_SCRIPT);
    }
    expect(show("SUN FOODS STAR", "ur")).toBe("سن فوڈز سٹار");
  });
});

describe("saved values in tables follow the chosen language", () => {
  it("translates saved names on the payment pages and keeps codes", () => {
    expect(tData("Al Ras Purchase & Sales", "ur")).toMatch(ARABIC_SCRIPT);
    expect(tData("Karachi Port (KPT)", "ps")).toContain("(KPT)");
    expect(tData("AED", "ur")).toBe("AED");
    expect(tData("حاجی کھاتہ", "en")).toBe("Haji Khata");
  });
});
