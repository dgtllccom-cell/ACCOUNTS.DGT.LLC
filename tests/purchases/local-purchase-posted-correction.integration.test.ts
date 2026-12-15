import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: () => undefined }));

import { localPurchaseUpdateSchema } from "@/lib/purchases/local-purchase-update-schema";
import { correctPostedLocalPurchase } from "@/lib/services/local-purchase-correction";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [bill, country, branch, buy, pay, other, roz, lot, warehouse, admin] = [1, 2, 3, 11, 12, 13, 21, 31, 41, 91].map(id);
const session = { userId: admin, isSuperAdmin: true, roles: ["super_admin"], countryIds: [], countryBranchIds: [], cityBranchIds: [] } as never;

describe("correcting a posted local purchase", () => {
  const db = new PGlite();
  const run = (q: any) => async (parts: TemplateStringsArray, ...args: unknown[]) =>
    (await q.query(parts.reduce((s, part, i) => s + part + (i < args.length ? `$${i + 1}` : ""), ""), args)).rows;
  const txOf = (q: any) => Object.assign(run(q), { json: (v: unknown) => JSON.stringify(v) });
  const read = run(db);

  const input = (over: Record<string, unknown> = {}) => localPurchaseUpdateSchema.parse({
    purchaseAccountNo: "BUY", salesAccountNo: "PAY", goodsName: "Walnut Kernel", quantityName: "Cartons", quantityKgs: 100, totalGrossWeight: 1100,
    emptyKgs: 100, netWeight: 1000, divideKgs: 1, numbers: 100, purchaseRate: 1, purchaseCurrency: "AED", localCurrency: "AED", exchangeRate: 1,
    purchaseCost: 1000, finalCost: 1000,
    lineItems: [{ id: "L1", goodsName: "Walnut Kernel", numbers: 100, netWeight: 1000, totalGrossWeight: 1100, finalCost: 1000 }],
    ...over,
  });
  const line = (qty: number, cost: number) => ({ quantityKgs: qty, numbers: qty, finalCost: cost, purchaseCost: cost,
    lineItems: [{ id: "L1", goodsName: "Walnut Kernel", numbers: qty, netWeight: qty * 10, totalGrossWeight: qty * 11, finalCost: cost }] });
  const correct = async (over: Record<string, unknown> = {}, version?: string) => {
    const [row] = await read`select updated_at::text as v from local_purchases`;
    return db.transaction((t) => correctPostedLocalPurchase(txOf(t), { session, purchaseId: bill, input: input(over), reason: "typing mistake", expectedUpdatedAt: version ?? (row as any).v }));
  };
  const balances = async () => Object.fromEntries((await read`select code, debit_total::float8 as dr, credit_total::float8 as cr, current_balance::float8 as bal from ledgers order by code`)
    .map((r: any) => [r.code, [r.dr, r.cr, r.bal]]));
  const count = async (table: string) => Number(((await db.query(`select count(*) as n from ${table}`)).rows[0] as any).n);

  beforeAll(async () => {
    const money = "goods_id uuid, purchase_account_no text, sales_account_no text, broker_account_no text, contract_no text, brand text, size text, chassis_code text, lot_no text, goods_name text, supplier_name text, supplier_person_id uuid, payment_mode text, shipping_mode text, origin_country_id uuid, origin_country_name text, advance_percentage numeric, advance_amount numeric, remaining_balance numeric, transfer_date date, truck_no text, driver_name text, quantity_name text, quantity_kgs numeric, total_gross_weight numeric, empty_kgs numeric, net_weight numeric, divide_kgs numeric, numbers numeric, rate_type text, purchase_rate numeric, purchase_currency text, exchange_rate numeric, local_currency text, purchase_cost numeric, apply_tax text, tax_type text, tax_percentage numeric, tax_amount numeric, final_cost numeric, line_items jsonb, extra_charges jsonb, loading_details jsonb, loading_date date, remarks text";
    await db.exec(`
      create type ledger_scope as enum ('super_admin','country','main_branch','city_branch');
      create function assert_financial_period_open(ledger_scope, uuid, uuid, uuid, date) returns void language sql as 'select';
      create table local_purchases(id uuid primary key, status text, roznamcha_entry_id uuid, journal_entry_id uuid, inter_country_trade_id uuid,
        journal_serial_no text, country_id uuid, country_branch_id uuid, city_branch_id uuid, warehouse_id uuid, updated_at timestamptz default now(), deleted_at timestamptz, ${money});
      create table ledgers(id uuid primary key, code text, name text, account_id uuid, enterprise_account_id uuid, country_id uuid, country_branch_id uuid, city_branch_id uuid, debit_total numeric default 0, credit_total numeric default 0, current_balance numeric default 0, deleted_at timestamptz, updated_at timestamptz);
      create table city_branches(id uuid, country_id uuid, country_branch_id uuid); create table country_branches(id uuid, country_id uuid);
      create table accounts(id uuid, code text, deleted_at timestamptz); create table enterprise_accounts(id uuid, code text, account_number text, name text, status text default 'active', current_balance numeric, deleted_at timestamptz, updated_at timestamptz);
      create table roznamcha_entries(id uuid primary key, type text, status text, country_id uuid, country_branch_id uuid, city_branch_id uuid, entry_date date, narration text, base_currency_amount numeric, deleted_at timestamptz, updated_at timestamptz);
      create table roznamcha_lines(id uuid primary key default gen_random_uuid(), roznamcha_entry_id uuid, ledger_id uuid, account_id uuid, enterprise_account_id uuid, description text, debit numeric, credit numeric, usd_rate numeric, usd_amount numeric);
      create table roznamcha_reversals(original_roznamcha_entry_id uuid);
      create table purchase_order_payments(local_purchase_id uuid, amount numeric, deleted_at timestamptz);
      create table journal_stock_transfers(local_purchase_id uuid, deleted_at timestamptz); create table stock_treatments(local_purchase_id uuid, deleted_at timestamptz);
      create table audit_logs(actor_id uuid, action text, entity_table text, entity_id uuid, before jsonb, after jsonb);
      create table purchase_lots(id uuid primary key, lot_ref text, local_purchase_id uuid, line_key text, goods_id uuid, goods_name text, brand text, size text, qty_purchased numeric, net_weight_kg numeric, gross_weight_kg numeric, currency_code text, local_currency text, exchange_rate numeric, original_cost numeric, landed_cost numeric, unit_cost numeric, purchase_ledger_id uuid, payable_ledger_id uuid, updated_at timestamptz);
      create table lot_stock(id uuid primary key default gen_random_uuid(), lot_id uuid, state text, warehouse_id uuid, location_label text, rack_bin text, qty numeric check (qty >= 0), updated_at timestamptz);
      create table lot_movements(lot_id uuid, movement_type text, to_state text, qty numeric, to_warehouse_id uuid, reference_type text, reference_id uuid, reference_no text, notes text, created_by uuid);
    `);
    // the real trigger rule from the migration that ships with this change
    await db.exec(readFileSync("supabase/migrations/20261273_local_purchase_posted_correction.sql", "utf8"));
    await db.exec(`
      create trigger t before update on purchase_lots for each row execute function purchase_lots_immutable_qty();
      insert into ledgers(id,code,country_id,debit_total,credit_total,current_balance) values
        ('${buy}','BUY','${country}',1000,0,1000), ('${pay}','PAY','${country}',0,1000,-1000), ('${other}','OTHER','${country}',0,0,0);
      insert into roznamcha_entries(id,type,status,country_id,country_branch_id,entry_date) values ('${roz}','branch','posted','${country}','${branch}','2026-12-01');
      insert into roznamcha_lines(roznamcha_entry_id,ledger_id,debit,credit,usd_rate) values ('${roz}','${buy}',1000,0,1), ('${roz}','${pay}',0,1000,1);
      insert into local_purchases(id,status,roznamcha_entry_id,country_id,country_branch_id,purchase_account_no,sales_account_no,goods_name,local_currency,final_cost,numbers)
        values ('${bill}','posted','${roz}','${country}','${branch}','BUY','PAY','Walnut Kernel','AED',1000,100);
      insert into purchase_lots(id,lot_ref,local_purchase_id,line_key,goods_name,qty_purchased,original_cost,landed_cost) values ('${lot}','LOT-1','${bill}','L1','Walnut Kernel',100,1000,1000);
      insert into lot_stock(lot_id,state,location_label,rack_bin,qty) values ('${lot}','available','Store','',60), ('${lot}','loading','Truck','',40);
    `);
  }, 120000);
  afterAll(() => db.close());

  it("moves the difference on the same entry, ledgers and lot, without a second posting", async () => {
    await correct(line(120, 1500));
    expect(await count("roznamcha_entries")).toBe(1);
    expect(await count("roznamcha_lines")).toBe(2);
    expect(await count("purchase_lots")).toBe(1);
    expect(await balances()).toEqual({ BUY: [1500, 0, 1500], OTHER: [0, 0, 0], PAY: [0, 1500, -1500] });
    expect((await read`select sum(qty)::float8 as q from lot_stock`)[0]).toEqual({ q: 120 });
    expect((await read`select qty_purchased::float8 as q, landed_cost::float8 as c from purchase_lots`)[0]).toEqual({ q: 120, c: 1500 });
    expect(await count("audit_logs")).toBe(1);
  });

  it("moves the old amount off the old account when the account changes", async () => {
    await correct({ ...line(120, 1500), salesAccountNo: "OTHER" });
    expect(await balances()).toEqual({ BUY: [1500, 0, 1500], OTHER: [0, 1500, -1500], PAY: [0, 0, 0] });
  });

  it("changes nothing when the request is stale, reduces below moved stock, or changes currency", async () => {
    const before = await balances();
    await expect(correct(line(100, 1000), "2020-01-01T00:00:00Z")).rejects.toMatchObject({ code: "LP_CHANGED" });
    await expect(correct({ ...line(30, 300), salesAccountNo: "OTHER" })).rejects.toMatchObject({ code: "LP_MOVED_QTY" });
    await expect(correct({ ...line(120, 1500), localCurrency: "PKR", purchaseCurrency: "PKR" })).rejects.toMatchObject({ code: "LP_CURRENCY" });
    expect(await balances()).toEqual(before);
    expect((await read`select sum(qty)::float8 as q from lot_stock`)[0]).toEqual({ q: 120 });
    expect(await count("audit_logs")).toBe(2);
  });

  it("is refused for a branch user", async () => {
    const branchUser = { userId: admin, isSuperAdmin: false, roles: ["branch_user"], countryIds: [country], countryBranchIds: [branch], cityBranchIds: [id(5)] } as never;
    await expect(db.transaction((t) => correctPostedLocalPurchase(txOf(t), { session: branchUser, purchaseId: bill, input: input(), reason: "no", expectedUpdatedAt: "2026-01-01" })))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses an account that is not active with a clear reason, and changes nothing", async () => {
    const before = await balances();
    await db.exec(`insert into enterprise_accounts(id,code,account_number,name,status) values ('${id(77)}','DEAD','DEAD','Closed account','blocked');
      insert into ledgers(id,code,country_id,enterprise_account_id) values ('${id(78)}','DEAD','${country}','${id(77)}');`);
    await expect(correct({ ...line(120, 1500), salesAccountNo: "DEAD" })).rejects.toMatchObject({ code: "LP_ACCOUNT_INACTIVE" });
    await db.exec(`delete from ledgers where id = '${id(78)}'`);
    expect(await balances()).toEqual(before);
  });

  it("still forbids a quantity change outside a correction", async () => {
    await expect(db.query("update purchase_lots set qty_purchased = 1")).rejects.toThrow(/permanent/);
  });
});
