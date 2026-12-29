/**
 * Central Master Name Dictionary — lookup / composition engine (pure; no DB, no network).
 *
 * The ONE place that decides how a typed name (in any of EN / UR / FA / AR / PS) maps to approved dictionary entries.
 * The server service (lib/services/name-dictionary-service.ts) feeds it the components from the database; the import
 * coverage harness feeds it components from a file. Every module's name field goes through the same engine.
 *
 * Rules (owner spec, 29 Dec 2026):
 *  - only APPROVED components auto-fill; review candidates (needs_review / owner_confirmation) are suggested as
 *    "pending" and fill the other languages only after the user confirms them (and stay unverified);
 *  - an ambiguous match is never chosen silently (status "ambiguous", user must pick);
 *  - unknown tokens get a transliteration SUGGESTION, flagged needs_review (never auto-approved);
 *  - multi-word names ("Haji Najeebullah Popalzai") are matched component by component (greedy longest span, so a
 *    multi-word component such as "Abdul Rahman" wins over its parts) and composed in the typed order in every language.
 */

import { transliterateProperNoun, transliterateToLatin } from "@/lib/i18n/transliteration";
import {
  NAME_LANGS, cleanName, detectNameLang, nameKey, scriptOf, tokenizeName,
  type NameForms, type NameLang, type PartialNameForms
} from "./normalize";

export const COMPONENT_TYPES = ["given", "title", "tribe", "family", "place", "profession", "descriptor", "unclassified"] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];
export type ComponentStatus = "approved" | "needs_review" | "owner_confirmation" | "rejected";
/** a dictionary entry that is not approved yet (review candidates) */
export const isPendingStatus = (s: ComponentStatus) => s === "needs_review" || s === "owner_confirmation";

export type NameComponent = {
  id: string;
  type: ComponentType;
  status: ComponentStatus;
  forms: NameForms;
  /** Approved alternative spellings per language (search material only — never displayed as the stored form). */
  variants?: Partial<Record<NameLang, string[]>>;
};

export type Candidate = {
  id: string;
  type: ComponentType;
  status: ComponentStatus;
  forms: NameForms;
  matchedLang: NameLang;
  matchedVia: "primary" | "variant";
};

export type SegmentStatus = "matched" | "ambiguous" | "pending" | "unknown";
export type Segment = {
  text: string;
  status: SegmentStatus;
  /** matched = 1 approved candidate; ambiguous = several distinct candidates to choose from (approved, or review
   *  candidates when no approved entry exists) */
  matches: Candidate[];
  /** review-candidate dictionary entries for this text (never auto-filled) */
  pending: Candidate[];
  /** transliteration suggestion for unknown / pending text — always needs verification */
  suggestion: NameForms | null;
};

export type LookupStatus = "empty" | "exact" | "composed" | "pending" | "ambiguous" | "partial" | "unknown";
export type LookupResult = {
  query: string;
  lang: NameLang;
  status: LookupStatus;
  /** whole-name candidates (approved) for a dropdown */
  candidates: Candidate[];
  segments: Segment[];
  /** five forms when every part resolved (approved parts + suggestions for unknown parts); null when a choice is needed */
  composed: NameForms | null;
  /** true when the composed forms contain any unverified suggestion */
  needsReview: boolean;
  /** safe to fill the other four languages without asking: exact or composed from approved parts only */
  autoFill: boolean;
};

const MAX_SPAN = 4;

type Hit = { c: NameComponent; lang: NameLang; via: "primary" | "variant" };

export class NameDictionaryIndex {
  private byLangKey = new Map<string, Hit[]>();
  private byScriptKey = new Map<string, Hit[]>();
  readonly size: number;
  private all: NameComponent[];

  constructor(components: NameComponent[]) {
    this.all = components.filter((c) => c.status !== "rejected");
    this.size = this.all.length;
    for (const c of this.all) {
      for (const lang of NAME_LANGS) {
        const values: Array<[string, "primary" | "variant"]> = [];
        if (c.forms[lang]) values.push([c.forms[lang], "primary"]);
        for (const v of c.variants?.[lang] ?? []) if (v) values.push([v, "variant"]);
        for (const [value, via] of values) {
          const key = nameKey(value, lang);
          if (!key) continue;
          this.add(this.byLangKey, `${lang}|${key}`, { c, lang, via });
          this.add(this.byScriptKey, `${lang === "en" || scriptOf(value) === "latin" ? "L" : "A"}|${key}`, { c, lang, via });
        }
      }
    }
  }

  private add(map: Map<string, Hit[]>, key: string, hit: Hit) {
    const list = map.get(key);
    if (!list) map.set(key, [hit]);
    else if (!list.some((h) => h.c.id === hit.c.id && h.lang === hit.lang)) list.push(hit);
  }

  /** Every component whose form/variant in `lang` has this key; falls back to the same script in the other languages
   *  (a Pashto spelling typed in the Urdu field is still found). */
  find(text: string, lang: NameLang): Hit[] {
    const key = nameKey(text, lang);
    if (!key) return [];
    const exact = this.byLangKey.get(`${lang}|${key}`);
    if (exact?.length) return exact;
    const script = lang === "en" || scriptOf(text) === "latin" ? "L" : "A";
    return this.byScriptKey.get(`${script}|${key}`) ?? [];
  }

