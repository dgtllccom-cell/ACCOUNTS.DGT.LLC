/**
 * Canonical country normalizer + localized display label for Purchase Booking & Payment headers.
 * Ensures records saved while an RTL locale was active (e.g. "پاکستان", "متحدہ عرب امارات")
 * unify under one canonical English key ("Pakistan", "United Arab Emirates") instead of splitting
 * into duplicate country rows.
 */
const CANONICAL_COUNTRY_RULES: ReadonlyArray<[RegExp, string]> = [
  [/^(united arab emirates|uae|u\.a\.e\.?|emirates|dubai|متحدہ عرب امارات|متحده عربي امارات|الإمارات|الامارات|الإمارات العربية المتحدة|امارات|امارات متحده عربی)$/i, "United Arab Emirates"],
  [/^(pakistan|pk|pak|پاکستان|باكستان)$/i, "Pakistan"],
  [/^(afghanistan|af|afg|افغانستان|أفغانستان)$/i, "Afghanistan"],
  [/^(iran(,? islamic republic of)?|ir|irn|ایران|إيران)$/i, "Iran"],
  [/^(china|people'?s republic of china|cn|chn|چین|الصين)$/i, "China"],
  [/^(india|in|ind|بھارت|ہندوستان|الهند|هند)$/i, "India"],
  [/^(oman|om|omn|عمان|عُمان)$/i, "Oman"],
  [/^(vietnam|viet nam|vn|vnm|ویتنام|فيتنام)$/i, "Vietnam"],
];

export function normalizeCanonicalCountryName(raw: unknown, emptyFallback = "-"): string {
  const full = String(raw ?? "").trim();
  if (!full || full === "-" || full === "—" || full.toLowerCase() === "n/a" || full.toLowerCase() === "na") {
    return emptyFallback;
  }
  // Strip leading emoji/flag/code prefixes and trailing "(ISO)" suffixes before matching
  const withoutParen = full.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const stripped = withoutParen.replace(/^[^\p{L}\p{N}]+/u, "").replace(/^(pk|ae|af|ir|cn|in|om|vn)\s+(?=\p{L})/iu, "").trim();
  const candidate = stripped || withoutParen;
  for (const [re, canonical] of CANONICAL_COUNTRY_RULES) {
    if (re.test(candidate)) return canonical;
  }
  return candidate;
}

const KEYS: ReadonlyArray<[RegExp, string]> = [
  [/^(united arab emirates|uae|u\.a\.e\.?)$/i, "unitedArabEmirates"],
  [/^pakistan$/i, "pakistan"],
  [/^afghanistan$/i, "afghanistan"],
  [/^iran(,? islamic republic of)?$/i, "iran"],
  [/^(china|people'?s republic of china)$/i, "china"],
  [/^india$/i, "india"],
];

export function countryLabel(name: string, t: (key: string, fallback: string) => string): string {
  const full = String(name ?? "").trim();
  const m = full.match(/^([^\p{L}\p{N}]*)(.*)$/u);
  const prefix = m ? m[1] : "";
  const rawClean = m ? m[2].trim() : full;
  const clean = normalizeCanonicalCountryName(rawClean, rawClean);
  for (const [re, key] of KEYS) if (re.test(clean)) return prefix + t(key, clean);
  return full;
}
