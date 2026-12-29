/**
 * Central Master Name Dictionary — import validation + idempotent import PLAN (pure; no DB).
 *
 * Expected column layout (header names are case-insensitive; aliases accepted; see docs/name-dictionary.md):
 *   component_id | group | component_type | en | ur | fa | ar | ps | variants_en … variants_ps | source_type | status | notes
 * component_id is the stable external key (re-import matches on it); without it rows match on (type, English key).
 * Variants are separated by ";" "|" or "،". status: approved / needs_review / owner_confirmation / rejected (yes/no/1/0).
 *
 * The plan never overwrites an APPROVED entry: an approved entry with different spellings is a CONFLICT (reported);
 * new spellings for an approved entry are only ADDED as variants. Re-running the same file yields "unchanged" only.
 */

import {
  NAME_LANGS, cleanName, nameKey, scriptMatches, scriptOf,
  type NameForms, type NameLang
} from "./normalize";
import { COMPONENT_TYPES, type ComponentStatus, type ComponentType } from "./engine";

export type RawRow = Record<string, unknown>;

export type ImportRow = {
  line: number;
  type: ComponentType;
  forms: NameForms;
  variants: Partial<Record<NameLang, string[]>>;
  status: ComponentStatus;
  externalId: string | null;
  group: string | null;
  sourceType: string | null;
  notes: string | null;
  reviewReasons: string[];
};

export type ExistingComponent = {
  id: string;
  externalId?: string | null;
  /** a reviewer edited the spellings (the file never undoes a review edit) */
  edited?: boolean;
  type: ComponentType;
  status: ComponentStatus;
  forms: Partial<NameForms>;
  variants: Partial<Record<NameLang, string[]>>;
};

export type PlanAction =
  | { kind: "insert"; row: ImportRow }
  | { kind: "update"; id: string; row: ImportRow }
  | { kind: "add_variants"; id: string; row: ImportRow; variants: Partial<Record<NameLang, string[]>> }
  | { kind: "unchanged"; id: string; row: ImportRow }
  | { kind: "conflict"; id: string | null; row: ImportRow; reason: string }
  | { kind: "error"; line: number; reason: string; raw?: RawRow };

export type ImportPlan = {
  actions: PlanAction[];
  counts: Record<PlanAction["kind"] | "rows" | "approved" | "needs_review", number>;
};

const HEADER_ALIASES: Record<string, string[]> = {
  type: ["component_type", "type", "category", "component", "kind", "name_type", "component type"],
  en: ["en", "english", "name_en", "english_name", "english (en)"],
  ur: ["ur", "urdu", "name_ur", "urdu_name", "urdu (ur)"],
  fa: ["fa", "persian", "farsi", "dari", "farsi_dari", "persian_dari", "dari_farsi", "name_fa", "persian_name", "persian / farsi (fa)", "persian (fa)"],
  ar: ["ar", "arabic", "name_ar", "arabic_name", "arabic (ar)"],
  ps: ["ps", "pashto", "pushto", "name_ps", "pashto_name", "pashto (ps)"],
  status: ["status", "review_status", "approved", "approval", "review"],
  group: ["group", "name_group", "naming_group", "naming_pattern_group", "origin", "pattern"],
  source_type: ["source_type", "source"],
  notes: ["notes", "note", "remarks", "comment", "comments"],
  external_id: ["component_id", "external_id", "ref", "id", "code", "key"]
};
for (const l of NAME_LANGS) HEADER_ALIASES[`variants_${l}`] = [`variants_${l}`, `variant_${l}`, `${l}_variants`, `variants ${l}`, `spelling_variants_${l}`];

const TYPE_ALIASES: Record<string, ComponentType> = {
  given: "given", first: "given", name: "given", given_name: "given", personal: "given", personal_name: "given", first_name: "given", forename: "given",
  title: "title", honorific: "title", title_honorific: "title", prefix: "title", suffix: "title",
  tribe: "tribe", tribal: "tribe", tribal_name: "tribe", clan: "tribe", tribe_clan: "tribe", qaum: "tribe", qawm: "tribe", sub_tribe: "tribe",
  unconfirmed_clan_family_spelling: "tribe",
  family: "family", surname: "family", last: "family", last_name: "family", family_name: "family", family_name_pattern: "family", caste: "family", lineage: "family",
  place: "place", location: "place", geographical: "place", geographic: "place", geo: "place", city: "place", district: "place", village: "place", province: "place", country: "place", geographical_name: "place",
  profession: "profession", occupation: "profession", occupation_role: "profession", role: "profession", trade: "profession",
  descriptor: "descriptor", region_nationality_descriptor: "descriptor", nationality: "descriptor", region_descriptor: "descriptor",
  name_element: "unclassified", element: "unclassified", unclassified: "unclassified"
};

const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

