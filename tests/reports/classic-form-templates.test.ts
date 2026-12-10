import { describe, expect, it } from "vitest";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { getInvoiceTemplate } from "@/lib/reports/invoice-templates/registry";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocType } from "@/lib/reports/trade-documents/types";

/** Owner samples 08-Dec-2026: Proforma Grid, Ruled Tax Invoice and Damaan Classic templates. */
const rec = {
  id: "po-9", purchase_order_no: "AE-001-0017", currency_code: "USD", created_at: "2025-11-30T00:00:00Z",
  form_data: { supplierName: "DAMAAN GENERAL TRADING LLC", goodsEntries: [{ goodsName: "BASIL SEEDS", netWeight: 135000, qtyNo: 2700, qtyName: "PP", coursePrice: 2.13, totalAmount: 287550, finalAmount: 287550 }] },
};
const input = (docType: TradeDocType, lang: "en" | "ar" = "en") => purchaseOrderToTradeInput(rec, { docType, lang, branding: { entityName: "Damaan General Trading LLC" } as any });

describe("classic form templates", () => {
  for (const id of ["proforma_grid", "ruled_tax", "damaan_classic"] as const) {
    it(`${id}: invoice with goods and value, packing list without prices`, () => {
      const inv = getInvoiceTemplate(id).render(input("proforma_invoice"), DEFAULT_TEMPLATE_FLAGS);
      expect(inv).toContain("BASIL SEEDS");
      expect(inv).toContain("287,550");
      expect(inv).toContain("grp-goods-fill");
      const pl = getInvoiceTemplate(id).render(input("packing_list"), DEFAULT_TEMPLATE_FLAGS);
      expect(pl).toContain("BASIL SEEDS");
      expect(pl).not.toContain("287,550");
    });
    it(`${id}: right-to-left in Arabic`, () => {
      expect(renderInvoiceHtml(input("commercial_invoice", "ar"), id, DEFAULT_TEMPLATE_FLAGS)).toMatch(/<html lang="ar" dir="rtl">/);
    });
  }
  it("keeps the sample wording", () => {
    expect(getInvoiceTemplate("proforma_grid").render(input("proforma_invoice"), DEFAULT_TEMPLATE_FLAGS)).toContain("Total Invoice Value");
    expect(getInvoiceTemplate("ruled_tax").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS)).toContain("Authorised Signatory");
    expect(getInvoiceTemplate("damaan_classic").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS)).toContain("ORIGINAL FOR RECIPIENT");
  });
});
