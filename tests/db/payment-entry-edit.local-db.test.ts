// @vitest-environment node
/**
 * New and Edit payment entry against a real, EMPTY local Postgres with the ERP migrations applied (never Testing / Production):
 *   PAYMENT_E2E_DATABASE_URL=postgres://postgres@127.0.0.1:55432/t npx vitest run tests/db/payment-entry-edit.local-db.test.ts
 * Without that variable the file is skipped.
 */
import { randomUUID as id } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import postgres from "postgres";

const url = process.env.PAYMENT_E2E_DATABASE_URL || "";
const usable = /@(localhost|127\.0\.0\.1):/.test(url);
const user = vi.hoisted(() => ({ id: "55555555-5555-4555-8555-555555555555" }));
vi.mock("@/lib/auth/session", () => ({ ErpAuthError: class extends Error {}, requireErpSession: async () => ({ userId: user.id, isSuperAdmin: true, canViewFinancials: true }) }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: () => {}, authorizeLogistics: () => {} }));
vi.mock("@/lib/api/supabase", async (real) => ({ ...(await real<object>()), writeAuditLog: async () => {} }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/api/idempotency", async (real) => ({ ...(await real<object>()),
  acquireIdempotencyLock: async () => ({ acquired: true, isReplayed: false, idempotencyKey: "k", tenantHash: "t" }), commitIdempotencySuccess: async () => {}, releaseIdempotencyLock: async () => {} }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordNames: async (rows: unknown) => rows, localizeRecordGroups: async (groups: Array<{ records: unknown }>) => groups.map((g) => g.records) }));

