import { describe, expect, it, vi } from "vitest";

const out = vi.hoisted(() => ({ html: "" }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint: (html: string) => { out.html = html; } } }));
import { openCompany360Report } from "@/lib/reports/open-company-360-report-window";

const base = {
  company: { id: "c1", name: "Fixture Trading LLC", companyTypeLabel: "Internal / Branch Company", statusLabel: "Active", companyCode: "CMP-0001",
    incorporationDate: "2024-01-01", licenseExpiryDate: "2099-01-01", baseCurrency: "AED", countryName: "United Arab Emirates", cityName: "Dubai" },
  registrations: [{ type: "Trade License No.", number: "TL-1" }, { type: "TRN", number: "100" }],
  branchRows: [{ country: "United Arab Emirates", type: "Main Branch", branch: "Dubai Main", users: 4, warehouses: 2 }],
  whereUsed: [{ label: "Purchase", count: 3 }, { label: "Bank", count: 0 }],
};

describe("Company profile A4 print (owner brief p.14)", () => {
  it("prints the page-14 sections from the data given, nothing invented", () => {
    vi.stubGlobal("window", {});
    openCompany360Report({ ...base, lang: "en" } as any);
    for (const s of ["COMPANY PROFILE", "Registration, License &amp; Tax Numbers", "License Validity", "Location &amp; Contacts", "Country &amp; Branches", "Where It Is Used", "TL-1", "Dubai Main", "Prepared by"]) expect(out.html).toContain(s);
    expect(out.html).toContain("Own company of the group.");
    expect(out.html).not.toContain(">Bank<"); // zero-use forms are left out
  });
  it("is right-to-left in Urdu", () => {
    openCompany360Report({ ...base, lang: "ur" } as any);
    expect(out.html).toContain('dir="rtl"');
    expect(out.html).toContain("کمپنی پروفائل");
  });
});
