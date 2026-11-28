#!/usr/bin/env node
/**
 * DGT ERP - STEP 2 of the reset to zero: the master data that is not needed any more (owner decision 2026-11-28:
 * "nothing is left except the Super Admin, the 2 countries, the 2 business branches, Location Management and Loading/Receiving").
 *
 * CLEARED : Goods (goods, variations, parameters), Products (+ mappings), Exchange Rates (daily + history), Banks,
 *           Companies that no branch/user points at, customer-form share links, the translation memory cache,
 *           the translation rows of those records, and the serial counters of goods / products / bank accounts (back to 0001).
 * KEPT    : users + roles + permissions, countries / branches / cities / ports / Location Management (incl. Loading/Receiving),
 *           the companies, person and employee records that kept users and branches point at, system settings and categories,
 *           and ALL audit/log tables.
 *
 *   plan | dry-run | apply | undo : exactly as in reset_entries.mjs (same safety rules; Production needs --confirm PROCEED and a backup file)
 * Usage: node reset_masters.mjs --env <file with DATABASE_URL> --expect-ref <ref> --mode plan|dry-run|apply|undo [--undo-file f] [--actor-id id] [--confirm PROCEED] [--backup-file f]
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

// ------------------------------------------------------------------------------------------------ args
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[++i]; args[k] = v; }
}
const need = (k) => { if (!args[k] || args[k] === true) { console.error(`missing --${k}`); process.exit(2); } return String(args[k]); };
const MODE = need('mode');
if (!['plan', 'dry-run', 'apply', 'undo'].includes(MODE)) { console.error('bad --mode'); process.exit(2); }
const EXPECT_REF = need('expect-ref');
const PROD_REF = 'inmayhrxucimxqhgseqi';
const DEV_REF = 'csesvyxxjivnkkozgopt';
if (![PROD_REF, DEV_REF, 'rehearsal'].includes(EXPECT_REF)) { console.error('unknown --expect-ref'); process.exit(2); }
const IS_PROD = EXPECT_REF === PROD_REF;
// 'rehearsal' = a throw-away copy of the Production data in a local container: same strict rules as Production, no backup/confirm needed
const REHEARSAL = EXPECT_REF === 'rehearsal';
const STRICT = IS_PROD || REHEARSAL;
const ACTOR_ID = args['actor-id'] ? String(args['actor-id']) : null;
const UNDO_FILE = args['undo-file'] ? String(args['undo-file']) : null;
const CLOSURE = args.closure === true;
const ONLY = args.only && args.only !== true ? new Set(String(args.only).split(',').map((x) => x.trim())) : null; // testing database only: rehearse on a subset of the tables
if ((CLOSURE || ONLY) && STRICT) { console.error('REFUSING: --closure / --only are for the testing database only'); process.exit(2); }
if (['apply', 'undo'].includes(MODE) && !UNDO_FILE) { console.error('missing --undo-file'); process.exit(2); }
if (IS_PROD && MODE !== 'plan' && args.confirm !== 'PROCEED') { console.error('REFUSING: Production ' + MODE + ' needs --confirm PROCEED'); process.exit(2); }
if (IS_PROD && MODE === 'apply') {
  const bf = String(args['backup-file'] || '');
  if (!bf || !fs.existsSync(bf) || fs.statSync(bf).size < 1_000_000) { console.error('REFUSING: Production apply needs --backup-file <existing pg_dump file, >1MB>'); process.exit(2); }
}
if (MODE === 'apply' && fs.existsSync(UNDO_FILE)) { console.error('REFUSING: undo file already exists: ' + UNDO_FILE); process.exit(2); }
if (MODE === 'undo' && !fs.existsSync(UNDO_FILE)) { console.error('undo file not found'); process.exit(2); }

// ------------------------------------------------------------------------------------------------ db
function loadPostgres() {
  const cands = [process.cwd(), '/var/www/dgt-nextjs', 'B:/accounts.dgt.llc.code_project/ACCOUNTS.DGT.LLC'];
  for (const c of cands) { try { return createRequire(path.join(c, 'package.json'))('postgres'); } catch { /* next */ } }
  throw new Error('postgres module not found');
}
const postgres = loadPostgres();
function readUrl(file) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?DATABASE_URL\s*=\s*(.*)$/);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  throw new Error('DATABASE_URL not found in env file');
}
const url = readUrl(need('env'));
const u = new URL(url);
const urlRef = (u.username.match(/^postgres\.([a-z0-9]+)$/) || [])[1] || (u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/) || [])[1] || 'unknown';
if (REHEARSAL) {
  if (!['127.0.0.1', 'localhost'].includes(u.hostname)) { console.error('REFUSING: a rehearsal may only connect to a local database'); process.exit(2); }
} else if (urlRef !== EXPECT_REF) { console.error(`REFUSING: connection project ref (${urlRef}) != --expect-ref (${EXPECT_REF})`); process.exit(2); }
const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 20, connect_timeout: 30 });

