import { translateHeader } from "@/lib/i18n/table-headers";
import { SCREEN_WORDS } from "@/lib/i18n/screen-words";

const LANG_INDEX: Record<string, number> = { ur: 0, ar: 1, fa: 2, ps: 3 };
const key = (value: string) => value.replace(/\s+/g, " ").trim().toUpperCase();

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

/**
 * A fixed English label as the viewer should read it. Leading icons/numbers, a trailing ":" or "(" and the surrounding
 * spaces are kept. Text without an approved translation is returned exactly as it was.
 */
export function translateScreenText(lang: string, text: string): string {
  const index = LANG_INDEX[lang];
  if (index === undefined) return text;
  const parts = text.match(/^([^A-Za-z]*)([A-Za-z][\s\S]*?)(\s*[:(]*\s*)$/);
  if (!parts) return text;
  const [, before, label, after] = parts;
  // another script already in the text means it is translated, or it is data
  if (label.length < 2 || label.length > 90 || /[؀-ۿ]/.test(text)) return text;
  const own = screenWords().get(key(label))?.[index];
  if (own) return before + own + after;
  const known = translateHeader(lang, label);
  return known && known !== label ? before + known + after : text;
}
