import { describe, expect, it } from "vitest";
import { PRINT_COLUMNS, centerCell, reportIdentity, toCsv } from "@/lib/reports/center-print";
import { filterByAmount, type CenterRow } from "@/lib/reports/center-totals";
import { shippingLineBinding } from "@/lib/reports/center-register";
import { currencyLabel } from "@/lib/i18n/currency-label";

const row: CenterRow = {
  key: "purchase_orders:1", serial: 1, date: "2026-12-14", domain: "business", type: "purchase_booking", entryNo: "PB-1001", referenceNo: "CON-1", party: "Ali Traders",
  countryName: "Pakistan", branchName: "Karachi", userName: "Ahmed", currency: "USD", amount: 48000, balance: 12000, status: "partial", counted: true, blNumber: "", container: "", truck: "",
  shipment: "", clearingStatus: "", vessel: "", port: "", paymentMode: "", source: { table: "purchase_orders", id: "1" }
};
const label = () => "x";

describe("the register follows the selected language completely", () => {
  it.each(["ur", "ar", "fa", "ps"])("%s: names, places and currency carry no Latin letters; numbers and references stay as saved", (lang) => {
    for (const c of ["party", "country", "branch", "currency", "status"] as const) {
      expect(centerCell(row, c, lang, label), `${lang} ${c}`).not.toMatch(/[A-Za-z]/);
      expect(centerCell(row, c, lang, label)).not.toBe("");
    }
    expect(centerCell(row, "entry", lang, label)).toBe("PB-1001");
    expect(centerCell(row, "amount", lang, label)).toBe("48,000.00");
  });
  it("English keeps the ISO code, an unknown code is never dropped", () => {
    expect(currencyLabel("usd", "en")).toBe("USD");
    expect(currencyLabel("XYZ", "ur")).toBe("XYZ");
    expect(currencyLabel("USD", "ur")).toBe("امریکی ڈالر");
  });
});

describe("each login gets its own report", () => {
  it("title and opening template follow the role level and domain", () => {
    expect(reportIdentity("global", "business").template).toBe("modern");
    expect(reportIdentity("country", "business").titleKey).toBe("rc.report.country");
    expect(reportIdentity("branch", "business").titleKey).toBe("rc.report.branch");
    expect(reportIdentity("branch", "shipping").titleKey).toBe("rc.report.shipping");
    expect(PRINT_COLUMNS.shipping).toContain("container");
  });
  it("a shipping-line login is bound to its own line; without a binding it finds nothing", () => {
    expect(shippingLineBinding({ isSuperAdmin: false, roles: ["shipping_line_admin"], shippingLineIds: ["a"] })).toEqual(["a"]);
    expect(shippingLineBinding({ isSuperAdmin: false, roles: ["shipping_line_admin"], shippingLineIds: [] })).toEqual([]);
    expect(shippingLineBinding({ isSuperAdmin: false, roles: ["country_admin"], shippingLineIds: [] })).toBeNull();
    expect(shippingLineBinding({ isSuperAdmin: true, roles: ["super_admin"], shippingLineIds: [] })).toBeNull();
  });
});

describe("amount range and Excel export", () => {
  it("a row without an amount never matches a range", () => {
    const rows = [{ amount: 10 }, { amount: 50 }, { amount: null }];
    expect(filterByAmount(rows, 20)).toEqual([{ amount: 50 }]);
    expect(filterByAmount(rows)).toHaveLength(3);
  });
  it("neutralises formulas, keeps numbers numeric", () => {
    const csv = toCsv(["A", "B"], [['=HYPERLINK("x")', "-1,250.50"]]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"-1250.50"');
  });
});
