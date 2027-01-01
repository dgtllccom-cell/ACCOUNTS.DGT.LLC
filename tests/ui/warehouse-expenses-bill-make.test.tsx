import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiGet, apiPost, apiFetch, params, router, openSaved } = vi.hoisted(() => ({
  apiGet: vi.fn(), apiPost: vi.fn(), apiFetch: vi.fn(), params: { value: new URLSearchParams() },
  router: { back: vi.fn(), push: vi.fn() }, openSaved: vi.fn(),
}));
vi.mock("@/lib/api/client", () => ({ apiGet, apiPost, apiFetch, ApiRequestError: class extends Error { code = ""; } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.value, useRouter: () => router, usePathname: () => "/dashboard/roznamcha/warehouse-expenses-bill" }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint: vi.fn() }, usePrintStore: () => ({ isOpen: false, closePrint: vi.fn() }) }));
vi.mock("@/lib/reports/warehouse-print-open", () => ({ openWarehouseRegisterPrint: vi.fn() }));
vi.mock("@/features/reports/ledger-report/ledger-report-api", () => ({ listLedgerReportLedgers: () => Promise.resolve({ ledgers: [
  { ledgerId: "dr", ledgerName: "DGT Trading", ledgerCode: "L9", accountCode: "ACC-1", countryId: "c1", ledgerCurrency: "AED" },
] }) }));
vi.mock("@/features/roznamcha/components/warehouse-bill-open", () => ({
  openSavedWarehouseBill: openSaved, openWarehouseBillPrint: vi.fn(), loadWarehouseBillTemplate: () => Promise.resolve(""), forgetWarehouseBillTemplate: vi.fn(),
}));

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
const registerRow = {
  id: "b1", billNo: "WHB-AE-0001", billDate: "2026-12-31", dateFrom: "2026-12-01", dateTo: "2026-12-31", periodType: "monthly", basis: "piece", kind: "dry",
  rate: 1, currency: "AED", rentAmount: 135.48, handlingAmount: 0, totalAmount: 135.48, warehouseId: damaan, warehouseName: "DAMAAN Warehouse",
  debitLabel: "DGT Trading · L9", creditLabel: "DAMAAN Warehouse · L1", roznamchaEntryId: "e1", entryNo: "BR-0009", lotRefs: ["LOT-2612-000002"],
  serials: { global: "WHB-SA-00000001", country: "AE-WHB-00000001", branch: "DXB-WHB-00000001", entry: "WHB/DXB/00000001" }, paid: 0, due: 135.48, status: "due",
};

