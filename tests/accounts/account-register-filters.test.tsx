import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { AccountSetupReport } from "@/features/accounts/components/account-setup-report";

const row = (accountId: string, accountName: string, countryName: string) => ({
  accountId, accountCode: accountId, rawAccountCode: accountId, accountName, customerName: "-", customerNumber: "-", countryName, countryCode: "",
  branchName: `${countryName} Branch`, mainBranchName: "", cityBranchName: "", branchCode: "", accountCategory: "Customer", subType: "", currency: "USD",
  status: "active", openingBalance: 0, debitTotal: 0, creditTotal: 0, currentBalance: 0, companyName: "-", manualReferenceNumber: "", serialLevels: [], contacts: [],
});
const rows = [row("ACC-1", "حاجی کھاتہ", "Pakistan"), row("ACC-2", "SUN FOODS STAR", "United Arab Emirates")];

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes("/auth/session")
      ? { ok: true, data: { user: { id: "u1", fullName: "Admin", email: "a@b.test" }, roles: ["super_admin"], scopes: { isSuperAdmin: true, countryIds: [], countryBranchIds: [], cityBranchIds: [] } } }
      : { ok: true, data: { rows, workspace: {} } },
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const codes = () => ["ACC-1", "ACC-2"].filter((c) => screen.queryByRole("button", { name: c }));

it("shows only the chosen country's accounts and keeps the choice", async () => {
  render(<AccountSetupReport lang="en" />);
  await waitFor(() => expect(codes()).toEqual(["ACC-1", "ACC-2"]));
  fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
  const country = screen.getAllByRole("combobox").find((el) => el.textContent?.includes("Pakistan"))!;
  fireEvent.change(country, { target: { value: "Pakistan" } });
  await waitFor(() => expect(codes()).toEqual(["ACC-1"]));
});

it("finds an Urdu-saved account by the English letters shown on screen", async () => {
  render(<AccountSetupReport lang="en" />);
  await waitFor(() => expect(codes()).toHaveLength(2));
  fireEvent.change(screen.getByPlaceholderText(/Search by/), { target: { value: "haji" } });
  await waitFor(() => expect(codes()).toEqual(["ACC-1"]));
});
