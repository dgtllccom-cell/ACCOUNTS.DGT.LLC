import { describe, it, expect } from "vitest";
import { deductPlainLotSale } from "@/lib/services/goods-transfer-service";

/** Fake transaction: answers each query by its SQL text and records what was written. */
function fakeTx(available: number) {
  const log: string[] = [];
  let avail = available;
  let sold = 0;
  const tx: any = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join("?").replace(/\s+/g, " ").trim().toLowerCase();
    if (sql.startsWith("select id from public.purchase_lots")) return [{ id: "lot-1" }];
    if (sql.startsWith("select * from public.purchase_lots")) return [{ id: "lot-1", lot_ref: "LOT-1", goods_id: null }];
    if (sql.includes("from public.lot_stock where lot_id = ?::uuid and state = 'available' order by")) return avail > 0 ? [{ state: "available", warehouse_id: "w1", location_label: "", rack_bin: "", qty: avail }] : [];
    if (sql.startsWith("select id, qty from public.lot_stock")) {
      const state = String(values[1]);
      return state === "available" && avail > 0 ? [{ id: "row-a", qty: avail }] : state === "sold" && sold > 0 ? [{ id: "row-s", qty: sold }] : [];
    }
    if (sql.startsWith("delete from public.lot_stock")) { avail = 0; log.push("delete"); return []; }
    if (sql.startsWith("update public.lot_stock")) { const q = Number(values[0]); if (values[1] === "row-a") avail = q; else sold = q; log.push("update"); return []; }
    if (sql.startsWith("insert into public.lot_stock")) { sold = Number(values[5]); log.push("insert-sold"); return []; }
    if (sql.startsWith("insert into public.lot_movements")) { log.push("movement"); return []; }
    return [];
  };
  return { tx, state: () => ({ avail, sold, log }) };
}

describe("Local Sale straight from a lot", () => {
  it("moves the sold quantity from available to sold and logs one movement", async () => {
    const f = fakeTx(1000);
    const done = await deductPlainLotSale(f.tx, { salesOrderId: "o1", salesOrderNo: "SO-3", userId: "u", lines: [{ lotId: "lot-1", qty: 100 }] });
    expect(done).toEqual([{ lotId: "lot-1", lotRef: "LOT-1", qty: 100 }]);
    expect(f.state().avail).toBe(900);
    expect(f.state().sold).toBe(100);
    expect(f.state().log.filter(x => x === "movement")).toHaveLength(1);
  });

  it("refuses the posting when the lot cannot cover the quantity", async () => {
    const f = fakeTx(50);
    await expect(deductPlainLotSale(f.tx, { salesOrderId: "o1", salesOrderNo: "SO-3", userId: "u", lines: [{ lotId: "lot-1", qty: 100 }] })).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
  });

  it("ignores a zero-quantity line", async () => {
    const f = fakeTx(10);
    expect(await deductPlainLotSale(f.tx, { salesOrderId: "o1", salesOrderNo: null, userId: null, lines: [{ lotId: "lot-1", qty: 0 }] })).toEqual([]);
  });
});
