// Isolated PostgreSQL runs the same projection used by the Warehouse Stock Register.
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { receivedLotPositions } from "@/app/api/erp/stock/warehouse-register/received-positions";
import { buildDestinationGroups, type CurrentLotPosition, type PurchaseRow } from "@/lib/stock/purchase-movements";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const [country, originMain, originCity, destMain, destCity, otherCity, originWh, destWh, otherWh, lot, bill, receipt, onward, slot1, slot2, beforeLot, beforeBill, beforeTx, beforeSlot, originSlot] = Array.from({length:20}, (_, i) => id(i + 1));

function databaseTag(db: PGlite) {
  class Fragment {
    constructor(readonly compile: (parameters: unknown[]) => string) {}
    then<T>(resolve: (rows: unknown[]) => T, reject: (error: unknown) => never) {
      const args: unknown[] = [];
      return db.query(this.compile(args), args).then((r) => resolve(r.rows), reject);
    }
  }
  const tag = (parts: TemplateStringsArray, ...values: unknown[]) => new Fragment((params) => parts.reduce((text, part, i) => {
    const value = values[i - 1];
    return text + (!i ? "" : value instanceof Fragment ? value.compile(params) : "$" + params.push(value)) + part;
  }, ""));
  return Object.assign(tag, { unsafe: (s: string) => new Fragment(() => s) }) as unknown as ReturnType<typeof postgres>;
}

function scoped(city: string | null, main: string, warehouseIds: string[] = []) {
  return { roles: [city ? "city_admin" : "country_branch_admin"], countryIds: [country], countryBranchIds: [main],
    cityBranchIds: city ? [city] : [], assignments: [{ warehouseIds }], isSuperAdmin: false, isShippingScoped: false } as unknown as ErpSession;
}