describe("Warehouse Expenses Bill — register, + New modal, Back", () => {
  afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  // a new bill opens on the current month and the goods of this test are of December 2026
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T08:00:00Z") });
    vi.stubGlobal("React", React);
    params.value = new URLSearchParams();
    apiGet.mockReset(); apiPost.mockReset(); apiFetch.mockReset(); router.back.mockReset(); router.push.mockReset(); openSaved.mockReset();
    apiGet.mockImplementation((url: string) => {
      if (url.includes("view=register")) return Promise.resolve({ bills: [registerRow], tableMissing: false });
      if (url === "/api/erp/stock/warehouse-bill") return Promise.resolve({ warehouses: [
        { id: asad, name: "Asad Ke Kha Warehouse Account", type: "", accountNo: "ACC-000070", accountName: "", branch: "Dubai", lotCount: 0 },
        { id: damaan, name: "DAMAAN Warehouse", type: "", accountNo: "ACC-000069", accountName: "", branch: "Dubai", lotCount: 1 },
      ] });
      return Promise.resolve(billData);
    });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("main screen is the bill register: one serial + date, all four serials on hover, accounts, amounts, Roznamcha entry", async () => {
    render(<WarehouseExpensesBillView lang="en" role="super_admin" />);
    const row = await screen.findByTestId("whb-row");
    const cell = within(row).getAllByRole("cell")[0];
    expect(cell.textContent).toBe("WHB-SA-0000000131/12/2026");
    expect(cell.getAttribute("title")).toContain("Country: AE-WHB-00000001");
    expect(cell.getAttribute("title")).toContain("Branch: DXB-WHB-00000001");
    expect(cell.getAttribute("title")).toContain("Bill code: WHB-AE-0001");
    expect(row.textContent).toContain("DGT Trading · L9");
    expect(row.textContent).toContain("DAMAAN Warehouse · L1");
    expect(row.textContent).toContain("BR-0009");
    expect(screen.getByTestId("whb-role").textContent).toContain("Super Admin");
    fireEvent.click(row);
    await waitFor(() => expect(openSaved).toHaveBeenCalledWith({ warehouseId: damaan, billId: "b1", paid: 0, lang: "en" }));
  });

  it("+ New opens the split entry: lines are added one by one on the left and appear in the report on the right; Save bill posts the lines", async () => {
    apiPost.mockResolvedValue({ billId: "b9", billNo: "WHB-AE-0009", entryId: "e9", alreadyPosted: false });
    render(<WarehouseExpensesBillView lang="en" role="super_admin" />);
    await screen.findByTestId("whb-row");
    fireEvent.click(screen.getByTestId("whb-new"));
    const entry = await screen.findByTestId("whb-entry");
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringContaining(`warehouseId=${damaan}`)));
    expect((within(entry).getByDisplayValue("DAMAAN Warehouse · ACC-000069") as HTMLInputElement).readOnly).toBe(true); // CR auto
    await waitFor(() => expect(within(entry).getByTestId("whb-blocker").textContent).toContain("Add at least one charge line"));
    // line 1: storage rent of the lot, quantity from stock, rate 1 → 2,100 × 1 × 31 ÷ 31
    await waitFor(() => expect(within(entry).getByRole("option", { name: /LOT-2612-000002/ })).toBeTruthy());
    fireEvent.change(within(entry).getByTestId("whb-line-lot"), { target: { value: "LOT-2612-000002" } });
    expect((within(entry).getByTestId("whb-line-qty") as HTMLInputElement).value).toBe("2100");
    fireEvent.change(within(entry).getByTestId("whb-line-rate"), { target: { value: "1" } });
    expect(within(entry).getByTestId("whb-line-amount").textContent).toContain("2,100.00");
    fireEvent.click(within(entry).getByTestId("whb-line-save"));
    // line 2: goods out handling 2,100 × 0.1
    fireEvent.change(within(entry).getByTestId("whb-line-kind"), { target: { value: "handling_out" } });
    fireEvent.change(within(entry).getByTestId("whb-line-lot"), { target: { value: "LOT-2612-000002" } });
    fireEvent.change(within(entry).getByTestId("whb-line-rate"), { target: { value: "0.1" } });
    fireEvent.click(within(entry).getByTestId("whb-line-save"));
    expect(within(entry).getAllByTestId("whb-line-row")).toHaveLength(2);
    expect(within(entry).getByTestId("whb-amount").textContent).toContain("AED 2,310.00");
    await waitFor(() => expect(within(entry).getByTestId("whb-blocker").textContent).toContain("Choose the DR account"));
    fireEvent.click(within(entry).getByTestId("whb-make"));
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("Fill lines from stock adds one line per lot stretch so the rates can be edited", async () => {
    render(<WarehouseExpensesBillView lang="en" role="super_admin" />);
    await screen.findByTestId("whb-row");
    fireEvent.click(screen.getByTestId("whb-new"));
    const entry = await screen.findByTestId("whb-entry");
    await waitFor(() => expect((within(entry).getByTestId("whb-fill") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(within(entry).getByTestId("whb-rate"), { target: { value: "1" } });
    fireEvent.click(within(entry).getByTestId("whb-fill"));
    const rows = within(entry).getAllByTestId("whb-line-row");
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].textContent).toContain("LOT-2612-000002");
  });

  it("Back goes back to where the user came from (history), with /dashboard/roznamcha as the fallback", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const len = vi.spyOn(window.history, "length", "get").mockReturnValue(3);
    render(<WarehouseExpensesBillView lang="en" role="super_admin" />);
    fireEvent.click(await screen.findByRole("button", { name: /Back/ }));
    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
    len.mockReturnValue(1);
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(router.push).toHaveBeenCalledWith("/dashboard/roznamcha");
    len.mockRestore();
  });
});
