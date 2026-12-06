import { describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  PAYMENT_OPTIONS, PAYMENT_TYPES, paymentOptionHref, paymentSourceParam, purchaseSourceFilter, salesSourceFilter,
  searchParamsToQuery, withPaymentSource,
} from "@/lib/journal/payment-options";

describe("Daily Payment Entry — four Payment Options on the existing journal pages", () => {
  it("defines exactly the four options, by area and source", () => {
    expect(PAYMENT_OPTIONS.map(o => o.label)).toEqual([
      "Sales Booking Payment Option", "Local Sales Payment Option", "Purchase Booking Payment Option", "Local Purchase Payment Option",
    ]);
    expect(PAYMENT_TYPES.sales.map(t => t.type)).toEqual(["advance", "credit", "remaining", "history", "final"]);
    expect(PAYMENT_TYPES.purchase.map(t => t.type)).toEqual(["advance", "endorsement", "credit", "remaining", "history", "final"]);
  });

  it("maps ?source= to the journal's existing source filter; no source keeps the combined view", () => {
    expect(paymentSourceParam("local")).toBe("local");
    expect(paymentSourceParam(["booking"])).toBe("booking");
    expect(paymentSourceParam("all")).toBeUndefined();
    expect(paymentSourceParam(undefined)).toBeUndefined();
    expect(salesSourceFilter("booking")).toBe("sales_booking");
    expect(salesSourceFilter("local")).toBe("local_sales");
    expect(purchaseSourceFilter("booking")).toBe("purchase_booking");
    expect(purchaseSourceFilter("local")).toBe("local_purchase");
    expect(purchaseSourceFilter(undefined)).toBeUndefined();
  });

  it("builds option links on the existing routes and keeps other parameters", () => {
    expect(paymentOptionHref("purchase", "local", "credit")).toBe("/dashboard/journal/purchase-order-payment/credit?source=local");
    expect(withPaymentSource("/dashboard/journal/sales-order-payment/charges?salesOrderNo=SO-1", "local"))
      .toBe("/dashboard/journal/sales-order-payment/credit?salesOrderNo=SO-1&source=local");
    expect(withPaymentSource("/dashboard/journal/purchase-order-payment/final", undefined)).toBe("/dashboard/journal/purchase-order-payment/final");
    expect(withPaymentSource("/dashboard/purchase/stock", "local")).toBe("/dashboard/purchase/stock");
    expect(searchParamsToQuery({ a: "1", b: ["2", "3"], c: undefined })).toBe("?a=1&b=2&b=3");
    expect(searchParamsToQuery({})).toBe("");
  });

  it("the menu lists every page of every option exactly once, all on the existing journal routes", () => {
    const sidebar = fs.readFileSync("components/layout/digital-dock-premium-sidebar.tsx", "utf8");
    for (const option of PAYMENT_OPTIONS) {
      expect(sidebar).toContain(`nt("${option.label}")`);
      for (const { type } of PAYMENT_TYPES[option.area]) {
        const href = paymentOptionHref(option.area, option.source, type);
        expect(sidebar.split(`"${href}"`).length - 1).toBe(1);
      }
    }
    expect(sidebar).not.toContain("order-payment/charges");
  });

  it("no second route renders the Credit or Advance Completed screen", () => {
    for (const area of ["sales", "purchase"]) {
      const charges = fs.readFileSync(`app/dashboard/journal/${area}-order-payment/charges/page.tsx`, "utf8");
      expect(charges).toContain("redirect(");
      expect(charges).not.toContain("OrderPaymentJournal");
    }
    const nil = fs.readFileSync("app/dashboard/journal/final-payments/advance-nil/page.tsx", "utf8");
    expect(nil).toContain("/dashboard/journal/purchase-order-payment/advance-completed");
    expect(nil).not.toContain("OrderPaymentJournal");
  });
});
