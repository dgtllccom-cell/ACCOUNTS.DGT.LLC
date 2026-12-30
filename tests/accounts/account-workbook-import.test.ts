import { describe, expect, it } from "vitest";
import { accountImportType, isAccountWorkbookTable, matchImportBranch, normalizeImportPhone, readAccountWorkbook } from "@/lib/accounts/account-workbook-import";
import { scriptMatches } from "@/lib/name-dictionary/normalize";

const chaman = { id: "chm", code: "PAK-CHM-SHIP-01", name: "Chaman Shipping Line", city_name: "Chaman", operational_domain: "shipping" };
const quetta = { id: "que", code: "PAK-QUE-001", name: "Quetta City Branch", city_name: "Quetta", operational_domain: "business" };
const branches = [chaman, quetta];

describe("account workbook import", () => {
  it("matches a branch by code, name, or city with its section, and never guesses", () => {
    expect(matchImportBranch("PAK-QUE-001", branches)).toBe(quetta);
    expect(matchImportBranch("chaman shipping line", branches)).toBe(chaman);
    expect(matchImportBranch("Quetta Business", branches)).toBe(quetta);
    expect(matchImportBranch("Chaman Business", branches)).toBeNull();
    expect(matchImportBranch("Quetta", branches)).toBeNull();
    expect(matchImportBranch("", branches)).toBeNull();
  });

  it("maps account types to the category master", () => {
    expect(accountImportType("Customer")?.code).toBe("C");
    expect(accountImportType("Customer", "Not Available (Bad Debt)")?.code).toBe("NA");
    expect(accountImportType("Truck Driver")).toMatchObject({ code: "TRK", name: "Truck Driver", kind: "asset" });
    expect(accountImportType("Bank")).toMatchObject({ code: "B", isControlAccount: true });
    expect(accountImportType("Personal")?.code).toBe("S");
    expect(accountImportType("Business")?.code).toBe("BZ");
    expect(accountImportType("Expenses")).toMatchObject({ code: "U", kind: "expense" });
    expect(accountImportType("Something")).toBeNull();
  });

  it("formats complete numbers and refuses incomplete ones", () => {
    expect(normalizeImportPhone("+92 300-3984500")).toBe("+92 300 3984500");
    expect(normalizeImportPhone("+92 812-836274")).toBe("+92 81 2836274");
    expect(normalizeImportPhone("+92 081-2837669")).toBe("+92 81 2837669");
    expect(normalizeImportPhone("+93 070-3040953")).toBe("+93 70 3040953");
    expect(normalizeImportPhone("+971 54-4816664")).toBe("+971 54 4816664");
    expect(normalizeImportPhone("+03 188-022415")).toBe("+92 318 8022415");
    expect(normalizeImportPhone("+92 300-398450")).toBeNull();
    expect(normalizeImportPhone("+00 920-3484766")).toBeNull();
    expect(normalizeImportPhone("+93 846-969")).toBeNull();
    expect(normalizeImportPhone("")).toBeNull();
  });

  it("reads every structured sheet and keeps branch, reference, names and contacts of each row", () => {
    const customers = {
      sheet: "2 Customer Chaman",
      headers: ["نمبر", "کھاتہ#", "اکاؤنٹ ٹائپ", "برانچ", "کھاتہ نام", "موبائل", "واٹس ایپ", "فون", "ای میل", "Name (EN)"],
      records: [{ "نمبر": "1", "کھاتہ#": "c00216", "اکاؤنٹ ٹائپ": "Customer", "برانچ": "Chaman Shipping Line", "کھاتہ نام": "آدم ماما", "موبائل": "+92 300-3984500", "واٹس ایپ": "+92 300-3984500", "فون": "+92 300-398450", "ای میل": "A@B.com", "Name (EN)": "Adam Mama" }]
    };
    const trucks = {
      sheet: "7 Truck Driver",
      headers: ["نمبر", "ٹرک نمبر", "اکاؤنٹ ٹائپ", "برانچ", "کھاتہ نام (ٹرک نمبر)", "ڈرائیور نام", "پرانا کھاتہ#"],
      records: [{ "نمبر": "1", "ٹرک نمبر": "NAC-825", "اکاؤنٹ ٹائپ": "Truck Driver", "برانچ": "Chaman Shipping Line", "کھاتہ نام (ٹرک نمبر)": "امیر عبدالخالق (NAC-825)", "ڈرائیور نام": "امیر عبدالخالق", "پرانا کھاتہ#": "nac-825" }]
    };
    expect(isAccountWorkbookTable({ headers: ["a", "b"], records: [] })).toBe(false);
    const rows = readAccountWorkbook([customers, { headers: ["x"], records: [{ x: "1" }] }, trucks], branches);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      reference: "C00216", name: "آدم ماما", names: { en: "Adam Mama" }, branch: chaman,
      contacts: [{ type: "Mobile", value: "+92 300 3984500" }, { type: "WhatsApp", value: "+92 300 3984500" }, { type: "Email", value: "a@b.com" }],
      rejectedContacts: ["+92 300-398450"]
    });
    expect(rows[1]).toMatchObject({ rowIndex: 2, reference: "NAC-825", name: "امیر عبدالخالق (NAC-825)", contacts: [] });
  });
});

describe("names with a truck number", () => {
  it("accepts the bracketed code in every language, but not a second name in another script", () => {
    expect(scriptMatches("امیر عبدالخالق (NAC-825)", "ur")).toBe(true);
    expect(scriptMatches("Ameer Abdul Khaliq (NAC-825)", "en")).toBe(true);
    expect(scriptMatches("محمد (Mohammad)", "ur")).toBe(false);
    expect(scriptMatches("Ameer (NAC-825)", "ur")).toBe(false);
  });
});
