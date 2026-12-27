import { describe, expect, it } from "vitest";
import { saleStage, saleSteps } from "@/lib/sales/sale-stage";

const bill = (over: any = {}) => ({ ledger_posting_status: "posted", form_data: { form: { paymentType: "Advance" } }, loading: { records: 0, received: 0 }, finance: { finalCurrency: "AED", billFinal: 100, received: 0, remaining: 100 }, ...over });
const money = (received: number) => ({ finalCurrency: "AED", billFinal: 100, received, remaining: 100 - received });

describe("where a sales bill is", () => {
  it("goes from the booking to the final payment", () => {
    expect(saleStage(bill({ ledger_posting_status: "pending" }))).toBe("posted");
    expect(saleStage(bill())).toBe("receipt");
    expect(saleStage(bill({ finance: money(30) }))).toBe("loaded");
    expect(saleStage(bill({ finance: money(30), loading: { records: 2, received: 1 } }))).toBe("delivered");
    expect(saleStage(bill({ finance: money(30), loading: { records: 2, received: 2 } }))).toBe("paid");
    expect(saleStage(bill({ finance: money(100), loading: { records: 2, received: 2 } }))).toBe("final");
  });
  it("asks no advance of a credit sale", () => {
    const credit = bill({ form_data: { form: { paymentType: "Credit" } } });
    expect(saleSteps(credit).map((s) => s.key)).not.toContain("receipt");
    expect(saleStage(credit)).toBe("loaded");
  });
  it("is never final before the ledger, and reads the payment status when the money may not be shown", () => {
    expect(saleStage(bill({ ledger_posting_status: "pending", finance: money(100) }))).toBe("posted");
    expect(saleStage(bill({ finance: null, paymentStatus: "completed" }))).toBe("final");
    expect(saleStage(bill({ finance: null, paymentStatus: "partially_paid" }))).not.toBe("final");
    expect(saleStage(bill({ status: "Cancelled" }))).toBe("cancelled");
  });
});