describe("Warehouse Stock Register cross-branch endpoint projection", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE TABLE public.warehouses(id uuid primary key, country_id uuid, warehouse_name text, account_id uuid, deleted_at timestamptz);
      CREATE TABLE public.enterprise_accounts(id uuid primary key, country_id uuid, country_branch_id uuid, city_branch_id uuid, code text, deleted_at timestamptz);
      CREATE TABLE public.enterprise_account_warehouses(warehouse_id uuid, account_id uuid, is_primary bool);
      CREATE TABLE public.countries(id uuid primary key);
      CREATE TABLE public.country_branches(id uuid primary key);
      CREATE TABLE public.city_branches(id uuid primary key);
      CREATE TABLE public.purchase_lots(id uuid primary key, local_purchase_id uuid, source_lot_id uuid, lot_ref text, country_id uuid, country_branch_id uuid, city_branch_id uuid, qty_purchased numeric, unit_name text, goods_name text, gross_weight_kg numeric, net_weight_kg numeric);
      CREATE TABLE public.local_purchases(id uuid primary key, journal_serial_no text, manual_bill_no text, deleted_at timestamptz, supplier_name text);
      CREATE TABLE public.goods_transfers(id uuid primary key, lot_id uuid, local_purchase_id uuid, purpose text, status text,
        source_warehouse_id uuid, dest_warehouse_id uuid, dest_country_id uuid, dest_country_branch_id uuid, dest_city_branch_id uuid, transfer_no text, created_at timestamptz);
      CREATE TABLE public.lot_movements(id uuid primary key, lot_id uuid, transfer_id uuid, movement_type text,
        from_warehouse_id uuid, to_warehouse_id uuid, to_state text, created_at timestamptz);
      CREATE TABLE public.lot_stock(id uuid primary key, lot_id uuid, state text, qty numeric, warehouse_id uuid, reference_id uuid);
      INSERT INTO countries VALUES ('${country}');
      INSERT INTO country_branches VALUES ('${originMain}'), ('${destMain}');
      INSERT INTO city_branches VALUES ('${originCity}'), ('${destCity}'), ('${otherCity}');
      INSERT INTO enterprise_accounts VALUES
        ('${id(101)}','${country}','${originMain}','${originCity}',null,null),
        ('${id(102)}','${country}','${destMain}','${destCity}',null,null),
        ('${id(103)}','${country}','${destMain}','${otherCity}',null,null);
      INSERT INTO warehouses VALUES
        ('${originWh}','${country}','Origin Warehouse','${id(101)}',null),
        ('${destWh}','${country}','Received Warehouse','${id(102)}',null),
        ('${otherWh}','${country}','Other Warehouse','${id(103)}',null);
      INSERT INTO local_purchases VALUES ('${bill}','DEV-LP-48',null,null,'Private supplier'), ('${beforeBill}','DEV-BEFORE',null,null,'Private supplier');
      INSERT INTO purchase_lots VALUES
        ('${lot}','${bill}',null,'LOT-48','${country}','${originMain}','${originCity}',2500,'Cartons','Walnut',25625,25000),
        ('${beforeLot}','${beforeBill}',null,'LOT-BEFORE','${country}','${originMain}','${originCity}',99,'Bags','Other good',99,95);
      INSERT INTO goods_transfers VALUES
        ('${receipt}','${lot}','${bill}','dgt_warehouse','completed','${originWh}','${destWh}','${country}','${destMain}','${destCity}','GT-RECEIPT','2026-12-07T01:00:00Z'),
        ('${onward}','${lot}','${bill}','dgt_warehouse','in_transit','${destWh}','${otherWh}','${country}','${destMain}','${otherCity}','GT-OUTBOUND','2026-12-07T03:00:00Z'),
        ('${beforeTx}','${beforeLot}','${beforeBill}','dgt_warehouse','in_transit','${originWh}','${destWh}','${country}','${destMain}','${destCity}','GT-UNRECEIVED','2026-12-07T01:00:00Z');
      INSERT INTO lot_movements VALUES
        ('${id(70)}','${lot}','${receipt}','warehouse_receipt',null,'${destWh}','available','2026-12-07T02:00:00Z'),
        ('${id(71)}','${lot}','${onward}','dispatch','${destWh}',null,'in_transit','2026-12-07T03:00:00Z');
      INSERT INTO lot_stock VALUES
        ('${slot1}','${lot}','available',600,'${destWh}',null),
        ('${slot2}','${lot}','in_transit',400,null,'${onward}'),
        ('${beforeSlot}','${beforeLot}','available',99,'${destWh}',null),
        ('${originSlot}','${lot}','available',1500,'${originWh}',null);
    `);
  }, 45_000);
  afterAll(() => db?.close());

  it("reconciles partial receiving and onward transit only for the authorized warehouse, without foreign bill details", async () => {
    const placements = await receivedLotPositions(databaseTag(db), scoped(destCity, destMain));
    expect(placements).toHaveLength(2);
    expect(placements.map((p) => p.slot_id).sort()).toEqual([slot1, slot2].sort());
    const groups = buildDestinationGroups([], [], placements);
    expect(groups.map((g) => [g.category, g.qty])).toEqual([["warehouse", 600], ["in_transit", 400]]);
    expect(groups[0].rows[0]).toMatchObject({ purchaseNo: "DEV-LP-48", sourceId: null,
      refNo: "GT-RECEIPT", lot: "LOT-48", unit: "Cartons", gross: 6150, net: 6000 });
    expect(groups[1].rows[0]).toMatchObject({ purchaseNo: "DEV-LP-48", sourceId: null, refNo: "GT-OUTBOUND" });
    expect(JSON.stringify([placements, groups])).not.toMatch(/Private supplier|Other Warehouse|DEV-BEFORE/);
    expect(JSON.stringify([placements, groups])).not.toContain(bill);
    expect(await receivedLotPositions(databaseTag(db), scoped(otherCity, destMain))).toEqual([]);
    expect(await receivedLotPositions(databaseTag(db), scoped(destCity, destMain, [otherWh]))).toEqual([]);
    expect(await receivedLotPositions(databaseTag(db), scoped(null, destMain))).toHaveLength(2);
  });

  it("counts a slot just once if supplied by both the origin bill and the endpoint", async () => {
    const [received] = (await receivedLotPositions(databaseTag(db), scoped(destCity, destMain))).filter((p) => p.state === "available");
    const originPosition: CurrentLotPosition = { ...received, local_purchase_id: bill, location_label: null };
    const purchase = { billId: bill, billType: "local", purchaseNo: "DEV-LP-48", purchaseDate: "2026-12-06", branch: "Origin", movements: [] } as unknown as PurchaseRow;
    const groups = buildDestinationGroups([purchase], [originPosition], [received, received]);
    expect(groups[0].qty).toBe(600);
    expect(groups[0].rows).toHaveLength(1);
    expect(groups[0].rows[0].sourceId).toBe(bill);
  });
});
