import assert from "node:assert/strict";
import { test } from "vitest";
import {
  bankReportPgCondition, filterBankReportEntries, isBankReportEntry, readBankReportPages,
  type BankAccountClient, type BankReportEntry,
} from "@/lib/roznamcha/bank-report-filter";

type Account = { code: string; category: string; deleted_at: string | null };
type Entry = BankReportEntry & { id: string };

const accounts: Account[] = [
  { code: "A-101", category: "B", deleted_at: null },
  { code: "A-102", category: "B/C", deleted_at: null },
  { code: "A-103", category: "C", deleted_at: null },
  { code: "A-104", category: "B", deleted_at: "2026-12-20" },
  { code: "A-105", category: "B/C", deleted_at: "2026-12-20" },
  // Multiple matching account master rows must not duplicate a voucher.
  { code: "A-101", category: "B/C", deleted_at: null },
];
const entry = (id: string, code: string | null, fields: Partial<BankReportEntry> = {}): Entry => ({
  id, entry_category: "business", source_module: "purchase", journal_no: "PUR-1", voucher_no: "PV-1",
  roznamcha_lines: [{ account_number: code, ledgers: { name: "Supplier", code: "SUP" } }],
  ...fields,
});
const fixtures: Entry[] = [
  entry("purchase-B", "A-101"),
  entry("sales-BC", "A-102", { source_module: "sales" }),
  entry("ordinary-purchase", "A-103"),
  entry("deleted-bank", "A-104"),
  entry("deleted-bc", "A-105"),
  entry("category", null, { entry_category: "bank" }),
  entry("journal", null, { journal_no: "bnk-2" }),
  entry("receipt", null, { voucher_no: "br-2" }),
  entry("payment", null, { voucher_no: "bP-2" }),
  entry("name", null, { roznamcha_lines: [{ ledgers: { name: "Dubai BANK", code: "L-1" } }] }),
  entry("ledger-code", null, { roznamcha_lines: [{ ledgers: { name: "Settlement", code: "xBNK01" } }] }),
  entry("ledger-bank-code", null, { roznamcha_lines: [{ ledgers: { name: "Settlement", code: "xBANK01" } }] }),
  entry("later-line", "A-103", { roznamcha_lines: [{ account_number: "A-103" }, { account_number: "A-102" }] }),
  entry("null-category", "A-101", { entry_category: null }),
  entry("null-source", "A-102", { source_module: null }),
  entry("cash", "A-101", { source_module: "cash_entry", entry_category: "bank", voucher_no: "BP-7" }),
  entry("shipping", "A-102", { entry_category: "shipping", journal_no: "BNK-7" }),
  entry("unknown", "a-101"),
  entry("empty", null, { roznamcha_lines: [] }),
  entry("nulls", null, { entry_category: null, source_module: null, journal_no: null, voucher_no: null }),
];
const expected = [
  "purchase-B", "sales-BC", "category", "journal", "receipt", "payment", "name", "ledger-code",
  "ledger-bank-code", "later-line", "null-category", "null-source",
];

// Simulates the read-only PostgREST account lookup, including an API row cap.
function accountClient(records: Account[], cap = 2, error?: string) {
  const requested: string[][] = [];
  const client: BankAccountClient = {
    from(table) {
      assert.equal(table, "enterprise_accounts");
      let filtered = records.slice();
      const query = {
        select(columns: string, options: { count: "exact" }) {
          assert.equal(columns, "code");
          assert.equal(options.count, "exact");
          return query;
        },
        in(column: string, values: readonly string[]) {
          if (column === "code") requested.push([...values]);
          else {
            assert.equal(column, "category");
            assert.deepEqual(values, ["B", "B/C"]);
          }
          filtered = filtered.filter((a) => values.includes(a[column as "code" | "category"]));
          return query;
        },
        is(column: string, value: null) {
          assert.equal(column, "deleted_at");
          filtered = filtered.filter((a) => a.deleted_at === value);
          return query;
        },
        order(column: string, options: { ascending: boolean }) {
          assert.equal(column, "id");
          assert.equal(options.ascending, true);
          return query;
        },
        async range(from: number, to: number) {
          return {
            data: error ? null : filtered.slice(from, Math.min(to + 1, from + cap)).map(({ code }) => ({ code })),
            count: filtered.length,
            error: error ? { message: error } : null,
          };
        },
      };
      return query;
    },
  };
  return { client, requested };
}

