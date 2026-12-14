import { describe, expect, it } from "vitest";
import { ledgerBillNo, ledgerEntryCategory, resolveUsdRate } from "@/lib/reports/ledger-line-details";

const rates = [
  { rate_date: "2026-12-13", currency_code: "AED", debit_rate: "3.67", credit_rate: "3.67" },
  { rate_date: "2026-12-14", currency_code: "AED", debit_rate: "3.675", credit_rate: "3.68" },
];

describe("ledger line details", () => {
  it("keeps the rate recorded on the entry", () => {
    expect(resolveUsdRate({ currency: "AED", storedRate: 3.7, date: "2026-12-14", side: "debit" }, rates)).toBe(3.7);
  });

  it("uses the daily rate of that date when the entry only holds the placeholder 1", () => {
    expect(resolveUsdRate({ currency: "AED", storedRate: 1, date: "2026-12-14", side: "credit" }, rates)).toBe(3.68);
    expect(resolveUsdRate({ currency: "AED", storedRate: 1, date: "2026-12-13", side: "debit" }, rates)).toBe(3.67);
  });

  it("never invents a rate", () => {
    expect(resolveUsdRate({ currency: "PKR", storedRate: 1, date: "2026-12-14", side: "debit" }, rates)).toBeNull();
    expect(resolveUsdRate({ currency: "USD", storedRate: 1, date: "2026-12-14", side: "debit" }, [])).toBe(1);
  });

  it("names the kind of entry and the bill once", () => {
    expect(ledgerEntryCategory("purchase", "purchase_advance_payment", "roznamcha_entries")).toBe("purchase_booking");
    expect(ledgerEntryCategory("local_purchase", "local_purchase_transfer", "roznamcha_entries")).toBe("local_purchase");
    expect(ledgerBillNo("AE-001-0007 / DUBAI-0007")).toBe("AE-001-0007");
  });
});
