import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ErpSession } from "@/lib/auth/session";
import { supportedLanguages, type SupportedLanguage } from "@/lib/i18n/languages";
import { multilingualService } from "@/lib/services/multilingual-service";
import { buildVerifiedTranslationSet, type VerifiedTranslationMap } from "@/lib/i18n/verified-record-translations";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { lookupApprovedDictionary, isApprovedStoredTranslation, sameSavedText } from "@/lib/i18n/localize-records";
import { translateToAllLanguages } from "@/lib/i18n/machine-translation-client";

const LANG_KEYS: SupportedLanguage[] = ["en", "ur", "ar", "fa", "ps"];

const PERSO_ARABIC_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/**
 * The language a saved text is written in, read from its SCRIPT. The screen language is only the fallback for text that
 * carries no letters of its own; a Latin-script name typed while the UI is in Urdu is English text, not Urdu.
 */
export function originalLanguageFor(text: string, screenLanguage: SupportedLanguage): SupportedLanguage {
  if (PERSO_ARABIC_RE.test(text)) return screenLanguage === "en" ? "ur" : screenLanguage;
  if (/[A-Za-z]/.test(text)) return "en";
  return screenLanguage;
}

/**
 * Owner rule: an AUTOMATIC save never overwrites an approved variant of the SAME saved text. upsert_record_translation is an
 * ON CONFLICT DO UPDATE, so before this guard every save of an account / customer / ledger (even one that did not change the
 * name) replaced the person's approved translations with machine output and cleared their approval. A changed spelling still
 * gets its new rendering: the old approved row described the old text. Fails closed when the existing row cannot be read.
 */
async function hasApprovedRowForSameText(args: UpsertRecordTranslationArgs, db?: EnterpriseDbClient): Promise<boolean> {
  try {
    const viaPg = await withReadPg(async (sql) => {
      const rows = await sql`
        select source::text as source, translation_status, translated_by_engine, corrected_by, original_text
        from record_translations
        where record_table = ${args.recordTable} and record_id = ${args.recordId}::uuid
          and field_name = ${args.fieldName} and deleted_at is null
        limit 1`;
      return { row: (rows[0] as any) ?? null };
    });
    let existing: any = viaPg ? viaPg.row : null;
    if (!viaPg) {
      const client = (db ?? adminDb()) as any;
      const res = await client
        .from("record_translations")
        .select("source, translation_status, translated_by_engine, corrected_by, original_text")
        .eq("record_table", args.recordTable)
        .eq("record_id", args.recordId)
        .eq("field_name", args.fieldName)
        .is("deleted_at", null)
        .maybeSingle();
      existing = res?.data ?? null;
    }
    if (!existing) return false;
    return isApprovedStoredTranslation({
      source: existing.source,
      translation_status: existing.translation_status,
      translated_by_engine: existing.translated_by_engine,
      corrected_by: existing.corrected_by
    }) && sameSavedText(existing.original_text, args.originalText);
  } catch (err) {
    console.error("Translation overwrite guard could not read the stored row; skipping the automatic write:", err);
    return true;
  }
}

/** Route a record_translations table to the closest ERP glossary domain (for the Local Translator). */
type TrDomain = "accounting" | "shipping" | "clearing" | "banking" | "tax" | "hr" | "crm" | "purchase" | "sales" | "inventory" | "general";
function domainForTable(table: string): TrDomain {
  const t = (table || "").toLowerCase();
  if (/roznamcha|ledger|journal|account|expense|bill|settlement|voucher/.test(t)) return "accounting";
  if (/bank/.test(t)) return "banking";
  if (/tax|vat|fbr|zakat/.test(t)) return "tax";
  if (/clearing|customs|agent_custom|transit/.test(t)) return "clearing";
  if (/shipping|shipment|loading|receiving|vessel|container|port/.test(t)) return "shipping";
  if (/employee|payroll|hr_|attendance|leave|salary|department|designation/.test(t)) return "hr";
  if (/inquir|lead|crm|customer|company|contact/.test(t)) return "crm";
  if (/purchase|supplier|vendor/.test(t)) return "purchase";
  if (/sales|customer_order|quotation|invoice/.test(t)) return "sales";
  if (/warehouse|goods|product|stock|inventory|brand|categor|unit/.test(t)) return "inventory";
  return "general";
}

