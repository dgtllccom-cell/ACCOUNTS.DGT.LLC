/**
 * Central Master Name Dictionary — the ONE shared server service (owner spec 29 Dec 2026).
 *
 * Every module (Person Master: customers / suppliers / brokers / employees; companies; accounts; bookings, payments,
 * shipping and reports through the stored record names) uses this service — there is no per-module name dictionary.
 *
 *  - name_dictionary_components : the dictionary (migration 20261308)
 *  - record_translations        : the five stored names of each record (existing central store, read by every report
 *                                 and picker through lib/i18n/customer-name.ts / lib/i18n/localize-records.ts)
 *
 * Safety: approved dictionary entries and approved record names are never overwritten automatically; unknown names
 * are proposed as needs_review only; nothing here creates customers / accounts / transactions.
 */

import { getSharedPg, withLocalPg } from "@/lib/db/local-postgres";
import { upsertRecordTranslationRpc } from "@/lib/services/enterprise-multilingual-service";
import { isApprovedStoredTranslation, sameSavedText } from "@/lib/i18n/localize-records";
import {
  NameDictionaryIndex, lookupName, type Candidate, type ComponentStatus, type ComponentType, type LookupResult, type NameComponent
} from "@/lib/name-dictionary/engine";
import { NAME_LANGS, cleanName, detectNameLang, nameKey, scriptMatches, type NameForms, type NameLang, type PartialNameForms } from "@/lib/name-dictionary/normalize";
import { applyImport, audit, keysFor, uuidOrNull, type ImportReport, type ImportRunInput } from "@/lib/name-dictionary/apply-import";

type Sql = NonNullable<ReturnType<typeof getSharedPg>>;

const CACHE_MS = 60_000;
let cache: { at: number; index: NameDictionaryIndex; components: NameComponent[] } | null = null;

export function invalidateNameDictionaryCache() {
  cache = null;
}

function db(): Sql {
  const sql = getSharedPg();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  return sql;
}

type Row = {
  id: string; component_type: ComponentType; status: ComponentStatus;
  en: string; ur: string | null; fa: string | null; ar: string | null; ps: string | null;
  variants: Partial<Record<NameLang, string[]>> | null;
};

function toComponent(r: Row): NameComponent {
  return {
    id: r.id, type: r.component_type, status: r.status,
    forms: { en: r.en ?? "", ur: r.ur ?? "", fa: r.fa ?? "", ar: r.ar ?? "", ps: r.ps ?? "" },
    variants: r.variants ?? {}
  };
}

export async function loadNameDictionary(force = false): Promise<{ index: NameDictionaryIndex; components: NameComponent[] }> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache;
  const rows = (await db()`
    select id::text as id, component_type, status, en, ur, fa, ar, ps, variants
    from public.name_dictionary_components where status <> 'rejected'`) as unknown as Row[];
  const components = rows.map(toComponent);
  cache = { at: Date.now(), index: new NameDictionaryIndex(components), components };
  return cache;
}

export async function lookupNameInDictionary(text: string, lang?: NameLang | null, screenLang?: string | null): Promise<LookupResult & { suggestions: Candidate[] }> {
  const { index } = await loadNameDictionary();
  const result = lookupName(index, text, lang ?? null, screenLang);
  // prefix suggestions for the last word typed (dropdown), only while nothing matched exactly
  const lastToken = cleanName(text).split(" ").pop() ?? "";
  const suggestions = result.status === "exact" || !lastToken ? [] : index.suggest(lastToken, result.lang, 8);
  return { ...result, suggestions };
}

// ── propose / approve / reject / edit ───────────────────────────────────────────────────────────────────────────────
export type ProposeInput = { type: ComponentType; forms: PartialNameForms & { en: string }; variants?: Partial<Record<NameLang, string[]>>; source?: string; sourceRef?: string | null; notes?: string | null; actorId?: string | null };

/** Add a name as needs_review (never approved). Nothing is added when any entry already has this English spelling
 *  (any type): a known name is never duplicated by a proposal. */
