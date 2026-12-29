/**
 * Lookup-coverage run for the Central Master Name Dictionary (validation only — creates NO records anywhere).
 *
 *   npm run names:coverage -- --components=<components.csv|xlsx> --examples=<lookup-examples.csv|xlsx> [--report=out.json]
 *   npm run names:coverage -- --from-db --examples=<file>          (dictionary read from DATABASE_URL, read-only)
 *
 * Every example is looked up from each of its five languages (or from its input column) and the composed five forms
 * are compared with the expected ones.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { readTableFile } from "@/lib/name-dictionary/read-table";
import { mapHeaders, planImport, validateTable } from "@/lib/name-dictionary/import";
import { NameDictionaryIndex, type NameComponent } from "@/lib/name-dictionary/engine";
import { runCoverage, toExamples } from "@/lib/name-dictionary/coverage";

const args = process.argv.slice(2).filter((a) => a !== "--");
const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const examplesFile = opt("examples");
if (!examplesFile) { console.error("--examples=<file> is required"); process.exit(2); }

async function readFirst(file: string, pick: (headers: string[]) => boolean) {
  const tables = await readTableFile(path.basename(file), readFileSync(file));
  return tables.find((t) => pick(t.headers)) ?? tables[0];
}

let components: NameComponent[] = [];
if (args.includes("--from-db")) {
  const url = process.env.DATABASE_URL || "";
  if (!url) { console.error("DATABASE_URL is not set"); process.exit(2); }
  const sql = postgres(url, { max: 1, prepare: false, ssl: /@(localhost|127\.0\.0\.1)/.test(url) ? false : "require" });
  const rows = await sql`select id::text as id, component_type, status, en, ur, fa, ar, ps, variants from public.name_dictionary_components where status <> 'rejected'`;
  await sql.end({ timeout: 5 });
  components = (rows as any[]).map((r) => ({ id: r.id, type: r.component_type, status: r.status, forms: { en: r.en, ur: r.ur ?? "", fa: r.fa ?? "", ar: r.ar ?? "", ps: r.ps ?? "" }, variants: r.variants ?? {} }));
} else {
  const file = opt("components");
  if (!file) { console.error("--components=<file> or --from-db is required"); process.exit(2); }
  const t = await readFirst(file, (h) => mapHeaders(h).missing.length === 0);
  const plan = planImport(validateTable(t.headers, t.records, { approveValid: args.includes("--approve-valid") }).rows, []);
  plan.actions.forEach((a, i) => { if (a.kind === "insert") components.push({ id: `f${i}`, type: a.row.type, status: a.row.status, forms: a.row.forms, variants: a.row.variants }); });
  console.log("components plan:", JSON.stringify(plan.counts));
}
// --assume-approved: simulate the dictionary after every review candidate is approved (how much auto-fills then)
if (args.includes("--assume-approved")) components = components.map((c) => (c.status === "rejected" ? c : { ...c, status: "approved" as const }));
const index = new NameDictionaryIndex(components);
console.log(`dictionary: ${index.size} components (${components.filter((c) => c.status === "approved").length} approved)`);

const ex = await readFirst(examplesFile, (h) => h.length >= 2);
const examples = toExamples(ex.headers, ex.records);
const t0 = Date.now();
const report = runCoverage(index, examples, 500);
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(2) + "%" : "-");
console.log(`examples: ${report.examples} · checks: ${report.checks} · ${Date.now() - t0} ms`);
console.log(`all five correct (auto-filled or offered for confirmation): ${report.correct} (${pct(report.correct, report.checks)})`);
console.log(`auto-filled and correct (approved parts only): ${report.autoFilledCorrect} (${pct(report.autoFilledCorrect, report.checks)}) · auto-filled total: ${report.autoFilled}`);
for (const [l, v] of Object.entries(report.byInputLang)) console.log(`  from ${l}: ${v.correct}/${v.checks} correct (${pct(v.correct, v.checks)}), auto-filled correct ${v.autoFilledCorrect}`);
for (const [l, v] of Object.entries(report.perTargetLang)) console.log(`  ${l} value correct: ${v.correct}/${v.compared} (${pct(v.correct, v.compared)})`);
console.log("status:", JSON.stringify(report.byStatus));
for (const f of report.failures.slice(0, 15)) console.log(`  line ${f.line} [${f.inputLang}] "${f.input}" → ${f.status}${f.got ? " " + JSON.stringify(f.got) : ""}`);
const out = opt("report");
if (out) { writeFileSync(out, JSON.stringify(report, null, 2)); console.log(`report written: ${out}`); }
