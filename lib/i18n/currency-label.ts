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

const KNOWN = "USD|AED|PKR|AFN|INR|IRR|EUR|GBP|SAR|CNY|TRY|UZS|KZT|TJS|TMT|RUB|OMR|QAR|KWD|BHD";
// a code on its own, never a part of a reference such as "INV-USD-01" or "CASH_AED"
const CODE = new RegExp(`(^|[^\\w\\-/.#])(${KNOWN})(?![\\w\\-/#])`, "g");

/**
 * The same rule for a finished report document: every stand-alone currency code in its visible text becomes the currency's name in the
 * document's language. Tags, attributes, styles and scripts are left alone; an English document is returned unchanged.
 */
export function localizeDocumentCurrencies(html: string, lang: string | null | undefined): string {
  if (!html || !lang || lang === "en") return html;
  return html.replace(/<(script|style|title)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]*>|[^<]+/gi, (part) =>
    part.startsWith("<") ? part : localizeCurrencyText(part, lang));
}

/** Stand-alone currency codes inside one piece of display text ("1,000.00 USD") in the viewer's language. */
export function localizeCurrencyText(text: string, lang: string | null | undefined): string {
  if (!text || !lang || lang === "en") return text;
  return text.replace(CODE, (_m, before: string, code: string) => before + currencyLabel(code, lang));
}
