import React from "react";
import { writeFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ lang: "en" as any, entries: [] as any[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => state.lang }));
vi.mock("@/features/clearing-agent/components/waiting-bills", () => ({ WaitingBills: () => null }));
vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn(async (url: string) => (url.includes("/session")
  ? { user: { id: "u", email: "x", fullName: "T" }, roles: ["super_admin"], scopes: { isSuperAdmin: true, countryIds: [], countryBranchIds: [], cityBranchIds: [] } }
  : { entries: state.entries, totalCount: state.entries.length, page: 1, pageSize: 25, totalDebit: 0, totalCredit: 0, netBalance: 0, canViewUsd: true, viewerLevel: "global", postedCount: 2, pendingCount: 0 })) }));
import { RoznamchaTypeReportView } from "@/features/roznamcha/components/roznamcha-type-report-view";

const base = { type: "branch", status: "posted", created_at: "2026-12-25", entry_date: "2026-12-25", country_id: "c", countries: { name: "Test Country", currency_code: "AED" }, country_branches: null,
  city_branches: { name: "Test Branch", code: "BR-12" }, profiles: { full_name: "Test Person", user_code: "OP-43" } };
const line = (debit: number, usd: number) => [{ id: "l", debit, credit: 0, currency: "AED", usd_rate: 3.675, usd_amount: usd, account_number: "ACC-1", ledger_id: "x", ledgers: { name: "Test Account", code: "ACC-1" } }];
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.entries = [
    { ...base, id: "1", super_admin_serial_number: "SA-1", source_module: "purchase", source_transaction_type: "purchase_booking_transfer", entry_category: "business", journal_no: "BUS-00000107", reference_no: "PB-10", voucher_no: "V1",
      narration: "x", source_bill: { kind: "purchase_booking", number: "PB-10", goods: "Peanut In Shell", quantity: 4400, unit: "BAGS", grossKg: 220000, netKg: 220000, purchaseCurrency: "USD", purchaseAmount: 275000 }, roznamcha_lines: line(1010625, 275000) },
    { ...base, id: "2", super_admin_serial_number: "SA-2", source_module: "purchase", source_transaction_type: "purchase_advance_payment", entry_category: "bank", journal_no: "BNK-00000008", reference_no: "TT-10-A2", voucher_no: "V2",
      narration: "Purchase Bill: PB-10 | Goods: Peanut In Shell | Bank: Test Bank | Transfer Type: Bank | No: TT-10-A2 | Notes: long note | System Bill: PB-10", roznamcha_lines: line(36750, 10000) },
  ];
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("General Roznamcha: name and number apart, codes only, short details", async () => {
  render(<RoznamchaTypeReportView lang="en" pageTitle="All" entryCategory="all" />);
  await screen.findByText("BUS-00000107", {}, { timeout: 15000 });
  const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
  for (const name of ["Roz.", "Roz. No.", "User", "Branch", "Type", "Number", "Details"]) expect(heads).toContain(name);
  expect(screen.getAllByTestId("posting-book").map((b) => b.textContent)).toEqual(["B/R", "BK/R"]);
  expect(screen.getAllByText("OP-43")).toHaveLength(2);
  expect(screen.getByText("Peanut In Shell, 4,400 BAGS")).toBeTruthy();
  expect(screen.getByText("Total 275,000.00 USD")).toBeTruthy();
  expect(screen.getByText("Test Bank")).toBeTruthy();
  expect(screen.getByText("TT-10-A2")).toBeTruthy();
  expect(screen.getByText("Advance payment: 10,000.00 USD · Rate 3.6750")).toBeTruthy();
  expect(document.body.textContent).not.toContain("long note");
  if (process.env.SNAP) writeFileSync(process.env.SNAP, document.body.innerHTML);
}, 60000);
it("Urdu: headings and details are translated", async () => {
  state.lang = "ur";
  render(<RoznamchaTypeReportView lang="ur" pageTitle="All" entryCategory="all" />);
  await screen.findByText("BUS-00000107", {}, { timeout: 15000 });
  expect(document.body.textContent).toContain("ایڈوانس پیمنٹ: 10,000.00 USD · ریٹ 3.6750");
  expect(document.body.textContent).not.toMatch(/pv\./);
}, 60000);
