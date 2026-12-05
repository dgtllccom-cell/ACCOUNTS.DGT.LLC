import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";

/** Detailed Ledger vs the approved HTML: "Filter By (All) / Debit only / Credit only" and an Excel export, in all five languages. */
const state = vi.hoisted(() => ({ lang: "en" as any }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => state.lang }));
vi.mock("@/features/reports/ledger-report/ledger-report-api", () => ({
  listLedgerReportLedgers: vi.fn(async () => ({ ledgers: [{ ledgerId: "L1", accountId: "A1", accountCode: "ACC-1", accountName: "Synthetic Account", ledgerCurrency: "AED", normalBalance: "debit" }] })),
  getLedgerStatement: vi.fn(async () => ({
    found: true, ledgerId: "L1", fromDate: "2026-01-01", toDate: "2026-12-04",
    header: { ledgerId: "L1", accountCode: "ACC-1", accountName: "Synthetic Account", ledgerCurrency: "AED", normalBalance: "debit" },
    totals: { openingBalance: 0 },
    lines: [
      { id: "d1", entryDate: "2026-12-01", debit: 100, credit: 0, usdAmount: 27, usdRate: 3.675, referenceNo: "REF-DEBIT", description: "synthetic debit", runningBalance: 100, createdByName: "U", branchName: "B" },
      { id: "c1", entryDate: "2026-12-02", debit: 0, credit: 40, usdAmount: 11, usdRate: 3.675, referenceNo: "REF-CREDIT", description: "synthetic credit", runningBalance: 60, createdByName: "U", branchName: "B" },
    ],
  })),
}));
import { UnifiedDetailedLedgerView } from "@/features/reports/ledger-report/components/unified-detailed-ledger";

beforeEach(() => {
  state.lang = "en";
  vi.stubGlobal("React", React);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: { user: { id: "u", email: null, fullName: "Test" }, roles: ["super_admin"] } }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const WAIT = { timeout: 10000 };
describe("Detailed Ledger: Debit only / Credit only filter + Excel export", () => {
  it("filters the statement to debit-only or credit-only rows", async () => {
    render(<UnifiedDetailedLedgerView />);
    await screen.findByText("REF-DEBIT", {}, WAIT);
    expect(screen.getByText("REF-CREDIT")).toBeTruthy();
    const select = screen.getAllByRole("combobox", { hidden: true }).find((el) => (el as HTMLSelectElement).querySelector('option[value="debit"]')) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "debit" } });
    await waitFor(() => expect(screen.queryByText("REF-CREDIT")).toBeNull());
    expect(screen.getByText("REF-DEBIT")).toBeTruthy();
    fireEvent.change(select, { target: { value: "credit" } });
    await waitFor(() => expect(screen.queryByText("REF-DEBIT")).toBeNull());
    expect(screen.getByText("REF-CREDIT")).toBeTruthy();
    fireEvent.change(select, { target: { value: "none" } });
    await waitFor(() => expect(screen.getByText("REF-DEBIT")).toBeTruthy());
    expect(screen.getByText("REF-CREDIT")).toBeTruthy();
  });

  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s: the filter options and Excel export are translated, no raw keys", async (lang) => {
    state.lang = lang;
    render(<UnifiedDetailedLedgerView />);
    await screen.findByText("REF-DEBIT", {}, WAIT);
    expect(screen.getByText(t(lang, "lgdet.debit_only" as any))).toBeTruthy();
    expect(screen.getByText(t(lang, "lgdet.credit_only" as any))).toBeTruthy();
    fireEvent.click(screen.getByTestId("ledger-actions-menu"));
    const excel = await screen.findByTestId("ledger-export-excel", {}, WAIT);
    expect(excel.textContent?.trim()).toBe(t(lang, "lgdet.export_excel" as any));
    if (lang !== "en") expect(t(lang, "lgdet.debit_only" as any)).not.toBe(t("en", "lgdet.debit_only" as any));
    expect(document.body.textContent).not.toMatch(/lgdet\./);
  });
});
