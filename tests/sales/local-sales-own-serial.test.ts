import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner rule 2-Jan-2027: Local Sales and Sales Booking each have their own bill number series.
describe("sales bill numbers", () => {
  const src = readFileSync("app/api/erp/sales/orders/route.ts", "utf8");
  it("Local Sales draws LS- numbers from its own counter", () => {
    expect(src).toContain('nextModuleSerial(admin, "local_sales_bill", "module_sales", "global", "LS")');
  });
  it("Sales Booking keeps the SO- counter", () => {
    expect(src).toContain('nextModuleSerial(admin, `${sharedSerialModule}_bill`, "module_sales", "global", "SO")');
  });
  it("Local Purchase keeps its own LP-JRN counter", () => {
    const lp = readFileSync("app/api/erp/purchases/local-purchase/accept/route.ts", "utf8");
    expect(lp).toContain('p_entity_type: "local_purchase_global"');
  });
});