  /** Prefix suggestions for a dropdown (approved first). */
  suggest(text: string, lang: NameLang, limit = 8): Candidate[] {
    const key = nameKey(text, lang);
    if (!key) return [];
    const out: Candidate[] = [];
    const seen = new Set<string>();
    const push = (c: NameComponent, l: NameLang, via: "primary" | "variant") => {
      if (seen.has(c.id) || out.length >= limit * 3) return;
      seen.add(c.id);
      out.push(toCandidate({ c, lang: l, via }));
    };
    for (const c of this.all) {
      if (nameKey(c.forms[lang] || "", lang).startsWith(key)) push(c, lang, "primary");
      else if ((c.variants?.[lang] ?? []).some((v) => nameKey(v, lang).startsWith(key))) push(c, lang, "variant");
    }
    return out
      .sort((a, b) => Number(b.status === "approved") - Number(a.status === "approved") || a.forms[lang].length - b.forms[lang].length)
      .slice(0, limit);
  }
}

function toCandidate(h: Hit): Candidate {
  return { id: h.c.id, type: h.c.type, status: h.c.status, forms: { ...h.c.forms }, matchedLang: h.lang, matchedVia: h.via };
}

const formsSignature = (f: NameForms) => NAME_LANGS.map((l) => f[l]).join("\u0001");

/** Collapse candidates that carry the same five spellings (e.g. "Khan" as title and as family name): filling the
 *  names is not ambiguous when every option spells the same in all five languages. */
export function distinctForms(cands: Candidate[]): Candidate[] {
  const seen = new Map<string, Candidate>();
  for (const c of cands) if (!seen.has(formsSignature(c.forms))) seen.set(formsSignature(c.forms), c);
  return [...seen.values()];
}

// ── transliteration suggestions (always flagged needs_review) ────────────────────────────────────────────────────────
const TO_LANG: Record<Exclude<NameLang, "en">, Record<string, string>> = {
  ur: { "ه": "ہ", "ة": "ہ", "ي": "ی", "ى": "ی", "ك": "ک", "ټ": "ٹ", "ډ": "ڈ", "ړ": "ڑ", "ګ": "گ", "ڼ": "ن", "ې": "ی", "ۍ": "ی", "ښ": "ش", "ږ": "ژ", "ځ": "ز", "څ": "س" },
  fa: { "ہ": "ه", "ھ": "ه", "ة": "ه", "ے": "ی", "ي": "ی", "ى": "ی", "ك": "ک", "ٹ": "ت", "ټ": "ت", "ڈ": "د", "ډ": "د", "ڑ": "ر", "ړ": "ر", "ں": "ن", "ڼ": "ن", "ې": "ی", "ۍ": "ی", "ښ": "ش", "ږ": "ژ", "ځ": "ز", "څ": "س", "ګ": "گ" },
  ar: { "ہ": "ه", "ھ": "ه", "ے": "ي", "ی": "ي", "ک": "ك", "گ": "ج", "ګ": "ج", "پ": "ب", "چ": "تش", "ژ": "ز", "ٹ": "ت", "ټ": "ت", "ڈ": "د", "ډ": "د", "ڑ": "ر", "ړ": "ر", "ں": "ن", "ڼ": "ن", "ې": "ي", "ۍ": "ي", "ښ": "ش", "ږ": "ز", "ځ": "ز", "څ": "س" },
  ps: { "ہ": "ه", "ھ": "ه", "ة": "ه", "ے": "ی", "ي": "ی", "ى": "ی", "ك": "ک", "ٹ": "ټ", "ڈ": "ډ", "ڑ": "ړ", "ں": "ن", "گ": "ګ" }
};

function convertScript(text: string, to: Exclude<NameLang, "en">): string {
  const map = TO_LANG[to];
  let out = "";
  for (const ch of text) out += map[ch] ?? ch;
  return out;
}

function titleCase(s: string): string {
  return s.split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
}

/** Best-effort five-language rendering of a name that is NOT in the dictionary. A suggestion, never an approval. */
export function suggestTransliteration(text: string, lang: NameLang): NameForms {
  const value = cleanName(text);
  const out = {} as NameForms;
  if (lang === "en" || scriptOf(value) === "latin") {
    out.en = value;
    for (const l of ["ur", "fa", "ar", "ps"] as const) out[l] = convertScript(transliterateProperNoun(value, l === "ar" ? "ar" : "ur"), l);
    return out;
  }
  out.en = titleCase(transliterateToLatin(value));
  for (const l of ["ur", "fa", "ar", "ps"] as const) out[l] = l === lang ? value : convertScript(value, l);
  return out;
}

/** When folded keys match several entries but exactly one is spelled EXACTLY as typed in that language ("Haji" vs
 *  "Hajji"), that one is the match — an exact spelling is not an ambiguity. Otherwise all stay (user must choose). */
