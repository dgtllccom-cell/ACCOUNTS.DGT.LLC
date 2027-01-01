import { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({ sql: null as any }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: async (fn: any) => fn(state.sql), withReadPg: async (fn: any) => fn(state.sql) }));
vi.mock("@/lib/services/ledger-report-service", () => ({ ledgerReportService: { listLedgers: async () => [{ ledgerId: "d", accountCode: "ACC-44", accountPhone: "+971", ledgerCurrency: "AED" }] } }));
import { loadBookingTransferHistory } from "@/lib/services/booking-transfer-history-service";

const PO = "00000000-0000-0000-0000-000000000001", RE = "00000000-0000-0000-0000-0000000000a1", U = "00000000-0000-0000-0000-0000000000b1", BE = "00000000-0000-0000-0000-0000000000c1";
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create type payment_kind as enum ('advance','remaining','credit','booking'); create type document_status as enum ('draft','posted','cancelled');
    create table profiles (id uuid primary key, full_name text);
    create table purchase_orders (id uuid primary key, country_id uuid, created_at timestamptz default '2026-12-08', created_by uuid, form_data jsonb, ledger_posting_status document_status, is_edited_since_transfer boolean, currency_code text,
      super_admin_serial_number text, country_transaction_serial_number text, branch_transaction_serial_number text, deleted_at timestamptz);
    create table roznamcha_entries (id uuid primary key, posted_at timestamptz, created_by uuid, status document_status, source_transaction_type text, country_id uuid, super_admin_serial_number text, country_transaction_serial_number text, branch_transaction_serial_number text, deleted_at timestamptz);
    create table roznamcha_lines (roznamcha_entry_id uuid, debit numeric(18,4) default 0, credit numeric(18,4) default 0);
    create table ledgers (id uuid primary key, name text, code text);
    create table purchase_order_payments (id uuid primary key default gen_random_uuid(), purchase_order_id uuid, kind payment_kind, status document_status, entry_date date, amount numeric(18,4), currency_code text, original_currency_code text, applied_purchase_amount numeric(18,4), base_currency_amount numeric(18,4), roznamcha_entry_id uuid, created_at timestamptz default now(), deleted_at timestamptz, debit_ledger_id uuid, credit_ledger_id uuid);
    create table purchase_loading_records (id uuid primary key default gen_random_uuid(), purchase_order_id uuid, loading_record_no text, container_number text, loading_status text, loaded_at timestamptz, loaded_quantity numeric(18,4) default 0, received_quantity numeric(18,4) default 0, received_at timestamptz, created_at timestamptz default now(), deleted_at timestamptz);
    create table bill_expenses (id uuid primary key, source_table text, source_id uuid, deleted_at timestamptz); create table expenses_bills (id uuid primary key default gen_random_uuid(), bill_expense_id uuid, deleted_at timestamptz);
    insert into profiles values ('${U}','Owner');
    insert into purchase_orders values ('${PO}',null,'2026-12-08','${U}','{"form":{}}','posted',false,'USD','G1','C1','B1',null);
    insert into roznamcha_entries values ('${RE}','2026-12-09T10:00Z','${U}','posted','purchase_booking_transfer',null,'G9','C9','B9',null);
    insert into roznamcha_lines values ('${RE}',100,0),('${RE}',0,100);
    insert into purchase_order_payments (purchase_order_id,kind,status,entry_date,amount,currency_code,applied_purchase_amount,base_currency_amount,roznamcha_entry_id) values
      ('${PO}','booking','posted','2026-12-09',100,'USD',null,367.5,'${RE}'), ('${PO}','advance','posted','2026-12-10',367.5,'AED',100,367.5,null), ('${PO}','remaining','posted','2026-12-11',36.75,'AED',null,36.75,null),
      ('${PO}','remaining','posted','2026-12-12',5,'USD',null,18.38,null), ('${PO}','advance','cancelled','2026-12-13',9,'USD',null,33,null);
    insert into purchase_loading_records (purchase_order_id,loading_record_no,container_number,loading_status,loaded_quantity,received_quantity,created_at) values
      ('${PO}','L1','C1','received',10,10,'2026-12-10'), ('${PO}','L2','C2','loaded',5,0,'2026-12-11'), ('${PO}','L3','C3','cancelled',7,7,'2026-12-12');
    insert into bill_expenses values ('${BE}','purchase_orders','${PO}',null); insert into expenses_bills (bill_expense_id) values ('${BE}'),('${BE}');`);
  // the postgres.js tag, for plain values only
  state.sql = async (parts: TemplateStringsArray, ...values: unknown[]) => (await db.query(parts.reduce((q, p, i) => q + p + (i < values.length ? `$${i + 1}` : ""), ""), values)).rows;
});

it("reads one bill's posting, payments, loadings and expenses, and never guesses an applied amount", async () => {
  const h = (await loadBookingTransferHistory({ session: {} as never, orderId: PO, debitId: "d", creditId: "c", lang: "en" }))!;
  expect(h).toMatchObject({ evidence: "verified", createdBy: "Owner", editedAfterTransfer: false, lastAdvanceOn: "2026-12-10", lastPaymentOn: "2026-12-12", expenseBills: 2, billSerials: { superAdmin: "G1", country: "C1", branch: "B1" }, posting: { postedBy: "Owner", branchSerial: "B9" } });
  expect(h.payments.map((p) => [p.kind, p.applied, p.base])).toEqual([["advance", 100, 367.5], ["remaining", null, 36.75], ["remaining", 5, 18.38]]);
  expect(h.loadings.map((l) => [l.no, l.quantity, l.received])).toEqual([["L1", 10, true], ["L2", 5, false]]);
  expect(h.accounts.debit?.phone).toBe("+971");
  expect(h.accounts.credit).toBeNull(); // outside the user's scope
});

it("the payment list's loading summary leaves cancelled loadings out", async () => {
  const route = readFileSync("app/api/erp/purchases/orders/route.ts", "utf8");
  const summary = route.match(/LEFT JOIN LATERAL \(\s*(SELECT count\(\*\)::int AS loading_record_count[\s\S]*?)\) lr ON true/)![1];
  const { rows } = await db.query<any>(`select lr.* from purchase_orders po left join lateral (${summary}) lr on true`);
  expect(rows[0]).toMatchObject({ received_loading_count: 1 });
  expect(rows[0].loading_quantities.map(Number)).toEqual([10, 5]);
});