export async function proposeNameComponent(input: ProposeInput): Promise<{ id: string | null; created: boolean }> {
  const forms: PartialNameForms = {};
  for (const l of NAME_LANGS) forms[l] = cleanName(input.forms[l]) || undefined;
  if (!forms.en) throw new Error("English spelling is required");
  const variants = input.variants ?? {};
  const keys = keysFor(forms, variants);
  if (!keys.key_en) throw new Error("English spelling has no letters");
  const sql = db();
  const rows = await sql`
    insert into public.name_dictionary_components
      (component_type, en, ur, fa, ar, ps, key_en, key_ur, key_fa, key_ar, key_ps, variants, variant_keys, status, review_reasons, source, source_ref, notes, created_by)
    select ${input.type}, ${forms.en}, ${forms.ur ?? null}, ${forms.fa ?? null}, ${forms.ar ?? null}, ${forms.ps ?? null},
      ${keys.key_en}, ${keys.key_ur}, ${keys.key_fa}, ${keys.key_ar}, ${keys.key_ps}, ${sql.json(variants as any)}, ${keys.variant_keys},
      'needs_review', ${["proposed"]}, ${input.source ?? "manual"}, ${input.sourceRef ?? null}, ${input.notes ?? null}, ${uuidOrNull(input.actorId)}::uuid
    where not exists (select 1 from public.name_dictionary_components where key_en = ${keys.key_en} or ${`en|${keys.key_en}`} = any(variant_keys))
    returning id::text as id`;
  const id = (rows[0] as any)?.id ?? null;
  if (id) { await audit(sql, id, "propose", null, { type: input.type, forms, source: input.source }, input.actorId ?? null); invalidateNameDictionaryCache(); }
  return { id, created: Boolean(id) };
}

export class NameDictionaryError extends Error {
  constructor(message: string, readonly code: string, readonly status = 400) { super(message); }
}

async function loadRow(sql: Sql, id: string): Promise<Row> {
  const rows = (await sql`select id::text as id, component_type, status, en, ur, fa, ar, ps, variants from public.name_dictionary_components where id = ${id}::uuid`) as unknown as Row[];
  if (!rows[0]) throw new NameDictionaryError("Entry not found", "NOT_FOUND", 404);
  return rows[0];
}

function checkedForms(base: NameForms, corrected?: PartialNameForms, requireAll = true): NameForms {
  const forms = { ...base };
  for (const l of NAME_LANGS) if (corrected?.[l] !== undefined) forms[l] = cleanName(corrected[l]);
  for (const l of NAME_LANGS) {
    if (!forms[l]) { if (requireAll || l === "en") throw new NameDictionaryError(`Missing ${l.toUpperCase()} spelling`, "INCOMPLETE"); continue; }
    if (!scriptMatches(forms[l], l)) throw new NameDictionaryError(`${l.toUpperCase()} spelling is in the wrong script`, "WRONG_SCRIPT");
  }
  return forms;
}

/** Save corrected spellings of an entry that is not approved yet (review edit; a re-import never undoes it). */
export async function updateNameComponent(id: string, actorId: string, corrected: PartialNameForms): Promise<void> {
  const sql = db();
  const row = await loadRow(sql, id);
  if (row.status === "approved") throw new NameDictionaryError("An approved entry is corrected only through approval", "APPROVED_LOCKED", 409);
  const before = toComponent(row);
  const forms = checkedForms(before.forms, corrected, false);
  const keys = keysFor(forms, before.variants ?? {});
  await sql`update public.name_dictionary_components set
      en = ${forms.en}, ur = ${forms.ur || null}, fa = ${forms.fa || null}, ar = ${forms.ar || null}, ps = ${forms.ps || null},
      key_en = ${keys.key_en}, key_ur = ${keys.key_ur}, key_fa = ${keys.key_fa}, key_ar = ${keys.key_ar}, key_ps = ${keys.key_ps},
      edited_by = ${uuidOrNull(actorId)}::uuid, edited_at = now(), updated_at = now()
    where id = ${id}::uuid`;
  await audit(sql, id, "edit", before, { ...before, forms }, actorId);
  invalidateNameDictionaryCache();
}

/** Approve an entry (optionally with corrected spellings). All five languages, correct scripts, no clash with another
 *  approved entry of the same type (same English, or same spelling in any language). */
export async function approveNameComponent(id: string, actorId: string, corrected?: PartialNameForms): Promise<void> {
  const sql = db();
  const row = await loadRow(sql, id);
  const before = toComponent(row);
  const forms = checkedForms(before.forms, corrected, true);
  const keys = keysFor(forms, before.variants ?? {});
  try {
    await sql`update public.name_dictionary_components set
        en = ${forms.en}, ur = ${forms.ur}, fa = ${forms.fa}, ar = ${forms.ar}, ps = ${forms.ps},
        key_en = ${keys.key_en}, key_ur = ${keys.key_ur}, key_fa = ${keys.key_fa}, key_ar = ${keys.key_ar}, key_ps = ${keys.key_ps},
        status = 'approved', approved_by = ${uuidOrNull(actorId)}::uuid, approved_at = now(), updated_at = now(),
        edited_by = case when ${Boolean(corrected)} then ${uuidOrNull(actorId)}::uuid else edited_by end,
        edited_at = case when ${Boolean(corrected)} then now() else edited_at end
      where id = ${id}::uuid`;
  } catch (e: any) {
    if (e?.code === "23505") throw new NameDictionaryError("The same spelling is already approved for another name of this type", "DUPLICATE_SPELLING", 409);
    throw e;
  }
  await audit(sql, id, "approve", before, { ...before, forms, status: "approved" }, actorId);
  invalidateNameDictionaryCache();
}

