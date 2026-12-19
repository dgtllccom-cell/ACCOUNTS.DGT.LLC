import { describe, expect, it } from "vitest";
import { buildPurchaseBookingReport } from "@/lib/purchases/booking-report";
// @ts-expect-error — plain JSX module without types
import { SBK_OPTIONS } from "@/features/sales/components/sales-booking-shell";
import { t } from "@/lib/i18n/ui";

describe("payment method (cash / bank / transfer account) — a label only", () => {
  it("the purchase report carries the chosen method from the saved form", () => {
    const order = { id: "o1", order_no: "AE-1", form_data: { form: { paymentType: "Credit", paymentMethod: "bank" }, goodsEntries: [] } };
    const data = buildPurchaseBookingReport(order as never, { userName: "A", userRole: "super_admin" });
    expect(data.paymentMethod).toBe("bank");
  });
  it("sales offers the same three names, in all five languages", () => {
    expect((SBK_OPTIONS.paymethod as string[][]).map(([v]) => v)).toEqual(["cash", "bank", "transfer_account"]);
    for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) {
      for (const [, key] of SBK_OPTIONS.paymethod as string[][]) expect(t(lang, key as never)).not.toBe(key);
    }
  });
});
