import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiGet, apiPost, apiFetch, params } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiFetch: vi.fn(), params: { value: new URLSearchParams() } }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiPost, apiFetch, ApiRequestError: class extends Error { code = ""; } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.value, usePathname: () => "/dashboard/roznamcha/warehouse-expenses-bill" }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint: vi.fn() } }));
vi.mock("@/features/reports/ledger-report/ledger-report-api", () => ({ listLedgerReportLedgers: () => Promise.resolve({ ledgers: [] }) }));

import { WarehouseExpensesBillView } from "@/features/roznamcha/components/warehouse-expenses-bill-view";

const damaan = "00000000-0000-4000-8000-0000000000d1";
const asad = "00000000-0000-4000-8000-0000000000a1";
const billData = {
  warehouse: { id: damaan, name: "DAMAAN Warehouse", accountNo: "ACC-000069", accountName: "DAMAAN Warehouse", accountId: "acc", type: "", companyName: "DGT", companyLogo: "", country: "UAE", branch: "Dubai", currency: "AED", countryId: "c1" },
  ownLedger: { id: "own", name: "DAMAAN Warehouse", code: "L1", currency: "AED" },
  lots: [{ lotId: "w", lotRef: "LOT-2612-000002", goodsName: "Walnut Kernel", detail: "", unit: "UNIT", purchaseBillNo: "", cbmPerUnit: null }],
  movements: [
    { lotId: "w", date: "2026-12-22", qty: 2100, direction: "in", entryNo: "GT-2026-000001" },
    { lotId: "w", date: "2026-12-24", qty: 2100, direction: "out", entryNo: "SO-00000002" },
  ],
  bills: [], tableMissing: false, saved: null,
};

describe("Warehouse Expenses Bill — choose warehouse & dates, and say why a bill cannot be made", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    params.value = new URLSearchParams("dateFrom=2026-12-01&dateTo=2026-12-31");
    apiGet.mockReset(); apiPost.mockReset(); apiFetch.mockReset();
    apiGet.mockImplementation((url: string) => {
      if (url === "/api/erp/stock/warehouse-bill") return Promise.resolve({ warehouses: [
        { id: asad, name: "Asad Ke Kha Warehouse Account", type: "", accountNo: "ACC-000070", accountName: "", branch: "Dubai", lotCount: 0 },
        { id: damaan, name: "DAMAAN Warehouse", type: "", accountNo: "ACC-000069", accountName: "", branch: "Dubai", lotCount: 1 },
      ] });
      if (url.startsWith("/api/erp/stock/warehouse-bill/template")) return Promise.resolve({ htmlTemplate: "" });
      return Promise.resolve(billData);
    });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("opens the warehouse that has goods (not the first by alphabet) with the dates passed in, and lists warehouses with goods", async () => {
    render(<WarehouseExpensesBillView lang="en" />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/erp/stock/warehouse-bill?warehouseId=${damaan}&dateTo=2026-12-31`));
    const chooser = screen.getByTestId("whb-chooser");
    const items = within(chooser).getAllByTestId("whb-pick-item");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("DAMAAN Warehouse");
    fireEvent.change(within(chooser).getByTestId("whb-pick-search"), { target: { value: "asad" } });
    expect(within(chooser).getAllByTestId("whb-pick-item")[0].textContent).toContain("Asad Ke Kha");
  });

  it("with rate 0 the Make bill button is not silently closed: it shows the reason and posts nothing", async () => {
    render(<WarehouseExpensesBillView lang="en" />);
    await waitFor(() => expect(screen.getByTestId("whb-blocker").textContent).toContain("Type the rent rate"));
    const make = screen.getByTestId("whb-make") as HTMLButtonElement;
    expect(make.disabled).toBe(false);
    fireEvent.click(make);
    expect((await screen.findByRole("status")).textContent).toContain("Type the rent rate");
    fireEvent.change(screen.getByTestId("whb-rate"), { target: { value: "1" } });
    await waitFor(() => expect(screen.getByTestId("whb-blocker").textContent).toContain("Choose the DR account"));
    expect(apiPost).not.toHaveBeenCalled();
  });
});