const suite = describe.skipIf(!usable);
suite("payment entries on a real database", () => {
  let sql: ReturnType<typeof postgres>;
  let purchase: typeof import("@/app/api/erp/purchases/orders/[id]/payments/route");
  let sales: typeof import("@/app/api/erp/sales/orders/[id]/payments/route");
  const country = id(), branch = id(), bank = id(), supplier = id(), cash = id(), customer = id();
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    sql = postgres(url, { max: 2, onnotice: () => {} });
    purchase = await import("@/app/api/erp/purchases/orders/[id]/payments/route");
    sales = await import("@/app/api/erp/sales/orders/[id]/payments/route");
    const tag = id().slice(0, 6);
    await sql`insert into auth.users (id, email) values (${user.id}, 'qa@example.invalid') on conflict do nothing`;
    await sql`insert into profiles (id, full_name) values (${user.id}, 'QA User') on conflict do nothing`;
    await sql`insert into user_role_assignments (user_id, role) select ${user.id}, 'super_admin' where not exists (select 1 from user_role_assignments where user_id = ${user.id})`;
    await sql`insert into countries (id, name, currency_code, official_email, admin_email) values (${country}, ${"QA " + tag}, 'AED', 'a@example.invalid', 'b@example.invalid')`;
    await sql`insert into country_branches (id, country_id, name, code, local_currency, email) values (${branch}, ${country}, 'QA Main', ${"QA" + tag}, 'AED', 'c@example.invalid')`;
    for (const [ledger, name] of [[bank, "QA Bank"], [supplier, "QA Supplier"], [cash, "QA Cash"], [customer, "QA Customer"]]) {
      await sql`insert into ledgers (id, scope, code, name, currency, country_id, country_branch_id, is_active) values (${ledger}, 'main_branch', ${name.slice(3) + tag}, ${name}, 'AED', ${country}, ${branch}, true)`;
    }
    await sql`insert into banks (id, bank_name, account_number, country_id, is_active) values (${bank}, 'QA Master Bank', '000111222333', ${country}, true)`.catch(() => {});
  });
  afterAll(async () => { await sql?.end(); });

  const call = async (post: (r: NextRequest, c: never) => Promise<Response>, order: string, body: object) => {
    const res = await post(new NextRequest(`http://localhost/x/${order}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Idempotency-Key": id() }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: order }) } as never);
    return { status: res.status, body: await res.json() };
  };
  /** net effect of everything posted, per account */
  const net = async (ledger: string) => Number((await sql`select coalesce(sum(debit - credit), 0)::float8 as n from roznamcha_lines where ledger_id = ${ledger}`)[0].n);
  const entryOf = (extra: object = {}) => ({ category: "bank", bankName: "QA Bank", transferType: "mobile", number: "T-1", files: [], ...extra });

  describe("Purchase Booking in PKR, posted in AED", () => {
    let order = "", start: number[] = [];
    const pay = (bill: number, rate: number, extra: object = {}) => call(purchase.POST as never, order, {
      kind: "credit", entryDate: "2026-12-17", amount: Math.round(bill / rate * 10000) / 10000, purchaseAppliedAmount: bill, currencyCode: "AED", exchangeRate: 1 / rate,
      debitLedgerId: supplier, creditLedgerId: bank, entry: entryOf(), ...extra });
    const bill = async () => (await sql`select credit_amount::float8 as paid, remaining_due::float8 as due, payment_status::text as status from purchase_orders where id = ${order}`)[0];
    beforeEach(async () => {
      order = id();
      await sql`insert into purchase_orders (id, purchase_order_no, country_id, country_branch_id, currency_code, exchange_rate, order_total, total_goods_original, remaining_due, ledger_posting_status, form_data)
        values (${order}, ${"QA-" + order.slice(0, 8)}, ${country}, ${branch}, 'PKR', 78.3, 258620.6897, 20250000, 20250000, 'posted',
        ${sql.json({ form: { paymentType: "Credit", currencyType: "PKR", exchangeRate: 78.3, operator: "/" }, goodsEntries: [{ goodsName: "QA goods", qtyNo: 2160, totalAmount: 20250000, exchangeRate: 78.3, operator: "/" }] })})`;
      start = [await net(supplier), await net(bank), await net(cash)];
    });

    it("saves the details with the payment, and an edit replaces it exactly once in the books", async () => {
      const first = await pay(50000, 78.4);
      expect(first).toMatchObject({ status: 201 });
      expect(await bill()).toMatchObject({ paid: 50000, due: 20200000, status: "partial" });
      const old = first.body.data.paymentId as string;
      expect((await sql`select category, details from payment_entry_details where payment_id = ${old}`)[0]).toMatchObject({ category: "bank", details: { bankName: "QA Bank", transferType: "mobile", number: "T-1" } });

      // correct it: 75,000 in cash from another account
      const edited = await pay(75000, 78.3, { replacePaymentId: old, creditLedgerId: cash, entry: { category: "cash", receiverName: "QA Receiver", idType: "passport", idNumber: "AB1234567", files: [] } });
      expect(edited).toMatchObject({ status: 201 });
      expect(await bill()).toMatchObject({ paid: 75000, due: 20175000, status: "partial" });
      const base = Math.round(75000 / 78.3 * 10000) / 10000;
      expect(await net(supplier) - start[0]).toBeCloseTo(base, 3);
      expect(await net(bank) - start[1]).toBeCloseTo(0, 4); // the wrong account is back to where it was
      expect(await net(cash) - start[2]).toBeCloseTo(-base, 3);
      const rows = await sql`select p.id, p.deleted_at is null as live, r.status, r.entry_category, r.narration from purchase_order_payments p join roznamcha_entries r on r.id = p.roznamcha_entry_id where p.purchase_order_id = ${order} order by p.created_at`;
      expect(rows.map((r) => [r.live, r.status])).toEqual([[false, "cancelled"], [true, "posted"]]);
      expect(rows[1].entry_category).toBe("cash");
      expect(rows[1].narration).toContain("ID: •••• 4567");
      expect(rows[1].narration).not.toContain("AB1234567");
      expect((await sql`select replaces_payment_id from payment_entry_details where payment_id = ${edited.body.data.paymentId}`)[0].replaces_payment_id).toBe(old);

      // the same old payment cannot be corrected twice
      expect(await pay(1, 78.3, { replacePaymentId: old })).toMatchObject({ status: 409, body: { error: { code: "PAYMENT_EDIT_STALE" } } });
    });

    it("changes nothing at all when the corrected amount is refused", async () => {
      const first = await pay(50000, 78.3);
      const before = [await net(supplier), await net(bank)];
      const refused = await pay(20250001, 78.3, { replacePaymentId: first.body.data.paymentId });
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect([await net(supplier), await net(bank)]).toEqual(before);
      expect(await bill()).toMatchObject({ paid: 50000, due: 20200000 });
      expect((await sql`select count(*)::int as n from purchase_order_payments where purchase_order_id = ${order} and deleted_at is null`)[0].n).toBe(1);
    });

    it("reopens a bill whose closing payment is lowered", async () => {
      const full = await pay(20250000, 78.3);
      expect(await bill()).toMatchObject({ due: 0, status: "completed" });
      expect(await pay(20000000, 78.3, { replacePaymentId: full.body.data.paymentId })).toMatchObject({ status: 201 });
      expect(await bill()).toMatchObject({ paid: 20000000, due: 250000, status: "partial" });
      const [{ form_data: data }] = await sql`select form_data from purchase_orders where id = ${order}`;
      expect(data.workflow.lifecycleStatus).toBeUndefined();
    });

    it("refuses a file that somebody else uploaded", async () => {
      const key = `payment-entries/${id()}/${id()}.pdf`;
      expect(await pay(100, 78.3, { entry: entryOf({ files: [{ slot: "slip", key, name: "x.pdf", type: "application/pdf", size: 1 }] }) })).toMatchObject({ status: 403 });
      expect(await bill()).toMatchObject({ due: 20250000 });
    });
  });

  it("Remaining payment of a loading from a bank account", async () => {
    const order = id();
    await sql`insert into purchase_orders (id, purchase_order_no, country_id, country_branch_id, currency_code, exchange_rate, order_total, total_goods_original, remaining_due, ledger_posting_status, form_data)
      values (${order}, ${"QA-" + order.slice(0, 8)}, ${country}, ${branch}, 'USD', 3.675, 427218.75, 116250, 116250, 'posted',
      ${sql.json({ form: { paymentType: "Advance + Balance", advancePercent: 20, currencyType: "USD", exchangeRate: 3.675, operator: "*" }, goodsEntries: [{ goodsName: "QA goods", qtyNo: 2500, qtyKgs: 10.25, emptyKgs: 0.25, netWeight: 25000, grossWeight: 25625, divideWeight: 1000, coursePrice: 4650, totalAmount: 116250, exchangeRate: 3.675, op: "*" }] })})`;
    const pay = (kind: string, usd: number, creditLedgerId: string, entry: object, typeDetails: object = {}) => call(purchase.POST as never, order, { kind, entryDate: "2027-01-01", amount: Math.round(usd * 36750) / 10000, purchaseAppliedAmount: usd,
      currencyCode: "AED", exchangeRate: 3.675, debitLedgerId: supplier, creditLedgerId, entry, typeDetails });
    const receiver = { category: "cash", receiverName: "QA", files: [] };
    expect(await pay("advance", 23250, cash, receiver)).toMatchObject({ status: 201 });
    expect(await pay("advance", 75000, cash, receiver)).toMatchObject({ status: 201 });
    // the advance opened an empty loading; the loading screen fills that same record (PATCH), as for the first loading of every bill
    const [{ id: load }] = await sql`select id::text as id from purchase_loading_records where purchase_order_id = ${order} and deleted_at is null`;
    const { PATCH } = await import("@/app/api/erp/purchases/loading-records/[id]/route");
    const fill = async (quantity: number) => (await PATCH(new NextRequest("http://localhost/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      containerNumber: "QA-1", loadingStatus: "loaded", loadedQuantity: quantity, netWeight: quantity * 10, grossWeight: quantity * 10.25,
      reportPayload: { loadedQuantity: quantity, goodsEntries: [{ goodsName: "QA goods", quantity }] } }) }), { params: Promise.resolve({ id: load }) })).status;
    expect(await fill(2501)).toBe(409); // more than was booked
    expect(await fill(2500)).toBe(200);
    expect((await sql`select loaded_quantity::float8 as q, total_quantity::float8 as t from purchase_loading_records where id = ${load}`)[0]).toMatchObject({ q: 2500, t: 2500 });
    // loadings saved before the fix still hold 0 in the column: they must be payable too
    await sql`update purchase_loading_records set loaded_quantity = 0, total_quantity = 0 where id = ${load}`;
    const start = [await net(supplier), await net(bank)];
    const paid = await pay("remaining", 15000, bank, entryOf({ transferType: "bank", paymentDate: "2027-01-01" }), { loadingRecordId: load });
    expect(paid).toMatchObject({ status: 201 });
    expect(await net(supplier) - start[0]).toBeCloseTo(55125, 3);
    expect(await net(bank) - start[1]).toBeCloseTo(-55125, 3);
    const [now] = await sql`select remaining_paid::float8 as paid, remaining_due::float8 as due, payment_status::text as status from purchase_orders where id = ${order}`;
    expect(now).toMatchObject({ paid: 15000, due: 3000, status: "partial" });
  });

  it("Local Purchase: new, edit and the balance", async () => {
    const order = id();
    await sql`insert into local_purchases (id, manual_bill_no, goods_name, supplier_name, country_id, country_branch_id, purchase_currency, exchange_rate, final_cost, purchase_cost, payment_mode)
      values (${order}, ${"LP-" + order.slice(0, 6)}, 'QA goods', 'QA Supplier', ${country}, ${branch}, 'AED', 1, 1000, 1000, 'Credit')`;
    const start = [await net(supplier), await net(bank)];
    const pay = (amount: number, extra: object = {}) => call(purchase.POST as never, order, { kind: "credit", entryDate: "2026-12-17", amount, currencyCode: "AED", exchangeRate: 1, debitLedgerId: supplier, creditLedgerId: bank, entry: entryOf(), ...extra });
    const due = async () => Number((await sql`select remaining_balance from local_purchases where id = ${order}`)[0].remaining_balance);
    const first = await pay(1000);
    expect(first).toMatchObject({ status: 201 });
    expect(await due()).toBe(0);
    const edited = await pay(400, { replacePaymentId: first.body.data.paymentId });
    expect(edited).toMatchObject({ status: 201 });
    expect(await due()).toBe(600);
    expect(await net(supplier) - start[0]).toBeCloseTo(400, 4);
    expect(await net(bank) - start[1]).toBeCloseTo(-400, 4);
    expect((await pay(601)).status).toBeGreaterThanOrEqual(400);
    expect(await pay(600)).toMatchObject({ status: 201 });
    expect(await due()).toBe(0);
  });

  it("Sales: receipt in the bill currency, edit, and the balance", async () => {
    const order = id();
    await sql`insert into sales_orders (id, sales_order_no, customer_name, country_id, country_branch_id, currency_code, exchange_rate, order_total, paid_amount, remaining_amount, ledger_posting_status, payment_status, customer_ledger_id, form_data)
      values (${order}, ${"S-" + order.slice(0, 8)}, 'QA Customer', ${country}, ${branch}, 'USD', 3.67, 3670, 0, 1000, 'posted', 'pending', ${customer},
      ${sql.json({ form: { paymentType: "Credit", totalAmount: 1000 }, transferTrace: { debitLedgerId: customer, settlement: { originalCurrency: "USD", originalAmount: 1000, finalCurrency: "AED", finalAmount: 3670, exchangeRate: 3.67, operator: "*" } } })})`;
    const start = [await net(customer), await net(cash), await net(bank)];
    const cashEntry = { category: "cash", receiverName: "QA Payer", receiverMobile: "0500000000", files: [] };
    const receive = (usd: number, extra: object = {}) => call(sales.POST as never, order, { kind: "credit", linkedBalanceReceipt: true, receiptDetails: { channel: "cash", partyName: "QA Payer", mobile: "0500000000" }, entry: cashEntry,
      receiptInput: { currency: "USD", amount: usd }, debitLedgerId: cash, creditLedgerId: customer, currencyCode: "AED", exchangeRate: 3.67, amount: Math.round(usd * 367) / 100, entryDate: "2026-12-17", referenceNo: "R-" + usd, typeDetails: { paymentMethod: "cash" }, ...extra });
    const bill = async () => (await sql`select paid_amount::float8 as paid, remaining_amount::float8 as due, payment_status as status from sales_orders where id = ${order}`)[0];
    const first = await receive(1000);
    expect(first).toMatchObject({ status: 201 });
    expect(await bill()).toMatchObject({ paid: 1000, due: 0, status: "completed" });
    const exchange = { category: "exchange", senderName: "QA Sender", receiverName: "QA Branch", through: "QA Exchange", number: "X-9", files: [] };
    const edited = await receive(300, { replacePaymentId: first.body.data.paymentId, entry: exchange, receiptDetails: { channel: "transfer" }, debitLedgerId: bank });
    expect(edited).toMatchObject({ status: 201 });
    expect(await bill()).toMatchObject({ paid: 300, due: 700, status: "partially_paid" });
    expect(await net(customer) - start[0]).toBeCloseTo(-1101, 4);
    expect(await net(cash) - start[1]).toBeCloseTo(0, 4);
    expect(await net(bank) - start[2]).toBeCloseTo(1101, 4);
    expect((await receive(701)).status).toBeGreaterThanOrEqual(400);
    const list = await sales.GET(new NextRequest(`http://localhost/x?lang=en`), { params: Promise.resolve({ id: order }) } as never);
    const { data } = await list.json();
    expect(data.payments).toHaveLength(1);
    expect(data.payments[0]).toMatchObject({ entry: { category: "exchange", senderName: "QA Sender" }, debit_account: { name: "QA Bank" }, credit_account: { name: "QA Customer" } });
  });
});