// letters that do not belong to a language's spelling (review hints only — Arabic writing گ as ج / غ is valid)
const NON_ARABIC_LETTERS = /[پچژگکیےٹڈڑںھہۀېۍټډړښږځڅګڼ]/;
const PASHTO_ONLY_LETTERS = /[ټډړښږځڅګڼېۍ]/;
const URDU_ONLY_LETTERS = /[ٹڈڑںےھہ]/;
const ARABIC_ONLY_LETTERS = /[ةيك]/;

/** Spelling hints per language (prefixed "warn:"): do not block, shown to the reviewer. */
export function spellingWarnings(forms: NameForms): string[] {
  const w: string[] = [];
  if (forms.ar && NON_ARABIC_LETTERS.test(forms.ar)) w.push("warn:ar_non_arabic_letters");
  if (forms.ur && PASHTO_ONLY_LETTERS.test(forms.ur)) w.push("warn:ur_pashto_letters");
  if (forms.fa && (PASHTO_ONLY_LETTERS.test(forms.fa) || URDU_ONLY_LETTERS.test(forms.fa))) w.push("warn:fa_urdu_pashto_letters");
  if (forms.ps && URDU_ONLY_LETTERS.test(forms.ps)) w.push("warn:ps_urdu_letters");
  for (const l of ["ur", "fa"] as const) if (forms[l] && ARABIC_ONLY_LETTERS.test(forms[l])) w.push(`warn:${l}_arabic_letters`);
  // Pashto writes ي (masculine ending, e.g. حاجي) natively; only ك / ة are foreign to it
  if (forms.ps && /[كة]/.test(forms.ps)) w.push("warn:ps_arabic_letters");
  return w;
}

/** Map the file's headers to canonical fields. Unknown headers are ignored (and reported). */
export function mapHeaders(headers: string[]): { map: Record<string, string>; missing: string[]; ignored: string[] } {
  const map: Record<string, string> = {};
  const ignored: string[] = [];
  for (const h of headers) {
    const n = norm(h);
    const field = Object.entries(HEADER_ALIASES).find(([, aliases]) => aliases.some((a) => norm(a) === n))?.[0];
    if (field && !Object.values(map).includes(field)) map[h] = field;
    else ignored.push(h);
  }
  const have = new Set(Object.values(map));
  const missing = ["type", ...NAME_LANGS].filter((f) => !have.has(f));
  return { map, missing, ignored };
}

export function parseType(value: unknown): ComponentType | null {
  const t = TYPE_ALIASES[norm(String(value ?? ""))];
  return t && (COMPONENT_TYPES as readonly string[]).includes(t) ? t : null;
}

export function parseStatus(value: unknown, approveValid: boolean): ComponentStatus {
  const v = norm(String(value ?? ""));
  if (["approved", "approve", "yes", "y", "1", "true", "ok", "verified", "confirmed"].includes(v)) return "approved";
  if (["rejected", "reject", "no", "n", "0", "false", "invalid"].includes(v)) return "rejected";
  if (["owner_confirmation", "owner", "confirm", "confirmation"].includes(v)) return "owner_confirmation";
  if (v) return "needs_review";
  return approveValid ? "approved" : "needs_review";
}

export function splitVariants(value: unknown): string[] {
  return String(value ?? "").split(/[;|،؛]/).map(cleanName).filter(Boolean);
}

/** Validate one raw row into an ImportRow (or an error). A row with a wrong script / missing language is kept as
 *  needs_review with reasons, never approved. */
export function validateRow(raw: RawRow, headerMap: Record<string, string>, line: number, approveValid: boolean): ImportRow | { error: string } {
  const get = (field: string) => {
    const header = Object.keys(headerMap).find((h) => headerMap[h] === field);
    return header === undefined ? "" : raw[header];
  };
  const type = parseType(get("type"));
  if (!type) return { error: `invalid component_type "${String(get("type") ?? "")}"` };
  const forms = {} as NameForms;
  for (const l of NAME_LANGS) forms[l] = cleanName(get(l));
  if (!forms.en) return { error: "English (EN) value is missing" };
  if (scriptOf(forms.en) !== "latin") return { error: `EN "${forms.en}" is not Latin script` };

  const reviewReasons: string[] = [];
  for (const l of NAME_LANGS) {
    if (!forms[l]) reviewReasons.push(`missing_${l}`);
    else if (!scriptMatches(forms[l], l)) reviewReasons.push(`wrong_script_${l}`);
  }
  const variants: Partial<Record<NameLang, string[]>> = {};
  for (const l of NAME_LANGS) {
    const list = splitVariants(get(`variants_${l}`)).filter((v) => scriptMatches(v, l) && nameKey(v, l) !== nameKey(forms[l], l));
    if (list.length) variants[l] = [...new Set(list)];
  }
  let status = parseStatus(get("status"), approveValid);
  if (status === "approved" && reviewReasons.length) status = "needs_review";
  reviewReasons.push(...spellingWarnings(forms));
  const txt = (f: string) => cleanName(get(f)) || null;
  return { line, type, forms, variants, status, externalId: txt("external_id"), group: txt("group"), sourceType: txt("source_type"), notes: txt("notes"), reviewReasons };
}

