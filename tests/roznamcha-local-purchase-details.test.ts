import { describe, expect, it } from "vitest";
import { localPurchaseDetails } from "@/features/roznamcha/lib/journal-view";

const labels = { bill: "Local Purchase Bill", goods: "Goods", supplier: "Supplier", qty: "Qty", gross: "Gross WT", net: "Net WT", price: "Price", total: "Total with tax" };

describe("local purchase journal details", () => {
  it("reads like a bill: number, goods, quantity, weights, price and total", () => {
    const row = { source_reference_no: "LP-JRN-00000023", local_purchase: { goods_name: "Pistachio Kernel", numbers: "1000.0000", quantity_name: "Cartons", total_gross_weight: "10200", net_weight: "10000", purchase_cost: "950000", purchase_currency: "AED", final_cost: "997500", local_currency: "AED", supplier_name: null } };
    expect(localPurchaseDetails(row, labels)).toBe("Local Purchase Bill: LP-JRN-00000023 | Goods: Pistachio Kernel | Qty: 1,000 Cartons | Gross WT: 10,200 KG | Net WT: 10,000 KG | Price: 950,000 AED | Total with tax: 997,500 AED");
  });

  it("leaves every other entry as it is", () => {
    expect(localPurchaseDetails({ narration: "Cash" }, labels)).toBe("");
  });
});
