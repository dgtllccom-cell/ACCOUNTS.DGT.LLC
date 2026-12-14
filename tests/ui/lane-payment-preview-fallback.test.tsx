// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet }));
import { LanePaymentPreview, previewProblems } from "@/features/purchases/components/lane-payment-preview";

vi.stubGlobal("React", React);
afterEach(() => { cleanup(); apiGet.mockReset(); });

const load = { id: "l1", source_id: "lr1", source_type: "purchase_booking", purchase_ref_no: "AE-001-0005", supplier_name: "Al Ras", goods_name: "Walnut Kernel",
  loaded_quantity: 0, unit: "CARTONS", container_number: "134653211324156", origin_text: "China", destination_text: "Afghanistan", branch_name: "Dubai City Branch", country_name: "UAE" };

it("never leaves the panel blank: when the bill cannot be read it shows the journal row with the specific reason", async () => {
  apiGet.mockRejectedValue(new Error("boom"));
  const onReady = vi.fn();
  render(<LanePaymentPreview loads={[load]} lang="en" onReady={onReady} />);
  expect(await screen.findByTestId("lane-preview-row-fallback")).toBeTruthy();
  expect(screen.getByText("AE-001-0005")).toBeTruthy();
  expect(screen.getByText("Walnut Kernel")).toBeTruthy();
  expect(screen.getByTestId("lane-preview-warning").textContent).toMatch(/could not be read/);
  expect(onReady).not.toHaveBeenCalledWith(true);
});

it("names why the review is incomplete (loading with quantity 0) while still showing the bill", () => {
  const bill: any = { id: "b", billNo: "AE-001-0005", currency: "USD", localCurrency: "AED", exchangeRate: 3.6725, billTotal: 100, loadings: [] };
  expect(previewProblems([load], [bill])).toEqual(["loading"]);
  expect(previewProblems([load], [])).toEqual(["bill"]);
});