// ------------------------------------------------------------------------------------------------ scope (explicit lists)
const CLEAR = ['goods_master_parameters', 'goods_variations', 'goods', 'product_branch_mapping', 'product_country_mapping', 'products', 'daily_usd_rates', 'exchange_rate_history', 'banks', 'companies', 'external_form_links', 'erp_translation_memory'];
// tables where only the rows nobody points at are deleted (the rows kept users and branches point at stay)
const PARTIAL = new Set(['companies']);
const TRUNCATE_TABLES = new Set([]);  // append-only / conservation triggers forbid row DELETE; TRUNCATE fires no row triggers
const DERIVED = new Set(['product_country_mapping', 'product_branch_mapping']);                       // rebuilt by triggers when their source rows are restored
const TRANSLATION_TABLES = ['translations_english', 'translations_urdu', 'translations_arabic', 'translations_persian', 'translations_pashto'];
const SERIAL_TABLE = 'transaction_serial_sequences';
const NO_TRIGGER_ON_UNDO = { daily_usd_rates: 'trg_daily_usd_rates_mark_superseded' };
const RESET_ENTITIES = ['goods', 'products', 'bank_account'];
const RESET_PG_SEQUENCES = [];
const LOG_TABLES = new Set(['audit_logs', 'record_change_history', 'erp_multilingual_events', 'enterprise_audit_events', 'ai_assistant_audit_logs', 'erp_activity_events']);
// live/ephemeral tables: who is online, translation cache - they legitimately change while the app is in use, so they are not compared
const isLog = (t) => LOG_TABLES.has(t) || /(audit_log|_logs?|_events?)$/.test(t);   // log-type tables may only grow
const IGNORE = new Set(['dgt_presence']);
const KEEP_KNOWN = new Set(['account_categories', 'app_settings', 'areas_locations', 'branch_rules', 'branches', 'cities', 'city_branches', 'contract_standard_clause_library', 'countries', 'country_branches', 'customers', 'districts', 'document_type_registry', 'employees', 'erp_email_accounts', 'erp_locations', 'erp_schema_migrations', 'languages', 'local_applied_migrations', 'permissions', 'ports', 'profiles', 'states_provinces', 'tax_codes', 'transfer_modes', 'translation_field_registry', 'user_permission_sets', 'user_role_assignments']);
const isBackupTable = (t) => /^(bkp|backup)_/.test(t);
const IDENT = /^[a-z_][a-z0-9_]*$/;
for (const t of [...CLEAR, ...TRANSLATION_TABLES, SERIAL_TABLE, ...RESET_PG_SEQUENCES]) if (!IDENT.test(t)) throw new Error('bad identifier ' + t);

