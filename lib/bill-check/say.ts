import { translateValue } from "@/lib/i18n/table-values";
import { t as dictionary } from "@/lib/i18n/ui";
import type { Say } from "./sections";

/** Labels (jbc.*) and stored statuses / units in one language, for the screen and for a paper printed in another language. */
export const sayIn = (lang: string): Say => ({
  lang, tr: (key, fallback) => dictionary(lang as any, `jbc.${key}`, fallback),
  value: (v) => { const x = translateValue(lang, v); return x === v && /^[a-z_ ]+$/.test(v) ? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, " ") : x; },
});
