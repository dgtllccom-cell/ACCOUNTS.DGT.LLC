import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/companies/components/company-picker", () => ({ CompanyPicker: () => null }));
vi.mock("@/features/shipping/components/shipping-line-picker", () => ({ ShippingLinePicker: () => null }));
vi.mock("@/lib/purchases/lane-client", () => ({ fetchLaneStates: async () => ({}), readLaneStates: async () => ({}), ensureLaneForLoading: vi.fn(), laneReportHref: () => "#" }));
import { ReceivingModal } from "@/features/purchases/components/purchase-loading-records-view";

// The warehouse chosen in the New Loading panel is only PRE-SELECTED when the goods are received; nothing is written at loading time.
const warehouses = [
  { id: "w1", warehouse_name: "Main Warehouse", warehouse_code: "MW" },
  { id: "w2", warehouse_name: "Kabul Store", warehouse_code: "KS" },
];
const loaded = (destination?: unknown): any => ({
  id: "rec-1", loading_record_no: "L1", purchase_order_no: "P1", purchase_order_id: "p1", loading_status: "loaded", container_number: "DXB 1",
  created_at: "2026-12-01", loaded_quantity: 100, received_quantity: 0, report_payload: destination === undefined ? {} : { destination },
});

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ warehouses }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const selected = () => (screen.getByRole("combobox") as HTMLSelectElement).value;
const open = async (record: any) => {
  await act(async () => { render(<ReceivingModal record={record} onClose={vi.fn()} />); });
  await waitFor(() => expect(screen.getByRole("combobox").querySelectorAll("option")).toHaveLength(warehouses.length + 1));
};

it("pre-selects the warehouse planned at loading time", async () => {
  await open(loaded({ kind: "warehouse", warehouse: { id: "w2", name: "Kabul Store", mobile: "+93700000000" } }));
  expect(selected()).toBe("w2");
});

it("does not carry a planned warehouse that is no longer in the master into the receipt", async () => {
  await open(loaded({ kind: "warehouse", warehouse: { id: "gone", name: "Closed Store", mobile: "+93700000000" } }));
  expect(selected()).toBe("");
});

it.each([
  ["a free-text warehouse (Other)", { kind: "warehouse", warehouse: { name: "Kabul Store", mobile: "+93700000000", other: true } }],
  ["a shift to another truck", { kind: "shift", shift: { toTruckNo: "DXB 2", toDriverMobile: "+971500000003" } }],
  ["an entry with no destination", undefined],
])("leaves the warehouse empty for %s", async (_name, destination) => {
  await open(loaded(destination));
  expect(selected()).toBe("");
});
