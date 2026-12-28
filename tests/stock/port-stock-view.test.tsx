import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { buildLots, PortStockView } from "@/features/stock/components/port-stock-view";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";

/** Port Stock is a READ-ONLY regrouping of the Stock Journal rows: per goods line, purchased − sold from port − to warehouse. */
const base = { sourceType: "purchase_booking", sourceId: "po1", lineKey: "0", billNumber: "PB-AE-1", productName: "Black Tea", unit: "BAG", bookedQuantity: 1000, countryName: "UAE", branchName: "Dubai", supplierName: "Sup", origin: "Kenya", brand: "", size: "", manualBillNumber: "", bookingNo: "", truckOrContainer: "", transferId: null, destinationType: null } as const;
const row = (over: Partial<StockJournalRow>) => ({ ...base, ...over }) as unknown as StockJournalRow;

const rows = [
  row({ id: "BK", stage: "booking", quantity: 100 }),
  row({ id: "TR", stage: "transit", quantity: 200, stockStatus: "at_port", truckOrContainer: "MSKU1", loadingDetail: { receivingPlace: "Jebel Ali" } as StockJournalRow["loadingDetail"] }),
  row({ id: "CF1", stage: "sold", quantity: 400, transferId: "t1", destinationType: "local_sales", salesOrderNo: "SO-1", customerName: "Haji" }),
  row({ id: "CF2", stage: "available", quantity: 300, transferId: "t2", destinationType: "warehouse", warehouseName: "Dubai WH" }),
  row({ id: "BK2", sourceId: "po2", billNumber: "PB-AE-2", stage: "booking", quantity: 50, bookedQuantity: 50 }),
  row({ id: "LP", sourceType: "local_purchase", sourceId: "lp1", stage: "booking", quantity: 9 }),
];

describe("buildLots", () => {
  it("regroups per bill line and computes sold / to warehouse / balance without touching the rows", () => {
    const lots = buildLots(rows, "en");
    expect(lots).toHaveLength(2); // the Local Purchase row is not port stock
    const a = lots.find((l) => l.bill === "PB-AE-1")!;
    expect(a.purchased).toBe(1000);
    expect(a.sold).toBe(400);
    expect(a.toWarehouse).toBe(300);
    expect(a.balance).toBe(300);
    expect(a.port).toBe("Jebel Ali");
    expect(a.container).toBe("MSKU1");
    expect(a.sales[0]).toMatchObject({ ref: "SO-1", customer: "Haji", qty: 400, kind: "sales_booking" });
    expect(a.status).toBe("partly_sold");
    expect(lots.find((l) => l.bill === "PB-AE-2")!.status).toBe("not_loaded");
  });

  it("a line fully sold / transferred is Sold out", () => {
    const [l] = buildLots([row({ stage: "sold", quantity: 1000, transferId: "t", destinationType: "export" })], "en");
    expect(l.balance).toBe(0);
    expect(l.status).toBe("sold_out");
  });
});

describe("PortStockView", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("reads the Stock Journal API only (GET) and renders the lot table", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { rows } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PortStockView lang="en" role="super_admin" />);
    await waitFor(() => expect(screen.getByText("PB-AE-1")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/erp/inventory/journal-stock?");
    expect(url).toContain("sourceType=purchase_booking");
    expect(init?.method ?? "GET").toBe("GET");
    // the four places add up from the same rows; a click on a bill opens the whole bill
    expect(screen.getByTestId("pst-place-sold").textContent).toContain("400");
    expect(screen.queryByText("SO-1")).toBeNull();
    fireEvent.click(screen.getByText("PB-AE-1"));
    const bill = screen.getByTestId("port-bill");
    for (const text of ["SO-1", "Haji", "Dubai WH", "Jebel Ali"]) expect(bill.textContent).toContain(text);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
