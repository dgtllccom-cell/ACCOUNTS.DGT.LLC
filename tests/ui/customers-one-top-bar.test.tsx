// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams()
}));

const apiGet = vi.fn();
vi.mock("@/lib/api/client", () => ({ apiGet: (...args: unknown[]) => apiGet(...args), apiDelete: vi.fn() }));

import { CustomerList } from "@/features/customers/components/customer-list";

(globalThis as { React?: typeof React }).React = React;

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  apiGet.mockReset();
});

describe("Customers page top bar", () => {
  it("puts the title and page buttons into the one ERP top bar", async () => {
    apiGet.mockResolvedValue({ customers: [] });
    const bar = document.createElement("section");
    bar.innerHTML = '<div id="erp-page-title-slot"></div><div id="erp-page-actions-slot"></div>';
    document.body.appendChild(bar);

    render(<CustomerList lang="en" />);

    await waitFor(() => expect(bar.querySelector("h1")?.textContent).toBe("Customer Management"));
    expect(bar.querySelector("#erp-page-actions-slot")?.textContent).toContain("Add Customer");
  });

  it("says the load failed instead of claiming there are no customers", async () => {
    apiGet.mockRejectedValue(new Error("boom"));

    render(<CustomerList lang="en" />);

    await screen.findByText("Retry Loading");
    expect(screen.queryByText("No matching customer leads found.")).toBeNull();
  });
});