const fail = (m) => { throw new Error('ANOMALY: ' + m); };
class Rollback extends Error {}
const clean = (s) => String(s).replace(/^public\./, '').replace(/"/g, '');

const allCounts = async (tx) => {
  const rows = await tx.unsafe(`select table_name t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text n
    from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`);
  return Object.fromEntries(rows.map((r) => [r.t, Number(r.n)]));
};
const fingerprint = async (tx, t) => (await tx.unsafe(`select count(*)::int n, coalesce(md5(string_agg(to_jsonb(x)::text, E'\\n' order by to_jsonb(x)::text)), '') h from public.${t} x`))[0];

// insert saved rows: generated columns (e.g. lot_stock.slot_key) are computed by the database, identity-always columns need an override
const CHUNK = 400;
const insertRows = async (tx, t, rows) => {
  if (!rows.length) return;
  const cols = await tx.unsafe(`select column_name, is_generated, is_identity, identity_generation from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`, [t]);
  const use = cols.filter((c) => c.is_generated !== 'ALWAYS').map((c) => '"' + c.column_name + '"');
  const override = cols.some((c) => c.is_identity === 'YES' && c.identity_generation === 'ALWAYS') ? ' overriding system value' : '';
  // rows are kept as the raw JSON text PostgreSQL produced (no JavaScript round trip, so timestamps keep their microseconds and numbers/jsonb keep their exact text);
  // batches keep every statement short (the testing database has a statement timeout); all batches share one transaction
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tx.unsafe(`insert into public.${t} (${use.join(',')})${override} select ${use.join(',')} from jsonb_populate_recordset(null::public.${t}, $1::text::jsonb)`, ['[' + rows.slice(i, i + CHUNK).join(',') + ']']);
  }
};

