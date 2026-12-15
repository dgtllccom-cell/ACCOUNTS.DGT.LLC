import { describe, expect, it } from "vitest";
import { isSavedLocalSale, localSalesRedirect } from "@/lib/sales/local-sales-route";

describe("Local Sales never opens in Sales Booking", () => {
  it("recognises a sale saved by the Local Sales form, also when form_data is string-encoded", () => {
    expect(isSavedLocalSale({ form: { saleSource: "local" } })).toBe(true);
    expect(isSavedLocalSale(JSON.stringify({ form: { saleSource: "local" } }))).toBe(true);
    expect(isSavedLocalSale({ form: { saleSource: "lot", saleMode: "local" } })).toBe(false);
    expect(isSavedLocalSale({ form: { saleSource: "warehouse" } })).toBe(false);
    expect(isSavedLocalSale(null)).toBe(false);
  });
  it("sends new / edit Local Sale URLs to the Local Sales page", () => {
    expect(localSalesRedirect({ source: "local", mode: "new" })).toBe("/dashboard/sales/local-sales?mode=new&returnTo=%2Fdashboard%2Fsales%2Flocal-sales");
    expect(localSalesRedirect({ source: "local" })).toBe("/dashboard/sales/local-sales");
    expect(localSalesRedirect({ orderId: "o1", orderIsLocal: true })).toBe("/dashboard/sales/local-sales?salesOrderId=o1&returnTo=%2Fdashboard%2Fsales%2Flocal-sales");
    expect(localSalesRedirect({ orderId: "o1", orderIsLocal: false })).toBeNull();
    expect(localSalesRedirect({ mode: "new" })).toBeNull();
  });
});