export type UpsertRecordTranslationArgs = {
  recordTable: string;
  recordId: string;
  fieldName: string;
  originalText: string;
  originalLanguageCode: string;
  english: string | null;
  urdu: string | null;
  arabic: string | null;
  persian: string | null;
  pashto: string | null;
  languageTexts: Record<string, string | null | undefined>;
  source: string;
  status: string;
  engine: string;
  actorId: string | null;
};

/**
 * Single write path for record_translations. Prefers a DIRECT-Postgres call to
 * upsert_record_translation() (DATABASE_URL) — the same connection the read resolver uses —
 * so five-language saving works wherever the app can reach the DB, without depending on a
 * privileged Supabase service-role key. Falls back to the Supabase admin RPC when
 * DATABASE_URL is not configured. record_translations is a VIEW (INSTEAD OF triggers), so a
 * plain upsert/ON CONFLICT is impossible — the RPC is the only correct writer either way.
 */
export async function upsertRecordTranslationRpc(
  args: UpsertRecordTranslationArgs,
  db?: EnterpriseDbClient
): Promise<void> {
  // an automatic save keeps an approved variant of the same saved text (see hasApprovedRowForSameText)
  if (args.source === "auto" && (await hasApprovedRowForSameText(args, db))) return;
  const actorId = args.actorId && /^[0-9a-f-]{36}$/i.test(args.actorId) ? args.actorId : null;
  // Direct-Postgres first — do NOT construct the Supabase admin client unless we actually
  // fall through to it (createSupabaseAdminClient throws when only a publishable key exists,
  // which would otherwise defeat the direct-pg path entirely).
  // Single autocommit statement (no transaction), so it is safe on the process-lifetime pool:
  // a record save upserts one row per translatable field, and a fresh TLS connect per field
  // (~3 s each against the remote pooler) made a customer-order save take ~50 s.
  const runUpsert = async (sql: Parameters<Parameters<typeof withLocalPg>[0]>[0]) => {
    await sql`select public.upsert_record_translation(
      ${args.recordTable}, ${args.recordId}::uuid, ${args.fieldName}, ${args.originalText}, ${args.originalLanguageCode},
      ${args.english}, ${args.urdu}, ${args.arabic}, ${args.persian}, ${args.pashto}, ${sql.json(args.languageTexts as any)},
      ${args.source}, ${args.status}, ${args.engine}, ${actorId}::uuid)`;
    return true;
  };
  const viaPg = (await withReadPg(runUpsert)) ?? (await withLocalPg(runUpsert));
  if (viaPg) return;

  const client = db ?? adminDb();
  const { error } = await client.rpc("upsert_record_translation", {
    p_record_table: args.recordTable,
    p_record_id: args.recordId,
    p_field_name: args.fieldName,
    p_original_text: args.originalText,
    p_original_language_code: args.originalLanguageCode,
    p_english: args.english,
    p_urdu: args.urdu,
    p_arabic: args.arabic,
    p_persian: args.persian,
    p_pashto: args.pashto,
    p_language_texts: args.languageTexts,
    p_source: args.source,
    p_translation_status: args.status,
    p_translated_by_engine: args.engine,
    p_actor_id: actorId
  });
  if (error) throw new Error(error.message);
}

type TranslationMap = Record<SupportedLanguage, string>;

type DbError = { message: string } | null;
type SelectSingleBuilder = {
  single(): Promise<{ data: unknown; error: DbError }>;
};
type SelectBuilder = SelectSingleBuilder & {
  maybeSingle(): Promise<{ data: unknown; error: DbError }>;
};
type TableBuilder = {
  upsert(payload: Record<string, unknown>, options?: Record<string, unknown>): { select(columns?: string): SelectSingleBuilder };
  insert(payload: Record<string, unknown>): { select(columns?: string): SelectSingleBuilder };
  select(columns?: string): SelectBuilder;
};
type EnterpriseDbClient = {
  from(table: string): TableBuilder;
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: DbError }>;
};