function preferExact(cands: Candidate[], text: string, lang: NameLang): Candidate[] {
  if (cands.length < 2) return cands;
  const typed = cleanName(text).toLowerCase();
  const exact = cands.filter((c) => cleanName(c.forms[lang]).toLowerCase() === typed);
  return exact.length === 1 ? exact : cands;
}

// ── lookup ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function segmentFor(index: NameDictionaryIndex, text: string, lang: NameLang): Segment {
  const hits = index.find(text, lang);
  const approved = preferExact(distinctForms(hits.filter((h) => h.c.status === "approved").map(toCandidate)), text, lang);
  const pending = preferExact(distinctForms(hits.filter((h) => isPendingStatus(h.c.status)).map(toCandidate)), text, lang);
  if (approved.length === 1) return { text, status: "matched", matches: approved, pending: [], suggestion: null };
  if (approved.length > 1) return { text, status: "ambiguous", matches: approved, pending, suggestion: null };
  if (pending.length === 1) return { text, status: "pending", matches: [], pending, suggestion: { ...pending[0].forms } };
  if (pending.length > 1) return { text, status: "ambiguous", matches: pending, pending, suggestion: null };
  return { text, status: "unknown", matches: [], pending: [], suggestion: suggestTransliteration(text, lang) };
}

const resolved = (s: Segment) => s.status === "matched" || s.status === "ambiguous" || s.status === "pending";

function summarize(query: string, lang: NameLang, segments: Segment[], candidates: Candidate[] = []): LookupResult {
  const anyAmbiguous = segments.some((s) => s.status === "ambiguous");
  const unknown = segments.filter((s) => s.status === "unknown").length;
  const unverified = segments.filter((s) => s.status === "pending" || (s.status === "matched" && s.matches[0].status !== "approved")).length;
  const composed = anyAmbiguous ? null : composeForms(segments);
  const status: LookupStatus = anyAmbiguous ? "ambiguous"
    : unknown === segments.length ? "unknown"
    : unknown > 0 ? "partial"
    : unverified > 0 ? "pending"
    : segments.length === 1 && candidates.length ? "exact" : "composed";
  const needsReview = unknown > 0 || unverified > 0;
  return { query, lang, status, candidates, segments, composed, needsReview, autoFill: !anyAmbiguous && !needsReview };
}

/** Look a typed name up in the dictionary. `lang` = the field the user typed into (auto-detected when omitted). */
export function lookupName(index: NameDictionaryIndex, rawText: string, langHint?: NameLang | null, screenLang?: string | null): LookupResult {
  const query = cleanName(rawText);
  const lang: NameLang = langHint ?? detectNameLang(query, screenLang);
  const empty: LookupResult = { query, lang, status: "empty", candidates: [], segments: [], composed: null, needsReview: false, autoFill: false };
  if (!query) return empty;

  // 1. the whole text as one component
  const whole = segmentFor(index, query, lang);
  if (whole.status === "matched") return summarize(query, lang, [whole], whole.matches);
  if (whole.status === "ambiguous" || whole.status === "pending") return summarize(query, lang, [whole], whole.status === "pending" ? whole.pending : whole.matches);

  // 2. component by component — greedy longest span (a resolved span beats its parts)
  const tokens = tokenizeName(query);
  if (tokens.length <= 1) return summarize(query, lang, [whole]);
  const segments: Segment[] = [];
  let i = 0;
  while (i < tokens.length) {
    let taken: Segment | null = null;
    let span = 1;
    for (let n = Math.min(MAX_SPAN, tokens.length - i); n >= 1; n--) {
      const seg = segmentFor(index, tokens.slice(i, i + n).join(" "), lang);
      if (resolved(seg) || n === 1) { taken = seg; span = n; break; }
    }
    segments.push(taken!);
    i += span;
  }
  return summarize(query, lang, segments);
}

/** Join per-segment forms in typed order. Segments must all be resolved (matched, or carrying a suggestion). */
export function composeForms(segments: Array<Pick<Segment, "matches" | "suggestion">>): NameForms {
  const out = {} as NameForms;
  for (const l of NAME_LANGS) {
    out[l] = segments.map((s) => (s.matches.length === 1 ? s.matches[0].forms[l] : s.suggestion?.[l] ?? "")).filter(Boolean).join(" ");
  }
  return out;
}

/** Apply the user's choices for ambiguous segments (segment index → candidate id) and compose. */
export function resolveChoices(result: LookupResult, choices: Record<number, string>): LookupResult {
  const segments = result.segments.map((s, idx) => {
    if (s.status !== "ambiguous") return s;
    const pick = s.matches.find((m) => m.id === choices[idx]);
    return pick ? { ...s, status: "matched" as const, matches: [pick] } : s;
  });
  return summarize(result.query, result.lang, segments, result.candidates);
}

/** Fill the other languages without touching any field the user typed/edited themselves. */
export function mergeNameForms(current: PartialNameForms, incoming: NameForms, edited: ReadonlySet<NameLang>): PartialNameForms {
  const out: PartialNameForms = { ...current };
  for (const l of NAME_LANGS) if (!edited.has(l)) out[l] = incoming[l];
  return out;
}
