import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const data = vi.hoisted(() => ({
  branches: { country: { name: "United Arab Emirates", branches: 2, mainBranches: 1, cityBranches: 1, users: 2, warehouses: 3, companies: 3, customerCompanies: 2 },
    branches: [{ id: "b1", level: "main", name: "Fixture Main", city: "Dubai", country: "United Arab Emirates", address: "Office 1", phone: "+971 4 000 0000", companyName: "Fixture Co", users: [{ id: "u1", name: "Fixture User", role: "branch_manager" }], warehouses: 3 },
      { id: "b2", level: "city", name: "Fixture City", city: "Sharjah", country: "United Arab Emirates", address: null, phone: null, companyName: "Fixture Co", users: [], warehouses: 3 }] },
  user: { id: "u1", userCode: "USR-1", name: "Fixture User", role: "branch_manager", active: true, since: "2025-01-10", branch: "Fixture Main", branchLevel: "main", country: "United Arab Emirates", city: "Dubai", phone: "+971", used: [{ date: "2026-11-25", company: "Fixture Co", form: "purchase", partyName: "PO-1" }] },
  owner: { id: "o1", code: "CUS-1", name: "Fixture Owner", firstName: "Fixture", lastName: "Owner", fatherName: "Father", gender: null, active: true, hasPhoto: true, remarks: "Pays on time", country: "UAE", state: "Dubai", district: "Deira", city: "Deira", postalCode: null, address: "Plaza 7", contacts: [{ type: "mobile", value: "+971 50 000 0000" }], created: "2026-01-15", updated: "2026-11-29", companies: [], identityDocuments: [] },
}));
vi.mock("next/link", () => ({ default: (p: any) => <a href={String(p.href)}>{p.children}</a> }));
vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn(async (url: string) => url.endsWith("/branches") ? data.branches : url.includes("/users/") ? data.user : data.owner) }));
import { BranchesPopup, OwnerPopup, UserPopup } from "@/features/companies/components/company-detail-popups";

afterEach(() => { cleanup(); window.localStorage.setItem("erp_lang", "en"); });

describe("Company profile popups (owner brief pp.11–13)", () => {
  it("Branches popup shows the country card and branch cards and opens a user", async () => {
    const onUser = vi.fn();
    render(<BranchesPopup companyId="c1" companyName="Fixture Co" lang="en" onClose={() => {}} onUser={onUser} />);
    expect(await screen.findByText(/Main Branch: Fixture Main/)).toBeTruthy();
    expect(screen.getByText(/City Branch: Fixture City/)).toBeTruthy();
    fireEvent.click(screen.getByText("Fixture User"));
    expect(onUser).toHaveBeenCalledWith("u1");
  });
  it("User popup shows detail, branch & contact and the companies used", async () => {
    render(<UserPopup companyId="c1" userId="u1" lang="en" onClose={() => {}} />);
    expect(await screen.findByText("USR-1")).toBeTruthy();
    expect(screen.getByText("PO-1")).toBeTruthy();
    expect(screen.getAllByText("Fixture Co").length).toBeGreaterThan(0);
  });
  it("Owner popup walks the 4 steps", async () => {
    render(<OwnerPopup companyId="c1" lang="en" onClose={() => {}} />);
    expect(await screen.findByText("Father")).toBeTruthy(); // step 1
    fireEvent.click(screen.getByTestId("owner-step-2"));
    expect(screen.getByText("Plaza 7")).toBeTruthy();
    fireEvent.click(screen.getByTestId("owner-step-3"));
    expect(screen.getByText("+971 50 000 0000")).toBeTruthy();
    fireEvent.click(screen.getByTestId("owner-step-4"));
    expect(screen.getByText("Profile strength")).toBeTruthy();
    expect(screen.getByText(/No company registered yet/)).toBeTruthy();
  });
  it("renders right-to-left with Urdu labels", async () => {
    window.localStorage.setItem("erp_lang", "ur");
    const { container } = render(<OwnerPopup companyId="c1" lang="ur" onClose={() => {}} />);
    act(() => { window.dispatchEvent(new Event("erp_language_changed")); });
    await screen.findByText("Father");
    expect(container.querySelector('[dir="rtl"]')).toBeTruthy();
    expect(container.textContent).toContain("ذاتی معلومات");
  });
});
