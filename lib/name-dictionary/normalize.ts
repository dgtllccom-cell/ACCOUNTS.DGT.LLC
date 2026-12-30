/**
 * Central Master Name Dictionary — match-key normalisation (pure, client + server safe).
 *
 * A match key is only used to FIND a dictionary entry; it is never stored as a name or shown. The approved spelling
 * in each language is always the stored form, so folding here can only widen recall (and an over-wide fold shows up
 * as an ambiguous match that the user must resolve), never re-spell a name.
 */

export const NAME_LANGS = ["en", "ur", "fa", "ar", "ps"] as const;
export type NameLang = (typeof NAME_LANGS)[number];
export type NameForms = Record<NameLang, string>;
export type PartialNameForms = Partial<Record<NameLang, string>>;

export const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const LATIN_LETTER_RE = /[A-Za-z\u00C0-\u024F]/;
const PASHTO_ONLY_RE = /[ټډړښږځڅګڼۍې]/;
const URDU_ONLY_RE = /[ٹڈڑںےھہ]/;
const ARABIC_ONLY_RE = /[ةيكى]/;

// Harakat, Quranic marks, superscript alef, tatweel, joiners and direction marks.
const ARABIC_STRIP_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** One letter class per sound across Urdu / Persian / Arabic / Pashto spellings. */
const ARABIC_FOLD: Record<string, string> = {
  "ي": "ی", "ى": "ی", "ې": "ی", "ۍ": "ی", "ے": "ی", "ێ": "ی", "ئ": "ی", "ۓ": "ی",
  "ك": "ک", "ڪ": "ک", "ګ": "گ", "ڱ": "گ", "ڳ": "گ",
  "ه": "ه", "ۀ": "ه", "ة": "ه", "ہ": "ه", "ھ": "ه", "ۂ": "ه", "ۃ": "ه",
  "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ٲ": "ا", "ٳ": "ا",
  "ؤ": "و", "ۆ": "و", "ۇ": "و", "ۉ": "و",
  "ټ": "ٹ", "ډ": "ڈ", "ړ": "ڑ", "ڼ": "ن", "ں": "ن",
  "ښ": "ش", "ږ": "ژ", "ځ": "ز", "څ": "س",
  "ء": ""
};

/** Which script a piece of text is written in (letters decide; digits/punctuation ignored). */
export function scriptOf(text: string): "latin" | "arabic" | "mixed" | "none" {
  const a = ARABIC_SCRIPT_RE.test(text);
  const l = LATIN_LETTER_RE.test(text);
  if (a && l) return "mixed";
  if (a) return "arabic";
  if (l) return "latin";
  return "none";
}

/** Best guess of the language a name was typed in. Latin → en; Arabic script → the screen language when it is one of
 *  the four Arabic-script languages, otherwise decided by language-only letters. */
export function detectNameLang(text: string, screenLang?: string | null): NameLang {
  const s = scriptOf(text);
  if (s === "latin" || s === "none") return "en";
  if (PASHTO_ONLY_RE.test(text)) return "ps";
  if (URDU_ONLY_RE.test(text)) return "ur";
  if (screenLang === "ur" || screenLang === "fa" || screenLang === "ar" || screenLang === "ps") return screenLang;
  if (ARABIC_ONLY_RE.test(text)) return "ar";
  return "fa";
}

/** Latin match key: case, accents, punctuation, spaces, doubled letters and a word-final "h" after a vowel are folded
 *  ("Najeeb-Ullah" = "Najeebullah" = "najebulah"). Different vowels ("Najeeb" / "Najib", "Mohammad" / "Muhammad") are
 *  NOT folded: those join only through approved variants stored in the dictionary. */
export function latinKey(text: string): string {
  let s = String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  s = s.replace(/[^a-z]/g, "");
  s = s.replace(/(.)\1+/g, "$1");
  s = s.replace(/([aeiou])h$/, "$1");
  return s;
}

/** Arabic-script match key (shared by ur / fa / ar / ps). */
export function arabicKey(text: string): string {
  let s = String(text ?? "").normalize("NFC").replace(ARABIC_STRIP_RE, "");
  let out = "";
  for (const ch of s) out += ARABIC_FOLD[ch] ?? ch;
  s = out.replace(/[^\u0600-\u06FF\u0750-\u077F]/g, "");
  // a doubled letter written once or twice (e.g. Urdu "ئی" folded to "یی") is the same name
  s = s.replace(/(.)\1+/gu, "$1");
  return s;
}

/** Match key for a value in a given language. */
export function nameKey(text: string, lang: NameLang): string {
  if (lang === "en") return latinKey(text);
  // a Latin spelling typed into an Arabic-script field is keyed as Latin, so it is still found via the English side
  return scriptOf(text) === "latin" ? latinKey(text) : arabicKey(text);
}

/** The script a language's approved form must be written in. */
export function expectedScript(lang: NameLang): "latin" | "arabic" {
  return lang === "en" ? "latin" : "arabic";
}

/** True when a value is in the right script for its language (EN Latin only; UR/FA/AR/PS Arabic script only). */
export function scriptMatches(value: string, lang: NameLang): boolean {
  // a code in brackets after the name - "امیر عبدالخالق (NAC-825)" - is the same in every language
  const s = scriptOf(value.replace(/\([A-Z0-9][A-Z0-9 -]*\)/g, " "));
  return s === expectedScript(lang);
}

/** Collapse whitespace; keep the spelling exactly. */
export function cleanName(text: unknown): string {
  return String(text ?? "").replace(/[\u200B\u200E\u200F\uFEFF]/g, "").replace(/\s+/g, " ").trim();
}

/** Split a typed name into tokens (spaces, hyphens between words, commas). ZWNJ stays inside a token. */
export function tokenizeName(text: string): string[] {
  return cleanName(text).split(/[\s,،;]+|(?<=\S)-(?=\S)/u).map((t) => t.trim()).filter(Boolean);
}
