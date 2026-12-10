import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { ErpSession } from "@/lib/auth/session";
import { listWarehouseJournalLotSlots, listWarehouseTransferJournal } from "@/lib/services/warehouse-transfer-journal-read";

const id = (n: number) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
const country = id(1), mainA = id(2), cityA = id(3), cityB = id(4), mainB = id(5), cityC = id(6);
const whA = id(9), whB = id(10), purchase = id(11), lot = id(12), tOriginal = id(21), tMove = id(22), tCancelled = id(23);
const session = (kind: "global" | "country" | "main" | "city", scopeId = country, warehouses: string[] = [], canUpdate = false) => ({
  isSuperAdmin: kind === "global", roles: kind === "country" ? ["country_admin"] : [],
  countryIds: kind === "country" ? [scopeId] : [country],
  countryBranchIds: kind === "main" ? [scopeId] : kind === "city" ? [scopeId === cityA ? mainA : mainB] : [],
  permissions: canUpdate ? ["purchases:read", "purchases:update"] : ["purchases:read"],
  cityBranchIds: kind === "city" ? [scopeId] : [],
  assignments: warehouses.length ? [{ warehouseIds: warehouses }] : [],
} as ErpSession);

function databaseTag(db: PGlite) {
  class Fragment {
    constructor(readonly compile: (params: unknown[]) => string) {}
    then<T>(resolve: (rows: Record<string, any>[]) => T, reject: (error: unknown) => never) {
      const params: unknown[] = [];
      return db.query<Record<string, any>>(this.compile(params), params).then((r) => resolve(r.rows), reject);
    }
  }
  // Distinguish SQL fragments from SQL values; all arguments are bound by Pg.
  const tag = (parts: TemplateStringsArray, ...values: unknown[]) => new Fragment((params) => parts.reduce((text, part, i) => {
    const value = values[i - 1];
    return text + (!i ? "" : value instanceof Fragment ? value.compile(params) : "$" + params.push(value)) + part;
  }, ""));
  return Object.assign(tag, { unsafe: (text: string) => new Fragment(() => text) }) as never;
}

