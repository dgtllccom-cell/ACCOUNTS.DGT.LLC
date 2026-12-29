/**
 * Central Master Name Dictionary — apply an import plan to the database (shared by the API route and the CLI script).
 * Depends only on the pure dictionary modules and a postgres.js connection passed in by the caller.
 */
import type postgres from "postgres";
import { NAME_LANGS, nameKey, type NameLang, type PartialNameForms } from "./normalize";
import { planImport, validateTable, type ExistingComponent, type ImportPlan, type RawRow } from "./import";
import type { ComponentStatus, ComponentType } from "./engine";

type Sql = ReturnType<typeof postgres>;
type Row = {
  id: string; component_type: ComponentType; status: ComponentStatus;
  en: string; ur: string | null; fa: string | null; ar: string | null; ps: string | null;
  variants: Partial<Record<NameLang, string[]>> | null;
};

// ── keys ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function keysFor(forms: PartialNameForms, variants: Partial<Record<NameLang, string[]>>) {
  const k = (l: NameLang) => (forms[l] ? nameKey(forms[l]!, l) || null : null);
  const variantKeys = new Set<string>();
  for (const l of NAME_LANGS) for (const v of variants[l] ?? []) { const key = nameKey(v, l); if (key) variantKeys.add(`${l}|${key}`); }
  return { key_en: k("en") ?? "", key_ur: k("ur"), key_fa: k("fa"), key_ar: k("ar"), key_ps: k("ps"), variant_keys: [...variantKeys] };
}

function mergeVariants(a: Partial<Record<NameLang, string[]>>, b: Partial<Record<NameLang, string[]>>) {
  const out: Partial<Record<NameLang, string[]>> = {};
  for (const l of NAME_LANGS) {
    const list = [...(a[l] ?? []), ...(b[l] ?? [])];
    const seen = new Set<string>();
    const uniq = list.filter((v) => { const key = nameKey(v, l); if (!key || seen.has(key)) return false; seen.add(key); return true; });
    if (uniq.length) out[l] = uniq;
  }
  return out;
}

export async function audit(sql: Sql, componentId: string | null, action: string, before: unknown, after: unknown, actorId: string | null) {
  await sql`insert into public.name_dictionary_audit (component_id, action, before, after, actor_id)
    values (${componentId}::uuid, ${action}, ${before === null ? null : sql.json(before as any)}, ${after === null ? null : sql.json(after as any)}, ${uuidOrNull(actorId)}::uuid)`;
}

export const uuidOrNull = (v: string | null | undefined) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

// ── import ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ImportRunInput = {
  fileName: string; fileSha256?: string | null; headers: string[]; records: RawRow[];
  commit: boolean; approveValid?: boolean; actorId?: string | null; source?: string;
};

async function existingComponents(sql: Sql): Promise<ExistingComponent[]> {
  const rows = (await sql`select id::text as id, external_id, (edited_at is not null) as edited, component_type, status, en, ur, fa, ar, ps, variants from public.name_dictionary_components`) as unknown as Array<Row & { external_id: string | null; edited: boolean }>;
  return rows.map((r) => ({ id: r.id, externalId: r.external_id, edited: r.edited, type: r.component_type, status: r.status, forms: { en: r.en, ur: r.ur ?? "", fa: r.fa ?? "", ar: r.ar ?? "", ps: r.ps ?? "" }, variants: r.variants ?? {} }));
}

export type ImportReport = {
  fileName: string; mode: "dry_run" | "commit"; headerMap: Record<string, string>; missingColumns: string[]; ignoredColumns: string[];
  counts: ImportPlan["counts"]; applied: { inserted: number; updated: number; variantsAdded: number; failed: number };
  problems: Array<{ line: number | null; kind: string; reason: string; en?: string }>;
};