const keyOf = (type: string, en: string) => `${type}|${nameKey(en, "en")}`;

function sameForms(a: Partial<NameForms>, b: NameForms): boolean {
  return NAME_LANGS.every((l) => cleanName(a[l]) === b[l]);
}

function newVariants(existing: ExistingComponent, row: ImportRow): Partial<Record<NameLang, string[]>> | null {
  const out: Partial<Record<NameLang, string[]>> = {};
  let any = false;
  for (const l of NAME_LANGS) {
    const known = new Set([existing.forms[l] ?? "", ...(existing.variants[l] ?? [])].map((v) => nameKey(v, l)));
    const candidates = [...(row.variants[l] ?? [])];
    // a different spelling of an approved entry's language value becomes a variant (the approved form stays)
    if (row.forms[l] && cleanName(existing.forms[l]) !== row.forms[l]) candidates.push(row.forms[l]);
    const add = candidates.filter((v) => v && !known.has(nameKey(v, l)));
    if (add.length) { out[l] = [...new Set(add)]; any = true; }
  }
  return any ? out : null;
}

/**
 * Build the idempotent plan for a set of validated rows against the existing dictionary.
 * Matching: by component_id (external id) when present, otherwise by (type, English key).
 * Rows of DIFFERENT source ids that share a type + English spelling are both kept, each flagged for the reviewer
 * (duplicate_en:<other id>, and same_en_different_<lang> when their spellings differ); only one can be approved.
 */
