import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error JSX view module
import { SalesBookingStep1 } from "@/features/sales/components/sales-booking-step1.jsx";

vi.mock("@/components/voice-form-fill", () => ({ VoiceFormFill: () => null }));

const profiles: Record<string, unknown> = {
  "CUS-1": { account: { code: "CUS-1", name: "Selected customer" }, company: { name: "Linked Trading LLC", address: "Linked company address", phone: "+971 4 000", email: "linked@test.local" } },
  "SAL-1": { account: { code: "SAL-1", name: "Selected sales account" }, company: null },
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const code = new URL(url, "http://localhost").searchParams.get("code") || "";
    return { ok: true, status: 200, json: async () => ({ ok: true, data: profiles[code] }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the DR/CR pickers, the linked company only from the account's own link, and the goods table", async () => {
  const onCurrencyChange = vi.fn();
  render(<SalesBookingStep1
    lang="en"
    form={{ customerAccountNo: "CUS-1", customerAccountName: "Selected customer",
      salesAccountNo: "SAL-1", salesAccountName: "Selected sales account",
      salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*" }}
    goodsEntries={[]}
    dbAccounts={[
      { accountCode: "CUS-1", accountName: "Selected customer", address: "Customer address" },
      { accountCode: "SAL-1", accountName: "Selected sales account", address: "Sales address" },
    ]}
    setForm={vi.fn()}
    onCurrencyChange={onCurrencyChange}
    onNext={vi.fn()}
  />);

  // the two account pickers keep the chosen accounts
  expect(screen.getByRole("button", { name: /CUS-1.*Selected customer/i })).toBeTruthy();
  expect(screen.getByRole("button", { name: /SAL-1.*Selected sales account/i })).toBeTruthy();

  // DR card: the company comes from the account's real company link
  const customerCard = screen.getByTestId("sbk-card-customer");
  expect(within(customerCard).getByRole("heading", { name: "Customer Account Details (DR)" })).toBeTruthy();
  expect(await within(customerCard).findByText("Linked Trading LLC")).toBeTruthy();
  expect(within(customerCard).getByText("Linked company address")).toBeTruthy();
  // CR card: no company link -> says so, never borrows branch/other company details
  const salesCard = screen.getByTestId("sbk-card-sales");
  expect(within(salesCard).getByText("Selected sales account")).toBeTruthy();
  expect(await within(salesCard).findByText("No company is linked to this account.")).toBeTruthy();
  expect(screen.queryByText("Customer address")).toBeNull();

  // currency × / ÷ toggle goes through the shared currency updater
  fireEvent.click(screen.getByTestId("sbk-op-div"));
  expect(onCurrencyChange).toHaveBeenCalledWith("operator", "/");

  // the goods table keeps the lot-wise money columns
  const labels = within(within(screen.getByTestId("sbk-goods-table")).getByRole("table")).getAllByRole("columnheader").map((h) => h.textContent);
  expect(labels).toEqual(["#", "Goods Name · Brand · Size", "HS Code", "Quantity", "Gross / Net Weight", "Divide", "Price On", "Unit Price / Exchange Rate", "Total Sales Amount", "Final Amount"]);
  // one name only: the open step stands on its own form card
  expect(screen.getByTestId("sbk-step-name").textContent).toMatch(/^Step 1 · /);
});
