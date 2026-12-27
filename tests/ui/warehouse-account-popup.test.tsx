import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarehouseDetailWindowModal } from "@/features/stock/components/warehouse-register-modals";

const { apiGet, apiFetch, print, openPrint } = vi.hoisted(() => ({ apiGet: vi.fn(), apiFetch: vi.fn(), print: vi.fn(), openPrint: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiFetch }));
vi.mock("@/lib/reports/warehouse-print-open", () => ({ openWarehouseRegisterPrint: print }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint } }));
vi.mock("@/lib/i18n/use-erp-screen", () => ({
  useErpScreen: () => ({ lang: "en", dir: "ltr", isRtl: false, t: (_key: string, fallback: string) => fallback, tGlobal: (_key: string, fallback: string) => fallback }),
}));

const warehouseId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000009";
const detail = {
  warehouse: {
    warehouse_id: warehouseId, account_no: "ACC-000070", warehouse_name: "Warehouse Register Test",
    warehouse_type: "Cold Store", status: "ACTIVE", contact_number: '[{"type":"Contract Number","value":"+971"}]',
  },
  summary: { totalIn: 2500, totalOut: 0, remaining: 2500 },
  // API order: newest first
  movements: [
    { id: "out-unlinked", movement_type: "STOCK_OUT", movement_date: "2026-12-06T18:35:00Z", quantity: 5,
      purchase_bill_no: "LP-JRN-X", reference_no: "GT-000012", goods_name: "Other",
      unit: "Cartons", running_balance: 0, lot_no: "OTHER", party_name: "" },
    { id: "out-sale", movement_type: "STOCK_OUT", movement_date: "2026-12-07T10:00:00Z", quantity: 500,
      purchase_bill_no: null, reference_no: "SO-00000002", goods_name: "Walnut Kernel",
      unit: "Cartons", running_balance: 2000, lot_no: "LOT-9", billing_lot_ref: "LOT-9", party_name: "Asad Ke Kha Warehouse Account" },
    { id: "in", movement_type: "STOCK_IN", movement_date: "2026-12-05T18:35:00Z", quantity: 2500,
      purchase_bill_no: "LP-JRN-48", reference_no: "GT-000011", goods_name: "Walnut Kernel",
      unit: "Cartons", running_balance: 2500, billing_lot_ref: "LOT-9", lot_no: "LOT-9" },
  ].sort((a, b) => b.movement_date.localeCompare(a.movement_date)),
};
const bills = [
  { id: "b2", billNo: "WHB-AE-0002", billDate: "2026-12-31", dateFrom: "2026-12-01", dateTo: "2026-12-31", currency: "AED", totalAmount: 300, paid: 0, due: 300, status: "due", roznamchaEntryId: "e2", entryNo: "BR-9", lotRefs: ["LOT-9"], lotAmounts: { "LOT-9": 300 } },
  { id: "b1", billNo: "WHB-AE-0001", billDate: "2026-11-30", dateFrom: "2026-11-01", dateTo: "2026-11-30", currency: "AED", totalAmount: 100, paid: 100, due: 0, status: "paid", roznamchaEntryId: null, entryNo: null, lotRefs: ["LOT-9"], lotAmounts: { "LOT-9": 100 } },
];

function routeApi(url: string) {
  if (url.includes("/warehouse-charges")) return new Promise(() => {});
  if (url.includes("view=bills")) return Promise.resolve({ bills });
  if (url === "/api/erp/stock/warehouse-bill") return Promise.resolve({ warehouses: [
    { id: warehouseId, name: "Warehouse Register Test", accountNo: "ACC-000070", branch: "Dubai", lotCount: 1 },
    { id: otherId, name: "Second Store", accountNo: "ACC-000071", branch: "Dubai", lotCount: 0 },
  ] });
  return Promise.resolve(detail);
}

