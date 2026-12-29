/**
 * Central Master Name Dictionary — file import (CLI).
 *
 *   npm run names:import -- <file.xlsx|file.csv> [--commit] [--approve-valid] [--sheet=<name>] [--report=<out.json>]
 *
 * DRY RUN by default: validates + prints the plan and writes no dictionary rows (only an import-run log row).
 * Idempotent: re-running the same file inserts / updates nothing. Never overwrites an approved entry.
 * Database: DATABASE_URL. Refuses anything but the TESTING project (csesvyxxjivnkkozgopt) or a local DB unless
 * --target=prod is given explicitly (reference dictionary only — never customers / accounts / transactions).
 * Column layout: see lib/name-dictionary/import.ts and docs/name-dictionary.md.
 */
import { readFileSync, writeFileSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import postgres from "postgres";
import { readTableFile } from "@/lib/name-dictionary/read-table";
import { mapHeaders } from "@/lib/name-dictionary/import";
import { applyImport } from "@/lib/name-dictionary/apply-import";

const args = process.argv.slice(2).filter((a) => a !== "--");
const file = args.find((a) => !a.startsWith("--"));
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
if (!file) { console.error("usage: names:import <file> [--commit] [--approve-valid] [--sheet=name] [--report=out.json]"); process.exit(2); }

const TESTING = "csesvyxxjivnkkozgopt";
const PRODUCTION = "inmayhrxucimxqhgseqi";
const url = process.env.DATABASE_URL || "";
if (!url) { console.error("DATABASE_URL is not set"); process.exit(2); }
const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(url);
if (url.includes(PRODUCTION) && opt("target") !== "prod") { console.error("REFUSING: DATABASE_URL is PRODUCTION. Use the TESTING DB, or pass --target=prod deliberately."); process.exit(2); }
if (!url.includes(TESTING) && !isLocal && opt("target") !== "prod") { console.error("REFUSING: DATABASE_URL is not the TESTING project or a local database."); process.exit(2); }
console.log(`database: ${url.includes(TESTING) ? "TESTING " + TESTING : url.includes(PRODUCTION) ? "PRODUCTION " + PRODUCTION : "local"}`);

const data = readFileSync(file);
const tables = await readTableFile(path.basename(file), data);
const sheet = opt("sheet");
const table = (sheet ? tables.find((t) => t.sheet === sheet) : tables.find((t) => mapHeaders(t.headers).missing.length === 0)) ?? tables[0];
if (!table) { console.error("no sheet / rows found"); process.exit(1); }
console.log(`file: ${file}${table.sheet ? ` (sheet "${table.sheet}")` : ""} — ${table.records.length} rows`);
console.log("headers:", JSON.stringify(mapHeaders(table.headers)));

const sql = postgres(url, { max: 1, prepare: false, ssl: isLocal ? false : "require" });
try {
  const report = await applyImport(sql as any, {
    fileName: path.basename(file), fileSha256: crypto.createHash("sha256").update(data).digest("hex"),
    headers: table.headers, records: table.records, commit: flag("commit"), approveValid: flag("approve-valid"), source: `import:${path.basename(file)}`
  });
  console.log(`mode: ${report.mode}`);
  console.log("plan:", JSON.stringify(report.counts));
  console.log("applied:", JSON.stringify(report.applied));
  const byKind: Record<string, number> = {};
  for (const p of report.problems) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
  console.log("problems:", JSON.stringify(byKind));
  for (const p of report.problems.slice(0, 25)) console.log(`  line ${p.line ?? "-"} ${p.kind}: ${p.reason}${p.en ? ` (${p.en})` : ""}`);
  const out = opt("report");
  if (out) { writeFileSync(out, JSON.stringify(report, null, 2)); console.log(`report written: ${out}`); }
} finally {
  await sql.end({ timeout: 5 });
}
