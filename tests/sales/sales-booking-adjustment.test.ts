import { describe, it, expect } from "vitest";
import { postSalesBookingAdjustment } from "@/lib/services/sales-booking-adjustment";

/** A tiny stand-in for the transaction: answers each query by what it asks for, and records what it posted. */
function fakeTx(opts: { debit?: number; extraAdjustments?: Array<{ dr: string; cr: string; amount: number }>; entryCount?: number }) {
  const posted: any[] = [];
  const entry = { id: "e1", type: "journal", country_id: "c", country_branch_id: "m", city_branch_id: "d", status: "posted", source_transaction_type: "sales_booking_transfer" };
  const adj = (opts.extraAdjustments ?? []).map((a, i) => ({ id: `a${i}`, type: "journal", country_id: "c", country_branch_id: "m", city_branch_id: "d", status: "posted", source_transaction_type: "sales_booking_adjustment" }));
  const base = opts.debit ?? 178500;
  const tx: any = async (strings: TemplateStringsArray, ...values: any[]) => {
    const q = strings.join("?");
    if (q.includes("from public.roznamcha_entries")) return opts.entryCount === 2 ? [entry, { ...entry, id: "e2" }] : [entry, ...adj];
    if (q.includes("from public.roznamcha_lines") && q.includes("any(")) {
      return [
        { roznamcha_entry_id: "e1", ledger_id: "CUST", debit: base, credit: 0, currency: "AED", usd_rate: 1 },
        { roznamcha_entry_id: "e1", ledger_id: "SALES", debit: 0, credit: base, currency: "AED", usd_rate: 1 },
        ...(opts.extraAdjustments ?? []).flatMap((a, i) => [
          { roznamcha_entry_id: `a${i}`, ledger_id: a.dr, debit: a.amount, credit: 0, currency: "AED", usd_rate: 1 },
          { roznamcha_entry_id: `a${i}`, ledger_id: a.cr, debit: 0, credit: a.amount, currency: "AED", usd_rate: 1 },
        ]),
      ];
    }
    if (q.includes("post_roznamcha_entry")) { posted.push(JSON.parse(JSON.stringify(values.find((v) => v && v.__json)?.__json ?? null))); return [{ id: "new1" }]; }
    if (q.includes("update public.roznamcha_entries")) return [{ super_admin_serial_number: "SA-1" }];
    if (q.includes("from public.roznamcha_lines where roznamcha_entry_id")) return posted[0].map((l: any) => ({ ledger_id: l.ledgerId, debit: l.debit, credit: l.credit, currency: l.currency }));
    return [];
  };
  tx.json = (value: any) => ({ __json: value });
  return { tx, posted };
}

const order = { id: "o1", sales_order_no: "SO-1", currency_code: "AED", order_total: 178500 };

describe("posting the difference of an edited posted bill", () => {
  it("raises the customer debit and the sales credit by the increase", async () => {
    const { tx, posted } = fakeTx({});
    const res = await postSalesBookingAdjustment(tx, order, 189000, "test");
    expect(res?.delta).toBe(10500);
    expect(posted[0]).toEqual([
      expect.objectContaining({ ledgerId: "CUST", debit: 10500, credit: 0 }),
      expect.objectContaining({ ledgerId: "SALES", debit: 0, credit: 10500 }),
    ]);
  });

  it("reverses the other way for a decrease", async () => {
    const { tx, posted } = fakeTx({});
    const res = await postSalesBookingAdjustment(tx, order, 170000, "test");
    expect(res?.delta).toBe(-8500);
    expect(posted[0]).toEqual([
      expect.objectContaining({ ledgerId: "SALES", debit: 8500 }),
      expect.objectContaining({ ledgerId: "CUST", credit: 8500 }),
    ]);
  });

  it("posts nothing when the ledger already holds the total, so a repeated save cannot double-post", async () => {
    const { tx, posted } = fakeTx({});
    expect(await postSalesBookingAdjustment(tx, order, 178500, "test")).toBeNull();
    expect(posted).toHaveLength(0);
  });

  it("counts earlier adjustments, so only the remaining difference is posted", async () => {
    const { tx, posted } = fakeTx({ extraAdjustments: [{ dr: "CUST", cr: "SALES", amount: 10500 }] });
    const res = await postSalesBookingAdjustment(tx, { ...order, order_total: 189000 }, 189000, "test");
    expect(res).toBeNull();
    expect(posted).toHaveLength(0);
  });

  it("refuses when the journal does not match the saved bill total", async () => {
    const { tx } = fakeTx({ debit: 90000 });
    await expect(postSalesBookingAdjustment(tx, order, 189000, "test")).rejects.toMatchObject({ code: "SALES_CORRECTION_REQUIRED" });
  });

  it("refuses when the original posting is not exactly one entry", async () => {
    const { tx } = fakeTx({ entryCount: 2 });
    await expect(postSalesBookingAdjustment(tx, order, 189000, "test")).rejects.toMatchObject({ code: "SALES_CORRECTION_REQUIRED" });
  });
});