export async function rejectNameComponent(id: string, actorId: string, reason?: string | null): Promise<void> {
  const sql = db();
  const rows = await sql`update public.name_dictionary_components set status = 'rejected', updated_at = now(),
      review_reasons = array_append(review_reasons, ${reason || "rejected"})
    where id = ${id}::uuid and status <> 'approved' returning id`;
  if (!rows.length) throw new NameDictionaryError("Only an entry that is not approved can be rejected", "NOT_REJECTABLE", 409);
  await audit(sql, id, "reject", null, { reason }, actorId);
  invalidateNameDictionaryCache();
}

/** Bulk approve / reject. Owner-confirmation entries are never bulk-approved (each needs its own decision). */
export async function bulkNameComponents(ids: string[], action: "approve" | "reject", actorId: string) {
  const out = { done: 0, skipped: 0, failed: [] as Array<{ id: string; code: string }> };
  const sql = db();
  const statuses = new Map(((await sql`select id::text as id, status from public.name_dictionary_components where id = any(${ids}::uuid[])`) as any[]).map((r) => [r.id, r.status as string]));
  for (const id of ids) {
    const st = statuses.get(id);
    if (!st || st === "approved" || (action === "approve" && st === "owner_confirmation") || (action === "reject" && st === "rejected")) { out.skipped++; continue; }
    try {
      if (action === "approve") await approveNameComponent(id, actorId);
      else await rejectNameComponent(id, actorId, "bulk_reject");
      out.done++;
    } catch (e) {
      out.failed.push({ id, code: e instanceof NameDictionaryError ? e.code : "ERROR" });
    }
  }
  return out;
}

export async function listNameComponents(opts: { status?: string | null; type?: string | null; group?: string | null; issues?: boolean; q?: string | null; limit?: number; offset?: number }) {
  const sql = db();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const q = cleanName(opts.q);
  const like = q ? `%${q}%` : null;
  const rows = await sql`
    select id::text as id, external_id, name_group, component_type, status, en, ur, fa, ar, ps, variants, review_reasons, source_type,
      approved_at, edited_at, updated_at, count(*) over() as total
    from public.name_dictionary_components
    where (${opts.status ?? null}::text is null or status = ${opts.status ?? null})
      and (${opts.type ?? null}::text is null or component_type = ${opts.type ?? null})
      and (${opts.group ?? null}::text is null or name_group = ${opts.group ?? null})
      and (${opts.issues ? true : null}::boolean is null or exists (select 1 from unnest(review_reasons) r where r <> 'proposed'))
      and (${like}::text is null or en ilike ${like} or ur like ${like} or fa like ${like} or ar like ${like} or ps like ${like} or external_id ilike ${like})
    order by (status = 'owner_confirmation') desc, (status = 'needs_review') desc, en, external_id
    limit ${limit} offset ${offset}`;
  const stats = await sql`select status, count(*)::int as n from public.name_dictionary_components group by status`;
  const groups = await sql`select name_group, count(*)::int as n from public.name_dictionary_components where name_group is not null group by name_group order by name_group`;
  return {
    items: (rows as any[]).map(({ total: _t, ...r }) => r),
    total: Number((rows[0] as any)?.total ?? 0),
    stats: Object.fromEntries((stats as any[]).map((s) => [s.status, s.n])),
    groups: (groups as any[]).map((g) => ({ name: g.name_group as string, count: g.n as number }))
  };
}

// ── import (logic in lib/name-dictionary/apply-import.ts, shared with the CLI script) ───────────────────────────────
export type { ImportRunInput, ImportReport } from "@/lib/name-dictionary/apply-import";

/** Validate + plan (+ apply when commit). Idempotent: re-running the same file inserts/updates nothing. */
export async function importNameDictionary(input: ImportRunInput): Promise<ImportReport> {
  const report = await applyImport(db(), input);
  if (input.commit) invalidateNameDictionaryCache();
  return report;
}

// ── record names (the five names of one person / party / account) ───────────────────────────────────────────────────
/** Record fields whose five-language names may be saved through the dictionary (person / party / account names). */
export const NAME_RECORD_FIELDS: Record<string, ReadonlySet<string>> = {
  customers: new Set(["customer_name", "first_name", "last_name", "father_name", "company_name", "contact_person"]),
  employees: new Set(["full_name", "first_name", "last_name", "father_name", "name"]),
  companies: new Set(["name", "legal_name", "owner_name"]),
  enterprise_accounts: new Set(["name", "account_name"]),
  accounts: new Set(["name", "account_name"]),
  ledgers: new Set(["name"])
};

