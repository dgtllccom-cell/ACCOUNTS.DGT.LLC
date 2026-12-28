// @vitest-environment jsdom
import React from "react";
(globalThis as any).React = React;
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/api/client", () => ({ apiPost: post, apiGet: vi.fn(async () => ({})), apiPatch: vi.fn() }));
vi.mock("@/lib/hooks/use-branch-user-context", () => ({ useBranchUserContext: () => ({ context: { isSuperAdmin: true, userId: "u1" } }) }));
const print = vi.hoisted(() => vi.fn());
vi.mock("@/lib/reports/customer-order-print", () => ({ openCustomerOrderPrint: print, customerOrderHtml: vi.fn() }));

import { OrderPaper } from "@/features/clearing-agent/components/order-paper";

const order: any = {
  id: "o1", order_no: "CO-0008", created_at: "2026-12-20T08:00:00Z", created_by_name: "Entry User", branch_name: "Dubai Branch", branch_country: "United Arab Emirates", customer_name: "Sample Customer",
  loading_country_name: "United Arab Emirates", loading_place: "Dubai", receiving_country_name: "Oman", receiving_place: "Muscat", transport_mode: "by_road", truck_number: "TRK-1", truck_driver_name: "Driver One", status: "goods_completed", progress: { truck: { at: "2026-12-20T09:00:00Z", by: "A" }, goods: { at: "2026-12-20T10:00:00Z", by: "B" } },
  goods_items: [{ goodsName: "Walnut", quantity: 500, unit: "BAG", grossWeight: 12500, netWeight: 12000, goodsChsCode: "0802", originCountry: "USA" }, { goodsName: "Pistachio", quantity: 100, unit: "BAG", grossWeight: 2500, netWeight: 2400 }], intermediate_stages: [],
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const open = (over: Record<string, any> = {}) => render(<OrderPaper lang="en" order={order} onClose={vi.fn()} onSaved={vi.fn()} {...over} />);

describe("customer order view", () => {
  it("shows the way on the left, four cards, and goods, trucks, bills and history as tables under each other", () => {
    open(); const view = screen.getByTestId("order-paper");
    expect(screen.getByTestId("record-cards").querySelectorAll("header")).toHaveLength(4);
    expect([...view.querySelectorAll("[data-testid^='order-']")].map((x) => x.getAttribute("data-testid")).filter((x) => x !== "order-paper")).toEqual(["order-goods", "order-trucks", "order-bills", "order-history"]);
    expect(within(screen.getByTestId("order-goods")).getByText("Walnut")).toBeTruthy(); expect(screen.getByTestId("order-goods").textContent).toContain("15,000");
    expect(screen.getByTestId("order-trucks").textContent).toContain("TRK-1"); expect(screen.getByTestId("order-trucks").textContent).toContain("Driver One");
    expect(within(screen.getByTestId("step-list")).getAllByRole("listitem").length).toBeGreaterThanOrEqual(4);
  });
  it("still marks the step that is open now, and prints the paper", async () => {
    const onSaved = vi.fn(); open({ onSaved });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: "gate 5" } }); fireEvent.click(screen.getByTestId("mark-step"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith("/api/erp/clearing-agent/customer-order/o1/office-work", { action: "progress", key: expect.stringMatching(/^move-/), done: true, note: "gate 5" });
    fireEvent.click(screen.getByTestId("paper-print")); expect(print).toHaveBeenCalled();
  });
  it("shows buttons only for what the page allows", () => {
    open(); expect(screen.queryByText(/^Edit/)).toBeNull(); expect(screen.queryByText("Transfer")).toBeNull(); cleanup();
    const onTransfer = vi.fn(); open({ onTransfer, onEdit: vi.fn() }); fireEvent.click(screen.getByText("Transfer")); expect(onTransfer).toHaveBeenCalled(); expect(screen.getByText(/^Edit/)).toBeTruthy();
  });
});
