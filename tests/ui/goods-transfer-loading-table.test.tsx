import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/components/reports/journal-print-button", () => ({ JournalPrintButton: () => null }));
vi.mock("@/features/locations/components/location-hierarchy-select", () => ({ LocationHierarchySelect: () => null }));
vi.mock("@/features/warehouses/warehouse-api", () => ({
  fetchWarehouses: vi.fn(async () => [
    { id: "w-1", warehouse_name: "DAMAAN Warehouse", contact_number: "+971500000001", is_active: true },
  ]),
}));

import { GoodsTransferJournalView } from "@/features/purchases/components/goods-transfer-journal-view";

const purchaseId = "cd2d7fc7-4ff8-428b-9f0b-d0a8f900ec58";

const sampleJournal = {
  purchase: {
    id: purchaseId,
    status: "posted",
    supplier: "Local Supplier",
    goods: "Walnut Kernel",
    paymentMode: "Credit",
    finalCost: 405000,
    currency: "AED",
    exchangeRate: 1,
    advanceAmount: 0,
    paidAmount: 405000,
    remainingBalance: 0,
    journalSerialNo: "LP-JRN-00000010",
    transferDate: "2026-12-01",
    purchaseAccountNo: "AE-AEDU-PS-001",
    salesAccountNo: "AE-AEDU-PS-002",
    quantityName: "Cartons",
    numbers: 2250,
    quantityKgs: 22500,
    totalGrossWeight: 23062.5,
    netWeight: 22500,
    warehouseId: "w-1",
    warehouseName: "DAMAAN Warehouse",
    loadingDetails: {
      entries: [
        {
          id: "entry-1",
          entryNo: 1,
          loadingDate: "2026-12-06",
          truckId: "t-1",
          truckNo: "DXB 11223",
          truckName: "Truck A",
          driverName: "Ali",
          driverMobile: "+971500000002",
          loadedQuantity: 2250,
          quantityName: "Cartons",
          grossWeight: 23062.5,
          netWeight: 22500,
          status: "loaded",
          remarks: "Initial load",
          destination: { kind: "warehouse", warehouse: { id: "w-1", name: "DAMAAN Warehouse", mobile: "+971500000001" } },
        },
      ],
    },
  },
  lots: [],
  transfers: [],
  warehouses: [{ id: "w-1", warehouse_name: "DAMAAN Warehouse", warehouse_code: "DMM" }],
  branches: [],
};

let postedBody: any = null;

beforeEach(() => {
  postedBody = null;
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      postedBody = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ ok: true, data: { purchase: sampleJournal.purchase } }), { status: 200 });
    }
    if (String(input).includes("/api/erp/master-data/trucks")) {
      return new Response(JSON.stringify({ trucks: [{ id: "t-1", truck_number: "DXB 11223", truck_name: "Truck A", driver_name: "Ali", driver_mobile: "+971500000002" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, data: sampleJournal }), { status: 200 });
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GoodsTransferJournalView — single loading table + Edit reopens shared LoadingEntryPanel", () => {
  it("hides the duplicate Confirm & Transfer form, renders the loading table with Edit, and saves in-place via entryId", async () => {
    await act(async () => {
      render(<GoodsTransferJournalView purchaseId={purchaseId} lang="en" />);
    });
    expect((await screen.findAllByText("LP-JRN-00000010")).length).toBeGreaterThan(0);

    // Duplicate right-side transfer form must be gone
    expect(screen.queryByRole("button", { name: /Confirm & Transfer/i })).toBeNull();
    expect(screen.queryByTestId("gtj-add-loading-btn")).toBeNull(); // fully loaded

    // Single table displays truck & destination and an Edit button
    const table = within(screen.getByTestId("gtj-loading-entries"));
    expect(table.getByText("DXB 11223")).toBeTruthy();
    expect(table.getByText(/To warehouse · DAMAAN Warehouse/)).toBeTruthy();

    fireEvent.click(screen.getByTestId("gtj-edit-loading-btn"));
    const panel = within(await screen.findByTestId("lent-panel"));
    expect((panel.getByTestId("lent-truck-no") as HTMLInputElement).value).toBe("DXB 11223");
    expect((panel.getByTestId("lent-qty") as HTMLInputElement).value).toBe("2250");

    fireEvent.change(panel.getByTestId("lent-remarks"), { target: { value: "Edited load" } });
    await act(async () => {
      fireEvent.click(panel.getByTestId("lent-submit"));
    });

    expect(postedBody).toMatchObject({
      purchaseId,
      stage: "loading",
      loadingEntry: {
        entryId: "entry-1",
        truckNo: "DXB 11223",
        loadedQuantity: 2250,
        remarks: "Edited load",
      },
    });
  });
});