export type EnterpriseTranslationField = {
  fieldName: string;
  value: string | null | undefined;
  /** From the field registry (lib/i18n/translatable-fields.ts). Defaults to "translate". */
  mode?: "translate" | "transliterate";
};

export type EnterpriseTranslationSaveInput = {
  recordTable: string;
  recordId: string;
  originalLanguage: SupportedLanguage;
  fields: EnterpriseTranslationField[];
  actorId?: string | null;
  source?: "auto" | "manual" | "imported";
};

export type VerifiedEnterpriseTranslationField = EnterpriseTranslationField & {
  translations?: VerifiedTranslationMap;
};

export type EnterpriseEventInput = {
  eventType: string;
  severity?: "info" | "warning" | "error" | "security";
  sourceModule?: string | null;
  entityTable?: string | null;
  entityId?: string | null;
  message: string;
  messageLanguage?: SupportedLanguage;
  payload?: Record<string, unknown>;
  notifyEmail?: boolean;
  notifyMobile?: boolean;
};

function adminDb(): EnterpriseDbClient {
  return createSupabaseAdminClient() as unknown as EnterpriseDbClient;
}

function isSupportedLanguage(value: string | null | undefined): value is SupportedLanguage {
  return supportedLanguages.some((language) => language.code === value);
}

export function normalizeLanguage(value: string | null | undefined, fallback: SupportedLanguage = "en"): SupportedLanguage {
  return isSupportedLanguage(value) ? value : fallback;
}

export function createFiveLanguageText(originalText: string, originalLanguage: SupportedLanguage): TranslationMap {
  const shell = multilingualService.createAutomaticTranslationShell(originalText, originalLanguage);
  return {
    en: shell.en || originalText,
    ur: shell.ur || originalText,
    ar: shell.ar || originalText,
    fa: shell.fa || originalText,
    ps: shell.ps || originalText
  };
}

export function resolveLanguageText(translations: Partial<TranslationMap> | null | undefined, language: SupportedLanguage, fallback = "") {
  return translations?.[language] || translations?.en || fallback;
}

function columnPayload(translations: TranslationMap, source?: string) {
  const isFallback =
    source !== "manual" &&
    translations.en === translations.ur &&
    translations.en === translations.ar &&
    translations.en === translations.fa &&
    translations.en === translations.ps;

  return {
    english_text: translations.en,
    urdu_text: translations.ur,
    arabic_text: translations.ar,
    persian_text: translations.fa,
    pashto_text: translations.ps,
    language_texts: translations,
    translation_status: isFallback ? "pending" : "complete",
    translated_by_engine: isFallback ? "fallback_source" : "local_dictionary",
    translated_at: new Date().toISOString()
  };
}

export async function saveEnterpriseRecordTranslations(
  input: EnterpriseTranslationSaveInput,
  db?: EnterpriseDbClient
) {
  const saved: unknown[] = [];
  const activeFields = input.fields.filter((field) => typeof field.value === "string" && field.value.trim().length > 0);

  for (const field of activeFields) {
    const originalText = String(field.value).trim();
    const { autoTranslateText } = await import("./auto-translation-service");
    const originalLanguage = originalLanguageFor(originalText, input.originalLanguage);
    const translations = await autoTranslateText(originalText, originalLanguage, field.mode ?? "translate");
    // Upsert via the dedicated RPC. Direct supabase-js .upsert({ onConflict }) cannot be
    // used here because the unique index on record_translations is PARTIAL
    // (WHERE deleted_at IS NULL); PostgREST omits the predicate and Postgres raises 42P10.
    // upsert_record_translation() runs the correct ON CONFLICT (...) WHERE deleted_at IS NULL.
    const columns = columnPayload(translations, input.source);
    // Shared write path: direct-Postgres first (DATABASE_URL), Supabase admin RPC fallback.
    await upsertRecordTranslationRpc({
      recordTable: input.recordTable,
      recordId: input.recordId,
      fieldName: field.fieldName,
      originalText,
      originalLanguageCode: originalLanguage,
      english: translations.en ?? originalText,
      urdu: translations.ur ?? originalText,
      arabic: translations.ar ?? originalText,
      persian: translations.fa ?? originalText,
      pashto: translations.ps ?? originalText,
      languageTexts: columns.language_texts,
      source: input.source ?? "auto",
      // only a person's entry is "complete"; an automatic rendering (dictionary substitution / transliteration) is search material that
      // still needs a human check, so no screen may show it as the person's name (see lib/i18n/customer-name.ts)
      // (owner rule, issue #36: account / ledger names too — an automatic rendering is never stamped "verified"; the approved English
      //  name comes from a person through Translation Management → Review queue)
      status: input.source === "manual" ? "complete" : "needs_review",
      engine: input.source === "manual" ? "manual" : "auto_unverified",
      actorId: input.source === "manual" ? input.actorId ?? null : null
    }, db);
    saved.push({ recordId: input.recordId, fieldName: field.fieldName });
  }

  return saved;
}

