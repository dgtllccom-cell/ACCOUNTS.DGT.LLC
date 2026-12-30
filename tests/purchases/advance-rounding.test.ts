import { describe, expect, it } from "vitest";
import { isAdvanceShortfallCleared } from "@/lib/purchases/advance-cleared";
import { resolveLoadingEligibility } from "@/lib/services/purchase-calculation-service";
import { resolvePurchaseBookingPaymentEntryDestination } from "@/lib/services/purchase-booking-transfer-routing";

const bill = (advancePaid: number) => ({
  total_goods_original: 193375, exchange_rate: 3.675, advance_paid: advancePaid, payment_status: "partial",
  form_data: { form: { paymentType: "Advance Payment", advancePercent: "10" }, goodsEntries: [{ totalAmount: 193375 }] },
});

describe("advance short by less than 1", () => {
  it("counts as paid and opens Remaining Payment (19,337 against 19,337.50)", () => {
    expect(resolvePurchaseBookingPaymentEntryDestination(bill(19337)).flow).toBe("remaining");
  });
  it("stays on Advance Payment when 1 or more is still missing", () => {
    expect(resolvePurchaseBookingPaymentEntryDestination(bill(19336.5)).flow).toBe("advance");
    expect(resolvePurchaseBookingPaymentEntryDestination(bill(0)).flow).toBe("advance");
    expect(isAdvanceShortfallCleared(1)).toBe(false);
  });
});

describe("advance paid in round instalments (owner request 2026-12-30)", () => {
  const order = (total: number, percent: string, paid: number) => ({
    total_goods_original: total, exchange_rate: 1, advance_paid: paid, payment_status: "partial",
    form_data: { form: { paymentType: "Advance Payment", advancePercent: percent }, goodsEntries: [{ totalAmount: total }] },
  });
  it.each([
    ["AE-001-0014", 1212500, "25", 303120],
    ["AE-001-0059", 160425000, "30", 48127000],
    ["AE-001-0060", 207576000, "20", 41515000],
    ["AE-001-0066", 3146400, "20", 629275],
  ])("%s counts as paid and unlocks Loading", (_no, total, percent, paid) => {
    expect(resolvePurchaseBookingPaymentEntryDestination(order(total, percent, paid)).flow).toBe("remaining");
    expect(resolveLoadingEligibility(order(total, percent, paid) as never).eligible).toBe(true);
  });
  it("a real shortfall still blocks Loading", () => {
    expect(resolveLoadingEligibility(order(1212500, "25", 303000) as never).eligible).toBe(false);
    expect(resolveLoadingEligibility(order(1212500, "25", 0) as never).eligible).toBe(false);
  });
});
