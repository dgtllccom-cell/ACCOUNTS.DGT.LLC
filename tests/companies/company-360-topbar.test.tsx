import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => null, usePathname: () => "/dashboard/settings/company-setup" }));
vi.mock("@/lib/api/client", () => ({
  apiGet: vi.fn(async (url: string) =>
    url.includes("/profile")
      ? { company360: { company: { id: "c1", legal_name: "Fixture Trading LLC", company_code: "CMP-1", company_type: "internal", status: "active", registrations: [] },
          owner: null, sisterCompanies: [], branches: [], bankMaster: [], accounts: [], documents: [], purchaseOrders: [], invoices: [], clearingOrders: [], inquiries: [], taxEntities: [], history: [], compliance: [] } }
      : []
  ),
  apiPost: vi.fn(),
}));
(globalThis as any).React = React;
import { Company360Panel } from "@/features/companies/components/company-360-panel";

function topBar() {
  const title = document.createElement("div");
  title.id = "erp-page-title-slot";
  const actions = document.createElement("div");
  actions.id = "erp-page-actions-slot";
  document.body.append(title, actions);
  return { title, actions };
}

describe("Company 360 header in the ERP top bar (owner 06-Dec-2026)", () => {
  it("puts the name and Edit / Print into the top bar and draws no second header strip", async () => {
    const slots = topBar();
    const onEdit = vi.fn();
    const { container } = render(<Company360Panel companyId="c1" onEdit={onEdit} onClose={() => {}} topBar={slots} />);
    expect(await within(slots.title).findByText("Fixture Trading LLC")).toBeTruthy();
    fireEvent.click(within(slots.actions).getByTestId("c360-edit"));
    expect(onEdit).toHaveBeenCalledWith("c1");
    expect(within(slots.actions).getByTestId("c360-print")).toBeTruthy();
    // nothing duplicated inside the page body
    expect(container.querySelector("[data-testid='c360-edit']")).toBeNull();
    expect(container.querySelector("[data-testid='c360-name']")).toBeNull();
    expect(screen.getAllByTestId("c360-name")).toHaveLength(1);
    slots.title.remove(); slots.actions.remove();
  });

  it("falls back to its own header card when there is no top bar", async () => {
    const { container } = render(<Company360Panel companyId="c1" onEdit={() => {}} onClose={() => {}} />);
    expect(await screen.findAllByText("Fixture Trading LLC")).toBeTruthy();
    expect(container.querySelector("[data-testid='c360-edit']")).toBeTruthy();
    expect(container.querySelector("[data-testid='c360-print']")).toBeTruthy();
  });
});
