"use client";

import { currencyLabel, localizeCurrencyText } from "@/lib/i18n/currency-label";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

/** A saved currency code shown in the viewer's language ("امریکی ڈالر" for an Urdu reader, "USD" for an English one). Anything that is not a code shows as it is. */
export function CurrencyName({ code }: { code: string | null | undefined }) {
  const lang = useActiveLanguage();
  const value = String(code ?? "");
  return <>{/^[A-Za-z]{3}$/.test(value.trim()) ? currencyLabel(value, lang) : value}</>;
}

/** Display text that carries an amount with its currency code ("1,000.00 USD"). */
export function CurrencyText({ text }: { text: string | number | false | null | undefined }) {
  return <>{localizeCurrencyText(String(text || text === 0 ? text : ""), useActiveLanguage())}</>;
}
