import { describe, expect, it } from "vitest";
import { foldUsage, usageKey } from "@/lib/accounts/account-usage";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { buildAccountProfileCardConfig } from "@/lib/reports/master-profiles/build-account-profile-card";
import { buildMasterProfileReportHtml, PROFILE_PARTS } from "@/lib/reports/open-master-profile-report-window";
import { proformaColumns, proformaParts, renderProforma, type ProformaData } from "@/lib/reports/proforma-paper";

const branding = { entityName: "Our Company", legalName: "Our Company", countryName: "UAE", address: "Street", phone: "1", email: "e", website: "w", taxNumber: "T1", logoUrl: null } as never;
const bill = { docType: "proforma_invoice", tradeScope: "international", lang: "en", branding, docNo: "PFI-1", docDate: "2026-12-31", seller: { name: "The Supplier" }, buyer: { name: "The Customer" }, currency: "USD", goods: [{ description: "Walnut <x>", quantity: 2, unit: "BAGS", unitPrice: 50, amount: 100, taxAmount: 5 }] };
const data: ProformaData = { company: { name: "C", logo: "/l.png", address: "", tel: "", web: "", email: "", taxNo: "" }, title: "Proforma Invoice", no: "1", date: "2026-12-31", refNo: "", refDate: "", trade: { mode: "By Sea", transport: "", side: "import", bl: "", from: "A", to: "B" }, party: { name: "P", address: "", phone: "", taxNo: "", place: "" }, lines: [{ name: "G", hs: "", qty: 1, unit: "BAGS", rate: 10, taxable: 10, vat: null }], currency: "AED", taxWord: "VAT", taxIdWord: "TRN", bank: { name: "", branch: "", account: "", iban: "", swift: "" }, terms: [], paymentTerms: "", dueDate: "" };

describe("proforma invoice", () => {
  it("names the other side of the deal, with its totals", () => {
    const buy = renderInvoiceHtml({ ...bill, txnKind: "purchase" } as never, "tax_invoice"), sell = renderInvoiceHtml({ ...bill, txnKind: "sales" } as never, "tax_invoice");
    expect(buy).toContain("The Supplier"); expect(buy).not.toContain("The Customer"); expect(buy).toContain("Import</bdi>"); expect(sell).toContain("The Customer"); expect(sell).toContain("Export</bdi>");
    expect(buy).toContain("105.00"); expect(buy).toContain("Walnut &lt;x&gt;");
  });
  it("shows no import, export or countries on a local bill", () => { const html = renderInvoiceHtml({ ...bill, txnKind: "sales", tradeScope: "local" } as never, "tax_invoice"); expect(html).not.toContain("Import / Export"); expect(html).not.toContain("Loading Country"); });
  it("switches every part and column off on its own, and never makes up a tax", () => {
    const o = { landscape: false, z: 1, shows: () => true }, full = renderProforma(data, "en", o).length;
    for (const k of [...proformaParts("en").top, ...proformaParts("en").low].map((x) => x.key).concat(proformaColumns("en").map((c) => `f_${c.key}`))) expect(renderProforma(data, "en", { ...o, shows: (x) => x !== k }).length, k).toBeLessThan(full);
    expect(renderProforma(data, "en", o)).not.toContain("0.00 %"); expect(renderProforma(data, "en", o)).toMatch(/Total VAT Amount<\/span><b>—/);
  });
});

describe("customer account profile", () => {
  const make = (hidden: string[]) => buildMasterProfileReportHtml(buildAccountProfileCardConfig({ accountId: "1", accountCode: "ACC-1", accountName: "Holder", usage: [{ key: "sales_booking", side: "DR", records: 3, last: "2026-12-01" }], documents: [{ type: "Passport", number: "X9" }], hidden }, branding, "en"));
  it("switches every part off on its own", () => { const full = make([]).length; for (const k of PROFILE_PARTS) expect(make([k]).length, k).toBeLessThan(full); });
  it("shows the documents the customer holds", () => { expect(make(["fields"])).toContain("X9"); });
  it("counts entries by the module they were posted from", () => {
    expect([usageKey("purchase", "purchase_booking_transfer"), usageKey("purchase", "purchase_advance_payment"), usageKey("local_purchase", "local_purchase_transfer"), usageKey("sales", "sales_transfer"), usageKey("", "")]).toEqual(["purchase_booking", "advance", "local_purchase", "sales_booking", "roznamcha"]);
    const u = foldUsage([{ module: "purchase", type: "purchase_booking_transfer", n: 2, dr: true, cr: false, last: "2026-12-01" }, { module: "sales", type: "sales_transfer", n: 1, dr: false, cr: true, last: "2026-12-05" }]);
    expect(u.find((x) => x.key === "ledger")).toEqual({ key: "ledger", side: "DR / CR", records: 3, last: "2026-12-05" });
  });
});
