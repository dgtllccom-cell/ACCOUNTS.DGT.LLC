import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { studioDocKey, toStudioData } from "@/lib/reports/invoice-templates/studio-data";

const rec = {
  id: "po-9", purchase_order_no: "AE-001-0006", currency_code: "USD", created_at: "2026-12-01T00:00:00Z", exchange_rate: 3.675,
  form_data: { supplierName: "SUPPLIER ONE", form: { loadingPort: "Karachi Port" }, goodsEntries: [{ goodsName: "CASHEW KERNEL", netWeight: 26000, qtyNo: 1300, qtyName: "Cartons", coursePrice: 7.5, totalAmount: 195000, finalAmount: 195000 }] },
};
const input = purchaseOrderToTradeInput(rec, { docType: "purchase_invoice", lang: "en", branding: { entityName: "Damaan General Trading LLC", taxNumber: "104" } as never });

describe("Invoice Template Studio data", () => {
  it("passes only the bill's own values", () => {
    const d = toStudioData(input);
    expect(d.docKey).toBe("ii");
    expect(d.docNo).toBe(input.docNo);
    expect(d.company.co_name).toBe("Damaan General Trading LLC");
    expect(d.goods).toHaveLength(1);
    expect(d.goods[0]).toMatchObject({ desc: "CASHEW KERNEL", qty: 1300, net: 26000, rate: 7.5 });
    expect(d.container).toBe("");
    expect(d.costs).toEqual({ freight: 0, insurance: 0 });
  });
  it("maps each document type to a Studio document", () => {
    expect(studioDocKey("packing_list")).toBe("pl");
    expect(studioDocKey("contract")).toBe("ct");
    expect(studioDocKey("proforma_invoice")).toBe("pf");
    expect(studioDocKey("commercial_invoice")).toBe("ci");
  });
  it("the Studio page listens for the bill and prints without sample data", () => {
    const html = readFileSync("public/invoice-studio/index.html", "utf8");
    expect(html).toContain('"dgt-studio-data"');
    expect(html).toContain('"dgt-studio-ready"');
    expect(html).not.toContain("Printing connects to the ERP later");
  });
});
