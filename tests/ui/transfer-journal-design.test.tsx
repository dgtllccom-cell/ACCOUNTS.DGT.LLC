// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet: state.get, apiPost: state.post, apiPatch: vi.fn() }));
import { PurchaseTransitLaneView } from "@/features/purchases/components/purchase-transit-lane-view";
import { buildTxEntries } from "@/features/purchases/components/transfer-journal-parts";

const base = { source_type: "purchase_booking", purchase_ref_no: "AE-001-0005", lane_status: "arrived", country_name: "UAE", loaded_quantity: 100, unit: "Cartons" };
const rows = [
  { ...base, id: "l2", loading_record_no: "PLD-2", loading_date: "2026-12-20", dr_name: "Al Ras Purchase", cr_name: "Supplier X" },
  { ...base, id: "l1", loading_record_no: "PLD-1", loading_date: "2026-12-14", dr_name: "Al Ras Purchase", expense_transfer_destination: "bill_expenses", expense_routed_at: "2026-12-18T10:00:00Z", expense_bill_id: "be-1" },
  { ...base, id: "s1", source_type: "sales_booking", purchase_ref_no: "SO-1", loading_record_no: "SLD-1", loading_date: "2026-12-10", dr_name: "Customer Y", cr_name: "Sales A/c Z" },
];
beforeEach(() => { vi.stubGlobal("React", React); state.get.mockReset(); state.get.mockResolvedValue({ rows, summary: {}, laneStockQty: 0 }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("numbers TX by transfer time and links a Bill Expenses TX to its own bill", () => {
  const tx = buildTxEntries(rows, { bill: "Bill Expenses", general: "General Expenses", generalHref: () => "/g" });
  expect(tx.map((e) => [e.no, e.row.id, e.href])).toEqual([[1, "l1", "/dashboard/expenses/purchase?open=be-1"]]);
});

it("one row per loading entry (Entry 1 / Entry 2 of the same bill), TX on the row, account by bill side", async () => {
  render(<PurchaseTransitLaneView lang="en" session={{ isSuperAdmin: true }} />);
  const table = await screen.findByTestId("lane-table");
  const entries = within(table).getAllByTestId("lane-entry-no").map((e) => e.textContent);
  expect(entries).toEqual(["Entry 2", "Entry 1", "Entry 1"]);
  expect(within(table).getAllByTestId("tx-chip-1")).toHaveLength(1);
  expect(within(table).getAllByTestId("tx-not-yet")).toHaveLength(2);
  expect(within(table).getByText("Sales A/c Z")).toBeTruthy();          // sales bill → sales account
  expect(within(table).queryByText("Customer Y")).toBeNull();
  expect(within(table).queryByText("Supplier X")).toBeNull();          // purchase bill → purchase account only
  fireEvent.click(screen.getByTestId("lane-side-sales"));
  expect(within(screen.getByTestId("lane-table")).getAllByTestId("lane-entry-no")).toHaveLength(1);
  fireEvent.click(screen.getByTestId("tx-curtain-toggle"));
  expect(screen.getByTestId("tx-curtain-body")).toBeTruthy();
});
