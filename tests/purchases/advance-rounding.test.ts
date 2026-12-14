import { describe, expect, it } from "vitest";
import { isAdvanceShortfallCleared } from "@/lib/purchases/advance-cleared";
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
