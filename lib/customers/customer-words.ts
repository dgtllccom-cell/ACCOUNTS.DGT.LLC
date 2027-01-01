import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import { translateValue } from "@/lib/i18n/table-values";

/** A fixed word of the record (type, role, document …) in the reader's language; anything else stays as it was saved. */
export function customerWord(lang: SupportedLanguage, value?: string | null): string {
  const raw = (value ?? "").trim(), key = `cview.v_${raw.toLowerCase().replace(/&/g, " ").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "")}`;
  if (!raw) return "";
  const word = t(lang, key as Parameters<typeof t>[1], "");
  return word && word !== key ? word : translateValue(lang, translateOptionLabel(lang, raw));
}
