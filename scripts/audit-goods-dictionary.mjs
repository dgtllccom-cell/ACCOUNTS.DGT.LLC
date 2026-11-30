// Read-only inventory of the canonical Goods and Translation Dictionary tables.
import postgres from "postgres";

const targets = { testing: "csesvyxxjivnkkozgopt", production: "inmayhrxucimxqhgseqi" };
const target = process.argv[2];
const ref = Object.hasOwn(targets, target) ? targets[target] : null;
let db;
try { db = new URL(process.env.DATABASE_URL || ""); } catch { /* fail closed */ }
if (!ref || !db || !["postgres:", "postgresql:"].includes(db.protocol) ||
    db.pathname !== "/postgres" || db.search || db.hash ||
    !((db.hostname === `db.${ref}.supabase.co` && db.username === "postgres") ||
      (/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(db.hostname) && db.username === `postgres.${ref}`))) {
  console.error("STOP: pass testing or production with the corresponding authorized DATABASE_URL in the environment.");
  process.exit(1);
}
const sql = postgres(db.href, { max: 1, prepare: false, ssl: { rejectUnauthorized: true }, connect_timeout: 10 });

try {
  const report = await sql.begin("isolation level repeatable read read only", async (tx) => {
    await tx`set local statement_timeout = '20s'`;
    const [dictionary] = await tx`
      select count(*)::int as active_rows,
             count(*) filter (where original_language_code = 'en')::int as english_source_rows
      from public.record_translations
      where record_table = 'system_dictionary' and deleted_at is null
    `;
    const goods = await tx`
      select
        g.id, g.goods_name, g.original_language_code, g.category, g.chs_code,
        t.original_text as translation_source_text, t.translation_status, t.source::text as source,
        t.translated_by_engine, (t.corrected_by is not null) as human_corrected,
        t.english_text, t.urdu_text, t.arabic_text, t.persian_text, t.pashto_text
      from public.goods g
      left join public.record_translations t on t.record_id = g.id
        and t.record_table = 'goods' and t.field_name = 'goods_name' and t.deleted_at is null
      where g.deleted_at is null
      order by g.category, g.goods_name, g.id
    `;
    const dictionaryCandidates = await tx`
      select t.record_id, t.english_text, t.original_text, t.original_language_code, t.source::text as source,
        t.translation_status, t.translated_by_engine, (t.corrected_by is not null) as human_corrected,
        t.urdu_text, t.arabic_text, t.persian_text, t.pashto_text
      from public.record_translations t
      where t.record_table = 'system_dictionary' and t.deleted_at is null
        and exists (select 1 from public.goods g where g.deleted_at is null
          and lower(btrim(g.goods_name)) = lower(btrim(coalesce(nullif(t.english_text, ''), t.original_text))))
      order by t.english_text, t.record_id
    `;
    return { target, dictionary, goods, dictionaryCandidates };
  });
  const categories = Object.create(null);
  const nonblankRecordTranslations = { en: 0, ur: 0, ar: 0, fa: 0, ps: 0 };
  const languageColumns = { en: "english_text", ur: "urdu_text", ar: "arabic_text", fa: "persian_text", ps: "pashto_text" };
  for (const row of report.goods) {
    const category = row.category?.trim() || "(uncategorized)";
    categories[category] = (categories[category] ?? 0) + 1;
    for (const [lang, key] of Object.entries(languageColumns)) {
      if (row[key]?.trim() && (lang === "en" || row[key].trim() !== row.english_text?.trim())) nonblankRecordTranslations[lang]++;
    }
  }
  const { goods, dictionaryCandidates, ...summary } = report;
  console.log(JSON.stringify({
    ...summary, activeGoodsRows: goods.length, categories, nonblankRecordTranslations,
    exactDictionaryCandidateRows: dictionaryCandidates.length,
    ...(process.argv.includes("--include-goods-details") && { goods, dictionaryCandidates }),
  }, null, 2));
} catch {
  console.error("STOP: read-only audit failed; no counts verified.");
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 2 });
}
