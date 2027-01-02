import { describe, it, expect } from "vitest";
import { deductPlainLotSale, returnPlainLotSale } from "@/lib/services/goods-transfer-service";

/** Fake transaction with one lot: tracks the available and sold quantities and counts the movements. */
function fakeTx(available: number) {
  let avail = available;
  let sold = 0;
  const moves: string[] = [];
  const tx: any = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join("?").replace(/\s+/g, " ").trim().toLowerCase();
    if (sql.startsWith("select id from public.purchase_lots")) return [{ id: "lot-1" }];
    if (sql.startsWith("select * from public.purchase_lots")) return [{ id: "lot-1", lot_ref: "LOT-1", goods_id: null }];
    if (sql.includes("from public.lot_stock where lot_id = ?::uuid and state = 'available' order by")) return avail > 0 ? [{ state: "available", warehouse_id: null, location_label: "", rack_bin: "", qty: avail }] : [];
    if (sql.includes("from public.lot_stock where state = 'sold' and reference_id")) return sold > 0 ? [{ lot_id: "lot-1", warehouse_id: null, location_label: "", rack_bin: "", qty: sold }] : [];
    if (sql.startsWith("select id, qty from public.lot_stock")) {
      const state = String(values[1]);
      return state === "available" && avail > 0 ? [{ id: "row-a", qty: avail }] : state === "sold" && sold > 0 ? [{ id: "row-s", qty: sold }] : [];
    }
    if (sql.startsWith("delete from public.lot_stock")) { if (values[0] === "row-a") avail = 0; else sold = 0; return []; }
    if (sql.startsWith("update public.lot_stock")) { const q = Number(values[0]); if (values[1] === "row-a") avail = q; else sold = q; return []; }
    if (sql.startsWith("insert into public.lot_stock")) { if (values[1] === "available") avail = Number(values[5]); else sold = Number(values[5]); return []; }
    if (sql.startsWith("insert into public.lot_movements")) { moves.push(String(values[2])); return []; }
    return [];
  };
  return { tx, state: () => ({ avail, sold, moves }) };
}

describe("Cancelling a Local Sale returns its lot stock", () => {
  it("puts the sold quantity back to available with one 'return' movement", async () => {
    const f = fakeTx(2500);
    await deductPlainLotSale(f.tx, { salesOrderId: "o1", salesOrderNo: "SO-1", userId: "u", lines: [{ lotId: "lot-1", qty: 2100 }] });
    expect(f.state()).toMatchObject({ avail: 400, sold: 2100 });
    const back = await returnPlainLotSale(f.tx, { salesOrderId: "o1", salesOrderNo: "SO-1", userId: "u", reason: "Wrong customer" });
    expect(back).toEqual([{ lotId: "lot-1", lotRef: "LOT-1", qty: 2100 }]);
    expect(f.state().avail).toBe(2500);
    expect(f.state().sold).toBe(0);
    expect(f.state().moves).toEqual(["sale", "return"]);
  });

  it("does nothing for a bill that sold no lot stock", async () => {
    const f = fakeTx(100);
    expect(await returnPlainLotSale(f.tx, { salesOrderId: "o2", salesOrderNo: "SO-3", userId: "u", reason: "Wrong customer" })).toEqual([]);
    expect(f.state().moves).toEqual([]);
  });
});
