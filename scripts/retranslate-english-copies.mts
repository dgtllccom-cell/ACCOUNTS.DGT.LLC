/**
 * Re-translates record_translations rows whose Urdu text is just a copy of the English text
 * (the "silent English" rows), using OUR OWN engine only (lexicon + translation memory +
 * in-house transliteration). No Google. Manual / human-corrected rows are never touched.
 *
 *   npx tsx scripts/retranslate-english-copies.mts --target=default            # dry run (counts + 20 samples)
 *   npx tsx scripts/retranslate-english-copies.mts --target=default --apply    # writes
 *   --target=prod only with the owner's explicit approval (backup first).
 */
import fs from "node:fs";
import postgres from "postgres";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";
import { TRANSLATABLE_FIELDS } from "@/lib/i18n/translatable-fields";

const apply = process.argv.includes("--apply");
const target = (process.argv.find((a) => a.startsWith("--target="))?.split("=")[1] || "default").toLowerCase();
const limit = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] || 0);

function dbUrl() {
  const env: Record<string, string> = {};
  for (const f of [".env", ".env.local"]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#") || !t.includes("=")) continue;
      const i = t.indexOf("=");
      env[t.slice(0, i)] = t.slice(i + 1).replace(/^"|"$/g, "");
    }
  }
  return target === "prod" ? (env.PROD_DATABASE_URL || process.env.PROD_DATABASE_URL || "") : (env.DATABASE_URL || process.env.DATABASE_URL || "");
}

async function main() {
  const url = dbUrl();
  if (!url) { console.error("no database URL for target"); process.exit(1); }
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 60 });
  const rows = await sql<any[]>`
    select id, record_table, record_id, field_name, original_text, original_language_code
    from public.record_translations
    where deleted_at is null and source <> 'manual' and corrected_by is null
      and urdu_text = english_text and coalesce(original_text,'') <> ''
    order by created_at
    ${limit ? sql`limit ${limit}` : sql``}`;
  console.log(`[retranslate] target=${target} apply=${apply} candidates=${rows.length}`);
  let changed = 0, stillSame = 0;
  for (const r of rows) {
    const mode = TRANSLATABLE_FIELDS[r.record_table]?.find((f) => f.field === r.field_name)?.mode ?? "translate";
    if (!apply) { if (changed < 20) console.log("  would redo:", r.record_table, r.field_name, JSON.stringify(r.original_text).slice(0, 60)); changed++; continue; }
    await saveVerifiedEnterpriseRecordTranslations({
      recordTable: r.record_table, recordId: r.record_id, originalLanguage: (r.original_language_code || "en"),
      fields: [{ fieldName: r.field_name, value: r.original_text, mode }], source: "auto",
    } as any);
    const [after] = await sql<any[]>`select urdu_text, english_text from public.record_translations where id = ${r.id}`;
    if (after && after.urdu_text !== after.english_text) changed++; else stillSame++;
  }
  console.log(`[retranslate] done. changed=${changed} stillSame=${stillSame}`);
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
