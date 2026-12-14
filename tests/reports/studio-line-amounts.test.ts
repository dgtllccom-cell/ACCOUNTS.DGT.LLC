import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { toStudioData } from "@/lib/reports/invoice-templates/studio-data";

// Price per 40 KG, local currency converted by dividing (the shape of bill AE-001-0007).
const rec = {
  id: "po-7", purchase_order_no: "AE-001-0007", currency_code: "PKR", exchange_rate: 78.5,
  form_data: { form: { secondaryCurrency: "AED" }, goodsEntries: [{ goodsName: "Black Matpe", qtyNo: 1080, qtyName: "PP BAGS", netWeight: 54000, grossWeight: 54270, coursePrice: 7850, divideWeight: 40, op: "/", totalAmount: 10597500, finalAmount: 135000 }] },
};
const input = purchaseOrderToTradeInput(rec, { docType: "contract", lang: "en", branding: {} as never });

describe("Invoice amounts come from the bill's own lines", () => {
  it("prints the stored amount and local amount, not weight x price", () => {
    const d = toStudioData(input);
    expect(d.goods[0]).toMatchObject({ rate: 7850, on: "Per 40 KG", amount: 10597500, final: 135000 });
    expect(d.fxDivide).toBe(true);
  });
  it("divides by the rate when a line has no stored local amount", () => {
    const d = toStudioData({ ...input, goods: [{ ...input.goods[0], localAmount: undefined }] });
    expect(d.goods[0].final).toBeCloseTo(135000, 2);
  });
  it("the Studio page uses the line amount", () => {
    const html = readFileSync("public/invoice-studio/index.html", "utf8");
    expect(html).toContain("function lineValue(r) { return r.amount != null ? r.amount : r.net * r.rate; }");
  });
});
