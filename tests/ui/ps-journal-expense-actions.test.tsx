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

it("owner 19-Dec-2026: the row menu has View, Print and Add Expense Bill; Print writes nothing", async () => {
  state.get.mockResolvedValue({ rows: [row] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  const pop = await menu();
  expect(within(pop).getAllByRole("button").map(b => b.textContent?.trim())).toEqual(["View", "Full bill", "Print", "Add Expense Bill"]);
  fireEvent.click(within(pop).getByRole("button", { name: "Print" }));
  expect(state.print).toHaveBeenCalledWith(expect.stringContaining("&lt;b&gt;DEV&lt;/b&gt;"), "Bill No. / Ref · DEV-SO-001", { lang: "en" });
  expect(state.post).not.toHaveBeenCalled();
});
it("Add Expense Bill opens one modal: where the bills stand and the bill type list; nothing is saved by opening it", async () => {
  state.get.mockResolvedValue({ rows: [row] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  fireEvent.click(within(await menu()).getByRole("button", { name: "Add Expense Bill" }));
  const modal = await screen.findByTestId("add-expense-bill-modal");
  expect(within(modal).getByTestId("add-expense-dest").textContent).toContain("Sales Expenses");
  const kinds = within(modal).getByTestId("lane-expense-kind") as HTMLSelectElement;
  expect(kinds.options.length).toBe(14); // placeholder + 12 charge types + "+ New" (owner 23-Dec-2026)
  expect(state.post).not.toHaveBeenCalled();
});
it("for a branch, a purchase bill that is not fully paid shows the lock with the unpaid amount and Open Payment, and saves nothing", async () => {
  state.get.mockResolvedValue({ rows: [{ ...row, source_type: "local_purchase", local_purchase_id: "lp-1", payment_details_visible: true, pay_total: 1000, pay_paid: 300, pay_outstanding: 700, pay_currency: "AED" }] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: false, canViewFinancials: true, roles: ["city_branch_admin"] }} />);
  expect((await screen.findByTestId("tx-locked")).textContent).toContain("700.00 AED");
  fireEvent.click(within(await menu()).getByRole("button", { name: "Add Expense Bill" }));
  const lock = await screen.findByTestId("add-expense-locked");
  expect(lock.textContent).toContain("700.00");
  expect(screen.getByTestId("add-expense-open-payment").getAttribute("href")).toBe("/dashboard/purchase/local-purchase/lp-1/payment");
  expect(screen.queryByTestId("lane-expense-kind")).toBeNull();
  expect(state.post).not.toHaveBeenCalled();
});
it.each([["Super Admin", { isSuperAdmin: true }], ["Country Admin", { canViewFinancials: true, roles: ["country_admin"] }]])("owner 1-Jan-2027: %s adds expense bills to an unpaid bill, and is told what is still unpaid", async (_who, session) => {
  state.get.mockResolvedValue({ rows: [{ ...row, source_type: "local_purchase", local_purchase_id: "lp-1", payment_details_visible: true, pay_total: 1000, pay_paid: 300, pay_outstanding: 700, pay_currency: "AED" }] });
  render(<PurchaseTransitLaneView lang="en" session={session} />);
  fireEvent.click(within(await menu()).getByRole("button", { name: "Add Expense Bill" }));
  expect(await screen.findByTestId("lane-expense-kind")).toBeTruthy();
  expect(screen.queryByTestId("add-expense-locked")).toBeNull();
  expect(screen.getByTestId("add-expense-unpaid-note").textContent).toContain("700.00 AED");
});
it("a bill type gets its own column as soon as it is added, before its amount; a type named in Settings by its own name", async () => {
  state.get.mockResolvedValue({ rows: [{ ...row, expense_transfer_destination: "bill_expenses", expense_bill_id: "be", expense_bills: [
    { id: "p1", serialNo: "", kind: "truck", billDate: null, createdAt: "2027-01-01T10:00:00Z", posted: false, pending: true }, { id: "p2", serialNo: "", kind: "other", label: "Fumigation", billDate: null, createdAt: "2027-01-01T11:00:00Z", posted: false, pending: true }] }] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  const table = await screen.findByTestId("lane-table"), heads = within(table).getAllByRole("columnheader").map((h) => h.textContent ?? "").filter((h) => h.startsWith("Next"));
  expect(heads).toHaveLength(2); expect(heads[1]).toContain("Fumigation");
  expect(within(table).getAllByText("Amount pending")).toHaveLength(2);
});
it("a load already sent to General Expenses keeps that destination and cannot add expense bills", async () => {
  state.get.mockResolvedValue({ rows: [{ ...row, expense_transfer_destination: "general_expenses", expense_status: "transferred" }] });
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  expect((await screen.findAllByText("General Expenses", { exact: true })).length).toBeGreaterThan(0);
  const pop = await menu();
  expect((within(pop).getByRole("button", { name: "Add Expense Bill" }) as HTMLButtonElement).disabled).toBe(true);
});