describe("Warehouse transfer projections for both stock and P/S transfer journals", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create table countries(id uuid primary key);
      create table country_branches(id uuid primary key);
      create table city_branches(id uuid primary key);
      create table enterprise_accounts(id uuid primary key, code text, country_id uuid, country_branch_id uuid, city_branch_id uuid, deleted_at timestamptz);
      create table enterprise_account_warehouses(warehouse_id uuid, account_id uuid, is_primary bool);
      create table warehouses(id uuid primary key, warehouse_name text, account_id uuid, country_id uuid, deleted_at timestamptz, is_active boolean default true);
      create table local_purchases(id uuid primary key, country_id uuid, country_branch_id uuid, city_branch_id uuid, journal_serial_no text, manual_bill_no text, entry_serial int, deleted_at timestamptz);
      create table purchase_lots(id uuid primary key, local_purchase_id uuid, lot_ref text, goods_name text, unit_name text, country_id uuid, goods_id uuid);
      create table goods_transfers(id uuid primary key, local_purchase_id uuid, transfer_no text, lot_id uuid, source_warehouse_id uuid, dest_warehouse_id uuid, dest_country_id uuid, dest_country_branch_id uuid, dest_city_branch_id uuid, purpose text, status text, qty numeric, created_at timestamptz not null, completed_at timestamptz, transport jsonb);
      create table lot_stock(id uuid primary key, lot_id uuid, state text, warehouse_id uuid, qty numeric, location_label text, rack_bin text, reference_id uuid);
      create table lot_movements(id uuid primary key, transfer_id uuid, lot_id uuid, from_warehouse_id uuid, to_warehouse_id uuid, movement_type text, to_rack_bin text, to_state text, reference_no text, created_at timestamptz not null);
      create table purchase_lane_loads(id int);
      create table journal_stock_transfers(id int);
      create table roznamcha_entries(id int);
      create table ledger_entries(id int);
      insert into countries values ('${country}');
      insert into enterprise_accounts values ('${id(25)}','A','${country}','${mainA}','${cityA}',null), ('${id(26)}','B','${country}','${mainB}','${cityB}',null);
      insert into warehouses(id,warehouse_name,account_id,country_id,deleted_at) values ('${whA}','A','${id(25)}','${country}',null), ('${whB}','B','${id(26)}','${country}',null);
      insert into local_purchases values ('${purchase}','${country}','${mainA}','${cityA}','DEV-LP-48','PRIVATE-CONTRACT',48,null);
      insert into purchase_lots values ('${lot}','${purchase}','DEV-LOT','Walnut','Cartons','${country}','${id(70)}');
      insert into goods_transfers values
        ('${tOriginal}','${purchase}','GT-DEV-08','${lot}',null,'${whA}','${country}','${mainA}','${cityA}','own_warehouse','completed',2500,'2026-12-01','2026-12-01','{}'),
        ('${tMove}','${purchase}','GT-DEV-11','${lot}','${whA}','${whB}','${country}','${mainB}','${cityB}','dgt_warehouse','in_transit',1000,'2026-12-02',null,'{"vehicleNo":"TRUCK-DEV-11","dispatchDate":"2026-12-02","driverPhone":"PRIVATE-PHONE"}'),
        ('${tCancelled}','${purchase}','GT-DEV-12','${lot}','${whA}','${whB}','${country}','${mainB}','${cityB}','dgt_warehouse','cancelled',100,'2026-12-03',null,'{}');
      insert into lot_stock values
        ('${id(51)}','${lot}','available','${whA}',1500,null,'A1',null),
        ('${id(52)}','${lot}','in_transit',null,1000,'TRUCK-DEV-11','${tMove}','${tMove}');
      insert into lot_movements values
        ('${id(61)}','${tOriginal}','${lot}',null,'${whA}','warehouse_receipt','A1','available','GT-DEV-08','2026-12-01'),
        ('${id(62)}','${tMove}','${lot}','${whA}',null,'dispatch',null,'in_transit','GT-DEV-11','2026-12-02'),
        ('${id(64)}','${tOriginal}','${lot}','${whA}','${whA}','hold','A1','available','IGNORE-HOLD','2026-12-03');
      insert into roznamcha_entries values (1);
      insert into ledger_entries values (1),(2);
    `);
  }, 60_000);
  afterAll(() => db?.close());

  it("lists actual inbound dispatch without counting it at its destination, and offers receipt only to its authorized branch", async () => {
    const sql = databaseTag(db);
    const owner = await listWarehouseTransferJournal(sql, session("city", cityA), { q: "DEV-LP-48" });
    expect(owner.map((r) => [r.transfer_no, Number(r.in_transit_qty), r.status])).toEqual([
      ["GT-DEV-12", 0, "cancelled"], ["GT-DEV-11", 1000, "in_transit"], ["GT-DEV-08", 0, "completed"],
    ]);
    const actualTransit = await listWarehouseTransferJournal(sql, session("global"), { status: "in_transit" });
    expect(actualTransit).toHaveLength(1);
    expect(actualTransit[0]?.transfer_no).toBe("GT-DEV-11");
    const [countryTransit] = await listWarehouseTransferJournal(sql, session("country", country, [], true), { status: "in_transit" });
    expect(countryTransit).toMatchObject({ purchase_id: purchase, inbound_pending: false, can_receive: true });
    expect(owner.find((row) => row.transfer_no === "GT-DEV-11")).toMatchObject({ can_receive: false, inbound_pending: false });
    const scoped = await listWarehouseTransferJournal(sql, session("city", cityB, [], true), { status: "in_transit" });
    expect(scoped).toHaveLength(1);
    expect(scoped[0]).toMatchObject({
      transfer_no: "GT-DEV-11", bill_no: "DEV-LP-48", purchase_id: null, inbound_pending: true,
      can_receive: true, receiving_warehouse_id: whB, dispatch_date: "2026-12-02",
    });
    expect(Number(scoped[0].quantity)).toBe(1000);
    expect(Number(scoped[0].in_transit_qty)).toBe(0);
    expect(JSON.stringify(scoped)).not.toMatch(/PRIVATE|receipt_country|dest_id/);
    expect(await listWarehouseTransferJournal(sql, session("city", cityB, [], true), { q: "PRIVATE-CONTRACT" })).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("city", cityB, [], true), { sourceId: purchase })).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("city", cityB, [whA], true))).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("city", cityC, [], true))).toEqual([]);
    const [readOnly] = await listWarehouseTransferJournal(sql, session("city", cityB));
    expect(readOnly).toMatchObject({ inbound_pending: true, can_receive: false, receiving_warehouse_id: null, dispatch_date: null });
    const [mainReadOnly] = await listWarehouseTransferJournal(sql, session("main", mainB));
    expect(mainReadOnly).toMatchObject({ inbound_pending: true, can_receive: false });
    expect(await listWarehouseTransferJournal(sql, session("country", id(80)))).toEqual([]);
    const slots = await listWarehouseJournalLotSlots(sql, [lot, lot]);
    expect(slots.map((r) => [r.state, r.report_warehouse_id, r.transfer_no, Number(r.qty)]).sort()).toEqual([
      ["available", whA, "GT-DEV-08", 1500], ["in_transit", whA, "GT-DEV-11", 1000],
    ]);
  });

  it("does not offer inconsistent, unmatched, inactive or reassigned transfers, and handles an authorized Main Branch endpoint", async () => {
    const sql = databaseTag(db);
    const recipient = session("city", cityB, [], true);
    const incoming = () => listWarehouseTransferJournal(sql, recipient);
    await db.exec(`update lot_stock set qty=999 where id='${id(52)}'`);
    expect(await incoming()).toEqual([]);
    await db.exec(`update lot_stock set qty=1000 where id='${id(52)}'; update lot_movements set movement_type='hold' where id='${id(62)}'`);
    expect(await incoming()).toEqual([]);
    await db.exec(`update lot_movements set movement_type='dispatch' where id='${id(62)}'; update warehouses set is_active=false where id='${whB}'`);
    expect(await incoming()).toEqual([]);
    await db.exec(`update warehouses set is_active=true where id='${whB}'; update enterprise_accounts set city_branch_id=null where id='${id(26)}'`);
    expect(await incoming()).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("main", mainB, [], true))).toEqual([]);
    await db.exec(`update goods_transfers set dest_city_branch_id=null where id='${tMove}'`);
    const [receivingMain] = await listWarehouseTransferJournal(sql, session("main", mainB, [], true));
    expect(receivingMain).toMatchObject({ inbound_pending: true, can_receive: true, receiving_warehouse_id: whB });
    await db.exec(`update goods_transfers set dest_city_branch_id='${cityB}' where id='${tMove}';
      update enterprise_accounts set city_branch_id='${cityB}' where id='${id(26)}';
      update warehouses set account_id=null where id='${whB}';
      insert into enterprise_account_warehouses values ('${whB}','${id(26)}',true), ('${whB}','${id(25)}',true)`);
    expect(await incoming()).toEqual([]);
    await db.exec(`delete from enterprise_account_warehouses where warehouse_id='${whB}';
      update warehouses set account_id='${id(26)}' where id='${whB}';
      update local_purchases set journal_serial_no=null where id='${purchase}'`);
    expect((await incoming())[0]).toMatchObject({ bill_no: null, purchase_id: null });
    await db.exec(`update local_purchases set journal_serial_no='DEV-LP-48' where id='${purchase}'`);
  });

  it("after physical receipt shows just the scoped transfer, preserves 2500 cartons, and creates no new lane or accounting record", async () => {
    await db.exec(`
      update goods_transfers set status='completed', completed_at='2026-12-04' where id='${tMove}';
      update lot_stock set warehouse_id='${whB}', state='available', reference_id=null, rack_bin='B1' where id='${id(52)}';
      insert into lot_movements values
        ('${id(63)}','${tMove}','${lot}',null,'${whB}','warehouse_receipt','B1','available','GT-DEV-11','2026-12-04');
    `);
    const sql = databaseTag(db);
    for (const who of [session("city", cityB), session("main", mainB)]) {
      const history = await listWarehouseTransferJournal(sql, who);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ bill_no: "DEV-LP-48", purchase_id: null, transfer_no: "GT-DEV-11", unit_name: "Cartons", status: "completed" });
      expect(await listWarehouseTransferJournal(sql, who, { q: "PRIVATE-CONTRACT" })).toEqual([]);
      expect(await listWarehouseTransferJournal(sql, who, { sourceId: purchase })).toEqual([]);
    }
    expect(await listWarehouseTransferJournal(sql, session("city", cityC))).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("city", cityB, [whA]))).toEqual([]);
    expect(await listWarehouseTransferJournal(sql, session("country"), { status: "in_transit" })).toEqual([]);
    const slots = await listWarehouseJournalLotSlots(sql, [lot]);
    expect(slots.map((r) => [r.state, r.report_warehouse_id, r.transfer_no, Number(r.qty)]).sort()).toEqual([
      ["available", whA, "GT-DEV-08", 1500], ["available", whB, "GT-DEV-11", 1000],
    ]);
    const records = await db.query(`select (select count(*) from purchase_lane_loads)::int as lanes,
      (select count(*) from journal_stock_transfers)::int as journals,
      (select count(*) from roznamcha_entries)::int as vouchers,
      (select count(*) from ledger_entries)::int as ledger`);
    expect(records.rows).toEqual([{ lanes: 0, journals: 0, vouchers: 1, ledger: 2 }]);
  });
});