export function planImport(rows: Array<ImportRow | { error: string; line: number; raw?: RawRow }>, existing: ExistingComponent[]): ImportPlan {
  const actions: PlanAction[] = [];
  const byExternal = new Map(existing.filter((e) => e.externalId).map((e) => [e.externalId!, e]));
  const byKey = new Map<string, ExistingComponent[]>();
  for (const e of existing) { const k = keyOf(e.type, e.forms.en ?? ""); byKey.set(k, [...(byKey.get(k) ?? []), e]); }
  const approvedSpelling = new Map<string, string>();
  for (const e of existing) if (e.status === "approved") for (const l of NAME_LANGS) if (e.forms[l]) approvedSpelling.set(`${e.type}|${l}|${nameKey(e.forms[l]!, l)}`, nameKey(e.forms.en ?? "", "en"));

  // cross-row duplicate hints (same type + English key, different source id) — computed over file + existing
  const valid = rows.filter((r): r is ImportRow => !("error" in r));
  const groups = new Map<string, Array<{ id: string; forms: Partial<NameForms> }>>();
  const add = (k: string, id: string, forms: Partial<NameForms>) => { const list = groups.get(k) ?? []; if (!list.some((x) => x.id === id)) list.push({ id, forms }); groups.set(k, list); };
  for (const e of existing) add(keyOf(e.type, e.forms.en ?? ""), e.externalId || e.id, e.forms);
  for (const r of valid) add(keyOf(r.type, r.forms.en), r.externalId || `line-${r.line}`, r.forms);
  // same spelling in UR / FA / AR / PS as a different English name of the same type → an ambiguity the reviewer must settle
  const spell = new Map<string, Array<{ id: string; en: string }>>();
  const addSpell = (type: string, l: NameLang, v: string | undefined, id: string, en: string) => {
    if (!v) return; const k = `${type}|${l}|${nameKey(v, l)}`; const list = spell.get(k) ?? []; if (!list.some((x) => x.id === id)) list.push({ id, en: nameKey(en, "en") }); spell.set(k, list);
  };
  for (const e of existing) for (const l of NAME_LANGS) if (l !== "en") addSpell(e.type, l, e.forms[l], e.externalId || e.id, e.forms.en ?? "");
  for (const r of valid) for (const l of NAME_LANGS) if (l !== "en") addSpell(r.type, l, r.forms[l], r.externalId || `line-${r.line}`, r.forms.en);
  for (const r of valid) {
    const self = r.externalId || `line-${r.line}`;
    for (const l of NAME_LANGS) {
      if (l === "en") continue;
      for (const o of spell.get(`${r.type}|${l}|${nameKey(r.forms[l], l)}`) ?? []) if (o.id !== self && o.en !== nameKey(r.forms.en, "en")) r.reviewReasons.push(`same_${l}_as:${o.id}`);
    }
  }
  for (const r of valid) {
    const self = r.externalId || `line-${r.line}`;
    const others = (groups.get(keyOf(r.type, r.forms.en)) ?? []).filter((x) => x.id !== self);
    for (const o of others) {
      r.reviewReasons.push(`duplicate_en:${o.id}`);
      for (const l of NAME_LANGS) if (o.forms[l] && cleanName(o.forms[l]) !== r.forms[l]) r.reviewReasons.push(`same_en_different_${l}:${o.id}`);
    }
  }

  const seenInFile = new Map<string, ImportRow>();
  for (const r of rows) {
    if ("error" in r) { actions.push({ kind: "error", line: r.line, reason: r.error, raw: r.raw }); continue; }
    const fileKey = r.externalId ? `id|${r.externalId}` : keyOf(r.type, r.forms.en);
    const dup = seenInFile.get(fileKey);
    if (dup) {
      if (sameForms(dup.forms, r.forms) && dup.type === r.type) {
        for (const l of NAME_LANGS) if (r.variants[l]?.length) dup.variants[l] = [...new Set([...(dup.variants[l] ?? []), ...r.variants[l]!])];
        actions.push({ kind: "unchanged", id: `file-line-${dup.line}`, row: r });
      } else {
        actions.push({ kind: "conflict", id: null, row: r, reason: `same ${r.externalId ? "component_id" : "entry"} as line ${dup.line} with different data` });
      }
      continue;
    }
    seenInFile.set(fileKey, r);

    if (r.status === "approved") {
      const clash = NAME_LANGS.find((l) => {
        const other = approvedSpelling.get(`${r.type}|${l}|${nameKey(r.forms[l], l)}`);
        return other !== undefined && other !== nameKey(r.forms.en, "en");
      });
      if (clash) { r.status = "needs_review"; r.reviewReasons.push(`same_${clash}_spelling_as_another_approved_entry`); }
    }

    const ex = r.externalId
      ? byExternal.get(r.externalId) ?? (byKey.get(keyOf(r.type, r.forms.en)) ?? []).find((e) => !e.externalId)
      : (byKey.get(keyOf(r.type, r.forms.en)) ?? []).find((e) => e.status === "approved") ?? (byKey.get(keyOf(r.type, r.forms.en)) ?? [])[0];
    if (!ex) {
      actions.push({ kind: "insert", row: r });
      if (r.status === "approved") for (const l of NAME_LANGS) approvedSpelling.set(`${r.type}|${l}|${nameKey(r.forms[l], l)}`, nameKey(r.forms.en, "en"));
      continue;
    }
    if (ex.status === "approved") {
      if (!sameForms(ex.forms, r.forms) || ex.type !== r.type) {
        actions.push({ kind: "conflict", id: ex.id, row: r, reason: "approved entry has different spellings (kept unchanged)" });
        continue;
      }
      const variants = newVariants(ex, r);
      actions.push(variants ? { kind: "add_variants", id: ex.id, row: r, variants } : { kind: "unchanged", id: ex.id, row: r });
      continue;
    }
    // an entry that is not approved yet: the file may refresh it, unless a reviewer already edited / rejected it
    // (a review decision is never undone by a re-import); then only new variants are added
    if (ex.edited || ex.status === "rejected") {
      const variants = sameForms(ex.forms, r.forms) ? newVariants(ex, r) : null;
      actions.push(variants ? { kind: "add_variants", id: ex.id, row: r, variants } : { kind: "unchanged", id: ex.id, row: r });
      continue;
    }
    const changed = !sameForms(ex.forms, r.forms) || ex.status !== r.status || ex.type !== r.type || newVariants(ex, r) !== null;
    actions.push(changed ? { kind: "update", id: ex.id, row: r } : { kind: "unchanged", id: ex.id, row: r });
  }

  const counts = { insert: 0, update: 0, add_variants: 0, unchanged: 0, conflict: 0, error: 0, rows: rows.length, approved: 0, needs_review: 0 };
  for (const a of actions) {
    counts[a.kind] += 1;
    if (a.kind === "insert" || a.kind === "update") { if (a.row.status === "approved") counts.approved++; else if (a.row.status !== "rejected") counts.needs_review++; }
  }
  return { actions, counts };
}

/** Validate a whole parsed table (header row + objects). */
export function validateTable(headers: string[], records: RawRow[], opts: { approveValid?: boolean; firstLine?: number } = {}) {
  const { map, missing, ignored } = mapHeaders(headers);
  const first = opts.firstLine ?? 2;
  if (missing.length) return { headerMap: map, missing, ignored, rows: [] as Array<ImportRow | { error: string; line: number; raw?: RawRow }> };
  const rows = records.map((raw, i) => {
    const v = validateRow(raw, map, first + i, Boolean(opts.approveValid));
    return "error" in v ? { error: v.error, line: first + i, raw } : v;
  });
  return { headerMap: map, missing, ignored, rows };
}
