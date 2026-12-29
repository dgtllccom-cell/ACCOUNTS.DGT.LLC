import { describe, expect, it } from "vitest";
import { customerMessage, customerMessageHtml } from "@/lib/reports/customer-message";
import { INVOICE_TEMPLATES } from "@/lib/reports/invoice-templates/registry";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";

const bill = (over: Record<string, any> = {}): any => ({ docType: "sales_invoice", txnKind: "sales", tradeScope: "local", lang: "ur", docNo: "SO-7", docDate: "2026-12-20", currency: "AED", branding: { legalName: "Sample Company" }, seller: { name: "Sample Company" }, buyer: { name: "First Customer" }, goods: [{ description: "Walnut", quantity: 100, unit: "Bags", unitPrice: 10, amount: 1000 }], totals: { grandTotal: 1050 }, ...over });
const noteOf = (html: string) => (/<div data-customer-message[\s\S]*?<\/div>/.exec(html)?.[0] ?? "").replace(/<[^>]+>/g, "");

describe("message to the customer", () => {
  it.each([...INVOICE_TEMPLATES.map((t) => t.id), "dgt_office"])("stands once at the bottom of a sales bill in the %s template, with that bill's own facts", (id) => {
    const html = renderInvoiceHtml(bill(), id);
    expect(html.match(/data-customer-message/g)).toHaveLength(1);
    expect(noteOf(html)).toContain("محترم First Customer، آپ کا بل نمبر SO-7 تیار ہے۔ تاریخ: 20-12-2026۔ کل رقم: AED 1,050.00۔"); expect(html.indexOf("data-customer-message")).toBeGreaterThan(html.lastIndexOf("Walnut"));
    const next = noteOf(renderInvoiceHtml(bill({ docNo: "SO-8", buyer: { name: "Second" }, totals: { grandTotal: 70 }, lang: "en" }), id));
    expect(next).toContain("Dear Second, your bill no. SO-8 is ready."); expect(next).toContain("AED 70.00"); expect(next).not.toContain("SO-7");
  });
  it("is not put on purchase bills, contracts, packing lists or loading papers", () => {
    for (const over of [{ txnKind: "purchase", docType: "purchase_invoice" }, { docType: "contract" }, { docType: "packing_list" }, { docType: "bilty" }]) expect(renderInvoiceHtml(bill(over), "modern")).not.toContain("data-customer-message");
  });
  it("speaks five languages, leaves out what the bill does not say, and keeps names as text", () => {
    const f = { name: "A <b>", number: "B-1", date: "2026-01-02", total: 10, currency: "USD", left: 4, link: "https://x.test/i/1" };
    expect(new Set(["en", "ur", "ar", "fa", "ps"].map((l) => customerMessage(l, f))).size).toBe(5);
    expect(customerMessage("en", f)).toBe("Dear A <b>, your bill no. B-1 is ready.\nDate: 02-01-2026.\nTotal amount: USD 10.00.\nLeft to pay: USD 4.00.\nSee the bill: https://x.test/i/1\nThank you.");
    expect(customerMessage("en", { total: 0, left: 0 })).toBe("Dear customer, your bill is ready.\nThank you."); expect(customerMessageHtml("en", f)).not.toContain("<b>");
  });
});
