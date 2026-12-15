import { t, type UiKey } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/**
 * A currency as the reader sees it: the ISO code for an English reader, the currency's name in the selected language for everyone else
 * (owner rule 2026-12-15: an Urdu report says "امریکی ڈالر", never "USD"). Names live in the central dictionary (`ccy.*`); a code without an
 * entry stays the code. Display only: filters, totals and stored records always keep the code.
 */
export function currencyLabel(code: string | null | undefined, lang: string | null | undefined): string {
  const c = String(code ?? "").trim().toUpperCase();
  if (!c || !lang || lang === "en") return c;
  return t(lang as SupportedLanguage, `ccy.${c}` as UiKey, c);
}
