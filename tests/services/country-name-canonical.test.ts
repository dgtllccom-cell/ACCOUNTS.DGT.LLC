import { describe, expect, it } from "vitest";
import { countryLabel, normalizeCanonicalCountryName } from "@/lib/purchase-ui/country-name";

describe("normalizeCanonicalCountryName", () => {
  it("unifies Urdu, Arabic, Farsi, Pashto, and ISO variants of Pakistan into 'Pakistan'", () => {
    expect(normalizeCanonicalCountryName("پاکستان")).toBe("Pakistan");
    expect(normalizeCanonicalCountryName("باكستان")).toBe("Pakistan");
    expect(normalizeCanonicalCountryName("Pakistan (PK)")).toBe("Pakistan");
    expect(normalizeCanonicalCountryName("PK")).toBe("Pakistan");
    expect(normalizeCanonicalCountryName("🇵🇰 پاکستان")).toBe("Pakistan");
    expect(normalizeCanonicalCountryName("Pakistan")).toBe("Pakistan");
  });

  it("unifies UAE localized & abbreviated variants into 'United Arab Emirates'", () => {
    expect(normalizeCanonicalCountryName("UAE")).toBe("United Arab Emirates");
    expect(normalizeCanonicalCountryName("U.A.E.")).toBe("United Arab Emirates");
    expect(normalizeCanonicalCountryName("متحدہ عرب امارات")).toBe("United Arab Emirates");
    expect(normalizeCanonicalCountryName("الإمارات العربية المتحدة")).toBe("United Arab Emirates");
    expect(normalizeCanonicalCountryName("امارات")).toBe("United Arab Emirates");
    expect(normalizeCanonicalCountryName("United Arab Emirates")).toBe("United Arab Emirates");
  });

  it("returns fallback on blank or placeholder input", () => {
    expect(normalizeCanonicalCountryName("")).toBe("-");
    expect(normalizeCanonicalCountryName("-", "—")).toBe("—");
    expect(normalizeCanonicalCountryName("—", "—")).toBe("—");
  });

  it("translates canonicalized country labels through countryLabel", () => {
    const urDict: Record<string, string> = {
      pakistan: "پاکستان",
      unitedArabEmirates: "متحدہ عرب امارات",
    };
    const t = (key: string, fb: string) => urDict[key] ?? fb;
    expect(countryLabel("پاکستان", t)).toBe("پاکستان");
    expect(countryLabel("Pakistan", t)).toBe("پاکستان");
    expect(countryLabel("UAE", t)).toBe("متحدہ عرب امارات");
  });
});
