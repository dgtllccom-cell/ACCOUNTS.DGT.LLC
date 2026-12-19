import { describe, it, expect } from "vitest";
import { isDraftSale, localTransferReadiness } from "@/lib/sales/local-transfer-readiness";

const order = (over: Record<string, unknown> = {}, form: Record<string, unknown> = {}) => ({
  sales_status: "draft", order_total: 94500, customer_account_id: "c1",
  form_data: { form: { salesAccountId: "s1", billReport: "New local sale", ...form }, goodsEntries: [{ qtyNo: 100, lotAvailableQty: 1000 }] },
  ...over,
});

describe("local sale ready to transfer", () => {
  it("is ready with report, accounts, goods, amount and stock", () => {
    expect(localTransferReadiness(order()).ready).toBe(true);
  });
  it("is not ready without the bill report", () => {
    const r = localTransferReadiness(order({}, { billReport: "  " }));
    expect(r.bill).toBe(false);
    expect(r.ready).toBe(false);
  });
  it("is not ready when the lot has less stock than the bill sells", () => {
    expect(localTransferReadiness(order({ form_data: { form: { salesAccountId: "s1", billReport: "x" }, goodsEntries: [{ qtyNo: 100, lotAvailableQty: 50 }] } })).stock).toBe(false);
  });
  it("reads the report from the reports block too, and knows a draft", () => {
    expect(localTransferReadiness(order({ form_data: { form: { salesAccountId: "s1" }, reports: { bill: "ok" }, goodsEntries: [{ qtyNo: 1 }] } })).bill).toBe(true);
    expect(isDraftSale({ sales_status: "Draft" })).toBe(true);
    expect(isDraftSale({ sales_status: "confirmed" })).toBe(false);
  });
});
