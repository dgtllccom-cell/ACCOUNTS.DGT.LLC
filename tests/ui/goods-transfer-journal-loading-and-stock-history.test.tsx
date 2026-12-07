import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/components/reports/journal-print-button", () => ({ JournalPrintButton: () => null }));
vi.mock("@/features/locations/components/location-hierarchy-select", () => ({ LocationHierarchySelect: () => null }));
vi.mock("@/features/warehouses/warehouse-api", () => ({
  fetchWarehouses: vi.fn(async () => [{ id: "source", warehouse_name: "Source Warehouse", is_active: true }]),
}));

import { GoodsTransferJournalView } from "@/features/purchases/components/goods-transfer-journal-view";

const purchaseId = "53d9d63e-e275-41bb-8b5c-be71ea87d5a2";
const fixture = {
  purchase: {
    id: purchaseId, status: "posted", goods: "Sample walnut", journalSerialNo: "LP-JRN-QA",
    numbers: 2500, quantityName: "Cartons", totalGrossWeight: 25625, netWeight: 25000,
    warehouseTransferStatus: "completed", // Legacy bill label is not proof of individual loading receipt.
    loadingDetails: {
      entries: [{
        id: "load-1", entryNo: 1, loadingDate: "2026-12-06", driverName: "Test Driver",
        truckNo: "QA 100", truckId: "", loadedQuantity: 2500, netWeight: 25000,
        destination: { kind: "warehouse", warehouse: { id: "source", name: "Source Warehouse", mobile: "+971500000001" } },
      }],
    },
  },
  lots: [{
    id: "lot-1", lot_ref: "LOT-QA", goods_name: "Sample walnut", country_id: "country-1", qty_purchased: 2500,
    unit_name: "Cartons", net_weight_kg: 25000,
    stock: [{ id: "position-1", warehouse_id: "source", qty: 1500, state: "available" }],
  }],
  transfers: [{
    id: "dispatched-1", transfer_no: "GT-QA-1000", lot_id: "lot-1",
    purpose: "dgt_warehouse", status: "in_transit", qty: 1000,
    source_warehouse_name: "Source Warehouse", dest_warehouse_id: "destination",
    dest_warehouse_name: "Receiving Warehouse", created_at: "2026-12-06T12:30:00Z",
    warehouse_intent: "dispatch", transport: { dispatchDate: "2026-12-06" },
  }],
  warehouses: [
    { id: "source", warehouse_name: "Source Warehouse", country_id: "country-1" },
    { id: "destination", warehouse_name: "Receiving Warehouse", country_id: "country-1" },
  ],
  branches: [],
  canReceiveWarehouseTransfers: true,
  canApproveWarehouseCorrections: false,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("merged Goods Transfer Journal histories", () => {
  it("keeps in-place Loading edits separate from the receipt of a posted partial stock transfer", async () => {
    const writes: { path: string; body: unknown }[] = [];
    vi.stubGlobal("React", React);
    vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        writes.push({ path, body: JSON.parse(String(init.body)) });
        return Response.json({ ok: true, data: fixture.purchase });
      }
      if (path.includes("/api/erp/master-data/trucks")) return Response.json({ trucks: [] });
      return Response.json({ ok: true, data: fixture });
    }));
    render(<GoodsTransferJournalView purchaseId={purchaseId} lang="en" />);
    const loadingTab = await screen.findByRole("button", { name: "Purchase Loading Records" });
    const history = within(loadingTab.closest("section")!);
    expect(history.getAllByRole("table")).toHaveLength(1);
    expect(history.getByText("Loaded")).toBeTruthy();
    expect(history.queryByText("In Warehouse")).toBeNull();
    expect(history.queryByText("GT-QA-1000")).toBeNull();

    fireEvent.click(history.getByTestId("gtj-edit-loading-btn"));
    const editor = within(await screen.findByTestId("lent-panel"));
    fireEvent.change(editor.getByTestId("lent-remarks"), { target: { value: "Amended plan" } });
    fireEvent.click(editor.getByTestId("lent-submit"));
    expect(await screen.findByText("Loading saved")).toBeTruthy();
    expect(writes).toEqual([{
      path: "/api/erp/purchases/local-purchase/destination-stage",
      body: expect.objectContaining({
        purchaseId,
        stage: "loading",
        loadingEntry: expect.objectContaining({ entryId: "load-1", loadedQuantity: 2500, remarks: "Amended plan" }),
      }),
    }]);

    fireEvent.click(history.getByRole("button", { name: "Transfer History" }));
    expect(history.getAllByRole("table")).toHaveLength(1);
    expect(history.queryByTestId("gtj-edit-loading-btn")).toBeNull();
    const transfer = within(history.getByText("GT-QA-1000").closest("tr")!);
    expect(transfer.getByText("1,000 Cartons")).toBeTruthy();
    expect(transfer.getByText("10,000.00")).toBeTruthy();
    expect(transfer.getByText("In Transit")).toBeTruthy();
    fireEvent.click(transfer.getByLabelText("Transfer actions"));
    fireEvent.click(transfer.getByRole("button", { name: "Confirm unloading & receipt" }));
    const receipt = within(screen.getByRole("dialog", { name: "Confirm unloading & receipt" }));
    expect((receipt.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(receipt.getByRole("checkbox"));
    fireEvent.change(receipt.getByLabelText("Unloading date"), { target: { value: "2026-12-07" } });
    fireEvent.change(receipt.getByLabelText("Receipt date"), { target: { value: "2026-12-07" } });
    fireEvent.change(receipt.getByLabelText("Unloading and receipt details"), { target: { value: "Received QA cartons" } });
    fireEvent.click(receipt.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toEqual({
      path: "/api/erp/goods-transfers/dispatched-1",
      body: {
        action: "receive", rack: "",
        unloading: { unloadingDate: "2026-12-07", receivedDate: "2026-12-07", details: "Received QA cartons" },
      },
    });
  });
});
