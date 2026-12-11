import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { getInvoiceTemplate } from "@/lib/reports/invoice-templates/registry";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocType } from "@/lib/reports/trade-documents/types";

const rec = {
  id: "po-9", purchase_order_no: "AE-001-0017", currency_code: "USD", created_at: "2025-11-30T00:00:00Z",
  form_data: { supplierName: "DAMAAN GENERAL TRADING LLC", goodsEntries: [{ goodsName: "BASIL SEEDS", netWeight: 135000, qtyNo: 2700, qtyName: "PP", coursePrice: 2.13, totalAmount: 287550, finalAmount: 287550 }] },
};
const input = (docType: TradeDocType, lang: "en" | "ar" | "ur" = "en") =>
  purchaseOrderToTradeInput(rec, { docType, lang, branding: { entityName: "Damaan General Trading LLC" } as never });

describe("DGT Studio template", () => {
  it("prints goods and value for an invoice and no prices on a packing list", () => {
    const inv = getInvoiceTemplate("studio").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS);
    expect(inv).toContain("BASIL SEEDS");
    expect(inv).toContain("287,550");
    const pl = getInvoiceTemplate("studio").render(input("packing_list"), DEFAULT_TEMPLATE_FLAGS);
    expect(pl).toContain("BASIL SEEDS");
    expect(pl).not.toContain("287,550");
  });
  it("runs right to left in Arabic and Urdu", () => {
    for (const l of ["ar", "ur"] as const) expect(renderInvoiceHtml(input("commercial_invoice", l), "studio", DEFAULT_TEMPLATE_FLAGS)).toMatch(/dir="rtl"/);
  });
  it("adds exchange rate and final amount per line from the bill's own rate", () => {
    const inp = { ...input("commercial_invoice"), exchangeRate: 3.6725, functionalCurrency: "AED" };
    const html = getInvoiceTemplate("studio").render(inp, DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("3.6725");
    expect(html).toContain("1,056,027.38");
    expect(html).toContain("Final Amount (AED)");
    expect(getInvoiceTemplate("studio").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS)).not.toContain("Final Amount");
  });
  it("splits a contract into two sheets", () => {
    expect(getInvoiceTemplate("studio").render(input("contract"), DEFAULT_TEMPLATE_FLAGS)).toContain("page-2");
  });
  it.skipIf(!process.env.STUDIO_OUT)("writes a sample for a visual check", () => {
    writeFileSync(`${process.env.STUDIO_OUT}/studio-sample.html`, getInvoiceTemplate("studio").render(input("commercial_invoice"), DEFAULT_TEMPLATE_FLAGS));
  });
});