test("fallback includes B and B/C, all original bank signals, and null-safe exclusions", async () => {
  const mock = accountClient(accounts);
  const result = await filterBankReportEntries(fixtures, mock.client);
  assert.deepEqual(result.map((e) => e.id), expected);
  for (const row of result) assert.equal(row, fixtures.find((e) => e.id === row.id));
  // Exact original voucher/line objects survive; no counterparty lines are dropped.
  assert.equal(result.find((e) => e.id === "later-line")?.roznamcha_lines?.length, 2);
  assert.deepEqual(mock.requested.flat().sort(), ["A-101", "A-102", "A-103", "A-104", "A-105", "a-101"].sort());
  assert.equal(isBankReportEntry(entry("null-account", null), new Set([""])), false);
});

test("fallback account lookups batch codes, handle row caps, and never duplicate vouchers", async () => {
  const many = Array.from({ length: 235 }, (_, i) => entry(String(i), "CODE-" + i));
  const master = many.map((e) => ({ code: e.roznamcha_lines![0].account_number!, category: "B/C", deleted_at: null }));
  const mock = accountClient(master, 37);
  const result = await filterBankReportEntries(many, mock.client);
  assert.deepEqual(result, many);
  assert.deepEqual(mock.requested.map((chunk) => chunk.length), [100, 100, 35]);
});

test("fallback report pagination reads beyond a Data API cap without skipping rows", async () => {
  const original = Array.from({ length: 1_205 }, (_, i) => i);
  const result = await readBankReportPages(async (from, to) => ({
    data: original.slice(from, Math.min(to + 1, from + 73)),
    count: original.length, error: null,
  }));
  assert.deepEqual(result, original);
});

test("fallback returns no rows for an empty report and rejects incomplete or failed reads", async () => {
  assert.deepEqual(await readBankReportPages(async () => ({ data: [], count: 0, error: null })), []);
  await assert.rejects(readBankReportPages(async () => ({ data: [], count: 3, error: null })), /Incomplete/);
  await assert.rejects(readBankReportPages(async () => ({ data: [1], count: null, error: null })), /Incomplete/);
  await assert.rejects(readBankReportPages(async (from) => ({ data: [from], count: from === 0 ? 3 : 2, error: null })), /Incomplete/);
  await assert.rejects(filterBankReportEntries([entry("failed", "A-101")], accountClient(accounts, 2, "denied").client), /denied/);
});

test("PostgreSQL predicate and fallback select identical vouchers on the same in-memory fixture", async () => {
  // No DATABASE_URL, Supabase project, or persistent database is used.
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`
      create table public.roznamcha_entries (id text primary key, entry_category text, source_module text, journal_no text, voucher_no text);
      create table public.ledgers (id text primary key, name text, code text);
      create table public.roznamcha_lines (roznamcha_entry_id text, ledger_id text, account_number text);
      create table public.enterprise_accounts (code text, category text, deleted_at text);
    `);
    for (const a of accounts) {
      await db.query("insert into public.enterprise_accounts values ($1,$2,$3)", [a.code, a.category, a.deleted_at]);
    }
    for (const e of fixtures) {
      await db.query("insert into public.roznamcha_entries values ($1,$2,$3,$4,$5)", [
        e.id, e.entry_category ?? null, e.source_module ?? null, e.journal_no ?? null, e.voucher_no ?? null,
      ]);
      for (const [i, l] of (e.roznamcha_lines ?? []).entries()) {
        const ledgerId = l.ledgers ? e.id + "-" + i : null;
        if (ledgerId) await db.query("insert into public.ledgers values ($1,$2,$3)", [ledgerId, l.ledgers?.name ?? null, l.ledgers?.code ?? null]);
        await db.query("insert into public.roznamcha_lines values ($1,$2,$3)", [e.id, ledgerId, l.account_number ?? null]);
      }
    }
    // Execute the actual predicate used by the GET route, not a duplicated test predicate.
    const predicate = bankReportPgCondition((strings) => strings[0]);
    const { rows } = await db.query<{ id: string }>("select e.id from public.roznamcha_entries e where " + predicate);
    const fallback = await filterBankReportEntries(fixtures, accountClient(accounts).client);
    assert.deepEqual(rows.map((r) => r.id).sort(), expected.slice().sort());
    assert.deepEqual(fallback.map((r) => r.id).sort(), rows.map((r) => r.id).sort());
  } finally {
    await db.close();
  }
});
