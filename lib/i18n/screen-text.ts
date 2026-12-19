import { translateHeader } from "@/lib/i18n/table-headers";
import { SCREEN_WORDS } from "@/lib/i18n/screen-words";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";

const LANG_INDEX: Record<string, number> = { ur: 0, ar: 1, fa: 2, ps: 3 };
const key = (value: string) => value.replace(/\s+/g, " ").trim().toUpperCase();

const EN_MONTH_TO_IDX: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

const MERIDIEM_LABELS: Record<string, { am: string; pm: string }> = {
  ur: { am: "صبح", pm: "شام" },
  ar: { am: "ص", pm: "م" },
  fa: { am: "ق.ظ", pm: "ب.ظ" },
  ps: { am: "سهار", pm: "ماښام" },
};

const COMPACT_UNITS: Record<string, { m: string; k: string }> = {
  en: { m: "M", k: "K" },
  ur: { m: "م", k: "ہ" },
  ar: { m: "م", k: "ألف" },
  fa: { m: "م", k: "هـ" },
  ps: { m: "م", k: "ز" },
};

export function formatCompactMoney(value: number, lang: string = "en"): string {
  const units = COMPACT_UNITS[lang] ?? COMPACT_UNITS.en;
  if (Math.abs(value) >= 1e6) return `$${(value / 1e6).toFixed(1)}${units.m}`;
  if (Math.abs(value) >= 1e3) return `$${(value / 1e3).toFixed(0)}${units.k}`;
  return `$${value}`;
}

/**
 * Localizes standalone short-month date and datetime literals such as:
 *   "17 Dec 2026"
 *   "17 DEC 2026"
 *   "17 Dec 2026, 01:23 PM"
 *   "01 Jan 2026 – 17 Dec 2026"
 * Leaves free-form text and company/account names untouched.
 */
export function localizeDateLiteral(lang: string, text: string): string {
  if (!(lang in LANG_INDEX)) return text;
  const trimmed = text.trim();
  const single = "(\\d{1,2})\\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+(\\d{4})(?:,?\\s+(\\d{1,2}:\\d{2})(?:\\s*(AM|PM))?)?";
  const fullRe = new RegExp(`^${single}(?:\\s*([–-])\\s*${single})?$`, "i");
  const m = trimmed.match(fullRe);
  if (!m) return text;

  const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
  const mer = MERIDIEM_LABELS[lang];
  const formatPart = (day: string, mon: string, year: string, time?: string, ampm?: string) => {
    const idx = EN_MONTH_TO_IDX[mon.toUpperCase()];
    const localMon = idx !== undefined ? months[idx] : mon;
    let out = `${day} ${localMon} ${year}`;
    if (time) {
      const localMer = ampm && mer ? ` ${ampm.toUpperCase() === "PM" ? mer.pm : mer.am}` : ampm ? ` ${ampm}` : "";
      out += `, ${time}${localMer}`;
    }
    return out;
  };

  let localized = formatPart(m[1], m[2], m[3], m[4], m[5]);
  if (m[6] && m[7] && m[8] && m[9]) {
    localized += ` ${m[6]} ${formatPart(m[7], m[8], m[9], m[10], m[11])}`;
  }
  return text.replace(trimmed, localized);
}

let table: Map<string, string[]> | null = null;
function screenWords() {
  if (!table) {
    table = new Map();
    for (const line of SCREEN_WORDS.split("\n")) {
      const [english, ...rest] = line.split("|");
      if (rest.length === 4) table.set(key(english), rest);
    }
  }
  return table;
}

/** A further approved list, registered when it has been loaded (it is large, so English viewers never download it). */
export function registerScreenWords(words: Record<string, readonly string[]>) {
  const map = screenWords();
  for (const [english, rest] of Object.entries(words)) if (!map.has(key(english))) map.set(key(english), [...rest]);
}

/**
 * A fixed English label as the viewer should read it. Leading icons/numbers, a trailing ":" or "(" and the surrounding
 * spaces are kept. Text without an approved translation is returned exactly as it was.
 */
export function translateScreenText(lang: string, text: string): string {
  const index = LANG_INDEX[lang];
  if (index === undefined) return text;
  const dateLocalized = localizeDateLiteral(lang, text);
  if (dateLocalized !== text) return dateLocalized;
  // the whole text as approved (it may start with a number or an icon, or be a full sentence)
  const trimmed = text.trim();
  const exact = trimmed ? screenWords().get(key(trimmed))?.[index] : undefined;
  if (exact) return text.replace(trimmed, () => exact);
  const parts = text.match(/^([^A-Za-z]*)([A-Za-z][\s\S]*?)(\s*[:(]*\s*)$/);
  if (!parts) return text;
  const [, before, label, after] = parts;
  // another script already in the text means it is translated, or it is data
  if (label.length < 2 || label.length > 260 || /[؀-ۿ]/.test(text)) return text;
  const own = screenWords().get(key(label))?.[index];
  if (own) return before + own + after;
  const known = translateHeader(lang, label);
  return known && known !== label ? before + known + after : text;
}
