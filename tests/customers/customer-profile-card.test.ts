import { describe, expect, it } from "vitest";
import { buildCustomerProfileCardConfig } from "@/lib/reports/master-profiles/build-customer-profile-card";
import { buildMasterProfileReportHtml } from "@/lib/reports/open-master-profile-report-window";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";

const branding: DocumentBranding = {
  entityName: "DAMAAN GENERAL TRADING L.L.C.", legalName: null, logoUrl: null, stampUrl: null, address: "Al Ras, Deira, Dubai",
  phone: "+971 54 481 6664", email: "info@dgt.llc", website: "www.dgt.llc", registrationNumber: null, taxNumber: null,
  countryName: "United Arab Emirates", branchName: "Al Ras", baseCurrency: "AED", bank: null, raw: null,
};

const summary: PartyAffiliationSummary = {
  customerName: "Asmatullah Abdullah",
  companies: [{ id: "co1", name: "Damaan General Trading", businessType: "Importer & Exporter", cityName: "Dubai", countryName: "UAE" }],
  employees: [],
  banks: [{ id: "b1", bankName: "Emirates NBD", accountNumber: "AE07 0260 0010 1234 5678 901", currency: "AED", branchCode: "Deira", accountStatus: "Active" }],
  warehouses: [],
  trucks: [],
  clearingAgents: [],
  accounts: [{ id: "a1", code: "AE-001-0004", name: "Asmatullah Abdullah", currency: "AED", currentBalance: 0, domain: "Customer", scope: "STANDARD", countryName: "UAE", branchName: "Dubai Main Branch" }],
  transactionsSummary: { totalEntries: 12, latestEntryDate: "2026-11-15" },
};

const record = {
  customer: { id: "11111111-1111-4111-8111-111111111111", customer_name: "Asmatullah Abdullah", person_code: "CUS-000124", father_name: "Abdullah", mobile: "+92 322 838 3284", email: "asmat@dgt.llc", is_active: true, created_at: "2026-11-15T00:00:00Z" },
  meta: {
    customerType: "Male",
    remarks: "Key customer for import and export.\nCustomer is in good standing.",
    contacts: [{ type: "Mobile", value: "+92 322 838 3284" }],
    documents: [
      { type: "Passport", number: "CT8594534" },
      { type: "Emirates ID", number: "784-1980-XXXXXX-7" },
    ],
  },
  summary,
};

describe("Customer Account Profile card (customer view print)", () => {
  it.each(["en", "ur", "ar", "fa", "ps"] as const)("renders real customer, 360 and document data in %s", (lang) => {
    const html = buildMasterProfileReportHtml(buildCustomerProfileCardConfig(record, branding, lang));
    for (const value of [
      "Asmatullah Abdullah", "CUS-000124", "AE-001-0004", "Abdullah", "CT8594534", "784-1980-XXXXXX-7",
      "Emirates NBD", "AE07 0260 0010 1234 5678 901", "Importer &amp; Exporter", "Customer is in good standing.",
    ]) expect(html).toContain(value);
    expect(html).toContain("size: A4 portrait");
    expect(html).toContain('class="pc-extra"');
    if (lang !== "en") expect(html).toContain('dir="rtl"');
  });

  it("works without a Party 360 summary (no invented values)", () => {
    const html = buildMasterProfileReportHtml(buildCustomerProfileCardConfig({ ...record, summary: null }, branding, "en"));
    expect(html).toContain("CUS-000124");
    expect(html).not.toContain("Emirates NBD");
  });
});
