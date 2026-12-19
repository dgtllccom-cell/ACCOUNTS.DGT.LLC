/** The owner's own papers (17-Dec-2026): ruled tax invoice, light blue sheet, navy and gold contract; only saved values are printed. */
import { describe, expect, it } from "vitest";
import { officeDesignOf } from "@/lib/print-templates/form-design";
import { OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import { LOADING_NAMES, PURCHASE_NAMES, SALES_NAMES } from "@/lib/reports/trade-documents/document-names";

const bill = (more: object): any => ({
  txnKind: "purchase", tradeScope: "international", lang: "en", branding: { legalName: "Own Co", address: "Own Street 1", taxNumber: "TRN-OURS" }, docNo: "L-1", currency: "USD",
  seller: { name: "Supplier Co" }, buyer: { name: "Own Co" }, delivery: { incoterms: "CFR Dubai", paymentTerms: "Credit 30 days" }, bookingReports: { loading: "Loads next week." },
  goods: [{ description: "Almond", hsCode: "0802", quantity: 5, packages: 5, netWeight: 50, grossWeight: 51, unitPrice: 2, amount: 10, taxAmount: 0.5 }, { description: "Pistachio", hsCode: "0802", quantity: 5, unitPrice: 4, amount: 20, taxAmount: 1 }],
  totals: { subTotal: 30, taxAmount: 1.5, grandTotal: 31.5 }, ...more,
});
const html = (more: object) => renderInvoiceHtml(bill(more), OFFICE_TEMPLATE_ID, { ...DEFAULT_TEMPLATE_FLAGS, finalColumns: true });

describe("the owner's papers", () => {
  it("offers the six names first, in his order", () => {
    const six = ["commercial_invoice", "packing_list", "tax_invoice", "import_invoice", "invoice_packing_list"];
    expect(PURCHASE_NAMES.slice(0, 6).map((d) => d.id)).toEqual([...six, "purchase_contract"]);
    expect(SALES_NAMES.slice(0, 6).map((d) => d.id)).toEqual([...six, "sales_contract"]);
    expect(LOADING_NAMES.slice(0, 5).map((d) => d.id)).toEqual(six);
  });
  it("each paper starts in its own design; transport papers keep theirs", () => {
    expect(["tax_invoice", "purchase_contract", "proforma_invoice", "bilty"].map((id) => officeDesignOf(`invoice|${id}`))).toEqual(["ruled", "navy-gold", "sky", "classic"]);
    expect(officeDesignOf("ledger")).toBe("classic");
  });
  it("a supplier without a saved address is never printed with ours", () => {
    const page = html({ docType: "tax_invoice", nameId: "tax_invoice" });
    const box = page.slice(page.indexOf("Supplier Co"), page.indexOf("Own Co", page.indexOf("Supplier Co")));
    expect(box).not.toContain("Own Street 1"); expect(box).not.toContain("TRN-OURS");
    expect(page).toContain("Own Street 1"); // our own side
  });
  it("the tax summary adds the lines of one HS code", () => {
    const page = html({ docType: "tax_invoice", nameId: "tax_invoice" });
    expect(page).toContain("Tax Summary by HS Code"); expect(page).toContain("1.50 USD"); expect(page).toContain("5%");
    expect(html({ docType: "commercial_invoice" })).not.toContain("Tax Summary");
  });
  it("invoice and packing list are one print: prices above, weights below", () => {
    const page = html({ docType: "commercial_invoice", nameId: "invoice_packing_list" });
    expect(page).toContain('<h1 class="ti">Invoice &amp; Packing List</h1>'); expect(page).toContain('<h2 class="sct">Packing List</h2>');
    const below = page.slice(page.indexOf('<h2 class="sct">'));
    expect(below).toContain("51"); expect(below.slice(0, below.indexOf("</table>"))).not.toContain("USD");
  });
  it("a contract numbers its terms before the written reports", () => {
    const page = html({ docType: "contract", nameId: "purchase_contract" });
    expect(page).toContain("<li>Incoterms: CFR Dubai</li>"); expect(page.indexOf("<li>Incoterms")).toBeLessThan(page.indexOf("Loads next week."));
  });
});
