import { describe, expect, it } from "vitest";
import { loadingShare, orderLoadingFinance } from "@/lib/sales/loading-finance";
import { PS_JOURNAL_HANDOFF, PS_TRANSFER_DESTINATIONS, psJournalRoute } from "@/lib/purchases/lane-rules";

const order = (extra: Record<string, unknown> = {}) => ({
  order_total: 711847.5,
  total_goods_original: 193840,
  currency_code: "AED",
  exchange_rate: 3.6724,
  paid_amount: 0,
  form_data: { form: { salesCurrency: "USD", exchangeRate: 3.6724, operator: "*" } },
  ...extra,
});

describe("Sales loading — money picture (read-only)", () => {
  it("is hidden from viewers without financial access", () => {
    expect(orderLoadingFinance(order(), { viewFinancials: false, viewFx: false })).toBeNull();
  });

  it("shows final currency only when FX is not allowed (Branch Admin)", () => {
    const fin = orderLoadingFinance(order(), { viewFinancials: true, viewFx: false })!;
    expect(fin.finalCurrency).toBe("AED");
    expect(fin.originalCurrency).toBeNull();
    expect(fin.rate).toBeNull();
    expect(fin.billFinal).toBe(711847.5);
    expect(fin.received).toBe(0);
    expect(fin.remaining).toBe(711847.5);
  });

  it("shows both currencies for FX viewers", () => {
    const fin = orderLoadingFinance(order(), { viewFinancials: true, viewFx: true })!;
    expect(fin.originalCurrency).toBe("USD");
    expect(fin.billOriginal).toBe(193840);
    expect(fin.rate).toBe(3.6724);
  });

  it("uses posted receipts (advance + other) from the transfer receipt summary", () => {
    const fin = orderLoadingFinance(order({
      form_data: { form: { salesCurrency: "USD" }, transferTrace: { paymentId: "p1", settlement: { finalCurrency: "AED", originalCurrency: "USD", finalAmount: 1000, originalAmount: 272.3, exchangeRate: 3.6724 } } },
      transferReceiptSummary: { advance: 300, received: 400 },
    }), { viewFinancials: true, viewFx: true })!;
    expect(fin.advance).toBe(300);
    expect(fin.received).toBe(400);
    expect(fin.remaining).toBe(600);
  });

  it("splits the bill pro-rata to each loading's quantity, in both currencies", () => {
    const fin = { finalCurrency: "AED", originalCurrency: "USD", rate: 3.6724, operator: "*" as const, billFinal: 1000, billOriginal: 272.3, received: 400, advance: 300, remaining: 600 };
    const two = loadingShare(fin, 10, 2)!; // 10 containers, 2 loaded
    expect(two.percent).toBe(20);
    expect(two.value).toBe(200);
    expect(two.advance).toBe(60);
    expect(two.received).toBe(80);
    expect(two.remaining).toBe(120);
    expect(two.valueOriginal).toBe(54.46);
    const all = loadingShare(fin, 10, 10)!;
    expect(all.remaining).toBe(600);
    expect(loadingShare(fin, 0, 2)).toBeNull();
    expect(loadingShare(null, 10, 2)).toBeNull();
  });
});

describe("P/S General Transfer Journal hand-off", () => {
  it("is not a stored lane destination and opens the journal on Sales Booking", () => {
    expect((PS_TRANSFER_DESTINATIONS as readonly string[]).includes(PS_JOURNAL_HANDOFF)).toBe(false);
    expect(psJournalRoute()).toBe("/dashboard/purchase/purchase-transit-lane?source=sales_booking");
  });
});
