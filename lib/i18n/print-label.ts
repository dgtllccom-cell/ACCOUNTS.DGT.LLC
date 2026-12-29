import type { SupportedLanguage } from "@/lib/i18n/languages";
import { getUiDictionaries } from "@/lib/i18n/ui";
import { ERP_GLOSSARY, glossaryValue } from "@/lib/i18n/erp-glossary";
import { translateHeader } from "@/lib/i18n/table-headers";

/**
 * Print/PDF label resolver — ONE dictionary for the fixed words of a printed report ("Account Code", "Grand Totals", …).
 * Order: the central UI dictionary (lib/i18n/ui.ts, matched by its English text) → the ERP glossary (whole phrase) → the shared header dictionary.
 * A label neither knows stays in English; it is never re-spelled letter by letter (that produced "گینراتید", "ینتیتی").
 * Names and other saved data are not labels and must not be passed through here.
 */
const norm = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

let uiIndex: Map<string, string[]> | null = null;
let glossaryIndex: Map<string, (typeof ERP_GLOSSARY)[number]> | null = null;

function uiKeysFor(text: string): string[] {
  if (!uiIndex) {
    uiIndex = new Map();
    for (const [key, value] of Object.entries(getUiDictionaries().en)) {
      const k = norm(value);
      if (!k) continue;
      const list = uiIndex.get(k);
      if (list) list.push(key);
      else uiIndex.set(k, [key]);
    }
  }
  return uiIndex.get(norm(text)) ?? [];
}

function glossaryEntry(text: string) {
  if (!glossaryIndex) {
    glossaryIndex = new Map();
    for (const e of ERP_GLOSSARY) {
      for (const term of [e.en, ...(e.variants ?? [])]) {
        const k = norm(term);
        if (k && !glossaryIndex.has(k)) glossaryIndex.set(k, e);
      }
    }
  }
  return glossaryIndex.get(norm(text));
}

export function printLabel(text: string, lang: SupportedLanguage | string): string {
  if (!text || text === "-" || lang === "en") return text;
  const target = lang as SupportedLanguage;
  const dict = getUiDictionaries()[target];
  const en = getUiDictionaries().en;
  if (!dict) return text;
  for (const key of uiKeysFor(text)) {
    const value = dict[key];
    if (value && value !== en[key]) return value;
  }
  const entry = glossaryEntry(text);
  if (entry) return glossaryValue(entry, target);
  const header = translateHeader(target, text);
  return header || text;
}
