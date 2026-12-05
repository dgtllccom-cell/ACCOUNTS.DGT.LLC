import { describe, expect, it } from "vitest";
import { stripLedgerUsd } from "@/lib/reports/ledger-usd-visibility";
import { buildLedgerStatementPrintHtml, type LedgerPrintData } from "@/lib/reports/ledger-statement-print";

const payload = {
  found: true,
  header: { accountCode: "A1", ledgerCurrency: "AED" },
  lines: [{ id: "1", debit: 100, credit: 0, currency: "AED", usdRate: 3.675, usdAmount: 27.2, runningBalance: 100 }],
  totals: { debit: 100, credit: 0, usdDebit: 27.2, usdCredit: 0 },
  rows: [{ ledgerId: "L", debit: 100, usdDebit: 27.2, usdCredit: 0, usdBalance: 27.2 }],
  summary: { debit: 100, dailyUsdDebit: 1, usdBalance: 27.2 },
};

describe("ledger APIs: USD is Super Admin only", () => {
  it("Super Admin receives the payload untouched", () => {
    expect(stripLedgerUsd(payload, true)).toBe(payload);
  });
  it("Country / Branch Admin never receive any USD or rate field, at any depth", () => {
    const out = JSON.stringify(stripLedgerUsd(payload, false));
    for (const k of ["usdRate", "usdAmount", "usdDebit", "usdCredit", "usdBalance", "dailyUsdDebit"]) expect(out).not.toContain(k);
    expect(out).toContain('"debit":100'); // local figures stay
    expect(out).toContain('"runningBalance":100');
  });
});

const data: LedgerPrintData = {
  account: { code: "ACC-1", name: "Synthetic", currency: "AED", kind: "Customer" } as any,
  company: {} as any, fromDate: "2026-01-01", toDate: "2026-12-04",
  normalBalance: "debit", openingBalance: 0, closingBalance: 100, totalDebit: 100, totalCredit: 0,
  lines: [{ date: "2026-12-01", entryNo: "E1", rznNo: "R1", description: "synthetic", debit: 100, credit: 0, balance: 100, currency: "AED", usdRate: 3.675, usdAmount: 27.2, source: "roznamcha_entries" } as any],
} as any;

describe("ledger statement print: USD columns only when showUsd", () => {
  for (const orientation of ["portrait", "landscape"] as const) {
    for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
      it(`${orientation}/${lang}: without USD there is no rate/USD column or wording, with USD they stay`, () => {
        const off = buildLedgerStatementPrintHtml(data, { lang, orientation, showUsd: false });
        const on = buildLedgerStatementPrintHtml(data, { lang, orientation });
        expect(off).not.toMatch(/USD/);
        expect(off).not.toContain("3.675");
        expect(on).toMatch(/USD/);
        expect(on).toContain("<col ");
        // fewer table columns when USD is hidden, still a full-width table
        const colsOff = (off.match(/<col style="width:/g) || []).length;
        const colsOn = (on.match(/<col style="width:/g) || []).length;
        expect(colsOn - colsOff).toBe(4);
        const widthSum = [...off.matchAll(/<col style="width:([\d.]+)%/g)].reduce((s, m) => s + Number(m[1]), 0);
        expect(Math.round(widthSum)).toBe(100);
      });
    }
  }
});
