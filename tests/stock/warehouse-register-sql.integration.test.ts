// No preview/live DATABASE_URL is used; an in-memory PostgreSQL engine executes the actual route SQL.
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { GET as list } from "@/app/api/erp/stock/warehouse-account-register/route";
import { GET as detail } from "@/app/api/erp/stock/warehouse-account-register/[warehouseId]/route";

const store = vi.hoisted(() => ({ sql: null as any, session: {} as any }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => store.session }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (fn: any) => fn(store.sql) }));
vi.mock("@/lib/permissions/middleware", () => ({
  isGlobalSession: (session: any) => session.isSuperAdmin,
  hasRolePermission: (session: any, resource: string, action: string) => session.permissions.includes(resource + ":" + action),
}));
vi.mock("@/lib/api/scope-middleware", () => ({
  authorizeApiScope: (session: any) => { if (!session.permissions.includes("inventory:read")) throw Object.assign(new Error("Permission denied"), { status: 403 }); },
  sessionSqlScope: (session: any) => session.isSuperAdmin ? { kind: "all" } :
    session.cityBranchIds?.length ? { kind: "cityBranch", ids: session.cityBranchIds } :
    { kind: "country", ids: session.countryIds },
  sqlScopeCondition: (sql: any, scope: any, alias: string, options?: { prefix?: string }) => {
    if (scope.kind === "all") return sql`TRUE`;
    const column = scope.kind === "cityBranch" ? "city_branch_id" : "country_id";
    return sql`${sql.unsafe(alias + "." + (options?.prefix ?? "") + column)} = ANY(${scope.ids}::uuid[])`;
  },
}));

function databaseTag(db: any) {
  class Fragment {
    constructor(readonly compile: (params: unknown[]) => string) {}
    then<T>(resolve: (rows: any[]) => T, reject: (error: unknown) => never) {
      const params: unknown[] = [];
      return db.query(this.compile(params), params).then((r: any) => resolve(r.rows), reject);
    }
  }
  const tag = (parts: TemplateStringsArray, ...values: unknown[]) => new Fragment((params) => parts.reduce((text, part, i) => {
    const value = values[i - 1];
    return text + (!i ? "" : value instanceof Fragment ? value.compile(params) : "$" + params.push(value)) + part;
  }, ""));
  return Object.assign(tag, { unsafe: (text: string) => new Fragment(() => text) });
}

