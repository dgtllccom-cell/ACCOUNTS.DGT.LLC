import { describe, expect, it } from "vitest";
import { ledgerBillNo, ledgerEntryCategory } from "@/lib/reports/ledger-line-details";

describe("ledger line details", () => {
  it("names the kind of entry and the bill once", () => {
    expect(ledgerEntryCategory("purchase", "purchase_advance_payment", "roznamcha_entries")).toBe("purchase_booking");
    expect(ledgerEntryCategory("local_purchase", "local_purchase_transfer", "roznamcha_entries")).toBe("local_purchase");
    expect(ledgerEntryCategory(null, null, "ledger_posting_batches")).toBe("opening");
    expect(ledgerBillNo("AE-001-0007 / DUBAI-0007")).toBe("AE-001-0007");
    expect(ledgerBillNo(null)).toBeNull();
  });
});
