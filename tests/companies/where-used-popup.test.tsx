import React from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn(async () => ({ uses: [
  { date: "2026-12-01", form: "purchase", partyType: "supplier", partyName: "PO-1", userName: "Fixture User", userRole: "branch_manager", branch: "Main" },
  { date: "2026-11-30", form: "accounts", partyType: "account", partyName: "Acc A", userName: null, userRole: null, branch: "City" },
] })) }));
import { CompanyWhereUsedPopup } from "@/features/companies/components/company-where-used-popup";

describe("Company where-used popup (owner brief p.10)", () => {
  it("shows counters, chips and filters the list by form", async () => {
    render(<CompanyWhereUsedPopup companyId="00000000-0000-0000-0000-000000000001" companyName="Fixture Co" lang="en" onClose={() => {}} />);
    expect(await screen.findByText("PO-1")).toBeTruthy();
    expect(screen.getByText("Acc A")).toBeTruthy();
    fireEvent.click(screen.getByTestId("wu-chip-purchase"));
    expect(screen.queryByText("Acc A")).toBeNull();
    expect(screen.getByText("Fixture User")).toBeTruthy();
  });

  it("renders right-to-left in Urdu with no English chrome", async () => {
    window.localStorage.setItem("erp_lang", "ur");
    act(() => { window.dispatchEvent(new Event("erp_language_changed")); });
    const { container } = render(<CompanyWhereUsedPopup companyId="00000000-0000-0000-0000-000000000001" companyName="Fixture Co" lang="ur" onClose={() => {}} />);
    expect(await screen.findByText("PO-1")).toBeTruthy();
    expect(container.querySelector("[dir='rtl']")).toBeTruthy();
    for (const en of ["Times used", "Where this company is used", "Done by user", "Used in (form)"]) expect(screen.queryByText(en)).toBeNull();
    window.localStorage.setItem("erp_lang", "en");
    act(() => { window.dispatchEvent(new Event("erp_language_changed")); });
  });

  it("shows the load-failure message when the usage API fails", async () => {
    const { apiGet } = await import("@/lib/api/client");
    vi.mocked(apiGet).mockRejectedValueOnce(new Error("boom"));
    render(<CompanyWhereUsedPopup companyId="00000000-0000-0000-0000-000000000002" companyName="Fixture Co" lang="en" onClose={() => {}} />);
    expect(await screen.findByText("Usage could not be loaded.")).toBeTruthy();
  });
});
