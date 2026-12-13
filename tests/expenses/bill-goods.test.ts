import { describe, expect, it } from "vitest";

import { parseBillGoods } from "@/lib/expenses/bill-goods";

describe("bill goods lines", () => {
  it("reads the booking wizard's price and amount in the order currency", () => {
    const [line] = parseBillGoods({
      goodsEntries: [{
        goodsName: "Cashew Kernel", qtyNo: 1300, qtyName: "CARTONS", grossWeight: 28600, netWeight: 26000,
        coursePrice: 148.75, totalAmount: 193375, finalAmount: 710653.125, currencyType: "USD",
        priceType: "P/KGs", divideWeight: 20
      }]
    });
    expect(line).toMatchObject({ rate: 148.75, amount: 193375, currency: "USD", rateBasis: "20 KG", unit: "CARTONS" });
  });

  it("never multiplies quantity by a per-KG price when the amount is missing", () => {
    const [line] = parseBillGoods({ goodsEntries: [{ qtyNo: 100, coursePrice: 4.65, priceType: "P/KGs", divideWeight: 1 }] });
    expect(line).toMatchObject({ rate: 4.65, amount: 0, rateBasis: "KG" });
  });

  it("keeps older lines that saved rate and quantity only", () => {
    const [line] = parseBillGoods({ form: { goodsEntries: [{ name: "Box", quantity: 10, rate: 5 }] } });
    expect(line).toMatchObject({ name: "Box", rate: 5, amount: 50, currency: null, rateBasis: null });
  });
});