export async function saveVerifiedEnterpriseRecordTranslations(
  input: Omit<EnterpriseTranslationSaveInput, "fields"> & { fields: VerifiedEnterpriseTranslationField[] },
  db?: EnterpriseDbClient
) {
  const results: Array<{ fieldName: string; status: "complete" | "pending" | "needs_review"; missingLanguages: SupportedLanguage[]; translations: VerifiedTranslationMap }> = [];
  for (const field of input.fields.filter((item) => typeof item.value === "string" && item.value.trim())) {
    const originalText = String(field.value).trim();
    const originalLanguage = originalLanguageFor(originalText, input.originalLanguage);
    if ((input.source ?? "auto") === "auto" && input.recordTable === "goods" && field.fieldName === "goods_name") {
      const translations: VerifiedTranslationMap = { [originalLanguage]: originalText };
      if (originalLanguage === "en") {
        for (const lng of LANG_KEYS) {
          if (lng === "en") continue;
          const term = await lookupApprovedDictionary("goods", originalText, lng, { reviewedGoodsOnly: true });
          if (term) { translations[lng] = term; continue; }
          try {
            const { translateErp } = await import("@/lib/i18n/erp-translator");
            const r = await translateErp(originalText, "en", { targetLang: lng, allowExternal: false, allowAI: false, learn: true, domain: "inventory" });
            translations[lng] = (await finishInTargetScript(r.engine === "identity" ? originalText : r.text, "en", lng)).trim() || originalText;
          } catch { translations[lng] = (await finishInTargetScript(originalText, "en", lng)).trim() || originalText; }
        }
      }
      const missingLanguages = LANG_KEYS.filter((lng) => !translations[lng]);
      const status = missingLanguages.length ? "needs_review" : "complete";
      await upsertRecordTranslationRpc({
        recordTable: "goods", recordId: input.recordId, fieldName: "goods_name",
        originalText, originalLanguageCode: originalLanguage,
        english: translations.en ?? null, urdu: translations.ur ?? null, arabic: translations.ar ?? null,
        persian: translations.fa ?? null, pashto: translations.ps ?? null,
        languageTexts: translations, source: "auto", status, engine: "local_dictionary", actorId: null,
      }, db);
      results.push({ fieldName: field.fieldName, status, missingLanguages, translations });
      continue;
    }
    const { autoTranslate5Languages } = await import("@/lib/i18n/multilingual-translator");

    const verified = await buildVerifiedTranslationSet({
      value: originalText,
      originalLanguage,
      mode: field.mode,
      supplied: field.translations
    });

    // Backfill missing languages from the central approved system_dictionary — a curated,
    // human-approved source, so this still counts as verified (not a guess).
    for (const lng of LANG_KEYS) {
      if (verified.translations[lng]?.trim()) continue;
      const dictVal = await lookupApprovedDictionary(input.recordTable, originalText, lng);
      if (dictVal) verified.translations[lng] = dictVal;
    }

    // ── PRIMARY machine tier: OUR OWN Local Translator + central 5-language ERP
    //    business dictionary + AI tier (lib/i18n/erp-translator.ts). Pipeline:
    //      approved translation memory  →  curated ERP glossary (whole phrase)
    //      →  contextual glossary phrase substitution  →  AI translator (only if
    //      AI_TRANSLATE_PROVIDER + key configured; never overrides approved/glossary)
    //      →  local phrase engine.
    //    Every clean rendering it produces is written back to erp_translation_memory
    //    so the term is served consistently everywhere from then on.
    //    NEVER Google / browser MT (allowExternal:false). Only for mode "translate"
    //    (free text — narration/remarks/description/notes); proper nouns keep the
    //    no-guess transliteration policy.
    let usedLocalTranslator = false;
    let usedAiTranslator = false;
    if (field.mode === "translate") {
      const stillMissing = LANG_KEYS.some((lng) => !verified.translations[lng]?.trim());
      if (stillMissing) {
        try {
          const { translateErp } = await import("@/lib/i18n/erp-translator");
          const domain = domainForTable(input.recordTable);
          for (const lng of LANG_KEYS) {
            if (verified.translations[lng]?.trim()) continue;
            const r = await translateErp(originalText, originalLanguage, {
              targetLang: lng,
              allowExternal: false,
              allowAI: true, // AI tier is self-gated on AI_TRANSLATE_PROVIDER + key
              learn: true,
              domain,
            });
            // accept only a genuine translation. For non-English targets, reject any
            // leftover Latin (untranslated English); English target is allowed Latin.
            const leftoverEnglish = lng !== "en" && /\p{Lu}?[a-z]{2,}/u.test(r.text);
            const clean = r.engine !== "identity" && !leftoverEnglish;
            if (clean && r.text.trim()) {
              verified.translations[lng] = r.text.trim();
              if (r.engine === "ai") usedAiTranslator = true;
              else usedLocalTranslator = true;
            }
          }
        } catch {
          /* engine unavailable — the crude fallback below still runs */
        }
      }
    }

    // Optional external MT tier — DISABLED by default. The ERP does not depend on
    // Google / browser translation; this only runs if an operator explicitly opts
    // in with ERP_ALLOW_EXTERNAL_MT=1 AND a provider key is configured.
    let usedMachineTranslation = false;
    if (field.mode === "translate" && process.env.ERP_ALLOW_EXTERNAL_MT === "1") {
      const stillMissing = LANG_KEYS.some((lng) => !verified.translations[lng]?.trim());
      if (stillMissing) {
        const mtResults = await translateToAllLanguages(originalText, originalLanguage);
        for (const lng of LANG_KEYS) {
          if (verified.translations[lng]?.trim()) continue;
          if (mtResults[lng]) {
            verified.translations[lng] = mtResults[lng]!;
            usedMachineTranslation = true;
          }
        }
      }
    }

    // Last resort: autoTranslate5Languages is an UNVERIFIED word-substitution guess (no
    // dictionary hit, no MT result, no human input), so any field that still needed it after
    // MT gets flagged needs_review rather than silently marked complete.
    // Guard against MIXED-SCRIPT output (half Urdu / half English) — the owner's
    // explicit "no mixed data" rule: if the guess for a non-English language still
    // contains Latin words, keep the ORIGINAL text verbatim instead (clean and
    // honest) and flag needs_review for a human/glossary pass.
    let usedUnverifiedFallback = false;
    const auto5 = autoTranslate5Languages(originalText, originalLanguage);
    const personEntry = verified.engine === "manual";
    for (const lng of LANG_KEYS) {
      if (!verified.translations[lng]?.trim()) {
        // a person's entry is "complete" for the languages the person typed — the others keep the saved text, never a machine guess
        // (the row is read as authorized, so a guess in it would be shown as an approved name)
        if (personEntry) { verified.translations[lng] = originalText; continue; }
        const guess = auto5[lng]?.trim();
        const mixed = lng !== "en" && !!guess && /\p{Lu}?[a-z]{2,}/u.test(guess);
        // OWN transliteration (no Google): a name / unknown word is written in the target
        // script instead of being copied as English. Flagged needs_review for a human pass.
        const own = lng === "en" ? "" : (await finishInTargetScript(guess || originalText, originalLanguage, lng)).trim();
        verified.translations[lng] = guess && !mixed ? guess : own || originalText;
        usedUnverifiedFallback = true;
      }
    }

    const isManual = verified.engine === "manual";
    const writeStatus = isManual ? "complete" : usedUnverifiedFallback ? "needs_review" : "complete";
    const writeEngine = isManual
      ? "manual"
      : usedUnverifiedFallback
        ? "auto_unverified"
        : usedMachineTranslation
          ? "machine_translation"
          : usedAiTranslator
            ? "ai_translator"
            : usedLocalTranslator
              ? "local_translator"
              : "local_dictionary";

    await upsertRecordTranslationRpc({
      recordTable: input.recordTable,
      recordId: input.recordId,
      fieldName: field.fieldName,
      originalText,
      originalLanguageCode: originalLanguage,
      english: verified.translations.en ?? null,
      urdu: verified.translations.ur ?? null,
      arabic: verified.translations.ar ?? null,
      persian: verified.translations.fa ?? null,
      pashto: verified.translations.ps ?? null,
      languageTexts: verified.translations,
      source: isManual ? "manual" : input.source ?? "auto",
      status: writeStatus,
      engine: writeEngine,
      actorId: isManual ? input.actorId ?? null : null
    }, db);
    results.push({ fieldName: field.fieldName, status: writeStatus, missingLanguages: [], translations: verified.translations });
  }
  return results;
}

