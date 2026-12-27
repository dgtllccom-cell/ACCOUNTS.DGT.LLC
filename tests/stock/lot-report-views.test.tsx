import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";

// register-cells.tsx relies on the automatic JSX runtime; the test transform uses the classic one
(globalThis as unknown as { React: typeof React }).React = React;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => "/dashboard/stock/lot-warehouse" }));

import { StockLotLedgerView } from "@/features/stock/components/stock-lot-ledger-view";
import { StockPipelineView } from "@/features/stock/components/stock-pipeline-view";
import { StockLotWarehouseView } from "@/features/stock/components/stock-lot-warehouse-view";

/** The three stock lot reports only READ the Stock Journal API (GET) and show no money. */
const base = { sourceType: "purchase_booking", sourceId: "po1", lineKey: "0", billNumber: "AE-001-0015", systemBillNumber: "AE-001-0015", date: "2026-12-10",
  productName: "CASHEW KERNEL", brand: "Royal", size: "W320", origin: "India", unit: "BAGS", bookedQuantity: 1000, grossWeight: 50400, netWeight: 50000,
  countryName: "UAE", branchName: "Dubai", cityBranchCode: "AE-DXB-01", supplierName: "Sup", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingRecordId: "L1", loadingRecordNo: "PLR-29",
  loadingDetail: { receivingPlace: "Jebel Ali", loadingPlace: "Mundra", loadedAt: "2026-12-14", receivedAt: "2026-12-19", arrivalDate: null } };
const rows = [
  { ...base, id: "BK", stage: "booking", quantity: 200, loadingRecordId: null, truckOrContainer: "" },
  { ...base, id: "TR", stage: "transit", quantity: 300, truckOrContainer: "TGHU2", loadingRecordId: "L2" },
  { ...base, id: "CF", stage: "sold", quantity: 100, transferId: "t", salesOrderNo: "AE-S01-0021", customerName: "Al Baraka", issuedAt: "2026-12-23" },
  { ...base, id: "AV", stage: "available", quantity: 400, transferId: "t2", warehouseName: "Al Quoz", confirmedAt: "2026-12-20" },
];

const stub = () => {
  const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { rows, pagination: { totalPages: 1 } } }), { status: 200 }));
  vi.stubGlobal("fetch", f);
  return f;
};

describe("stock lot reports", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("Stock Lot Ledger: one line per lot, + opens the ledger", async () => {
    const f = stub();
    render(<StockLotLedgerView lang="en" role="super_admin" />);
    await waitFor(() => expect(screen.getAllByText("AE-001-0015").length).toBeGreaterThan(0));
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/erp/inventory/journal-stock?");
    expect(init?.method ?? "GET").toBe("GET");
    fireEvent.click(screen.getByRole("button", { name: "Open lot ledger" }));
    expect(screen.getAllByText("AE-S01-0021").length).toBeGreaterThan(0);
  });

  it("Pipeline: bill line and the two registers", async () => {
    stub();
    render(<StockPipelineView lang="en" role="country_admin" />);
    await waitFor(() => expect(screen.getByTestId("stp-received").textContent).toContain("AE-S01-0021"));
    fireEvent.click(screen.getByRole("tab", { name: /On the way register/ }));
    expect(screen.getByTestId("stp-on-way").textContent).toContain("TGHU2");
  });

  it("Lot × Warehouse: matrix with places", async () => {
    stub();
    render(<StockLotWarehouseView lang="en" role="branch_admin" />);
    await waitFor(() => expect(screen.getAllByText(/Al Quoz/).length).toBeGreaterThan(0));
    // clicking the On the way number opens the full-screen lot document focused on that place
    expect(screen.queryByTestId("lwh-panel")).toBeNull();
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent === "300")!);
    const doc = () => screen.getByTestId("lwh-doc-frame").getAttribute("srcdoc") ?? "";
    expect(doc()).toContain("TGHU2");
    expect(doc()).toContain("Not yet arrived");
    expect(doc()).toContain("= balance 300");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("lwh-panel")).toBeNull();
    // the Entries column lists the sale entry serials; click opens the document on the sales
    expect(screen.getByTestId("lwh-entries").textContent).toContain("AE-S01-0021");
    fireEvent.click(screen.getByTestId("lwh-entries"));
    expect((screen.getByTestId("lwh-doc-focus") as HTMLSelectElement).value).toBe("sales");
    expect(doc()).toContain("Al Baraka");
    // Print A4 / PDF goes to the universal print preview with the same document
    const { printStore } = await import("@/lib/store/print-store");
    fireEvent.click(screen.getByTestId("lwh-doc-print"));
    expect(printStore.getState().isOpen).toBe(true);
    expect(printStore.getState().htmlContent).toContain("size:A4 portrait");
    printStore.closePrint();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    // the table's own Print: A4 landscape
    fireEvent.click(screen.getByTestId("lwh-print"));
    expect(printStore.getState().htmlContent).toContain("size:A4 landscape");
    printStore.closePrint();
    // bill type column + bill cell (date on top, serial under)
    expect(screen.getAllByText("Purchase booking").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("lwh-bill")[0].textContent).toContain("AE-001-0015");
    // status filter: Sold keeps only the sold row
    fireEvent.change(screen.getByTestId("lwh-status"), { target: { value: "sold" } });
    expect(screen.getAllByRole("button").some((b) => b.textContent === "300")).toBe(false);
    expect(screen.getByTestId("lwh-card-role").textContent).toContain("My warehouses");
  });
});
