import { describe, expect, it } from "vitest";
import { lotSlotSale } from "@/lib/services/stock-journal-service";
import { lotEvents, type LotRow } from "@/lib/stock-journal/lot-reports";

/** A sold Local Purchase lot shows the customer and sales order of its sale (LOT-2612-000002 -> SO-00000002), never "customer" + the GT receipt no. */
describe("Lot x Warehouse: sale line of a sold local-purchase lot", () => {
  const sale = { sales_order_no: "SO-00000002", customer_name: "Asad Ke Kha Warehouse Account", sold_at: "2026-12-24T07:14:42.565Z" };

  it("fills customer, sales order and sale date from the linked sales order", () => {
    expect(lotSlotSale("sold", sale)).toEqual({
      customerName: "Asad Ke Kha Warehouse Account", salesOrderNo: "SO-00000002", issuedAt: "2026-12-24T07:14:42.565Z",
    });
  });

  it("adds nothing for unsold stock, a missing sales order or blank values", () => {
    expect(lotSlotSale("available", sale)).toEqual({});
    expect(lotSlotSale("sold", undefined)).toEqual({});
    expect(lotSlotSale("sold", { sales_order_no: " ", customer_name: "", sold_at: null })).toEqual({});
  });

  it("the lot's sale event shows the real customer and sale entry; quantities unchanged", () => {
    const row = {
      id: "LT-lot-slot", sourceType: "local_purchase", sourceId: "lp1", lineKey: "LOT-2612-000002", stage: "sold",
      billNumber: "LP-JRN-00000001", systemBillNumber: "LP-JRN-00000001", date: "2026-12-22T18:00:42.024Z",
      productName: "Walnut Kernel", brand: "", size: "", origin: "UAE", unit: "Boxes", quantity: 2100, bookedQuantity: 2100,
      grossWeight: 21525, netWeight: 21000, truckOrContainer: "", blNumber: "", loadingRecordId: null, loadingRecordNo: null,
      warehouseName: "DAMAAN Warehouse", transferId: null, transferNo: "GT-2026-000001", destinationType: "warehouse",
      customerName: null, salesOrderNo: null, documentRef: null, confirmedAt: null, issuedAt: null,
      countryName: "UAE", branchName: "Dubai", supplierName: "Supplier",
    } as LotRow;
    const fixed = { ...row, ...lotSlotSale("sold", sale) } as LotRow;
    const ev = lotEvents([fixed]).find((e) => e.kind === "sale")!;
    expect(ev).toMatchObject({ party: "Asad Ke Kha Warehouse Account", entryNo: "SO-00000002", date: "2026-12-24", qty: 2100 });
    expect(fixed.quantity).toBe(row.quantity);
  });
});
