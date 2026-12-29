/**
 * Lookup-coverage harness (pure): runs composed name examples through the dictionary engine and measures accuracy.
 * Used ONLY for validation — it creates no customer / account / dictionary records.
 *
 * Example file layout (header aliases accepted):
 *   en | ur | fa | ar | ps  (or lookup_en … lookup_ps) — the expected five forms of a composed name (each language is used as an input,
 *                                        so every example is checked in all five directions), and optionally
 *   input | input_lang                 — a specific typed text + its language (then only that direction is checked).
 */
import { NAME_LANGS, cleanName, type NameLang } from "./normalize";
import { lookupName, type LookupStatus, type NameDictionaryIndex } from "./engine";


export type CoverageExample = { line: number; expected: Partial<Record<NameLang, string>>; input?: { text: string; lang: NameLang } };

const ALIASES: Record<string, string[]> = {
  en: ["en", "english", "expected_en", "name_en", "lookup_en", "english_lookup"], ur: ["ur", "urdu", "expected_ur", "name_ur", "lookup_ur"],
  fa: ["fa", "persian", "farsi", "dari", "farsi_dari", "expected_fa", "name_fa", "lookup_fa"], ar: ["ar", "arabic", "expected_ar", "name_ar", "lookup_ar"],
  ps: ["ps", "pashto", "pushto", "expected_ps", "name_ps", "lookup_ps"],
  input: ["input", "query", "typed", "input_text", "search"], input_lang: ["input_lang", "input_language", "lang", "language", "source_lang"]
};
const n = (s: string) => s.trim().toLowerCase().replace(/[\s()/-]+/g, "_").replace(/_+$/, "");

export function toExamples(headers: string[], records: Array<Record<string, string>>, firstLine = 2): CoverageExample[] {
  const col: Record<string, string | undefined> = {};
  for (const [field, aliases] of Object.entries(ALIASES)) col[field] = headers.find((h) => aliases.includes(n(h)));
  return records.map((r, i) => {
    const expected: Partial<Record<NameLang, string>> = {};
    for (const l of NAME_LANGS) if (col[l]) expected[l] = cleanName(r[col[l]!]);
    const text = col.input ? cleanName(r[col.input]) : "";
    const lang = col.input_lang ? (cleanName(r[col.input_lang]).toLowerCase() as NameLang) : undefined;
    return { line: firstLine + i, expected, input: text && lang && (NAME_LANGS as readonly string[]).includes(lang) ? { text, lang } : undefined };
  });
}

export type CoverageReport = {
  examples: number; checks: number;
  /** five forms produced and all equal to the expected ones (auto-filled, or offered for confirmation) */
  correct: number;
  /** correct AND filled automatically (every part approved, unambiguous) */
  autoFilledCorrect: number;
  autoFilled: number;
  byInputLang: Record<NameLang, { checks: number; correct: number; autoFilledCorrect: number }>;
  byStatus: Partial<Record<LookupStatus, number>>;
  perTargetLang: Record<NameLang, { compared: number; correct: number }>;
  failures: Array<{ line: number; inputLang: NameLang; input: string; status: LookupStatus; got: Partial<Record<NameLang, string>> | null; expected: Partial<Record<NameLang, string>> }>;
};

/** Composed examples separate name | place | role with "|": each field is a separate lookup (names, places and
 *  professions are never merged), recombined with " | ". */
const FIELD_SEP = /\s*\|\s*/;
const RANK: LookupStatus[] = ["empty", "exact", "composed", "pending", "partial", "unknown", "ambiguous"];

export function lookupFields(index: NameDictionaryIndex, text: string, lang: NameLang): { status: LookupStatus; autoFill: boolean; composed: Partial<Record<NameLang, string>> | null } {
  const parts = text.split(FIELD_SEP).filter(Boolean);
  const results = parts.map((p) => lookupName(index, p, lang));
  const status = results.reduce<LookupStatus>((acc, r) => (RANK.indexOf(r.status) > RANK.indexOf(acc) ? r.status : acc), "empty");
  if (results.some((r) => !r.composed)) return { status, autoFill: false, composed: null };
  const composed: Partial<Record<NameLang, string>> = {};
  for (const l of NAME_LANGS) composed[l] = results.map((r) => r.composed![l]).join(" | ");
  return { status, autoFill: results.every((r) => r.autoFill), composed };
}

export function runCoverage(index: NameDictionaryIndex, examples: CoverageExample[], maxFailures = 200): CoverageReport {
  const zero = () => ({ checks: 0, correct: 0, autoFilledCorrect: 0 });
  const rep: CoverageReport = {
    examples: examples.length, checks: 0, correct: 0, autoFilledCorrect: 0, autoFilled: 0,
    byInputLang: { en: zero(), ur: zero(), fa: zero(), ar: zero(), ps: zero() }, byStatus: {},
    perTargetLang: { en: { compared: 0, correct: 0 }, ur: { compared: 0, correct: 0 }, fa: { compared: 0, correct: 0 }, ar: { compared: 0, correct: 0 }, ps: { compared: 0, correct: 0 } },
    failures: []
  };
  const norm = (v: string | undefined) => cleanName(v).split(FIELD_SEP).join(" | ");
  for (const ex of examples) {
    const inputs = ex.input ? [ex.input] : NAME_LANGS.filter((l) => ex.expected[l]).map((l) => ({ text: ex.expected[l]!, lang: l }));
    for (const input of inputs) {
      const res = lookupFields(index, input.text, input.lang);
      rep.checks++; rep.byInputLang[input.lang].checks++;
      rep.byStatus[res.status] = (rep.byStatus[res.status] ?? 0) + 1;
      if (res.autoFill) rep.autoFilled++;
      let allOk = res.composed !== null;
      for (const l of NAME_LANGS) {
        if (!ex.expected[l]) continue;
        rep.perTargetLang[l].compared++;
        const ok = res.composed !== null && norm(res.composed[l]) === norm(ex.expected[l]);
        if (ok) rep.perTargetLang[l].correct++; else allOk = false;
      }
      if (allOk) {
        rep.correct++; rep.byInputLang[input.lang].correct++;
        if (res.autoFill) { rep.autoFilledCorrect++; rep.byInputLang[input.lang].autoFilledCorrect++; }
      } else if (rep.failures.length < maxFailures) rep.failures.push({ line: ex.line, inputLang: input.lang, input: input.text, status: res.status, got: res.composed, expected: ex.expected });
    }
  }
  return rep;
}
