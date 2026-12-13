// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const AE = "00000000-0000-4000-8000-0000000000a1";
const ENTRY = "00000000-0000-4000-8000-0000000000e1";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create table countries (id uuid primary key, currency_code text);
    create table daily_usd_rates (country_id uuid, country_branch_id uuid, currency_code text, rate_date date,
      buying_rate numeric, selling_rate numeric, credit_rate numeric, debit_rate numeric,
      effective_from timestamptz default now(), deleted_at timestamptz, superseded_at timestamptz);
    create table roznamcha_entries (id uuid primary key, country_id uuid, country_branch_id uuid, entry_date date);
    create table roznamcha_lines (id serial primary key, roznamcha_entry_id uuid, debit numeric default 0, credit numeric default 0,
      currency text, usd_rate numeric, usd_amount numeric);
    insert into countries values ('${AE}', 'AED');
    insert into daily_usd_rates (country_id, currency_code, rate_date, buying_rate, selling_rate, credit_rate, debit_rate)
      values ('${AE}', 'AED', '2026-12-01', 3.67, 3.67, 3.67, 3.67), ('${AE}', 'AED', '2026-12-20', 4, 4, 4, 4);
    insert into roznamcha_entries values ('${ENTRY}', '${AE}', null, '2026-12-13');
  `);
  await db.exec(readFileSync("supabase/migrations/20261274_roznamcha_daily_usd_rate.sql", "utf8"));
}, 120000);

async function post(currency: string, debit: number, rate: number) {
  const r = await db.query<{ usd_rate: string; usd_amount: string }>(
    `insert into roznamcha_lines (roznamcha_entry_id, debit, currency, usd_rate, usd_amount)
     values ('${ENTRY}', $1, $2, $3, $4) returning usd_rate, usd_amount`, [debit, currency, rate, debit / rate]);
  return { rate: Number(r.rows[0].usd_rate), usd: Number(r.rows[0].usd_amount) };
}

describe("Roznamcha USD uses the Daily Exchange Rate", () => {
  it("replaces a local-currency line's rate with the rate in force on the entry date", async () => {
    expect(await post("AED", 3670, 1)).toEqual({ rate: 3.67, usd: 1000 });
  });
  it("keeps a foreign-currency line as posted", async () => {
    expect(await post("PKR", 2860, 286)).toEqual({ rate: 286, usd: 10 });
  });
  it("recalculates when a correction changes the amount", async () => {
    const r = await db.query<{ usd_amount: string }>(`update roznamcha_lines set debit = 7340 where currency = 'AED' returning usd_amount`);
    expect(Number(r.rows[0].usd_amount)).toBe(2000);
  });
});
