import { describe, expect, it } from "vitest";
import { actualPayments, loadingsOfLocalPurchase, loadingsOfSales, registerPlace, settleBill } from "@/lib/purchases/full-bill";

const bill = { currency: "PKR", finalCurrency: "AED", total: 10597500, final: 135000 };
describe("full bill money", () => {
  it("the entry that moved the bill to the ledger is not a payment; nor is a cancelled one", () => {
    const rows = [{ kind: "booking", amount: 135000 }, { kind: "credit", status: "cancelled", amount: 5 }, { narration: "Initial booking transfer", amount: 5 }, { kind: "credit", status: "posted", amount: 100 }];
    expect(actualPayments(rows)).toEqual([rows[3]]);
    const s = settleBill(actualPayments(rows.slice(0, 1)), bill);
    expect([s.paidFC, s.paidFinal, s.leftFC, s.leftFinal]).toEqual([0, 0, 10597500, 135000]);
  });
  it("a bill that divides by its rate is never multiplied (PKR 10,597,500 ÷ 78.5 = AED 135,000)", () => {
    const s = settleBill([{ amount: 67500, currency_code: "AED", exchange_rate: 0.012739 }, { amount: 5298750, currency_code: "PKR", exchange_rate: 78.5 }], bill);
    expect(s.rows.map((r) => [r.fc, r.final, r.balance])).toEqual([[5298750, 67500, 5298750], [5298750, 67500, 0]]);
    expect([s.paidFinal, s.leftFC, s.leftFinal]).toEqual([135000, 0, 0]);
  });
  it("a saved applied amount wins, and only the rounding of the rate is cleared at the end", () => {
    expect(settleBill([{ amount: 367.5, currency_code: "AED", applied_purchase_amount: 99 }], { currency: "USD", finalCurrency: "AED", total: 100, final: 367.5 }).rows[0].fc).toBe(99);
    expect(settleBill([{ amount: 135000, currency_code: "AED", applied_purchase_amount: 10597502.91 }], bill).rows[0].balance).toBe(0);
    expect(settleBill([{ amount: 130000, currency_code: "AED" }], bill).leftFC).toBeGreaterThan(300000);
  });
});
it("reads loadings of sales and local purchases", () => {
  expect(loadingsOfSales([{ entry_no: 3, container_number: "C1", loading_date: "2026-12-01", received_date: null, details: { bl: "BL1" }, goods: [{ goods: "Almond", quantity: 5, gross: 50, net: 45 }, { goods: "Walnut", quantity: 2, gross: 20, net: 18 }] }])[0]).toMatchObject({ no: "LE-000003", quantity: 7, gross: 70, net: 63, goods: "Almond, Walnut", reference: "BL1", received: false });
  expect(loadingsOfLocalPurchase([{ loadedQuantity: "10", truckNo: "T1", loadingDate: "2026-12-02" }], "Rice")[0]).toMatchObject({ no: "L1", quantity: 10, container: "T1", goods: "Rice", received: false });
});
it("the register says nothing when the loadings were not read, and never 'final' while money is due", () => {
  const row = { form_data: { goodsEntries: [{ qtyNo: 10 }] }, advance_paid: 5, remaining_due: 5 };
  expect(registerPlace(row)).toBeNull();
  expect(registerPlace({ ...row, loadingSummary: { count: 0, quantity: 0, received: 0 } })?.place).toBe("process");
  expect(registerPlace({ ...row, loadingSummary: { count: 1, quantity: 4, received: 0 } })?.place).toBe("part_loaded");
  expect(registerPlace({ ...row, loadingSummary: { count: 1, quantity: 10, received: 1 } })?.place).toBe("received");
  expect(registerPlace({ ...row, remaining_due: 0, loadingSummary: { count: 1, quantity: 10, received: 1 } })?.place).toBe("final");
});
