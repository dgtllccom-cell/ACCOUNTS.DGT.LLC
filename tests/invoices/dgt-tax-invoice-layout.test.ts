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

describe("Local Sales and Local Purchase in the country's own currency (owner 25-Dec-2026)", () => {
  it("a local bill booked in USD prints in AED with the bill's own rate, and names the booked currency", () => {
    const html = renderInvoiceHtml(bill({ tradeScope: "local", functionalCurrency: "AED", exchangeRate: 3.6725 }), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("AED 1,836.25");
    expect(html).toContain("AED 1,928.06");
    expect(html).toContain("BOOKED IN USD AT 1 USD = 3.6725 AED");
  });

  it("a Pakistan local purchase already in PKR stays as it is", () => {
    const html = renderInvoiceHtml(bill({ tradeScope: "local", txnKind: "purchase", currency: "PKR", functionalCurrency: "PKR", exchangeRate: 1 }), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("PKR 525.00");
    expect(html).not.toContain("BOOKED IN");
  });

  it("an import / export bill keeps its own currency", () => {
    const html = renderInvoiceHtml(bill({ tradeScope: "international", functionalCurrency: "AED", exchangeRate: 3.6725 } as never), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("USD 525.00");
  });
});

describe("DGT two-sheet contract (owner 25-Dec-2026)", () => {
  it("a purchase contract has two sheets: contract + proforma on sheet 1, the step reports and signatures on sheet 2", () => {
    const html = renderInvoiceHtml(bill({ docType: "contract", txnKind: "purchase", nameId: "purchase_contract", seller: { name: "Supplier X" }, buyer: { name: "Branch Co" },
      bookingReports: { loading: "Loaded at Kashgar", quantity: "10 cartons", payment: "TT at sight", final: "Closed" } }), "tax_invoice", DEFAULT_TEMPLATE_FLAGS);
    expect(html).toContain("PURCHASE CONTRACT");
    expect(html).toContain("PROFORMA INVOICE");
    expect(html.match(/class="page page-2 sheet"/g)).toHaveLength(1);
    for (const w of ["STEP 1", "LOADING REPORT", "Loaded at Kashgar", "STEP 3", "TT at sight", "FOR BUYER", "FOR SELLER", "Page 2 of 2"]) expect(html).toContain(w);
    expect(html.match(/damaan-business-group-seal\.svg/g)).toHaveLength(1);
  });

  it("a sales contract says SALES CONTRACT", () => {
    expect(renderInvoiceHtml(bill({ docType: "contract", nameId: "sales_contract" }), "tax_invoice", DEFAULT_TEMPLATE_FLAGS)).toContain("SALES CONTRACT");
  });
});
