import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarehouseDetailWindowModal } from "@/features/stock/components/warehouse-register-modals";

const { apiGet, apiFetch, print } = vi.hoisted(() => ({ apiGet: vi.fn(), apiFetch: vi.fn(), print: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiFetch }));
vi.mock("@/lib/reports/universal-print-engine", () => ({ openUniversalPrintReport: print }));
vi.mock("@/features/stock/components/warehouse-bills-strip", () => ({ WarehouseBillsStrip: () => null })); // read-only strip has its own data call
vi.mock("@/lib/i18n/use-erp-screen", () => ({
  useErpScreen: () => ({ t: (_key: string, fallback: string) => fallback, tGlobal: (_key: string, fallback: string) => fallback }),
}));

const warehouseId = "00000000-0000-4000-8000-000000000001";
const lotId = "00000000-0000-4000-8000-000000000002";
const purchaseId = "00000000-0000-4000-8000-000000000003";
const detail = {
  warehouse: {
    warehouse_id: warehouseId, account_no: "ACC-000070", warehouse_name: "Warehouse Register Test",
    warehouse_type: "Cold Store", status: "ACTIVE", contact_number: '[{"type":"Contract Number","value":"+971"}]',
  },
  summary: { totalIn: 2500, totalOut: 0, remaining: 2500 },
  movements: [
    { id: "in", movement_type: "STOCK_IN", movement_date: "2026-12-05T18:35:00Z", quantity: 2500,
      purchase_bill_no: "LP-JRN-48", reference_no: "GT-000011", goods_name: "Walnut Kernel",
      unit: "Cartons", running_balance: 2500, purchase_id: purchaseId, purchase_lot_id: lotId,
      billing_lot_ref: "LOT-9", lot_no: "LOT-9" },
    { id: "out-unlinked", movement_type: "STOCK_OUT", movement_date: "2026-12-06T18:35:00Z", quantity: 5,
      purchase_bill_no: "LP-JRN-X", reference_no: "GT-000012", goods_name: "Other",
      unit: "Cartons", running_balance: 0, lot_no: "OTHER" },
  ],
};

describe("Warehouse Account register popup", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    apiGet.mockReset();
    apiFetch.mockReset();
    print.mockReset();
    apiGet.mockImplementation((url: string) => url.includes("/warehouse-charges") ? new Promise(() => {}) : Promise.resolve(detail));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("renders the stored contact without JSON and actual dates per row and in print", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} lotKey="LOT-9" open dir="ltr" lang="en" onClose={vi.fn()} />);
    const popup = await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    expect(within(popup).getByText("Contract Number +971")).toBeTruthy();
    expect(within(popup).getByRole("columnheader", { name: "DATE IN" })).toBeTruthy();
    expect(within(popup).getByRole("columnheader", { name: "DATE OUT" })).toBeTruthy();
    const receiptRow = within(popup).getByRole("button", { name: "LP-JRN-48" }).closest("tr")!;
    const cells = within(receiptRow).getAllByRole("cell");
    expect(cells[7].textContent).toBe("2026-12-05");
    expect(cells[8].textContent).toBe("—");
    fireEvent.click(within(popup).getByRole("button", { name: "Print register" }));
    expect(print.mock.calls[0][0].rows[0]).toMatchObject({ dateIn: "2026-12-05", dateOut: "—", inQty: "2,500" });
  });

  it("keeps the selected lot card dates when the register's visible period hides the movements", async () => {
    apiGet.mockResolvedValueOnce({ ...detail, movements: [], stockDates: { dateIn: "2026-11-05", dateOut: "2026-11-08" } });
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} lotKey="LOT-9" dateFrom="2026-12-01" open dir="ltr" lang="en" onClose={vi.fn()} />);
    const popup = await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    expect(apiGet).toHaveBeenCalledWith(`/api/erp/stock/warehouse-account-register/${warehouseId}?limit=200&lotKey=LOT-9&dateFrom=2026-12-01`);
    expect(within(popup).getByText("2026-11-05")).toBeTruthy();
    expect(within(popup).getByText("2026-11-08")).toBeTruthy();
  });

  it.each([["A4", "A4"], ["A5", "A5"], ["Thermal 80mm", "80mm"]])("prints the actual outgoing slip from the row menu in %s", async (name, format) => {
    const printed = document.implementation.createHTMLDocument();
    const printSlip = vi.fn();
    const windowOpen = vi.spyOn(window, "open").mockReturnValue({
      document: printed, opener: window, closed: false, focus: vi.fn(), print: printSlip, setTimeout: (cb: () => void) => cb(),
    } as unknown as Window);
    try {
      render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
      fireEvent.click(await screen.findByRole("button", { name: "Actions: LP-JRN-X" }));
      fireEvent.click(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Print" }));
      const slip = screen.getByRole("dialog", { name: "Loading detail" });
      fireEvent.click(within(slip).getByRole("button", { name }));
      expect(printed.body.dataset.printFormat).toBe(format);
      expect(printed.head.textContent).toContain(`@page { size: ${format}`);
      expect(printed.body.textContent).toContain("LP-JRN-X");
      expect(printed.body.textContent).toContain("5 Cartons");
      expect(printed.querySelector("button")).toBeNull();
      expect(printSlip).toHaveBeenCalledOnce();
    } finally { windowOpen.mockRestore(); }
  });

  it("exposes one entry menu and never links or writes from disabled Transfer / Bill", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    const menuButton = await screen.findByRole("button", { name: "Actions: LP-JRN-48" });
    fireEvent.click(menuButton);
    const menu = screen.getByRole("group", { name: "Actions" });
    expect(within(menu).getAllByRole("button")).toHaveLength(3);
    expect(within(menu).getByRole("button", { name: "Print" })).toBeTruthy();
    expect(within(menu).queryByRole("link")).toBeNull();
    for (const name of ["Transfer", "Bill"]) {
      const button = within(menu).getByRole("button", { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiFetch).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Actions" })).toBeNull();
    expect(document.activeElement).toBe(menuButton);
  });

  it("keeps transfer and charges disabled when no exact entry mapping exists", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Actions: LP-JRN-X" }));
    const menu = screen.getByRole("group", { name: "Actions" });
    expect((within(menu).getByRole("button", { name: "Transfer" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(menu).getByRole("button", { name: "Bill" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(menu).getByRole("button", { name: "Print" })).toBeTruthy();
  });
});
