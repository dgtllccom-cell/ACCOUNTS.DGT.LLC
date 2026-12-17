import { translateHeader } from "@/lib/i18n/table-headers";
import type { SupportedLanguage } from "@/lib/i18n/languages";

export const SUPPORTED_LANGUAGES_FOR_SEARCH: SupportedLanguage[] = ["en", "ur", "ar", "fa", "ps"];

/** A menu entry's name in all five languages. */
export const pageNames = (label: string): string[] => SUPPORTED_LANGUAGES_FOR_SEARCH.map((lang) => translateHeader(lang, label));
