import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { addRowDetails, centerDay } from "@/lib/reports/center-row-details";

const id = (n: number) => `0000000${n}-0000-4000-8000-000000000001`;
const row = (table: string, n: number, over = {}) => ({ source: { table, id: id(n) }, entryNo: "E", userName: "", ...over }) as any;

it("adds serials, time and the person, from the record or from its ledger posting; never invents one", async () => {
  const db = new PGlite();
  await db.exec(`create table profiles (id uuid primary key, full_name text);
    create table roznamcha_entries (id uuid primary key, super_admin_serial_number text, country_transaction_serial_number text, branch_transaction_serial_number text, created_by uuid, deleted_at timestamptz, created_at timestamptz);
    create table purchase_orders (id uuid primary key, super_admin_serial_number text, country_transaction_serial_number text, branch_transaction_serial_number text, form_data jsonb, created_at timestamptz);
    create table local_purchases (id uuid primary key, journal_serial_no text, roznamcha_entry_id uuid, created_at timestamptz);
    create table sales_orders (id uuid primary key, form_data jsonb, created_at timestamptz);
    insert into profiles values ('${id(9)}','Poster');
    insert into roznamcha_entries values ('${id(8)}','G8','C8','B8','${id(9)}',null,now());
    insert into purchase_orders values ('${id(1)}','G1','C1','B1','{"form":{"userName":"Maker"}}','2026-12-14T08:30:00Z');
    insert into local_purchases values ('${id(2)}','LP-7','${id(8)}','2026-12-13T08:30:00Z');
    insert into sales_orders values ('${id(3)}','{}','2026-12-15T08:30:00Z');`);
  const sql: any = async (p: TemplateStringsArray, ...v: any[]) => { const args: unknown[] = []; const q = p.reduce((a, s, i) => a + s + (i < v.length ? (v[i]?.raw !== undefined ? v[i].raw : (args.push(v[i]), `$${args.length}`)) : ""), ""); return (await db.query(q, args)).rows; };
  sql.unsafe = (raw: string) => ({ raw });
  const out = await addRowDetails(sql, [row("purchase_orders", 1), row("local_purchases", 2, { entryNo: "00000002", userName: "Saved user" }), row("sales_orders", 3), row("secret_table", 4)]);
  expect(out[0]).toMatchObject({ userName: "Maker", serials: { global: "G1", country: "C1", branch: "B1", entry: "E" } });
  expect(new Date(out[0].createdAt!).toISOString()).toBe("2026-12-14T08:30:00.000Z");
  expect(out[1]).toMatchObject({ entryNo: "LP-7", userName: "Saved user", serials: { global: "G8", branch: "B8", entry: "LP-7" } });
  expect(out[2]).toMatchObject({ userName: "", serials: { global: "", country: "", branch: "" } });
  expect(out[3].serials).toBeUndefined();
});
it("the daily card speaks of today, or of the end of an earlier period", () => {
  expect(centerDay("2026-12-17")).toBe("2026-12-17"); expect(centerDay("2026-12-17", "2026-11-30")).toBe("2026-11-30"); expect(centerDay("2026-12-17", "2027-01-01")).toBe("2026-12-17");
});