/** Same as importNameDictionary on an explicit connection (used by the CLI script, which opens its own TESTING DB connection). */
export async function applyImport(sql: Sql, input: ImportRunInput): Promise<ImportReport> {
  const table = validateTable(input.headers, input.records, { approveValid: input.approveValid });
  const report: ImportReport = {
    fileName: input.fileName, mode: input.commit ? "commit" : "dry_run", headerMap: table.headerMap,
    missingColumns: table.missing, ignoredColumns: table.ignored,
    counts: { insert: 0, update: 0, add_variants: 0, unchanged: 0, conflict: 0, error: 0, rows: input.records.length, approved: 0, needs_review: 0 },
    applied: { inserted: 0, updated: 0, variantsAdded: 0, failed: 0 }, problems: []
  };
  if (table.missing.length) {
    report.problems.push({ line: null, kind: "error", reason: `missing required columns: ${table.missing.join(", ")}` });
    return report;
  }
  const plan = planImport(table.rows, await existingComponents(sql));
  report.counts = plan.counts;
  for (const a of plan.actions) {
    if (a.kind === "error") report.problems.push({ line: a.line, kind: "error", reason: a.reason });
    else if (a.kind === "conflict") report.problems.push({ line: a.row.line, kind: "conflict", reason: a.reason, en: a.row.forms.en });
    else if ((a.kind === "insert" || a.kind === "update") && a.row.reviewReasons.length) report.problems.push({ line: a.row.line, kind: "needs_review", reason: a.row.reviewReasons.join(", "), en: a.row.forms.en });
  }

  if (input.commit) {
    const source = input.source ?? `import:${input.fileName}`;
    await sql.begin(async (tx: any) => {
      for (const a of plan.actions) {
        if (a.kind !== "insert" && a.kind !== "update" && a.kind !== "add_variants") continue;
        try {
          await tx.savepoint(async (sp: any) => {
            if (a.kind === "insert") {
              const r = a.row; const k = keysFor(r.forms, r.variants);
              const ins = await sp`insert into public.name_dictionary_components
                  (component_type, en, ur, fa, ar, ps, key_en, key_ur, key_fa, key_ar, key_ps, variants, variant_keys, status, review_reasons, external_id, name_group, source_type, notes, source, created_by, approved_by, approved_at)
                values (${r.type}, ${r.forms.en}, ${r.forms.ur || null}, ${r.forms.fa || null}, ${r.forms.ar || null}, ${r.forms.ps || null},
                  ${k.key_en}, ${k.key_ur}, ${k.key_fa}, ${k.key_ar}, ${k.key_ps}, ${sp.json(r.variants as any)}, ${k.variant_keys}, ${r.status}, ${r.reviewReasons},
                  ${r.externalId}, ${r.group}, ${r.sourceType}, ${r.notes}, ${source}, ${uuidOrNull(input.actorId)}::uuid,
                  ${r.status === "approved" ? uuidOrNull(input.actorId) : null}::uuid, ${r.status === "approved" ? new Date() : null})
                on conflict do nothing returning id::text as id`;
              if (ins.length) { report.applied.inserted++; await audit(sp, ins[0].id, "import_insert", null, { line: r.line, source }, input.actorId ?? null); }
            } else if (a.kind === "update") {
              const r = a.row; const k = keysFor(r.forms, r.variants);
              const up = await sp`update public.name_dictionary_components set
                  en = ${r.forms.en}, ur = ${r.forms.ur || null}, fa = ${r.forms.fa || null}, ar = ${r.forms.ar || null}, ps = ${r.forms.ps || null},
                  key_en = ${k.key_en}, key_ur = ${k.key_ur}, key_fa = ${k.key_fa}, key_ar = ${k.key_ar}, key_ps = ${k.key_ps},
                  variants = ${sp.json(r.variants as any)}, variant_keys = ${k.variant_keys}, status = ${r.status}, review_reasons = ${r.reviewReasons},
                  component_type = ${r.type}, external_id = coalesce(${r.externalId}, external_id), name_group = coalesce(${r.group}, name_group),
                  source_type = coalesce(${r.sourceType}, source_type), notes = coalesce(${r.notes}, notes), source = ${source},
                  approved_by = ${r.status === "approved" ? uuidOrNull(input.actorId) : null}::uuid, approved_at = ${r.status === "approved" ? new Date() : null}, updated_at = now()
                where id = ${a.id}::uuid and status <> 'approved' and status <> 'rejected' and edited_at is null returning id`;
              if (up.length) { report.applied.updated++; await audit(sp, a.id, "import_update", null, { line: r.line, source }, input.actorId ?? null); }
            } else {
              const cur = await sp`select variants from public.name_dictionary_components where id = ${a.id}::uuid`;
              const merged = mergeVariants((cur[0]?.variants ?? {}) as any, a.variants);
              const forms = await sp`select en, ur, fa, ar, ps from public.name_dictionary_components where id = ${a.id}::uuid`;
              const k = keysFor(forms[0] as any, merged);
              await sp`update public.name_dictionary_components set variants = ${sp.json(merged as any)}, variant_keys = ${k.variant_keys}, updated_at = now() where id = ${a.id}::uuid`;
              report.applied.variantsAdded++;
              await audit(sp, a.id, "import_add_variants", null, { line: a.row.line, variants: a.variants }, input.actorId ?? null);
            }
          });
        } catch (e: any) {
          report.applied.failed++;
          report.problems.push({ line: a.row.line, kind: "failed", reason: e?.code === "23505" ? "same spelling already approved for another name" : String(e?.message ?? e), en: a.row.forms.en });
        }
      }
    });
  }
  await sql`insert into public.name_dictionary_import_runs (file_name, file_sha256, mode, counts, report, actor_id)
    values (${input.fileName}, ${input.fileSha256 ?? null}, ${report.mode}, ${sql.json({ ...report.counts, ...report.applied } as any)},
      ${sql.json({ problems: report.problems.slice(0, 500), missing: report.missingColumns, ignored: report.ignoredColumns } as any)}, ${uuidOrNull(input.actorId)}::uuid)`;
  return report;
}

