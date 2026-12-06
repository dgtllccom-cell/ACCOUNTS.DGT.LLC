import { describe, expect, it } from "vitest";
import { renderTaxInvoice } from "@/lib/reports/invoice-templates/tax-invoice";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import { salesOrderToTradeInput, type MapOptions } from "@/lib/reports/trade-documents/from-transaction";

const order = {
  sales_order_no: "SO-TEST",
  customer_name: "Test Buyer",
  form_data: { form: { customerAccountNo: "BR-012", customerAccountName: "Test Buyer" } },
};
const options: MapOptions = {
  docType: "sales_invoice",
  lang: "en",
  branding: { entityName: "Test Seller", address: "Seller Street" } as MapOptions["branding"],
};

describe("sales invoice buyer", () => {
  it("prints the linked buyer company and account alongside the original seller", () => {
    const input = salesOrderToTradeInput(order, {
      ...options,
      salesInvoiceBuyer: {
        name: "Test Buyer Trading LLC",
        accountCode: "BR-012",
        accountName: "Test Buyer",
        accountNumber: "ACC-TEST",
        address: "Buyer Street",
        phone: "555-0100",
        email: "buyer@example.test",
        registrationNumber: "LIC-TEST",
        taxId: "TRN-TEST",
      },
    });
    const html = renderTaxInvoice(input, DEFAULT_TEMPLATE_FLAGS);
    expect(input.seller?.address).toBe("Seller Street");
    for (const value of ["Test Buyer Trading LLC", "BR-012 — Test Buyer", "ACC-TEST", "Buyer Street",
      "555-0100", "buyer@example.test", "LIC-TEST", "TRN-TEST"]) expect(html).toContain(value);
  });

  it("uses the saved company fields and falls back to the buyer account's available details", () => {
    const input = salesOrderToTradeInput({
      ...order,
      form_data: { form: { ...order.form_data.form, customerCompanyAddress: "Saved Buyer Street", customerAccountEmail: "saved@example.test" } },
    }, { ...options, salesInvoiceBuyer: { name: "Test Buyer", address: "Later address", phone: "555-0100" } });
    expect(input.buyer).toMatchObject({ name: "Test Buyer", accountCode: "BR-012", address: "Saved Buyer Street",
      phone: "555-0100", email: "saved@example.test" });
    expect(input.buyer?.taxId).toBeUndefined();
    expect(input.buyer?.registrationNumber).toBeUndefined();
  });
});
