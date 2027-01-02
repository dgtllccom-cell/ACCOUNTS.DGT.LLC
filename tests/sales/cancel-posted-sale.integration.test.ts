import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";

// The ledger reversal and the lot stock move have their own tests; here they are recorded, so this test checks the cancel
// itself: which journals are reversed (each once), which receipts are cancelled, and what happens to the bill.
const reversed: string[] = [];
vi.mock("@/lib/payments/entry-store", () => ({
  reversePaymentJournal: vi.fn(async (sql: any, o: { journalId: string }) => {
    reversed.push(o.journalId);
    await sql`insert into roznamcha_reversals(original_roznamcha_entry_id) values (${o.journalId}::uuid)`;
    return "rev-" + o.journalId;
  }),
}));
const returned: string[] = [];
vi.mock("@/lib/services/goods-transfer-service", () => ({
  returnPlainLotSale: vi.fn(async (_tx: any, o: { salesOrderId: string }) => { returned.push(o.salesOrderId); return [{ lotId: "lot", lotRef: "LOT-1", qty: 2100 }]; }),
  releaseSaleReservations: vi.fn(async () => 0),
}));

import { cancelBlockers, cancelPostedSale } from "@/lib/sales/cancel-posted-sale";

const id = (n: number) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
const so1 = id(1), so3 = id(3), soJournal = id(4);
const transferJ = id(11), chequeJ1 = id(12), chequeJ2 = id(13), so3Transfer = id(14), alreadyReversed = id(15);

function databaseTag(db: PGlite) {
  class Fragment {
    constructor(readonly compile: (params: unknown[]) => string) {}
    then<T>(resolve: (rows: Record<string, any>[]) => T, reject: (error: unknown) => never) {
      const params: unknown[] = [];
      return db.query<Record<string, any>>(this.compile(params), params).then((r) => resolve(r.rows), reject);
    }
  }
  const tag = (parts: TemplateStringsArray, ...values: unknown[]) => new Fragment((params) => parts.reduce((text, part, i) => {
    const value = values[i - 1];
    return text + (!i ? "" : value instanceof Fragment ? value.compile(params) : "$" + params.push(value)) + part;
  }, ""));
  return Object.assign(tag, { unsafe: (text: string) => new Fragment(() => text) }) as never;
}

describe("Cancel a posted Local Sales bill", () => {
  let db: PGlite;
  let sql: any;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create table sales_orders(id uuid primary key, sales_order_no text, sales_status text, payment_status text, ledger_posting_status text,
        paid_amount numeric, remaining_amount numeric, form_data jsonb, deleted_at timestamptz, updated_at timestamptz);
      create table sales_order_payments(id uuid primary key, sales_order_id uuid, roznamcha_entry_id uuid, status text, created_at timestamptz default now(), deleted_at timestamptz);
      create type document_status as enum ('draft', 'posted', 'cancelled');
      create table roznamcha_entries(id uuid primary key, source_transaction_id uuid, status document_status, deleted_at timestamptz);
      create table roznamcha_reversals(original_roznamcha_entry_id uuid);
      insert into sales_orders values
        ('${so1}','SO-00000001','confirmed','partially_paid','posted',367517,0.5,'{"stockDeductionAudit":{"deducted":true,"plainLots":true}}',null,null),
        ('${so3}','SO-00000003','confirmed','pending','posted',0,450018,'{"stockDeducted":false}',null,null),
        ('${soJournal}','SO-00000009','confirmed','pending','posted',0,10,'{"stockDeductionAudit":{"deducted":true,"stockJournal":true}}',null,null);
      insert into roznamcha_entries values ('${transferJ}','${so1}','posted',null), ('${chequeJ1}',null,'posted',null), ('${chequeJ2}',null,'posted',null),
        ('${so3Transfer}','${so3}','posted',null), ('${alreadyReversed}',null,'posted',null);
      insert into sales_order_payments(id, sales_order_id, roznamcha_entry_id, status) values
        ('${id(21)}','${so1}','${transferJ}','posted'), ('${id(22)}','${so1}','${chequeJ1}','posted'), ('${id(23)}','${so1}','${chequeJ2}','posted'),
        ('${id(24)}','${so1}','${alreadyReversed}','posted'), ('${id(25)}','${so3}','${so3Transfer}','posted');
      insert into roznamcha_reversals values ('${alreadyReversed}');
    `);
    sql = databaseTag(db);
  });
  afterAll(async () => { await db.close(); });

  it("reverses every journal of the bill once, cancels its receipts and removes the bill", async () => {
    const r = await cancelPostedSale(sql, { salesOrderId: so1, userId: id(99), reason: "Wrong customer account" });
    expect(new Set(r.reversedJournals)).toEqual(new Set([transferJ, chequeJ1, chequeJ2]));
    expect(reversed).not.toContain(alreadyReversed); // reversed before: never twice
    expect(r.cancelledPayments).toHaveLength(4);
    expect(returned).toEqual([so1]);
    const [o] = (await db.query<any>(`select * from sales_orders where id = '${so1}'`)).rows;
    expect(o.sales_status).toBe("cancelled");
    expect(o.deleted_at).not.toBeNull();
    expect(Number(o.paid_amount)).toBe(0);
    expect(o.form_data.cancellation.reason).toBe("Wrong customer account");
    const live = (await db.query<any>(`select * from sales_order_payments where sales_order_id = '${so1}' and deleted_at is null`)).rows;
    expect(live).toHaveLength(0);
  });

  it("leaves the other bill untouched and can cancel it on its own", async () => {
    const before = (await db.query<any>(`select deleted_at from sales_orders where id = '${so3}'`)).rows[0];
    expect(before.deleted_at).toBeNull();
    const r = await cancelPostedSale(sql, { salesOrderId: so3, userId: id(99), reason: "Wrong customer account" });
    expect(r.reversedJournals).toEqual([so3Transfer]);
  });

  it("refuses a second cancel, a missing reason and a Stock Journal issue", async () => {
    await expect(cancelPostedSale(sql, { salesOrderId: so1, userId: id(99), reason: "again" })).rejects.toThrow(/cannot be cancelled/);
    await expect(cancelPostedSale(sql, { salesOrderId: so3, userId: id(99), reason: "x" })).rejects.toThrow(/reason/);
    await expect(cancelPostedSale(sql, { salesOrderId: soJournal, userId: id(99), reason: "test reason" })).rejects.toThrow(/cannot be cancelled/);
    expect(cancelBlockers({ form_data: { stockDeductionAudit: { deducted: true } } })).toContain("legacy_stock_deduction");
  });
});
