// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DigitalDockPremiumSidebar } from "@/components/layout/digital-dock-premium-sidebar";

const location = vi.hoisted(() => ({ path: "/dashboard/purchase/confirm-purchase", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.path,
  useSearchParams: () => new URLSearchParams(location.query),
}));
vi.mock("next/link", () => ({
  default: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
    />
  ),
}));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/branding/client", () => ({ fetchBranding: async () => null, brandingName: () => null }));
vi.mock("@/components/support/safe-support-assistant", () => ({ SafeSupportAssistant: () => null }));

const superAdminCtx = {
  roles: ["super_admin"],
  permissions: [],
  operationalDomains: ["business", "shipping"] as Array<"business" | "shipping">,
  canViewFinancials: true,
};

describe("Sidebar clean neutral menu (no green/red badges or vertical indicator bars)", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    location.path = "/dashboard/purchase/confirm-purchase";
    location.query = "";
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders Purchase Booking & Local Purchase cleanly without green NEW pills, red boxes, or left accent bars", () => {
    const { container } = render(<DigitalDockPremiumSidebar {...superAdminCtx} />);

    // Accordion opened automatically on Purchase, Sales & Trade -> Purchase Booking for active route
    expect(screen.getByRole("link", { name: "New Booking" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Purchase Loading Booking" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Confirmed Booking" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Confirm Purchase" }).getAttribute("aria-current")).toBe("page");

    const localPurchaseBtn = screen.getByRole("button", { name: "Local Purchase" });
    expect(localPurchaseBtn.className).not.toContain("bg-red-");
    expect(localPurchaseBtn.className).not.toContain("text-red-");

    // Verify no green badges, red highlight fills, or blue vertical accent indicator bars remain anywhere
    const html = container.innerHTML;
    expect(html).not.toContain("bg-emerald-");
    expect(html).not.toContain("bg-red-50");
    expect(html).not.toContain("bg-red-600");
    expect(html).not.toContain("text-red-600");
    expect(html).not.toContain("text-red-700");
    expect(html).not.toContain("w-[3.5px]");
  });

  it("renders Stock links without red NEW badges", () => {
    location.path = "/dashboard/stock/ps-journal";
    const { container } = render(<DigitalDockPremiumSidebar {...superAdminCtx} />);

    expect(screen.getByRole("link", { name: "P/S Journal (Purchase & Sales)" }).textContent).not.toContain("NEW");
    expect(screen.getByRole("link", { name: "Warehouse Stock Register" }).textContent).not.toContain("NEW");
    expect(screen.getByRole("link", { name: "Warehouse Account Register" }).textContent).not.toContain("NEW");
    expect(container.querySelectorAll(".animate-pulse").length).toBe(0);

    // Clicking Daily Payment Entry cleanly switches open accordion group
    fireEvent.click(screen.getByRole("button", { name: "Daily Payment Entry" }));
    expect(screen.getByRole("link", { name: "Daily Cash Entry (Roznamcha)" })).toBeTruthy();
  });

  it("groups the payments: Sales Payment, Purchase Payment and Daily Expenses, each page still there", () => {
    location.path = "/dashboard";
    render(<DigitalDockPremiumSidebar {...superAdminCtx} />);
    fireEvent.click(screen.getByRole("button", { name: "Daily Payment Entry" }));
    expect(screen.getByRole("link", { name: "Warehouse Expenses Bill" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Office Expenses Bill" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Daily Expenses" }));
    for (const n of ["Office Expenses Bill", "Other Expenses Bill", "Daily Exchange Rate"]) expect(screen.getByRole("link", { name: n })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sales Payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Local Sales Payment" }));
    expect(screen.getByRole("link", { name: "Credit Payment / Receipt" }).getAttribute("href")).toBe("/dashboard/journal/sales-order-payment/credit?source=local");
    fireEvent.click(screen.getByRole("button", { name: "Sales Booking Payment" }));
    expect(screen.getByRole("link", { name: "Credit Payment / Receipt" }).getAttribute("href")).toBe("/dashboard/journal/sales-order-payment/credit?source=booking");
    fireEvent.click(screen.getByRole("button", { name: /^Purchase Payment/ }));
    expect(screen.getByRole("button", { name: /^Local Purchase Payment/ })).toBeTruthy();
  });
});
