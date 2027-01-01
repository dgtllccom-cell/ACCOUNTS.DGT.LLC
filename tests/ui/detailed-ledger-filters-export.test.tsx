import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";
import { postingView } from "@/lib/roznamcha/posting-view";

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

describe("Detailed Ledger: compact posting metadata", () => {
  it("shows only the linked bill number, real goods data and codes; opens disclosure details on click", async () => {
    const { getLedgerStatement } = await import("@/features/reports/ledger-report/ledger-report-api");
    const defaultStatement = await getLedgerStatement({ ledgerId: "L1", fromDate: "2026-01-01", toDate: "2026-12-12" });
    vi.mocked(getLedgerStatement).mockResolvedValue({
      ...defaultStatement,
      lines: [{
        ...defaultStatement.lines[1]!,
        referenceNo: "LP-ROZ-LP-JRN-1234", createdByCode: "OP-43", createdByName: "Test Finance User",
        branchCode: "BR-12", branchName: "Test Branch", entrySerialNo: "ROZ-22",
        branchSerialNo: "BR-52", countrySerialNo: "CO-53", superAdminSerialNo: "GL-54",
        posting: postingView({ sourceModule: "local_purchase", sourceType: "local_purchase_transfer", entryCategory: "business", journalNo: "JV-LP-JRN-1234", referenceNo: "LP-JRN-1234",
          bill: { kind: "local_purchase", number: "LP-JRN-1234", goods: "Synthetic Goods", quantity: 2100, unit: "Cartons", grossKg: 21525, netKg: 21000, purchaseCurrency: "AED", purchaseAmount: 357000 } }),
      }],
    });
    render(<UnifiedDetailedLedgerView />);
    expect(await screen.findByText("LP-JRN-1234", {}, WAIT)).toBeTruthy();
    expect(getLedgerStatement).toHaveBeenLastCalledWith(expect.objectContaining({ includeBillDetails: true }));
    expect(screen.queryByText("LP-ROZ-LP-JRN-1234")).toBeNull();
    // owner design 30-Dec-2026: short book name, every number in its own column, user and branch as codes only
    expect(screen.getByTestId("posting-book").textContent).toBe("B/R");
    expect(screen.getByText("Local Purchase")).toBeTruthy();
    expect(screen.getByText("Synthetic Goods, 2,100 Cartons")).toBeTruthy();
    expect(screen.getByText("Gross 21,525 KG, Net 21,000 KG")).toBeTruthy();
    expect(screen.getByText("Total 357,000.00 AED")).toBeTruthy();
    expect(screen.queryByText("Test Finance User")).toBeNull();
    expect(screen.queryByText("Test Branch")).toBeNull();
    expect(screen.getByRole("button", { name: "BR-12" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OP-43" }));
    expect(await screen.findByText("Full Name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ROZ-22" }));
    expect(await screen.findByText("GL-54")).toBeTruthy();
    expect(screen.getByText("CO-53")).toBeTruthy();
    expect(screen.getByText("BR-52")).toBeTruthy();
  });
});

describe("Detailed Ledger: Ledger view type + 3-step scope", () => {
  it("shows the Ledger dropdown (Full / Admin) and the Admin > Country > Branch steps, Dr before Cr", async () => {
    render(<UnifiedDetailedLedgerView />);
    await screen.findByTestId("ledger-view-type", {}, WAIT);
    const view = screen.getByTestId("ledger-view-type") as HTMLSelectElement;
    expect(Array.from(view.options).map((o) => o.value)).toEqual(["full", "admin"]);
    // Admin > Country > Branch is now ONE combined role + country/branch dropdown (owner-approved demo design)
    expect(screen.getByTestId("ledger-scope")).toBeTruthy();
    await screen.findByTestId("detailed-ledger-entries-area", {}, WAIT);
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent || "");
    const dr = heads.findIndex((h) => /Debit/.test(h));
    const cr = heads.findIndex((h) => /Credit/.test(h));
    expect(dr).toBeGreaterThan(-1);
    expect(dr).toBeLessThan(cr);
    for (const name of ["Roz.", "Roz. No.", "User", "Branch", "Type", "Number", "Details"]) expect(heads).toContain(name);
    expect(heads.some((h) => /Country/.test(h))).toBe(false);
  }, 30000);

  it("asks the server for the super_admin ledger scope when Admin Ledger is chosen", async () => {
    const { listLedgerReportLedgers } = await import("@/features/reports/ledger-report/ledger-report-api");
    render(<UnifiedDetailedLedgerView />);
    await screen.findByTestId("ledger-view-type", {}, WAIT);
    fireEvent.change(screen.getByTestId("ledger-view-type"), { target: { value: "admin" } });
    await waitFor(() => expect(listLedgerReportLedgers).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "super_admin" })));
  }, 30000);
});
