import { describe, expect, it } from "vitest";
import { billDetailMoney, groupLoadingEntries, loadingShareAmounts } from "@/lib/purchases/loading-bill-detail";

const bill = {
  advance_paid: 25000,
  order_total: 636693.75,
  form_data: {
    form: { currencyType: "USD", secondaryCurrency: "AED - UAE Dirham", exchangeRate: 3.675, advancePercent: 20 },
    goodsEntries: [{ goodsName: "Licorice Root", qtyNo: 10000, totalAmount: 173250, netWeight: 495000 }],
  },
};

describe("billDetailMoney", () => {
  it("takes the bill figures from the payment model (purchase, final, advance paid, remaining)", () => {
    const m = billDetailMoney(bill, { totalQty: 10000 });
    expect(m.purchaseCurrency).toBe("USD");
    expect(m.finalCurrency).toBe("AED");
    expect(m.total).toBe(173250);
    expect(m.final).toBeCloseTo(636693.75, 2);
    expect(m.rateLabel).toBe("× 3.675");
    expect(m.paid).toBe(25000);
    expect(m.paidFinal).toBeCloseTo(91875, 2);
    expect(m.billRemaining).toBe(148250);
  });

  it("shows nothing (null → —) for a bill without amounts", () => {
    const m = billDetailMoney({ form_data: { form: {}, goodsEntries: [] } });
    expect(m.total).toBeNull();
    expect(m.paid).toBeNull();
    expect(m.billRemaining).toBeNull();
    expect(loadingShareAmounts(m, 500).purchase).toBeNull();
  });
});

describe("loadingShareAmounts", () => {
  it("is the loading's quantity share of the bill and of the advance paid", () => {
    const m = billDetailMoney(bill, { totalQty: 10000 });
    const a = loadingShareAmounts(m, 500);
    expect(a.purchase).toBeCloseTo(8662.5, 2);
    expect(a.final).toBeCloseTo(31834.69, 1);
    expect(a.paid).toBeCloseTo(1250, 2);
    expect(a.remaining).toBeCloseTo(7412.5, 2);
  });
});

describe("groupLoadingEntries", () => {
  it("groups the container rows of one loading (B/L + date) and keeps others apart", () => {
    const rows = [
      { id: "1", bl_number: "BL-1", report_payload: { loadingDate: "2026-12-22" } },
      { id: "2", bl_number: "BL-1", report_payload: { loadingDate: "2026-12-22" } },
      { id: "3", bl_number: "BL-2", report_payload: { loadingDate: "2026-12-23" } },
      { id: "4", report_payload: {} },
    ];
    const g = groupLoadingEntries(rows);
    expect(g.map((x) => x.rows.map((r) => r.id))).toEqual([["1", "2"], ["3"], ["4"]]);
  });
});
