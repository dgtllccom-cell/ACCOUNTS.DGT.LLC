import { describe, expect, it } from "vitest";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

const bill = (over: Partial<TradeDocumentInput> = {}): TradeDocumentInput => ({
  docType: "sales_invoice", txnKind: "sales", lang: "en", docNo: "SB-1", docDate: "2026-12-20", currency: "USD",
  branding: { legalName: "Branch Co" } as TradeDocumentInput["branding"],
  seller: { name: "Branch Co" }, buyer: { name: "Customer A" },
  goods: [{ description: "Walnut", brand: "Gold", size: "Large", hsCode: "080232", origin: "Chile", packages: 10, unit: "Cartons", quantity: 10, netWeight: 100, grossWeight: 110, unitPrice: 5, amount: 500, taxAmount: 25 }],
  totals: { subTotal: 500, taxAmount: 25, grandTotal: 525 },
  ...over,
} as TradeDocumentInput);

describe("DGT invoice layout (owner 25-Dec-2026)", () => {
  it("prints goods, brand and size in one column, then HS code and origin", () => {
    const html = renderInvoiceHtml(bill(), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("GOODS · BRAND · SIZE");
    expect(html).toContain("ORIGIN");
    expect(html).toContain("Chile");
    expect(html).toContain("Brand: Gold · Size: Large");
  });

  it("puts bill details and bank on one side, quantity, weights, tax and final amount on the other", () => {
    const html = renderInvoiceHtml(bill(), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    for (const w of ["Bill details:", "Bank details:", "TOTAL QUANTITY", "GROSS WEIGHT", "NET WEIGHT", "FINAL AMOUNT", "110.000 KG"]) expect(html).toContain(w);
  });

  it("carries the group seal once, for purchase and sales alike", () => {
    for (const b of [bill(), bill({ docType: "purchase_invoice", txnKind: "purchase", nameId: "import_invoice" })]) {
      expect(renderInvoiceHtml(b, "tax_invoice", DEFAULT_TEMPLATE_FLAGS).match(/damaan-business-group-seal\.svg/g)).toHaveLength(1);
    }
  });

  it("a purchase names the supplier as seller and our company as buyer", () => {
    const html = renderInvoiceHtml(bill({ docType: "tax_invoice", txnKind: "purchase", seller: { name: "Supplier X" }, buyer: { name: "Branch Co" } }), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("Seller:");
    expect(html).toContain("Supplier X");
  });
});