const id = (n: number) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
const c = id(1), main = id(2), city = id(3), a = id(10), b = id(11), way = id(21), lot = id(30), buy = id(40), g = id(50), profile = id(60);
let db: any;
describe("Warehouse Account Register SQL (isolated PostgreSQL)", () => {
  beforeAll(async () => {
    db = new PGlite();
    store.sql = databaseTag(db);
    store.session = { isSuperAdmin: true, roles: ["super_admin"], countryIds: [], permissions: ["inventory:read"], assignments: [] };
    // Schema follows required production columns; deliberately omit nonexistent warehouse branch, number, and flag columns.
    await db.exec(`
      create table public.warehouses(id uuid primary key, country_id uuid, warehouse_name text, warehouse_type text,
                                     account_id uuid, full_address text, contact_number text, status text, owner_name text,
                                     warehouse_code text, created_at timestamptz default now(), deleted_at timestamptz);
      create table public.enterprise_accounts(id uuid primary key, code text, account_number text,
        country_id uuid, country_branch_id uuid, city_branch_id uuid, deleted_at timestamptz);
      create table public.ledgers(id uuid, enterprise_account_id uuid, country_id uuid, country_branch_id uuid, city_branch_id uuid, is_active bool, deleted_at timestamptz);
      create table public.enterprise_account_warehouses(warehouse_id uuid, account_id uuid, is_primary bool);
      create table public.countries(id uuid primary key, name text);
      create table public.country_branches(id uuid primary key, name text);
      create table public.city_branches(id uuid primary key, name text, city_name text);
      create table public.goods(id uuid primary key, goods_name text);
      create table public.goods_variations(id uuid primary key, brand text, size text);
      create table public.profiles(id uuid primary key, full_name text);
      create table public.product_units(id uuid primary key, unit_code text);
      create table public.product_inventory_balances(product_id uuid, warehouse_id uuid, country_id uuid, country_branch_id uuid, city_branch_id uuid,
        unit_id uuid, quantity_on_hand numeric, quantity_reserved numeric, quantity_available numeric);
      create table public.purchase_orders(id uuid primary key, purchase_order_no text);
      create table public.sales_orders(id uuid primary key, sales_order_no text, customer_name text, customer_account_id uuid, created_at timestamptz default now(), deleted_at timestamptz);
      create table public.local_purchases(id uuid primary key, journal_serial_no text, manual_bill_no text, deleted_at timestamptz);
      create table public.purchase_lots(id uuid primary key, local_purchase_id uuid, lot_ref text, unit_name text, goods_name text,
        country_id uuid, country_branch_id uuid, city_branch_id uuid, qty_purchased numeric, gross_weight_kg numeric, net_weight_kg numeric);
      create table public.goods_transfers(id uuid primary key, transfer_no text, source_warehouse_id uuid, dest_warehouse_id uuid,
        lot_id uuid, local_purchase_id uuid, completed_at timestamptz, created_at timestamptz, qty numeric, notes text,
        created_by uuid, purpose text, status text, dest_country_id uuid, dest_country_branch_id uuid, dest_city_branch_id uuid);
      create table public.lot_stock(lot_id uuid, state text, warehouse_id uuid, rack_bin text, qty numeric, updated_at timestamptz default now(),
        reference_id uuid, location_label text);
      create table public.lot_movements(id uuid primary key, lot_id uuid, transfer_id uuid, movement_type text,
        from_warehouse_id uuid, to_warehouse_id uuid, qty numeric, created_at timestamptz default now(), created_by uuid,
        from_state text, to_state text);
      -- Real lot_movements rows always carry their states (20261231_goods_transfer_journal.sql); fill them as the service does.
      create function public.lot_movement_states() returns trigger language plpgsql as $states$ begin
        new.from_state := coalesce(new.from_state, case new.movement_type when 'receive' then 'in_transit' else 'available' end);
        new.to_state := coalesce(new.to_state, case new.movement_type when 'dispatch' then 'in_transit' else 'available' end);
        return new; end $states$;
      create trigger lot_movement_states before insert on public.lot_movements for each row execute function public.lot_movement_states();
      create table public.stock_movements(id uuid primary key, movement_type text, movement_date timestamptz, quantity numeric,
        warehouse_id uuid, country_id uuid, country_branch_id uuid, city_branch_id uuid,
        deleted_at timestamptz, super_admin_serial text, country_serial text, branch_serial text, entry_serial text,
        reference_no text, notes text, created_by uuid, created_at timestamptz, purchase_order_id uuid,
        loading_record_id uuid, goods_id uuid, goods_variation_id uuid);
      create table public.journal_stock_transfers(id uuid, transfer_no text, purchase_order_id uuid, local_purchase_id uuid,
        confirm_stock_movement_id uuid, issue_stock_movement_id uuid, deleted_at timestamptz, unit text,
        warehouse_id uuid, source_warehouse_id uuid, confirmed_at timestamptz, created_at timestamptz,
        quantity numeric, remarks text, goods_name text, confirmed_by uuid, destination_type text, status text,
        country_id uuid, country_branch_id uuid, city_branch_id uuid);
      create table public.purchase_lane_loads(id uuid, purchase_ref_no text, loading_record_no text, created_at timestamptz,
        goods_name text, loaded_quantity numeric, unit text, gross_weight numeric, net_weight numeric,
        lane_status text, source_type text, source_id uuid, deleted_at timestamptz, disposition_warehouse_id uuid, stock_movement_id uuid,
        country_id uuid, country_branch_id uuid, city_branch_id uuid);
      insert into countries values ('${c}', 'UAE');
      insert into country_branches values ('${main}', 'UAE Main');
      insert into city_branches values ('${city}', 'Dubai Branch', 'Dubai');
      insert into enterprise_accounts values ('${id(4)}', 'WH-A', 'ACC-A', '${c}', '${main}', '${city}', null),
        ('${id(5)}', 'WH-B', 'ACC-B', '${c}', '${main}', '${city}', null);
      insert into ledgers values
        ('${id(14)}', '${id(4)}', '${c}', '${main}', '${city}', true, null),
        ('${id(15)}', '${id(4)}', '${c}', '${main}', '${city}', false, null),
        ('${id(16)}', '${id(5)}', '${c}', '${main}', '${city}', true, null),
        ('${id(17)}', '${id(5)}', '${c}', '${main}', '${city}', true, null);
      insert into warehouses(id,country_id,warehouse_name,warehouse_type,account_id) values
        ('${a}', '${c}', 'Warehouse A','Warehouse','${id(4)}'), ('${b}', '${c}', 'Warehouse B','Warehouse','${id(5)}');
      insert into enterprise_account_warehouses values ('${b}', '${id(5)}', true), ('${b}', '${id(4)}', false);
      insert into profiles values ('${profile}', 'Operator');
      insert into local_purchases values ('${buy}', 'DEV-LP-000048', null);
      insert into purchase_lots values ('${lot}', '${buy}', 'LOT-DEV', 'Cartons', 'Walnut', '${c}', '${main}', '${city}', 2500, 25625, 25000);
      insert into goods values ('${g}', 'Walnut');
      insert into goods_transfers(id,transfer_no,source_warehouse_id,dest_warehouse_id,lot_id,local_purchase_id,
        completed_at,created_at,qty,notes,created_by,purpose,status) values
        ('${id(20)}', 'GT-RECEIPT', null, '${a}', '${lot}', '${buy}', '2026-12-01', '2026-12-01', 2500, null, '${profile}', 'own_warehouse', 'completed'),
        ('${way}', 'GT-PARTIAL', '${a}', '${b}', '${lot}', '${buy}', null, '2026-12-02', 1000, null, '${profile}', 'dgt_warehouse', 'in_transit');
      insert into lot_stock(lot_id,state,warehouse_id,rack_bin,qty,reference_id) values
        ('${lot}','available','${a}','A1',1500,null), ('${lot}','available','${b}','B1',400,null), ('${lot}','in_transit',null,'',600,'${way}');
      insert into lot_movements values
        ('${id(90)}','${lot}','${id(20)}','warehouse_receipt',null,'${a}',2500,'2026-12-01','${profile}'),
        ('${id(91)}','${lot}','${way}','dispatch','${a}',null,1000,'2026-12-02','${profile}'),
        ('${id(92)}','${lot}','${way}','receive',null,'${b}',400,'2026-12-03','${profile}');
      insert into stock_movements(id,movement_type,movement_date,quantity,warehouse_id,country_id,country_branch_id,city_branch_id,reference_no,goods_id) values
        ('${id(93)}','STOCK_IN','2026-12-01',2500,'${a}','${c}','${main}','${city}','GT-RECEIPT','${g}'),
        ('${id(94)}','TRANSFER','2026-12-02',1000,'${a}','${c}','${main}','${city}','GT-PARTIAL','${g}'),
        ('${id(95)}','STOCK_IN','2026-12-03',400,'${b}','${c}','${main}','${city}','GT-PARTIAL','${g}');
      insert into product_inventory_balances values ('${g}','${a}','${c}','${main}','${city}',null,1500,0,1500),
        ('${g}','${b}','${c}','${main}','${city}',null,400,0,400);
    `);
  }, 60_000);
  afterAll(() => db?.close());

  const query = (search = "") => new NextRequest("https://fixture.invalid/api/register" + search);
  const routeBody = async (response: Response) => {
    if (response.status !== 200) throw new Error(response.status + ": " + await response.text());
    const body = await response.json();
    return body.data ?? body;
  };

  it("opens without warehouse branch columns, uses verified account scope, and totals 2,500 without duplication", async () => {
    const data = await routeBody(await list(query()));
    expect(data.rows.map((w: any) => [w.account_no, w.main_branch_name])).toEqual([["ACC-A", "UAE Main"], ["ACC-B", "UAE Main"]]);
    expect(data.summary.lotTotalsByUnit).toMatchObject([{ unit: "Cartons", available: 1900, transit: 600 }]);
    expect(data.summary.lotTotalsByUnit[0].available + data.summary.lotTotalsByUnit[0].transit).toBe(2500);
    expect(data.rows[0].lot_totals_by_unit[0]).toMatchObject({ received: 2500, dispatched: 1000, available: 1500, transit: 600 });
    expect(data.rows[1].lot_totals_by_unit[0]).toMatchObject({ received: 400, dispatched: 0, available: 400, transit: 0 });
    expect(Number(data.rows[0].total_stock_out)).toBe(1000);
    expect(Number(data.rows[0].gross_weight_kg)).toBe(15375);
  });

  it("keeps original purchase and transfer references in both detail registers", async () => {
    const first = await routeBody(await detail(query("?purchaseBill=DEV-LP"), { params: Promise.resolve({ warehouseId: a }) }));
    expect(first.managedLots[0]).toMatchObject({ purchase_bill_no: "DEV-LP-000048", transfer_no: "GT-PARTIAL", lot_ref: "LOT-DEV" });
    expect(Number(first.managedLots[0].available_qty)).toBe(1500);
    expect(first.warehouse.linked_ledger_id).toBe(id(14));
    expect(first.movements.map((m: any) => m.reference_no)).toEqual(["GT-PARTIAL", "GT-RECEIPT"]);
    const second = await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: b }) }));
    expect(Number(second.managedLots[0].remaining_qty)).toBe(400);
    expect(second.warehouse.linked_ledger_id).toBeNull();
    expect(Number(second.managedLots[0].in_transit_qty)).toBe(0);
  });

  it("does not grant access to another explicitly unassigned warehouse", async () => {
    const old = store.session;
    store.session = { isSuperAdmin: false, roles: ["country_admin"], countryIds: [c], permissions: ["inventory:read"], assignments: [{ warehouseIds: [a] }] };
    try {
      const data = await routeBody(await list(query()));
      expect(data.rows.map((r: any) => r.account_no)).toEqual(["ACC-A"]);
      expect((await detail(query(), { params: Promise.resolve({ warehouseId: b }) })).status).toBe(404);
      const first = await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: a }) }));
      expect(first.warehouse.linked_ledger_id).toBeNull();
    } finally {
      store.session = old;
    }
  });

  it("filters historical dates, but leaves physical current quantities untouched", async () => {
    const data = await routeBody(await list(query("?dateFrom=2026-12-02&dateTo=2026-12-02&search=ACC-A")));
    expect(data.rows).toHaveLength(1);
    expect(data.summary.lotTotalsByUnit[0]).toMatchObject({ received: 0, dispatched: 1000, available: 1500, transit: 600 });
  });

  it("retains the actual receiving date separately from the UTC posting day", async () => {
    await db.exec(`ALTER TABLE public.goods_transfers ADD COLUMN transport jsonb;
      UPDATE public.goods_transfers SET transport = '{"unloading":{"receivedDate":"2026-11-30"}}'
      WHERE transfer_no = 'GT-RECEIPT';
      UPDATE public.lot_movements SET created_at = '2026-12-01T22:30:00Z' WHERE id = '${id(90)}';
      UPDATE public.stock_movements SET movement_date = '2026-12-01T22:30:00Z' WHERE id = '${id(93)}';
      SET TIME ZONE 'Asia/Dubai';`);
    try {
      const p = { params: Promise.resolve({ warehouseId: a }) };
      const recorded = await routeBody(await detail(query("?dateFrom=2026-12-01&dateTo=2026-12-01"), p));
      const actual = await routeBody(await detail(query("?dateFrom=2026-11-30&dateTo=2026-11-30"), p));
      expect(recorded.movements.map((m: any) => m.reference_no)).toEqual(["GT-RECEIPT"]);
      expect(recorded.managedLots[0].arrival_business_date).toBe("2026-11-30");
      expect(new Date(recorded.managedLots[0].arrival_at).toISOString()).toBe("2026-12-01T22:30:00.000Z");
      expect(recorded.summary.lotTotalsByUnit[0]).toMatchObject({ received: 2500, available: 1500, transit: 600 });
      expect(actual.movements).toEqual([]);
      expect(actual.summary.lotTotalsByUnit[0]).toMatchObject({ received: 0, available: 1500, transit: 600 });
    } finally {
      await db.exec("SET TIME ZONE 'UTC';");
    }
  });

  it("shows a verified cross-branch receipt and later transit to its warehouse branch, not to an unrelated or unreceived branch", async () => {
    const nextCity = id(302), otherCity = id(303), nextWarehouse = id(310), otherWarehouse = id(311);
    const crossLot = id(330), privateLot = id(331), crossBuy = id(340), privateBuy = id(341);
    const verifiedReceipt = id(350), onwardTransfer = id(351);
    await db.exec(`
      INSERT INTO public.city_branches VALUES ('${nextCity}', 'Receiving Branch', 'Receiving City'),
        ('${otherCity}', 'Unrelated Branch', 'Unrelated City');
      INSERT INTO public.enterprise_accounts VALUES
        ('${id(304)}', 'WH-C', 'ACC-C', '${c}', '${main}', '${nextCity}', null),
        ('${id(305)}', 'WH-D', 'ACC-D', '${c}', '${main}', '${otherCity}', null);
      INSERT INTO public.warehouses(id,country_id,warehouse_name,warehouse_type,account_id) VALUES
        ('${nextWarehouse}', '${c}', 'Warehouse C', 'Warehouse', '${id(304)}'),
        ('${otherWarehouse}', '${c}', 'Warehouse D', 'Warehouse', '${id(305)}');
      INSERT INTO public.local_purchases VALUES ('${crossBuy}', 'DEV-CROSS-BILL', null), ('${privateBuy}', 'DEV-UNPROVEN-BILL', null);
      INSERT INTO public.purchase_lots VALUES
        ('${crossLot}', '${crossBuy}', 'LOT-CROSS', 'Cartons', 'Walnut', '${c}', '${main}', '${city}', 1000, 10200, 10000),
        ('${privateLot}', '${privateBuy}', 'LOT-UNPROVEN', 'Bags', 'Private lot', '${c}', '${main}', '${city}', 99, 100, 99);
      INSERT INTO public.goods_transfers(id,transfer_no,source_warehouse_id,dest_warehouse_id,lot_id,local_purchase_id,
        completed_at,created_at,qty,created_by,purpose,status,dest_country_id,dest_country_branch_id,dest_city_branch_id) VALUES
        ('${verifiedReceipt}', 'GT-CROSS-RECEIPT', '${a}', '${nextWarehouse}', '${crossLot}', '${crossBuy}',
         '2026-12-04','2026-12-03',1000,'${profile}','dgt_warehouse','completed','${c}','${main}','${nextCity}'),
        ('${onwardTransfer}', 'GT-CROSS-OUT', '${nextWarehouse}', '${otherWarehouse}', '${crossLot}', '${crossBuy}',
         null,'2026-12-05',400,'${profile}','dgt_warehouse','in_transit','${c}','${main}','${otherCity}');
      INSERT INTO public.lot_stock(lot_id,state,warehouse_id,rack_bin,qty,reference_id) VALUES
        ('${crossLot}', 'available','${nextWarehouse}','C1',600,null),
        ('${crossLot}', 'in_transit',null,'',400,'${onwardTransfer}'),
        ('${privateLot}', 'available','${nextWarehouse}','C2',99,null);
      INSERT INTO public.lot_movements VALUES
        ('${id(360)}','${crossLot}',null,'warehouse_receipt',null,'${nextWarehouse}',77,'2026-12-01','${profile}'),
        ('${id(361)}','${crossLot}','${verifiedReceipt}','warehouse_receipt',null,'${nextWarehouse}',1000,'2026-12-04','${profile}'),
        ('${id(362)}','${crossLot}','${onwardTransfer}','dispatch','${nextWarehouse}',null,400,'2026-12-05','${profile}');
      INSERT INTO public.stock_movements(id,movement_type,movement_date,quantity,warehouse_id,country_id,country_branch_id,city_branch_id,reference_no,goods_id) VALUES
        ('${id(363)}','STOCK_IN','2026-12-04',1000,'${nextWarehouse}','${c}','${main}','${nextCity}','GT-CROSS-RECEIPT','${g}'),
        ('${id(364)}','TRANSFER','2026-12-05',400,'${nextWarehouse}','${c}','${main}','${nextCity}','GT-CROSS-OUT','${g}');
    `);
    const old = store.session;
    try {
      const citySession = (branch: string) => ({ isSuperAdmin: false, roles: ["city_admin"], cityBranchIds: [branch], countryIds: [c], permissions: ["inventory:read"], assignments: [] });
      store.session = citySession(nextCity);
      const listings = await routeBody(await list(query("?search=LOT-CROSS&dateFrom=2026-12-04&dateTo=2026-12-04")));
      expect(listings.rows).toHaveLength(1);
      expect(listings.rows[0]).toMatchObject({ warehouse_id: nextWarehouse, lot_nos: "LOT-CROSS", charges_this_month: null });
      expect(listings.summary.lotTotalsByUnit).toMatchObject([{unit:"Cartons", received:1000, dispatched:0, available:600, transit:400}]);
      const result = await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: nextWarehouse }) }));
      expect(result.summary.lotTotalsByUnit).toMatchObject([{unit:"Cartons", received:1000, dispatched:400, available:600, transit:400}]);
      expect(result.managedLots).toHaveLength(1);
      expect(result.managedLots[0]).toMatchObject({ lot_ref: "LOT-CROSS", purchase_bill_no: "DEV-CROSS-BILL", purchase_id: null, transfer_no: "GT-CROSS-OUT" });
      expect(result.movements).toMatchObject([
        {reference_no:"GT-CROSS-OUT", purchase_bill_no:"DEV-CROSS-BILL", qty_direction:"out"},
        {reference_no:"GT-CROSS-RECEIPT", purchase_bill_no:"DEV-CROSS-BILL", qty_direction:"in"}
      ]);

      store.session = citySession(otherCity);
      expect((await detail(query(), { params: Promise.resolve({ warehouseId: nextWarehouse }) })).status).toBe(404);
      const unreceived = await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: otherWarehouse }) }));
      expect(unreceived.managedLots).toEqual([]);
      expect(unreceived.summary.lotTotalsByUnit).toEqual([]);

      store.session = { isSuperAdmin: false, roles: ["country_admin"], countryIds: [c], permissions: ["inventory:read"], assignments: [] };
      const country = await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: nextWarehouse }) }));
      expect(country.summary.lotTotalsByUnit).toContainEqual(expect.objectContaining({ unit: "Cartons", available:600, transit:400 }));
    } finally {
      store.session = old;
    }
  });

  it("lists a receipt once when it is later confirmed in the same warehouse", async () => {
    const same = id(400);
    const references = async () => (await routeBody(await detail(query(), { params: Promise.resolve({ warehouseId: a }) })))
      .movements.map((m: any) => m.reference_no);
    await db.exec(`
      INSERT INTO public.goods_transfers(id,transfer_no,source_warehouse_id,dest_warehouse_id,lot_id,local_purchase_id,
        completed_at,created_at,qty,created_by,purpose,status,transport) VALUES
        ('${same}','GT-SAME','${a}','${a}','${lot}','${buy}','2026-12-06','2026-12-06',1500,'${profile}','own_warehouse','completed','{"flow":"warehouse"}');`);
    // The lot already came into this warehouse under GT-RECEIPT (STOCK_IN), so the same-warehouse confirmation moves
    // nothing and is not listed (owner 2026-12-14: GT-2026-000021 showed as an empty line after GT-2026-000020).
    expect(await references()).not.toContain("GT-SAME");
    expect(await references()).toContain("GT-RECEIPT");
    await db.exec(`INSERT INTO public.stock_movements(id,movement_type,movement_date,quantity,warehouse_id,country_id,country_branch_id,city_branch_id,reference_no,goods_id) VALUES
      ('${id(401)}','STOCK_IN','2026-12-06',1500,'${a}','${c}','${main}','${city}','LOT-DEV','${g}');`);
    const after = await references();
    expect(after).toContain("LOT-DEV");
    expect(after).not.toContain("GT-SAME");
  });
});
