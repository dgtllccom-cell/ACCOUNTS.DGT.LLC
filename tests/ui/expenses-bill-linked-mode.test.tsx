import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";

/**
 * Office Expenses Bill form in LINKED mode (Purchase / Sales Expenses → New Expense Bill): the debit account is the linked
 * bill's own account and cannot be changed; the kind is shown; five languages render without raw keys.
 */
vi.mock("@/lib/api/client", () => ({
  apiGet: vi.fn(async (url: string) => {
    if (String(url).includes("/auth/session")) return { scopes: { isSuperAdmin: true, countryIds: [], countryBranchIds: [], cityBranchIds: [] }, roles: ["super_admin"], canViewFinancials: true, user: { fullName: "Tester" } };
    return { bills: [], countries: [], ledgers: [], data: [] };
  }),
  apiPost: vi.fn(async () => ({})),
  apiFetch: vi.fn(async () => ({ ledgers: [], reportScope: {}, filters: {} }))
}));

import { ExpensesBillEntryForm } from "@/features/roznamcha/components/expenses-bill-entry-form";

const linked = {
  billExpenseId: "11111111-1111-4111-8111-111111111111", billNo: "LP-JRN-00000056", kind: "customs" as const, sourceModule: "local_purchase",
  countryId: null, countryBranchId: null, cityBranchId: null, debitLedgerId: "22222222-2222-4222-8222-222222222222", debitLedgerName: "Walnut Purchase A/c",
  debitLedgerCode: "UAE-AC-0001", debitLedgerCurrency: "AED", sourceKind: "purchase" as const,
  sourceRows: [{ key: "ebl.src_bill_no", value: "LP-JRN-00000056" }, { key: "ebl.src_party", value: "Walnut Supplier" }, { key: "ebl.src_amount", value: "AED 354,000.00" }]
};

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
});
afterEach(() => { window.localStorage.removeItem("erp_lang"); cleanup(); vi.unstubAllGlobals(); });

describe("Expenses Bill form — linked mode", () => {
  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s: shows the linked bill, its kind and a fixed debit account", async (lang) => {
    window.localStorage.setItem("erp_lang", lang); // the active language is the reactive source of truth
    window.dispatchEvent(new Event("erp_language_changed"));
    render(<ExpensesBillEntryForm lang={lang} linkedBill={linked} />);
    // card 1 = the ORIGINAL purchase bill, card 3 = its purchase account, card 5 = the new expense bill number
    expect((await screen.findByTestId("linked-source-card")).textContent).toContain("LP-JRN-00000056");
    expect(screen.getByTestId("linked-source-card").textContent).toContain(t(lang, "ebl.card_src_purchase", "1. Purchase Bill"));
    expect(screen.getByTestId("linked-expense-bill-no").textContent).toContain("AUTO");
    expect(screen.getByTestId("linked-bill-block").textContent).toContain(t(lang, "ebl.kind_customs", "Customs"));
    expect(screen.getByTestId("linked-debit-account").textContent).toContain("Walnut Purchase A/c");
    expect(document.body.textContent).not.toMatch(/ebl\./);
  });
});
