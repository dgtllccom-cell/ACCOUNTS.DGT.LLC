import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readLocalPurchaseWarehouseStages } from "@/lib/purchases/local-purchase-warehouse-status";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bill = uid(1);
const legacy = uid(2);
const walnut = uid(11);
const pulses = uid(12);
const whA = uid(21);
const whB = uid(22);
const registerDate = "2026-12-08T08:00:00.000Z";

describe("warehouse stage from actual Local Purchase lot positions", () => {
  const db = new PGlite();
  const sql = async (parts: TemplateStringsArray, ...args: unknown[]) =>
    (await db.query(parts.reduce((s, part, i) => s + part + (i < args.length ? `$${i + 1}` : ""), ""), args)).rows;
  const result = async (ids = [bill]) => (await readLocalPurchaseWarehouseStages(sql, ids)).get(bill);
  const recordTransfer = (id: number, lotId: string, status: string, purpose = "own_warehouse") =>
    db.query(
      "insert into goods_transfers (id, local_purchase_id, lot_id, status, purpose, created_at) values ($1,$2,$3,$4,$5,$6)",
      [uid(id), bill, lotId, status, purpose, registerDate],
    );
  const stock = (lotId: string, state: string, qty: number, warehouseId: string | null = null) =>
    db.query("insert into lot_stock (lot_id,state,qty,warehouse_id) values ($1,$2,$3,$4)", [lotId, state, qty, warehouseId]);

  beforeAll(async () => {
    await db.exec(`
      create table local_purchases(id uuid primary key, warehouse_transfer_status text);
      create table goods_transfers(
        id uuid primary key, local_purchase_id uuid, lot_id uuid, status text, purpose text, provider_name text,
        provider_city text, completed_at timestamptz, created_at timestamptz
      );
      create table purchase_lots(id uuid primary key, local_purchase_id uuid, qty_purchased numeric, unit_name text);
      create table lot_stock(lot_id uuid, state text, qty numeric, warehouse_id uuid, location_label text);
    `);
  });
  afterAll(() => db.close());

  it("keeps the legacy record as-is, distinguishes partial/mixed packing, receipt and reversal", async () => {
    await db.query("insert into local_purchases values ($1,'in_progress'),($2,'completed')", [bill, legacy]);
    await db.query("insert into purchase_lots values ($1,$2,2500,'Cartons'),($3,$2,40,'Bags')", [walnut, bill, pulses]);
    await recordTransfer(31, walnut, "completed");
    await stock(walnut, "available", 1500, whA);
    await stock(walnut, "available", 1000);
    await stock(pulses, "available", 40);
    expect(await result([bill, bill, legacy])).toMatchObject({ state: "in_progress", completed_at: null });
    expect((await readLocalPurchaseWarehouseStages(sql, [legacy])).size).toBe(0);
    expect((await readLocalPurchaseWarehouseStages(sql, [])).size).toBe(0);

    await db.query("update lot_stock set warehouse_id=$1 where warehouse_id is null", [whA]);
    await recordTransfer(32, pulses, "completed");
    const completed = await result();
    expect(completed?.state).toBe("completed");
    expect(new Date(completed!.completed_at!).toISOString()).toBe(registerDate);

    await db.query("update lot_stock set state='in_transit', warehouse_id=null where lot_id=$1 and qty=1000", [walnut]);
    await recordTransfer(33, walnut, "in_transit", "dgt_warehouse");
    expect(await result()).toMatchObject({ state: "in_progress", completed_at: null });

    await db.query("update lot_stock set state='available', warehouse_id=$1 where state='in_transit'", [whB]);
    await db.query("update goods_transfers set status='received', completed_at=$1 where id=$2", ["2026-12-09T08:00:00Z", uid(33)]);
    expect(new Date((await result())!.completed_at!).toISOString()).toBe("2026-12-09T08:00:00.000Z");

    await db.query("update lot_stock set state='sold', warehouse_id=null where warehouse_id=$1", [whB]);
    expect((await result())?.state).toBe("completed");

    await db.query("update goods_transfers set status='returned' where local_purchase_id=$1", [bill]);
    await db.query("update lot_stock set state='available', warehouse_id=null");
    expect(await result()).toMatchObject({ state: null, completed_at: null });
    expect((await db.query("select warehouse_transfer_status from local_purchases where id=$1",[bill])).rows[0]).toEqual({warehouse_transfer_status:"in_progress"});
  });
});
