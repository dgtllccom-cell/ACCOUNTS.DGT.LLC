import { describe, expect, it } from "vitest";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { getInvoiceTemplate, listTemplatesForDocType } from "@/lib/reports/invoice-templates/registry";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocType } from "@/lib/reports/trade-documents/types";

/** Owner design 08-Dec-2026: the Damaan A4 layout is a picker template for every document type. */
const rec = {
  id: "po-ae-6",
  purchase_order_no: "AE-001-0006",
  currency_code: "USD",
  created_at: "2026-12-02T00:00:00Z",
  form_data: {
    supplierName: "Al Ras Purchase & Sales",
    goodsEntries: [{ goodsName: "Cashew Kernel", netWeight: 26000, grossWeight: 28535, qtyNo: 1300, qtyName: "CARTONS", coursePrice: 546.6563, totalAmount: 710653.13, finalAmount: 710653.13 }],
  },
};
const input = (docType: TradeDocType, lang: "en" | "ur" = "en") =>
  purchaseOrderToTradeInput(rec, { docType, lang, branding: { entityName: "Damaan Business Group" } as any });

describe("Damaan A4 template", () => {
  it("is registered for commercial invoice and packing list", () => {
    expect(getInvoiceTemplate("damaan_a4").id).toBe("damaan_a4");
    for (const dt of ["commercial_invoice", "packing_list"] as const) {
      expect(listTemplatesForDocType(dt).map((d) => d.id)).toContain("damaan_a4");
    }
  });

  it("prints the commercial invoice with goods, totals and the document number", () => {
    const html = getInvoiceTemplate("damaan_a4").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("AE-001-0006");
    expect(html).toContain("Cashew Kernel");
    expect(html).toContain("710,653.13");
    expect(html).toMatch(/class="summary"/);
  });

  it("prints the packing list without prices, with quantity and weight tiles", () => {
    const html = getInvoiceTemplate("damaan_a4").render(input("packing_list"), DEFAULT_TEMPLATE_FLAGS);
    expect(html).toMatch(/class="tiles"/);
    expect(html).not.toMatch(/class="summary"/);
    expect(html).toContain("26,000");
  });

  it("turns right-to-left in Urdu and goes through the normal print pipe", () => {
    const html = renderInvoiceHtml(input("commercial_invoice", "ur"), "damaan_a4", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toMatch(/<html lang="ur" dir="rtl">/);
    expect(html).toContain("grp-goods-fill");
  });
});
