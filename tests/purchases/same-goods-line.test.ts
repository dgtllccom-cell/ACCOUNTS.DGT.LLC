import { describe, expect, it } from "vitest";
import { sameGoodsLine } from "@/lib/purchases/same-goods-line";

const line = { goodsName: "Yunnan Walnut Kernels", brand: "-", size: "", qtyNo: 2500, qtyKgs: 10.25, coursePrice: 4650, priceType: "P/MT" };
describe("sameGoodsLine", () => {
  it("the line still in the form matches the saved line (string numbers, case, dash)", () => {
    expect(sameGoodsLine(line, { ...line, goodsName: "yunnan walnut kernels ", brand: "", qtyNo: "2500", qtyKgs: "10.250", coursePrice: "4650" })).toBe(true);
  });
  it("a different quantity or price is a new line", () => {
    expect(sameGoodsLine(line, { ...line, qtyNo: 2400 })).toBe(false);
    expect(sameGoodsLine(line, { ...line, coursePrice: 4600 })).toBe(false);
  });
  it("an empty form never matches", () => {
    expect(sameGoodsLine({ goodsName: "" }, { goodsName: "" })).toBe(false);
  });
});