export async function resolveEnterpriseRecordText(input: {
  recordTable: string;
  recordId: string;
  fieldName: string;
  language: SupportedLanguage;
}) {
  const db = adminDb();
  const { data, error } = await db.rpc("resolve_record_translation_v2", {
    p_record_table: input.recordTable,
    p_record_id: input.recordId,
    p_field_name: input.fieldName,
    p_language_code: input.language
  });
  if (error) throw new Error(error.message);
  return typeof data === "string" ? data : null;
}

export function languageForSession(session: Pick<ErpSession, "isSuperAdmin" | "preferredLanguage"> | null, requested?: string | null) {
  if (session?.isSuperAdmin) return "ur" as SupportedLanguage;
  return normalizeLanguage(requested, session?.preferredLanguage ?? "en");
}

export async function recordEnterpriseMultilingualEvent(
  session: ErpSession | null,
  input: EnterpriseEventInput,
  request?: NextRequest
) {
  const db = adminDb();
  const messageLanguage = normalizeLanguage(input.messageLanguage, session?.preferredLanguage ?? "en");
  const { autoTranslateText } = await import("./auto-translation-service");
  const translations = await autoTranslateText(input.message, messageLanguage);
  const primaryAssignment = session?.assignments?.[0] ?? null;
  const requestMeta = request
    ? {
        ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null,
        userAgent: request.headers.get("user-agent")
      }
    : {};

  const { data, error } = await db
    .from("erp_multilingual_events")
    .insert({
      event_type: input.eventType,
      severity: input.severity ?? "info",
      source_module: input.sourceModule ?? null,
      entity_table: input.entityTable ?? null,
      entity_id: input.entityId ?? null,
      actor_id: session?.userId ?? null,
      country_id: primaryAssignment?.countryId ?? session?.countryIds?.[0] ?? null,
      country_branch_id: primaryAssignment?.countryBranchId ?? session?.countryBranchIds?.[0] ?? null,
      city_branch_id: primaryAssignment?.cityBranchId ?? session?.cityBranchIds?.[0] ?? null,
      message_original: input.message,
      message_language_code: messageLanguage,
      message_urdu: translations.ur,
      message_translations: translations,
      payload: {
        ...(input.payload ?? {}),
        ...requestMeta
      },
      notify_super_admin: true,
      notify_local_admin: true,
      notify_email: input.notifyEmail ?? false,
      notify_mobile: input.notifyMobile ?? false
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}



/** Convert any leftover Latin words in `text` into the target script with the in-house
 *  transliteration engine, so non-English columns never hold English copies. */
async function finishInTargetScript(text: string, sourceLang: SupportedLanguage, lng: SupportedLanguage): Promise<string> {
  if (sourceLang !== "en" || lng === "en") return text;
  const { transliterateProperNoun } = await import("@/lib/i18n/transliteration");
  return text.replace(/[A-Za-z][A-Za-z'’.\-]*/g, (w) => {
    try { return transliterateProperNoun(w, lng) || w; } catch { return w; }
  });
}
