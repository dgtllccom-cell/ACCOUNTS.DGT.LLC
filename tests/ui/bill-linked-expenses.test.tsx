import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({ userName: "User" }) }));
vi.mock("@/lib/reports/open-scoped-report", () => ({ openScopedGenericReport: vi.fn() }));
const s = { lang: "en", dir: "ltr" as const, isRtl: false, textStart: "text-left", textEnd: "text-right", t: (_k: string, f: string) => f, tGlobal: (_k: string, f: string) => f };
vi.mock("@/lib/i18n/use-erp-screen", () => ({ useErpScreen: () => s }));

import { BillDrilldownView } from "@/features/expenses/components/bill-drilldown-view";
import { LinkedExpensePeek } from "@/features/expenses/components/linked-expense-peek";

const line = (id: string, billId: string, serialNo: string, grandAmount: number) => ({
  id, rowSerial: 1, expenseType: "clearing", details: "Charges", postingStatus: "unposted", grandAmount,
  amount: { originalCurrency: "AED", originalAmount: grandAmount, effectiveRate: 1, convertedAmount: grandAmount, functionalCurrency: "AED" },
  expenseBill: { id: billId, serialNo }, userName: "Asmat", branchName: "Dubai City Branch",
  expenseAccount: { code: "DR-1", name: "Purchase account" }, counterAccount: { code: "CR-1", name: "Cash account" }, roznamcha: null
});
const data = {
  functionalCurrency: "AED", bill: { billNo: "LP-1", branchLabel: "Dubai", sourceModule: "local_purchase", party: {} }, sourceBill: null,
  goods: [], loadingHistory: [], original: null, drCrEntries: [], relatedSales: [], documents: [], audit: [],
  expenseLines: [line("a", "b1", "EXP-1", 2500), line("b", "b1", "EXP-1", 25725), line("c", "b2", "EXP-2", 3125)],
  payments: [{ id: "p", status: "posted", amount: { originalCurrency: "AED", originalAmount: 1000, effectiveRate: 1, convertedAmount: 1000, functionalCurrency: "AED" } }],
  expenseTotals: { posted: 0, draft: 31350, all: 31350 },
  cost: { originalBillFunctional: 387500, postedExpenseTotal: 0, landedCost: 387500, unitLandedCost: 0 },
  quantity: { purchased: 0, sold: 0, remaining: 0, remainingValue: 0 }, profitAndLoss: { revenue: 0, costOfSold: 0, landedCost: 387500, profit: null }
};

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the four totals and each expense with its serial, user, branch and chosen DR / CR accounts", async () => {
  render(<BillDrilldownView id="bill" />);
  const table = await screen.findByTestId("bill-expense-table");
  const cards = screen.getAllByTestId("bill-kpi").map((c) => c.textContent);
  expect(cards).toHaveLength(4);
  expect(cards[1]).toContain("31,350.00");
  expect(cards[2]).toContain("418,850.00");
  expect(cards[3]).toContain("1,000.00");
  expect(within(table).getAllByText("EXP-1")).toHaveLength(2);
  expect(within(table).getAllByText("DR-1 — Purchase account")).toHaveLength(3);
  expect(within(table).getAllByText("CR-1 — Cash account")).toHaveLength(3);
  expect(within(table).getAllByText("Asmat")).toHaveLength(3);
  expect(within(table).getAllByText("Not posted")).toHaveLength(3);
});

it("lists both expense bills from the count and opens the chosen one", async () => {
  const onOpen = vi.fn();
  render(<LinkedExpensePeek billId="bill" count={2} s={s} onOpen={onOpen} />);
  fireEvent.click(screen.getByRole("button", { name: "(2)" }));
  const second = await screen.findByText("EXP-2");
  expect(screen.getByText("EXP-1").closest("button")!.textContent).toContain("28,225.00");
  fireEvent.click(second.closest("button")!);
  expect(onOpen).toHaveBeenCalledWith("b2");
});