describe("Warehouse window as a goods ledger", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    apiGet.mockReset(); apiFetch.mockReset(); print.mockReset(); openPrint.mockReset();
    apiGet.mockImplementation(routeApi);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("loads the whole history and shows opening, running balance per row and closing for the chosen dates", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} lotKey="LOT-9" dateFrom="2026-12-06" open dir="ltr" lang="en" onClose={vi.fn()} />);
    const popup = await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    expect(apiGet).toHaveBeenCalledWith(`/api/erp/stock/warehouse-account-register/${warehouseId}?limit=1000&lotKey=LOT-9`);
    expect(within(popup).getByText("Contract Number +971")).toBeTruthy();
    const opening = within(popup).getByText(/^Opening balance/).closest("tr")!;
    expect(opening.textContent).toContain("2,500 CARTONS");
    const sale = within(popup).getByRole("button", { name: "SO-00000002" }).closest("tr")!;
    const cells = within(sale).getAllByRole("cell");
    expect(cells[0].textContent).toBe("LOT-907/12/26"); // lot name first, the date under it
    expect(within(popup).queryByRole("columnheader", { name: /PARTY/ })).toBeNull(); // no party column (one person's warehouse)
    expect(cells[4].textContent).toBe("Walnut Kernel");
    expect(cells[8].textContent).toBe("07/12/26"); // OUT date
    expect(cells[9].textContent).toBe("500"); // OUT qty
    expect(cells[10].textContent).toContain("2,000");
    // 4 packets per bill of this lot: serial + date · made by · amount · transferred to Roznamcha
    const packets = within(cells[11]).getAllByTestId("wh-bill-packets");
    expect(packets).toHaveLength(2);
    expect(packets[1].textContent).toContain("Bill 2");
    expect(packets[1].textContent).toContain("AED 300.00");
    expect(packets[1].textContent).toContain("BR-9");
    expect(packets[0].textContent).toContain("Not transferred yet");
    const closing = within(popup).getByText(/^Closing balance/).closest("tr")!;
    expect(closing.textContent).toContain("2,000 CARTONS");
    fireEvent.click(within(popup).getByRole("button", { name: "Print" }));
    const rows = print.mock.calls[0][0].rows;
    expect(rows[0]).toMatchObject({ date: "Opening balance", bal: "2,500 CARTONS" });
    expect(rows[1]).toMatchObject({ date: "LOT-9 · 07/12/26", outQty: "500", bal: "2,000 CARTONS" });
    expect(rows[1].bill).toContain("Bill 1 · WHB-AE-0001");
    expect(rows[1].bill).toContain("Bill 2 · WHB-AE-0002");
    expect(rows[1]).not.toHaveProperty("party");
  });

  it("lot-wise view: came in, went out, balance and how much was billed per lot", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    fireEvent.click(await screen.findByTestId("wh-view-lots"));
    const lotRow = (await screen.findByText("LOT-9", { selector: "span" })).closest("tr")!;
    expect(lotRow.textContent).toContain("2,500");
    expect(lotRow.textContent).toContain("500");
    expect(lotRow.textContent).toContain("AED 400.00");
    expect(lotRow.textContent).toContain("WHB-AE-0001");
  });

  it("the 📎 icon after OUT shows the bill count and opens the bills panel numbered Bill 1, Bill 2", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    expect(screen.queryByTestId("wh-bills-strip")).toBeNull();
    const icon = await screen.findByRole("button", { name: "Warehouse bills: 2" });
    fireEvent.click(icon);
    const panel = await screen.findByTestId("wh-bills-panel");
    const rows = within(panel).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("Bill 1");
    expect(rows[0].textContent).toContain("WHB-AE-0001");
    expect(rows[1].textContent).toContain("Bill 2");
    expect(rows[1].textContent).toContain("Transferred to ledger");
    expect(within(panel).getByRole("link", { name: /Make bill/ }).getAttribute("href")).toContain(`warehouseId=${warehouseId}`);
  });

  it("account search at the top jumps to another warehouse without going back", async () => {
    const onSwitch = vi.fn();
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} onSwitchWarehouse={onSwitch} />);
    await screen.findByRole("dialog", { name: "Warehouse Register Test" });
    const box = screen.getByTestId("wh-switch");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "second" } });
    fireEvent.pointerDown(await screen.findByRole("option", { name: /Second Store/ }));
    expect(onSwitch).toHaveBeenCalledWith(otherId);
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/erp/stock/warehouse-account-register/${otherId}?limit=1000`));
  });

  it("goods-out opens the wide detail with the customer and the FIFO receipt, and prints a full A4 document", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "SO-00000002" }));
    const panel = screen.getByRole("dialog", { name: "Goods movement detail" });
    expect(within(panel).getAllByText("Asad Ke Kha Warehouse Account").length).toBeGreaterThan(0);
    const receipt = within(panel).getByRole("button", { name: "Open receipt" }).closest("tr")!;
    expect(receipt.textContent).toContain("LP-JRN-48");
    expect(receipt.textContent).toContain("2,500");
    expect(receipt.textContent).toContain("2,000"); // left of the receipt after this load
    expect(within(panel).queryByText("No linked incoming receipt found on this movement.")).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: /Print A4/ }));
    const html = openPrint.mock.calls[0][0] as string;
    expect(html).toContain("@page{size:A4 portrait");
    expect(html).toContain("Arial Narrow"); // slim print font
    expect(html).toContain("0.5pt solid"); // thin full grid
    expect(html).toContain("SO-00000002");
    expect(html).toContain("LP-JRN-48");
  });

  it("row menu: Print opens the detail and prints, Bill opens the bills of that lot, Transfer stays disabled", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Actions: SO-00000002" }));
    let menu = screen.getByRole("group", { name: "Actions" });
    expect((within(menu).getByRole("button", { name: "Transfer" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(menu).getByRole("button", { name: "Bill" }));
    expect(await screen.findByTestId("wh-bills-panel")).toBeTruthy();
    fireEvent.click(within(screen.getByTestId("wh-bills-panel")).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Actions: SO-00000002" }));
    menu = screen.getByRole("group", { name: "Actions" });
    fireEvent.click(within(menu).getByRole("button", { name: "Print" }));
    await waitFor(() => expect(openPrint).toHaveBeenCalledOnce());
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("the filter inside the account narrows by lot / goods / brand; the account search stays in the top bar", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    await screen.findByRole("button", { name: "SO-00000002" });
    expect(screen.getByTestId("wh-switch")).toBeTruthy();
    fireEvent.change(screen.getByTestId("wh-ledger-filter"), { target: { value: "other" } });
    expect(screen.queryByRole("button", { name: "SO-00000002" })).toBeNull();
    expect(screen.getByRole("button", { name: "LP-JRN-X" })).toBeTruthy();
  });

  it("clicking an IN quantity shows every goods-in entry of the lot with 3 cards; an OUT quantity shows the sale with customer", async () => {
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={vi.fn()} />);
    await screen.findByRole("button", { name: "SO-00000002" });
    fireEvent.click(screen.getAllByTestId("wh-qty-in")[0]);
    let panel = screen.getByTestId("wh-lot-qty-panel");
    expect(panel.textContent).toContain("2,500 CARTONS"); // came in
    expect(panel.textContent).toContain("500 CARTONS"); // went out
    expect(within(panel).getAllByTestId("wh-lot-entry")).toHaveLength(1);
    expect(panel.textContent).toContain("LP-JRN-48");
    fireEvent.click(within(panel).getByRole("button", { name: /Close/ }));
    fireEvent.click(screen.getAllByTestId("wh-qty-out").find((b) => b.textContent === "500")!);
    panel = screen.getByTestId("wh-lot-qty-panel");
    expect(panel.textContent).toContain("Asad Ke Kha Warehouse Account");
    expect(panel.textContent).toContain("SO-00000002");
    fireEvent.click(within(panel).getByRole("button", { name: /Print A4/ }));
    expect(openPrint.mock.calls.at(-1)?.[0]).toContain("@page{size:A4 portrait");
  });

  it("Back unwinds one level at a time: goods-in panel → window → previous page", async () => {
    window.history.replaceState(null, "", "/dashboard/stock/warehouse-account-register");
    const onClose = vi.fn();
    render(<WarehouseDetailWindowModal warehouseId={warehouseId} open dir="ltr" lang="en" onClose={onClose} />);
    await screen.findByRole("button", { name: "SO-00000002" });
    expect(window.location.search).toBe(`?wh=${warehouseId}`);
    fireEvent.click(screen.getAllByTestId("wh-qty-in")[0]);
    expect(window.location.search).toContain("panel=in-LOT-9");
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByTestId("wh-lot-qty-panel")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 30)); });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