async function run() {
  const report = { mode: MODE, target: EXPECT_REF };
  const readOnly = MODE === 'plan';
  const txBody = async (tx) => {
    if (ACTOR_ID && !readOnly) await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ACTOR_ID, role: 'authenticated' })}, true)`;
    report.database = (await tx`select current_database() d`)[0].d;
    const existing = new Set((await tx`select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`).map((r) => r.table_name));
    const fks = (await tx`
      select c.conrelid::regclass::text child, c.confrelid::regclass::text parent, a.attname col
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace`).map((r) => ({ child: clean(r.child), parent: clean(r.parent), col: r.col }));

    // ================================================================ UNDO
    if (MODE === 'undo') {
      const undo = JSON.parse(fs.readFileSync(UNDO_FILE, 'utf8'));
      if (undo.target !== EXPECT_REF) fail('undo file was made for another database');
      // restore parents first: the undo file lists tables in DELETE order (children first), so it is walked backwards
      const tables = [...undo.order].reverse().filter((t) => existing.has(t));
      const before = await allCounts(tx);
      for (const t of tables) {
        if (PARTIAL.has(t)) { const clash = (await tx.unsafe(`select count(*)::int n from public.${t} where id = any($1::uuid[])`, [(undo.ids?.[t] || [])]))[0].n; if (clash) fail(`undo: ${clash} row(s) of ${t} already exist - nothing restored`); }
        else if (before[t] !== 0) fail(`undo: ${t} is not empty (${before[t]} rows) - nothing restored`);
      }
      for (const t of tables) {
        if (DERIVED.has(t)) continue;
        const rows = undo.tables[t] || [];
        if (!rows.length) continue;
        if (NO_TRIGGER_ON_UNDO[t]) await tx.unsafe(`alter table public.${t} disable trigger ${NO_TRIGGER_ON_UNDO[t]}`);
        await insertRows(tx, t, rows);
        if (NO_TRIGGER_ON_UNDO[t]) await tx.unsafe(`alter table public.${t} enable trigger ${NO_TRIGGER_ON_UNDO[t]}`);
      }
      // rows that triggers re-created on their own are replaced by the exact saved rows
      for (const t of tables) {
        if (!DERIVED.has(t)) continue;
        // the rows a trigger created on its own carry their own (pending) translation rows: those go with them
        for (const tt of TRANSLATION_TABLES) await tx.unsafe(`delete from public.${tt} where record_table = $1 and record_id in (select id from public.${t})`, [t]);
        await tx.unsafe(`delete from public.${t}`);
        const rows = undo.tables[t] || [];
        await insertRows(tx, t, rows);
      }
      // translation rows: triggers enrol their own (pending) copies for every restored record; those are removed and the exact saved rows put back
      for (const tt of TRANSLATION_TABLES) {
        for (const t of tables) {
          const rids = (undo.ids?.[t] || []).filter(Boolean);
          for (let i = 0; i < rids.length; i += CHUNK) await tx.unsafe(`delete from public.${tt} where record_table = $1 and record_id = any($2::uuid[])`, [t, rids.slice(i, i + CHUNK)]);
        }
        await insertRows(tx, tt, undo.translations[tt] || []);
      }
      for (const r of undo.serials) {
        await tx.unsafe(`update public.${SERIAL_TABLE} set next_value = $1 where scope_type = $2 and scope_key = $3 and entity_type = $4`, [r.next_value, r.scope_type, r.scope_key, r.entity_type]);
      }
      const after = await allCounts(tx);
      report.restored = {};
      for (const t of tables) { report.restored[t] = after[t]; const want = PARTIAL.has(t) ? before[t] + (undo.tables[t] || []).length : (undo.tables[t] || []).length; if (after[t] !== want) fail(`undo count for ${t}: ${after[t]} vs ${want}`); }
      for (const t of Object.keys(before)) {
        if (tables.includes(t) || TRANSLATION_TABLES.includes(t) || isLog(t) || IGNORE.has(t)) continue;
        if (after[t] !== before[t]) {
          // Production has no such tables with data; the testing database has trigger-derived ones (tax lines) - reported there, fatal on Production
          if (STRICT) fail(`undo changed unrelated table ${t}`);
          (report.derivedTablesChangedByTriggers ||= {})[t] = after[t] - before[t];
        }
      }
      for (const tt of TRANSLATION_TABLES) {
        const dd = after[tt] - before[tt], saved = (undo.translations[tt] || []).length;
        if (dd < saved) fail(`undo translation count for ${tt}: ${dd} < ${saved}`);
        if (dd > saved) { if (STRICT) fail(`undo translation count for ${tt}: ${dd} != ${saved}`); (report.translationRowsAddedByTriggers ||= {})[tt] = dd - saved; }   // testing DB: triggers enrol rows for kept parent records
      }
      for (const s of undo.pgSequences) await tx.unsafe(`select setval('public.${s.name}', $1, $2)`, [s.last_value, s.is_called]);
      report.committed = true;
      return report;
    }

    // ================================================================ scope (existing tables only)
    const clear = new Set(CLEAR.filter((t) => existing.has(t) && (!ONLY || ONLY.has(t))));
    report.missingInThisDatabase = CLEAR.filter((t) => !existing.has(t));
    // kept tables that point INTO the cleared tables with real values: Production must have none; the test database may use --closure
    const populatedRefs = async () => {
      const hits = [];
      for (const f of fks) {
        if (!clear.has(f.parent) || PARTIAL.has(f.parent) || clear.has(f.child) || !existing.has(f.child)) continue;
        const n = (await tx.unsafe(`select count(*)::int n from public.${f.child} where ${f.col} is not null`))[0].n;
        if (n) hits.push({ child: f.child, col: f.col, parent: f.parent, rows: n });
      }
      return hits;
    };
    let hits = await populatedRefs();
    if (CLOSURE) {
      const added = [];
      while (hits.length) { for (const h of hits) { if (!clear.has(h.child)) { clear.add(h.child); added.push(h.child); } } hits = await populatedRefs(); }
      report.closureAdded = added;
    }
    if (hits.length) fail('kept records point into the tables to clear (nothing deleted): ' + JSON.stringify(hits));
    // TRUNCATE is only used where no foreign key points at the table
    for (const t of TRUNCATE_TABLES) {
      if (!clear.has(t)) continue;
      const refs = fks.filter((f) => f.parent === t);
      if (refs.length) fail(`cannot TRUNCATE ${t}: referenced by ${refs.map((r) => r.child).join(',')}`);
    }
    // delete order: a table goes before every table it points at (children first); explicit CLEAR order breaks ties
    const order = [];
    const remaining = new Set(clear);
    const prio = (t) => { const i = CLEAR.indexOf(t); return i < 0 ? 999 : i; };
    while (remaining.size) {
      const ready = [...remaining].filter((t) => !fks.some((f) => f.parent === t && f.child !== t && remaining.has(f.child)));
      if (!ready.length) fail('foreign-key cycle among: ' + [...remaining].join(','));
      ready.sort((a, b) => prio(a) - prio(b) || a.localeCompare(b));
      order.push(ready[0]); remaining.delete(ready[0]);
    }
    report.deleteOrder = order;

    // ================================================================ classification (Production must be fully classified)
    const counts0 = await allCounts(tx);
    const unclassified = Object.entries(counts0).filter(([t, n]) => n > 0 && !clear.has(t) && !KEEP_KNOWN.has(t) && !isLog(t) && !IGNORE.has(t) && !TRANSLATION_TABLES.includes(t) && t !== SERIAL_TABLE && !isBackupTable(t)).map(([t, n]) => `${t}=${n}`);
    report.unclassifiedNonEmptyTables = unclassified;
    if (STRICT && unclassified.length) fail('unclassified non-empty tables on Production: ' + unclassified.join(', '));

    // ================================================================ what goes
    const ids = {};
    const hasId = new Set((await tx`select table_name from information_schema.columns where table_schema='public' and column_name='id'`).map((r) => r.table_name));
    for (const t of order) ids[t] = hasId.has(t) ? (await tx.unsafe(`select id from public.${t}`)).map((r) => r.id) : [];   // tables keyed by something else (document links: token) have no translation rows
    // partial tables: delete only the rows that no kept table points at
    const keptRows = {};
    for (const p of PARTIAL) {
      if (!clear.has(p)) continue;
      const referenced = new Set();
      for (const f of fks) {
        if (f.parent !== p || clear.has(f.child) || !existing.has(f.child)) continue;
        for (const r of await tx.unsafe(`select distinct ${f.col} v from public.${f.child} where ${f.col} is not null`)) referenced.add(r.v);
      }
      keptRows[p] = [...referenced];
      ids[p] = (await tx.unsafe(`select id from public.${p} where id <> all($1::uuid[])`, [keptRows[p]])).map((r) => r.id);
    }
    report.keptBecauseReferenced = Object.fromEntries(Object.entries(keptRows).map(([p, v]) => [p, v.length]));
    // soft references (columns without a foreign key) from kept tables to goods / products / banks must not exist
    const soft = await tx.unsafe(`select * from (
        select c.table_name t, c.column_name col,
          (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I where %I is not null', c.table_name, c.column_name), false, true, '')))[1]::text::int n
        from information_schema.columns c join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
        where c.table_schema = 'public' and c.table_name not like 'bkp\\_%' and c.table_name not like 'backup\\_%' and c.table_name not like 'translations\\_%'
          and c.data_type in ('uuid', 'text', 'character varying') and c.column_name ~ '(^|_)(goods|product|bank|exchange_rate)_id$'
      ) x where n > 0`);
    const softHits = soft.filter((r) => !clear.has(r.t) && !isLog(r.t) && !IGNORE.has(r.t));
    if (softHits.length) fail('kept tables hold references to goods/products/banks (nothing deleted): ' + JSON.stringify(softHits.map((r) => r.t + '.' + r.col + '=' + r.n)));
    report.toDelete = Object.fromEntries(order.map((t) => [t, PARTIAL.has(t) ? ids[t].length : counts0[t]]));
    const trKinds = {};
    const trRows = Object.fromEntries(TRANSLATION_TABLES.map((tt) => [tt, 0]));
    for (const tt of TRANSLATION_TABLES) {
      for (const t of order) {
        if (!ids[t].length) continue;
        const n = (await tx.unsafe(`select count(*)::int n from public.${tt} where record_table = $1 and record_id = any($2::uuid[])`, [t, ids[t]]))[0].n;
        if (n) { trRows[tt] += n; trKinds[t] = Math.max(trKinds[t] || 0, n); }
      }
    }
    report.translationRowsToDelete = trRows; report.translationRecordTypes = trKinds;
    const serials = await tx.unsafe(`select * from public.${SERIAL_TABLE} where entity_type = any($1::text[]) order by entity_type, scope_type, scope_key`, [RESET_ENTITIES]);
    report.serialRowsToReset = serials.length;
    report.serialSample = serials.filter((r) => r.scope_type === 'global').map((r) => `${r.entity_type}:${r.next_value}`);
    const pgSeqs = [];
    for (const s of RESET_PG_SEQUENCES) {
      const r = await tx.unsafe(`select last_value::text lv, is_called ic from public.${s}`).catch(() => null);
      if (r && r.length) pgSeqs.push({ name: s, last_value: Number(r[0].lv), is_called: r[0].ic });
    }
    report.pgSequences = pgSeqs.map((s) => `${s.name}=${s.last_value}`);
    const keepFingerprintTables = [...KEEP_KNOWN].filter((t) => existing.has(t) && counts0[t] <= 20000);
    const fpBefore = {};
    for (const t of keepFingerprintTables) fpBefore[t] = await fingerprint(tx, t);
    const fpPartial = {};
    for (const p of Object.keys(keptRows)) fpPartial[p] = (await tx.unsafe(`select count(*)::int n, coalesce(md5(string_agg(to_jsonb(x)::text, '~' order by to_jsonb(x)::text)), '') h from public.${p} x where id <> all($1::uuid[])`, [ids[p]]))[0];
    if (readOnly) { report.verdict = 'PLAN OK - nothing was written'; return report; }

    // ================================================================ undo file (written before the first delete)
    const undo = { createdAt: new Date().toISOString(), target: EXPECT_REF, order, tables: {}, translations: {}, serials: [], pgSequences: pgSeqs };
    const rawRows = async (q, params = []) => (await tx.unsafe(`select to_jsonb(x)::text as j from (${q}) x`, params)).map((r) => r.j);
    undo.ids = ids;
    for (const t of order) undo.tables[t] = PARTIAL.has(t) ? await rawRows(`select * from public.${t} where id = any($1::uuid[])`, [ids[t]]) : await rawRows(`select * from public.${t}`);
    for (const tt of TRANSLATION_TABLES) {
      const keep = [];
      for (const t of order) { if (!ids[t].length) continue; keep.push(...await rawRows(`select * from public.${tt} where record_table = $1 and record_id = any($2::uuid[])`, [t, ids[t]])); }
      undo.translations[tt] = keep;
    }
    undo.serials = serials;
    if (MODE === 'apply') { fs.writeFileSync(UNDO_FILE, JSON.stringify(undo), { flag: 'wx' }); report.undoFile = UNDO_FILE; report.undoBytes = fs.statSync(UNDO_FILE).size; }

    // ================================================================ delete
    for (const t of order) {
      for (const tt of TRANSLATION_TABLES) if (ids[t].length) await tx.unsafe(`delete from public.${tt} where record_table = $1 and record_id = any($2::uuid[])`, [t, ids[t]]);
      if (TRUNCATE_TABLES.has(t)) await tx.unsafe(`truncate table public.${t}`);
      else if (PARTIAL.has(t)) await tx.unsafe(`delete from public.${t} where id = any($1::uuid[])`, [ids[t]]);
      else await tx.unsafe(`delete from public.${t}`);
    }
    await tx.unsafe(`update public.${SERIAL_TABLE} set next_value = 1 where entity_type = any($1::text[])`, [RESET_ENTITIES]);

    // ================================================================ post-conditions (any mismatch => rollback)
    const counts1 = await allCounts(tx);
    for (const t of order) { const want = PARTIAL.has(t) ? counts0[t] - ids[t].length : 0; if (counts1[t] !== want) fail(`${t} has ${counts1[t]} rows, expected ${want}`); }
    for (const p of Object.keys(fpPartial)) { const f = (await tx.unsafe(`select count(*)::int n, coalesce(md5(string_agg(to_jsonb(x)::text, '~' order by to_jsonb(x)::text)), '') h from public.${p} x`))[0]; if (f.n !== fpPartial[p].n || f.h !== fpPartial[p].h) fail(`the kept rows of ${p} changed`); }
    for (const t of Object.keys(counts0)) {
      if (clear.has(t) || IGNORE.has(t)) continue;
      const d = counts1[t] - counts0[t];
      if (TRANSLATION_TABLES.includes(t)) {
        // every translation row of a deleted record must be gone; rows of other records must never shrink (a trigger may enrol extra rows - reported)
        let resid = 0; for (const T of order) if (ids[T].length) resid += (await tx.unsafe(`select count(*)::int n from public.${t} where record_table = $1 and record_id = any($2::uuid[])`, [T, ids[T]]))[0].n;
        if (resid) fail(`${t}: ${resid} translation rows of deleted records are still present`);
        if (d < -trRows[t]) fail(`${t}: ${d} but at most -${trRows[t]} expected (rows of kept records were removed)`);
        if (d > -trRows[t]) (report.translationRowsAddedByTriggers ||= {})[t] = d + trRows[t];
      }
      else if (isLog(t)) { if (d < 0) fail(`log table ${t} shrank`); }
      else if (d !== 0) fail(`unrelated table ${t} changed by ${d}`);
    }
    for (const t of keepFingerprintTables) { const f = await fingerprint(tx, t); if (f.n !== fpBefore[t].n || f.h !== fpBefore[t].h) fail(`kept table ${t} changed`); }
    for (const f of fks) {
      if (!clear.has(f.parent) || !existing.has(f.child)) continue;
      const n = (await tx.unsafe(`select count(*)::int n from public.${f.child} c where c.${f.col} is not null and not exists (select 1 from public.${f.parent} p where p.id = c.${f.col})`))[0].n;
      if (n) fail(`dangling reference ${f.child}.${f.col} -> ${f.parent} (${n})`);
    }
    const left = await tx.unsafe(`select count(*)::int n from public.${SERIAL_TABLE} where entity_type = any($1::text[]) and next_value <> 1`, [RESET_ENTITIES]);
    if (left[0].n) fail('serial counters were not reset');
    report.countsAfter = Object.fromEntries(order.map((t) => [t, counts1[t]]));
    report.logTableGrowth = Object.fromEntries(Object.keys(counts0).filter((t) => isLog(t) && counts1[t] !== counts0[t]).map((t) => [t, counts1[t] - counts0[t]]));
    report.postChecks = { clearedTablesEmpty: true, keptRowsOfPartialTablesIdentical: true, otherTablesUnchanged: true, keptTablesIdentical: keepFingerprintTables.length, noDanglingReferences: true, serialCountersAt1: serials.length };
    if (MODE === 'dry-run') throw new Rollback('dry-run');
    // sequences are not transactional: reset them only now that every check has passed
    for (const s of pgSeqs) await tx.unsafe(`select setval('public.${s.name}', 1, false)`);
    report.committed = true;
    return report;
  };
  try {
    // REPEATABLE READ: every before/after comparison is made on one consistent snapshot, so other users' activity cannot cause false alarms
    return await sql.begin(readOnly ? 'isolation level repeatable read read only' : 'isolation level repeatable read', txBody);
  } catch (e) {
    if (e instanceof Rollback) return { ...report, rolledBack: true, verdict: 'DRY-RUN OK - every check passed, then everything was rolled back (nothing changed)' };
    throw e;
  }
}

try {
  const out = await run();
  console.log(JSON.stringify(out, null, 1));
  await sql.end();
} catch (e) {
  console.error('FAILED + ROLLED BACK (nothing deleted):', e.message);
  if (MODE === 'apply' && UNDO_FILE && fs.existsSync(UNDO_FILE)) { try { fs.unlinkSync(UNDO_FILE); } catch { /* ignore */ } }
  await sql.end({ timeout: 5 }).catch(() => {});
  process.exit(1);
}
