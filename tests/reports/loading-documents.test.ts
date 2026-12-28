import { describe, expect, it } from "vitest";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { getInvoiceTemplate } from "@/lib/reports/invoice-templates/registry";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import {
  LOADING_DOCUMENTS, applyLoadingOverride, combineLoadingOverrides, isShippingDocType, localPurchaseEntryOverride, salesLoadingOverride,
} from "@/lib/reports/trade-documents/loading-documents";
import type { TradeDocType } from "@/lib/reports/trade-documents/types";

/** Owner 08-Dec-2026: six loading documents for every loading screen, through the Invoice Templates engine. */
const rec = {
  id: "po-1", purchase_order_no: "AE-001-0006", currency_code: "USD", created_at: "2026-12-02T00:00:00Z",
  form_data: { supplierName: "Al Ras Purchase & Sales", goodsEntries: [{ goodsName: "Cashew Kernel", netWeight: 26000, grossWeight: 28535, qtyNo: 10, qtyName: "Containers", coursePrice: 100, totalAmount: 1000, finalAmount: 1000 }] },
};
const input = (docType: TradeDocType) => purchaseOrderToTradeInput(rec, { docType, lang: "en", branding: { entityName: "Damaan Business Group" } as any });

describe("loading documents", () => {
  it("lists the eight documents, each file together, in the owner's order", () => {
    expect(LOADING_DOCUMENTS.map((d) => d.docType)).toEqual(["commercial_invoice", "packing_list", "bl_receipt", "air_waybill", "truck_receipt", "bilty", "freight_bilty", "loading_slip"]);
    expect(LOADING_DOCUMENTS.map((d) => d.group)).toEqual(["bill", "bill", "sea", "air", "road", "road", "road", "other"]);
    expect(isShippingDocType("bilty")).toBe(true);
    expect(isShippingDocType("commercial_invoice")).toBe(false);
  });

  it("an invoice for one loading is only for the loaded quantity (10 contracted, 2 loaded → 2)", () => {
    const out = applyLoadingOverride(input("commercial_invoice"), { loadingNo: "LE-000007", quantity: 2, netWeight: 5200, blNumber: "BL-9", containers: ["CAAU1"] });
    expect(out.goods[0].quantity).toBe(2);
    expect(out.goods[0].amount).toBe(200);
    expect(out.totals?.grandTotal).toBe(200);
    expect(out.totals?.totalNetWeight).toBe(5200);
    expect(out.transport?.blNumber).toBe("BL-9");
    expect(out.transport?.containers).toEqual(["CAAU1"]);
    expect(out.docNo).toMatch(/LE-000007$/);
  });

  it("leaves the bill untouched without a loading", () => {
    const base = input("commercial_invoice");
    expect(applyLoadingOverride(base, null)).toBe(base);
  });

  it("prints a Bilty / Truck Receipt with its own title and no prices", () => {
    for (const [dt, title] of [["bilty", "Bilty"], ["truck_receipt", "Truck Receipt"], ["bl_receipt", "BL Receipt"], ["air_waybill", "Air Waybill Receipt"], ["loading_slip", "Loading Slip"]] as const) {
      const html = getInvoiceTemplate("damaan_a4").render(applyLoadingOverride(input(dt), { quantity: 2, vehicleNo: "DXB-1234", driver: "Ali" }), DEFAULT_TEMPLATE_FLAGS);
      expect(html, dt).toContain(title);
      expect(html, dt).not.toMatch(/class="summary"/);
      expect(html, dt).toContain("DXB-1234");
    }
  });

  it("reads Sales and Local Purchase loadings, and adds several loadings together", () => {
    const s = salesLoadingOverride({ entry_no: 7, container_number: "MSKU1", container_type: "40FT", loading_date: "2026-12-05",
      details: { bl: "BL1", vessel: "WAN HAI", vehicle: "", driver: "", loadingPort: "Jebel Ali", receivedPort: "Karachi" },
      goods: [{ quantity: 2, gross: 100, net: 90, unit: "Bags" }] });
    expect(s).toMatchObject({ loadingNo: "LE-000007", quantity: 2, blNumber: "BL1", containers: ["MSKU1"], portOfLoading: "Jebel Ali" });
    const lp = localPurchaseEntryOverride({ loadedQuantity: 3, truckNo: "T-1", driverName: "Khan", netWeight: 30 }, 0);
    const both = combineLoadingOverrides([s, lp])!;
    expect(both.quantity).toBe(5);
    expect(both.netWeight).toBe(120);
    expect(both.vehicleNo).toBe("T-1");
  });
});
