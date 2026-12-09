// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), print: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet: state.get, apiPost: state.post, apiPatch: vi.fn() }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint: state.print } }));
import { PurchaseTransitLaneView } from "@/features/purchases/components/purchase-transit-lane-view";
const row = {
  id: "lane-1", source_type: "sales_booking", source_id: "loading-1", sales_order_id: "sales-1",
  purchase_ref_no: "DEV-SO-001", loading_record_no: "LR-1", container_number: "C-1", loaded_quantity: 200,
  remaining_quantity: 0, lane_status: "loaded", lane_stock_qty: 200, origin_text: "<b>DEV</b>",
};
const menu = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Actions: DEV-SO-001" }));
  return screen.findByRole("dialog", { name: "Actions" });
};
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.get.mockReset();
  state.post.mockReset();
  state.print.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("only shows the four commands inside one desktop row menu and prints that row without a write", async () => {
  state.get.mockResolvedValue({ rows: [row] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  const pop = await menu();
  expect(within(pop).getAllByRole("button").map(b => b.textContent?.trim())).toEqual([
    "View", "Print", "Transfer to General Expenses", "Transfer to Bill Expenses",
  ]);
  fireEvent.click(within(pop).getByRole("button", { name: "Print" }));
  expect(state.print).toHaveBeenCalledWith(expect.stringContaining("&lt;b&gt;DEV&lt;/b&gt;"), "Bill No. / Ref · DEV-SO-001", { lang: "en" });
  expect(state.post).not.toHaveBeenCalled();
});
it("routes only on confirmation, uses the returned existing bill link, and disables both routes once done", async () => {
  let destination: string | null = null;
  state.get.mockImplementation(async () => ({ rows: [{ ...row, expense_transfer_destination: destination }] }));
  state.post.mockImplementation(async () => { destination = "bill_expenses"; return { billExpenseId: "bill-expense-existing" }; });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  fireEvent.click(within(await menu()).getByRole("button", { name: "Transfer to Bill Expenses" }));
  expect(state.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(state.post).toHaveBeenCalledWith("/api/erp/purchases/lane", { action: "route_bill_expenses", laneId: "lane-1" }));
  expect((await screen.findByRole("link", { name: "Open in Destination Module" })).getAttribute("href")).toBe("/dashboard/bill-cost-profit/bill/bill-expense-existing");
  const pop = await menu();
  for (const name of ["Transfer to General Expenses", "Transfer to Bill Expenses"]) {
    expect((within(pop).getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
  }
  expect(state.post).toHaveBeenCalledTimes(1);
});
it("keeps the recorded General Expenses destination and blocks another transfer", async () => {
  state.get.mockResolvedValue({ rows: [{ ...row, expense_transfer_destination: "general_expenses", expense_status: "transferred" }] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  expect(await screen.findByText("General Expenses", { exact: true })).toBeTruthy();
  const pop = await menu();
  expect((within(pop).getByRole("button", { name: "Transfer to General Expenses" }) as HTMLButtonElement).disabled).toBe(true);
  expect((within(pop).getByRole("button", { name: "Transfer to Bill Expenses" }) as HTMLButtonElement).disabled).toBe(true);
});