export type RecordNamesInput = {
  table: string; recordId: string; field: string;
  /** the saved (legal) name exactly as stored on the record */
  originalText: string;
  names: PartialNameForms;
  /** true when every value comes from approved dictionary entries or was typed / confirmed by the user */
  verified: boolean;
  /** replace an existing approved set with a different verified one (an explicit user correction) */
  confirmOverwrite?: boolean;
  actorId?: string | null;
};

export type RecordNamesResult = { saved: boolean; status: "verified" | "needs_review" | "kept_existing" | "skipped"; proposed: number };

/** Save the five names of a record into the central record_translations store. Never overwrites approved names
 *  automatically; unverified names are stored as needs_review (not displayed) and their unknown parts are proposed
 *  to the dictionary for verification. */
export async function saveRecordNames(input: RecordNamesInput): Promise<RecordNamesResult> {
  const fields = NAME_RECORD_FIELDS[input.table];
  if (!fields || !fields.has(input.field)) return { saved: false, status: "skipped", proposed: 0 };
  if (!/^[0-9a-f-]{36}$/i.test(input.recordId)) return { saved: false, status: "skipped", proposed: 0 };
  const original = cleanName(input.originalText);
  if (!original) return { saved: false, status: "skipped", proposed: 0 };
  const names: PartialNameForms = {};
  for (const l of NAME_LANGS) { const v = cleanName(input.names?.[l]); if (v && scriptMatches(v, l)) names[l] = v; }
  const complete = NAME_LANGS.every((l) => names[l]);
  const verified = input.verified && complete;

  const existing = await withLocalPg(async (sql) => (await sql`
    select source::text as source, translation_status, translated_by_engine, corrected_by, original_text,
      english_text, urdu_text, persian_text, arabic_text, pashto_text
    from record_translations where record_table = ${input.table} and record_id = ${input.recordId}::uuid
      and field_name = ${input.field} and deleted_at is null limit 1`)[0] as any);
  if (existing && isApprovedStoredTranslation(existing) && sameSavedText(existing.original_text, original)) {
    const same = names.en === existing.english_text && names.ur === existing.urdu_text && names.fa === existing.persian_text && names.ar === existing.arabic_text && names.ps === existing.pashto_text;
    if (same || !verified || !input.confirmOverwrite) return { saved: false, status: "kept_existing", proposed: 0 };
  }

  let proposed = 0;
  if (!verified) {
    // unknown parts → dictionary proposals (needs_review), so a reviewer can approve them once for everyone
    try {
      const { index } = await loadNameDictionary();
      const res = lookupName(index, original, null);
      for (const seg of res.segments) {
        if (seg.status !== "unknown" || !seg.suggestion) continue;
        const r = await proposeNameComponent({ type: "unclassified", forms: seg.suggestion, source: `entry:${input.table}`, sourceRef: input.recordId, actorId: input.actorId ?? null });
        if (r.created) proposed++;
      }
    } catch (e) {
      console.error("[name-dictionary] proposal failed", e instanceof Error ? e.message : e);
    }
  }

  await upsertRecordTranslationRpc({
    recordTable: input.table, recordId: input.recordId, fieldName: input.field,
    originalText: original, originalLanguageCode: NAME_LANGS.find((l) => names[l] === original) ?? detectNameLang(original),
    english: names.en ?? null, urdu: names.ur ?? null, arabic: names.ar ?? null, persian: names.fa ?? null, pashto: names.ps ?? null,
    languageTexts: names, source: verified ? "manual" : "auto", status: verified ? "verified" : "needs_review",
    engine: "name_dictionary", actorId: input.actorId ?? null
  });
  return { saved: true, status: verified ? "verified" : "needs_review", proposed };
}

/** Parse the optional `nameTranslations` block a form sends with its record save and store it. Never throws (a name
 *  translation problem must not fail the record save). */
export async function applyNameTranslationsFromBody(raw: unknown, target: Omit<RecordNamesInput, "names" | "verified" | "confirmOverwrite">): Promise<RecordNamesResult | null> {
  try {
    if (!raw || typeof raw !== "object") return null;
    const block = raw as { values?: PartialNameForms; verified?: unknown; confirmOverwrite?: unknown };
    if (!block.values || typeof block.values !== "object") return null;
    return await saveRecordNames({ ...target, names: block.values, verified: block.verified === true, confirmOverwrite: block.confirmOverwrite === true });
  } catch (e) {
    console.error("[name-dictionary] saving record names failed", e instanceof Error ? e.message : e);
    return null;
  }
}
