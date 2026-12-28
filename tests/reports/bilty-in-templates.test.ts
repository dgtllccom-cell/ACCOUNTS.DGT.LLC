import { describe, expect, it } from "vitest";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { groupedNames, namesFor } from "@/lib/reports/trade-documents/document-names";
import { applyLoadingOverride } from "@/lib/reports/trade-documents/loading-documents";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

const bill = {
  docType: "bilty", txnKind: "purchase", tradeScope: "local", lang: "en", docNo: "PB-1", docDate: "2026-12-20", currency: "USD",
  branding: { legalName: "Branch Company", address: "Chaman", phone: "081", logoUrl: "https://x.test/logo.png" },
  seller: { name: "The Seller" }, buyer: { name: "The Buyer", phone: "0300" }, notes: "Handle with care",
  transport: { portOfLoading: "Chaman", portOfDischarge: "Karachi" }, goods: [{ description: "Walnut", brand: "Gold", quantity: 100, unit: "Bags", unitPrice: 7, amount: 7654 }],
} as unknown as TradeDocumentInput;
const one = applyLoadingOverride(bill, { loadingNo: "L1", loadingDate: "2026-12-22", quantity: 40, vehicleNo: "TRK 991", driver: "Rahim" });

describe("the owner's bilties in the invoice templates", () => {
  it("are the truck papers of a loading and of a bill, with their own names", () => {
    for (const loading of [true, false]) expect(groupedNames(namesFor("purchase", loading), "Truck").find((g) => g.group === "road")!.names.slice(0, 2).map((x) => x.titleKey)).toEqual(["bilty.route", "bilty.freight"]);
  });
  it("print this loading's truck, driver and quantity, whatever invoice layout is chosen, and never a price", () => {
    for (const template of ["dgt_office", "tax_invoice", "classic"]) {
      const html = renderInvoiceHtml(one, template);
      expect(html).toContain("A4 landscape");
      for (const text of ["Route Bilty", "TRK 991", "Rahim", "The Seller", "The Buyer", "Branch Company", "https://x.test/logo.png", "PB-1-L1", "40 Bags", "Handle with care"]) expect(html).toContain(text);
      expect(html).not.toContain("7654");
      expect(html).not.toContain("Handle with care · Rahim");
    }
    const freight = renderInvoiceHtml({ ...one, docType: "freight_bilty" }, "dgt_office");
    expect(freight).toContain("Freight Bilty"); expect(freight).toContain("A4 portrait"); expect(freight).not.toContain("7654");
  });
  it("carry the copy's own heading and the reader's language", () => {
    expect(renderInvoiceHtml({ ...one, nameId: "bilty_driver" }, "classic")).toContain("Bilty (Driver Copy)");
    expect(renderInvoiceHtml({ ...one, lang: "ur" }, "classic")).toContain("راستہ بلٹی");
  });
});
