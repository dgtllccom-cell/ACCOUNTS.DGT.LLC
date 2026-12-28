import { describe, expect, it } from "vitest";
import { getUiDictionaries } from "@/lib/i18n/ui";
import { shortMoney } from "@/components/dashboard/dashboard-kit";
import { DASHBOARD_CATALOGUE, DASHBOARD_ROLE_META, DASHBOARD_ROLES } from "@/lib/dashboard/layout";

/**
 * Owner rule (29 Dec 2026): on the role dashboards and the four Dashboard … Setting pages the WHOLE screen follows the chosen
 * language — not one word of another language. Only business data (names, codes, amounts, currency codes) stays as entered.
 */
const dicts = getUiDictionaries() as unknown as Record<"en" | "ur" | "ar" | "fa" | "ps", Record<string, string>>;
const NS = /^(dashk\.|sadash\.|codash\.|sldash\.|brdash\.|nav\.dashboard_.*_setting$|setmenu\.[td]_dash_)/;
const keys = Object.keys(dicts.en).filter((k) => NS.test(k));
/** codes that are data, not words */
const ALLOW = new Set(["USD", "AED", "PKR", "AFN", "IRR", "EUR", "CNY", "SAR", "OMR"]);
const latinWords = (v: string) => v.replace(/\{[a-z_]+\}/gi, "").match(/[A-Za-z]+/g)?.filter((w) => !ALLOW.has(w)) ?? [];
/** letters that belong to one language only — their presence means the value is written in the wrong language */
const URDU_ONLY = /[ٹڈڑںےھ]/;
const PASHTO_ONLY = /[ښږګځڅډټړۍې]/;

describe("dashboards — five languages", () => {
  it("covers the dashboard namespaces", () => {
    expect(keys.length).toBeGreaterThan(300);
    for (const role of DASHBOARD_ROLES) {
      const m = DASHBOARD_ROLE_META[role];
      for (const k of [m.labelKey, m.settingKey, m.scopeKey, ...DASHBOARD_CATALOGUE[role].flatMap((w) => [w.titleKey, w.descKey])]) expect(keys).toContain(k);
    }
  });

  it.each(["ur", "ar", "fa", "ps"] as const)("%s: every key present, not English, no Latin words", (lang) => {
    const bad: string[] = [];
    for (const k of keys) {
      const v = dicts[lang][k];
      if (!v || !v.trim()) bad.push(`${k}: missing`);
      else if (v === dicts.en[k] && dicts.en[k].length > 1) bad.push(`${k}: same as English`);
      else if (latinWords(v).length) bad.push(`${k}: ${v}`);
    }
    expect(bad).toEqual([]);
  });

  it("values are written in their own language (no Urdu letters in Persian/Pashto/Arabic, no Pashto letters in Urdu/Persian/Arabic)", () => {
    const bad: string[] = [];
    for (const k of keys) {
      if (URDU_ONLY.test(dicts.fa[k]) || PASHTO_ONLY.test(dicts.fa[k])) bad.push(`fa ${k}: ${dicts.fa[k]}`);
      if (URDU_ONLY.test(dicts.ps[k])) bad.push(`ps ${k}: ${dicts.ps[k]}`);
      if (PASHTO_ONLY.test(dicts.ur[k])) bad.push(`ur ${k}: ${dicts.ur[k]}`);
      if (URDU_ONLY.test(dicts.ar[k]) || PASHTO_ONLY.test(dicts.ar[k])) bad.push(`ar ${k}: ${dicts.ar[k]}`);
    }
    expect(bad).toEqual([]);
  });

  it("English values contain no Arabic-script text", () => {
    expect(keys.filter((k) => /[\u0600-\u06FF]/.test(dicts.en[k]))).toEqual([]);
  });

  it("short money uses the reader's unit words (no K / M in other languages)", () => {
    expect(shortMoney(1_810_000, "USD")).toBe("USD 1.81M");
    expect(shortMoney(247_900, "AED", "en")).toBe("AED 247.9K");
    expect(shortMoney(-62_446_878, "USD", "ur")).toBe("USD -62.45 ملین");
    expect(shortMoney(311_000, "USD", "fa")).toBe("USD 311.0 هزار");
    expect(shortMoney(2_500_000_000, "PKR", "ps")).toBe("PKR 2.50 میلیارده");
    expect(shortMoney(950, null, "ar")).toBe("950");
    for (const lang of ["ur", "ar", "fa", "ps"]) expect(latinWords(shortMoney(5_000_000, "USD", lang))).toEqual([]);
  });
});
