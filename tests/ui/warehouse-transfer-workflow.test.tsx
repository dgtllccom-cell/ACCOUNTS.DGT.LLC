import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  availableWarehouseSources,
  WarehouseHistoryDialog,
  WarehouseHistoryMenu,
  WarehouseTransferPanel,
} from "@/features/purchases/components/warehouse-transfer-workflow";
import { parseWarehouseEntrySource, warehouseEntryTransferHref } from "@/features/stock/components/warehouse-register-row-actions";
import type { useErpScreen } from "@/lib/i18n/use-erp-screen";

afterEach(cleanup);

type S = ReturnType<typeof useErpScreen>;
const lang = (code: S["lang"] = "en") => ({
  lang: code, dir: code === "en" ? "ltr" : "rtl", t: (_: string, fallback: string) => fallback,
} as S);
const goodResponse = { ok: true, error: "", data: { id: "done" } };
const stock = (id: string, warehouse_id: string | null, qty: number, state = "available") => ({
  id, qty, state, warehouse_id, rack_bin: "", location_label: warehouse_id ? "" : "Goods yard",
});
const warehouse = (id: string, name: string, country = "country1") => ({
  id, warehouse_name: name, country_id: country, account_no: `ACC-${id}`,
  country_name: "UAE", main_branch_name: "Dubai Main", city_branch_name: "Al Ras",
});
function data(posted = true, approved = true) {
  return {
    purchase: { status: posted ? "posted" : "draft" },
    canApproveWarehouseCorrections: approved,
    canReceiveWarehouseTransfers: true,
    lots: [{
      id: "lot-a", country_id: "country1", lot_ref: "LOT-A", qty_purchased: 2500,
      goods_name: "Walnut kernels", unit_name: "Cartons", gross_weight_kg: 25625,
      net_weight_kg: 25000, stock: [
        stock("old", "warehouse0", 0),
        stock("source", "warehouse1", 2500),
        stock("locked", "warehouse1", 300, "reserved"),
      ],
    }, {
      id: "lot-b", country_id: "country1", lot_ref: "LOT-B", qty_purchased: 100,
      goods_name: "Almond", unit_name: "Cartons", stock: [stock("yard", null, 100)],
    }],
    warehouses: [
      warehouse("warehouse1", "DAMAAN Warehouse"), warehouse("warehouse2", "Asad Warehouse"),
      warehouse("warehouse3", "Outside Country", "country2"),
    ],
    transfers: [{
      id: "transfer-1", lot_id: "lot-a", status: "completed", transfer_no: "GT-2026-000008", qty: 2500,
      dest_warehouse_id: "warehouse1", dest_rack_bin: "", purpose: "own_warehouse",
      created_at: "2026-12-05T00:00:00Z", created_by_name: "Warehouse operator",
    }],
  };
}
function panel(overrides = {}, locale = lang()) {
  const fixture = { ...data(), ...overrides };
  const write = vi.fn().mockResolvedValue(goodResponse);
  const onDone = vi.fn().mockResolvedValue(undefined);
  const onReload = vi.fn().mockResolvedValue(undefined);
  render(<WarehouseTransferPanel s={locale} data={fixture} purchaseId="purchase-48"
    voucherNo="LP-JRN-00000048" write={write} onDone={onDone} onReload={onReload} />);
  return { fixture, write, onDone, onReload };
}
function selectPosition(fixture: ReturnType<typeof data>, index: number) {
  const key = availableWarehouseSources(fixture.lots)[index].key;
  fireEvent.change(screen.getByLabelText("Lot and current stock location"), { target: { value: key } });
  fireEvent.click(screen.getByRole("button", { name: "Review or start transfer" }));
}
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("Local Purchase warehouse transfer controls", () => {
  it("routes the account register shortcut to the same lot, warehouse and physical dispatch only", async () => {
    const [purchaseId, lotId, from] = [
      "00000000-0000-4000-8000-000000000048", "00000000-0000-4000-8000-000000000049", "00000000-0000-4000-8000-000000000050",
    ];
    const href = warehouseEntryTransferHref(from, { purchase_id: purchaseId, purchase_lot_id: lotId })!;
    const url = new URL(href, "https://fixture.invalid");
    expect(url.pathname).toContain(purchaseId);
    const warehouseEntry = parseWarehouseEntrySource(url.searchParams.get("sourceLot"), url.searchParams.get("sourceWarehouse"));
    const fixture = data();
    fixture.lots[0].id = lotId;
    fixture.lots[0].stock[1].warehouse_id = from;
    fixture.lots[0].stock.push(stock("other-wh", "warehouse2", 50));
    fixture.warehouses[0].id = from;
    const write = vi.fn().mockResolvedValue(goodResponse);
    const onDone = vi.fn().mockResolvedValue(undefined);
    const advanced = vi.fn();
    const renderPanel = () => <WarehouseTransferPanel s={lang()} data={fixture} purchaseId={purchaseId}
      voucherNo="LP-JRN-00000048" warehouseEntry={warehouseEntry} openAdvanced={advanced} write={write} onDone={onDone} />;
    const mounted = render(renderPanel());
    const sources = within(screen.getByLabelText("Lot and current stock location"));
    expect(sources.getAllByRole("option")).toHaveLength(2);
    expect(sources.queryByText(/LOT-B|Asad/)).toBeNull();
    expect(screen.queryByText("Open Full Purpose Picker")).toBeNull();
    press("Review or start transfer");
    press("Cancel");
    expect(write).not.toHaveBeenCalled();
    press("Review or start transfer");
    press("Loading & Warehouse Transfer");
    type("Destination warehouse", "warehouse2");
    type(/Quantity to transfer/, "600");
    type("Truck or container number", "DEV-TRUCK");
    type("Driver name", "DEV Driver");
    type("Driver phone", "0500000000");
    type("Dispatch date", "2026-12-05");
    type("Transport details", "DEV sealed truck");
    type("Reason (required)", "Customer asked to move the goods");
    press("Confirm");
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(write).toHaveBeenCalledExactlyOnceWith("POST", `/api/erp/purchases/local-purchase/${purchaseId}/goods-transfer`,
      expect.objectContaining({ lotId, purpose: "dgt_warehouse", warehouseIntent: "dispatch", qty: 600,
        source: expect.objectContaining({ warehouseId: from, stockRowId: "source", expectedQty: 2500 }),
        dest: { warehouseId: "warehouse2", rack: "" },
      }));
    fixture.lots[0].stock[1].qty = 0;
    mounted.rerender(renderPanel());
    expect(screen.getByText("No available stock for this lot at the selected warehouse.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Review or start transfer" }) as HTMLButtonElement).disabled).toBe(true);
    expect(advanced).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("does not guess the source, destination, or purchased quantity, and refuses zero and reserved positions", async () => {
    const { fixture, write, onDone } = panel();
    expect(availableWarehouseSources(fixture.lots).map(p => p.row.id)).toEqual(["source", "yard"]);
    expect((screen.getByRole("button", { name: "Review or start transfer" }) as HTMLButtonElement).disabled).toBe(true);
    selectPosition(fixture, 1);
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toEqual("Initial Warehouse Allocation");
    expect((screen.getByLabelText("Destination warehouse") as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText(/Quantity to transfer/) as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("Outside Country")).toBeNull();
    expect(write).not.toHaveBeenCalled();
    type("Destination warehouse", "warehouse2");
    type(/Quantity to transfer/, "101");
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    type(/Quantity to transfer/, "80");
    press("Confirm");
    expect(write).toHaveBeenCalledWith("POST", "/api/erp/purchases/local-purchase/purchase-48/goods-transfer",
      expect.objectContaining({ lotId: "lot-b", purpose: "own_warehouse", qty: 80, dest: { warehouseId: "warehouse2", rack: "" } }));
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  });

  it("refreshes stale warehouse positions only on request and blocks re-submit", async () => {
    const { fixture, write, onReload } = panel();
    write.mockResolvedValueOnce({ ok: false, code: "WAREHOUSE_SOURCE_CHANGED", error: "Backend conflict", data: {} });
    selectPosition(fixture, 1);
    type("Destination warehouse", "warehouse2");
    type(/Quantity to transfer/, "80");
    press("Confirm");
    expect((await screen.findByRole("alert")).textContent).toMatch(/Stock changed/);
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    expect(onReload).not.toHaveBeenCalled();
    press("Refresh stock positions");
    await waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("warns with evidence for the exact placed lot; warning alone makes no write and correction requires approval", () => {
    const { fixture, write } = panel({ canApproveWarehouseCorrections: false });
    selectPosition(fixture, 0);
    const dialog = within(screen.getByRole("dialog"));
    for (const value of ["LP-JRN-00000048", "DAMAAN Warehouse", "ACC-warehouse1", "UAE", "Dubai Main", "Al Ras", "GT-2026-000008", "Warehouse operator"]) {
      expect(dialog.getByText(value)).not.toBeNull();
    }
    expect(dialog.getAllByText("2,500 Cartons")).toHaveLength(2);
    expect((dialog.getByRole("button", { name: "Wrong Warehouse Correction" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("does not let an operator without approval permission transfer already-transferred goods again", () => {
    const { fixture, write } = panel({ canApproveWarehouseCorrections: false });
    selectPosition(fixture, 0);
    expect((screen.getByRole("button", { name: "Loading & Warehouse Transfer" }) as HTMLButtonElement).disabled).toBe(true);
    expect(write).not.toHaveBeenCalled();
  });

  it("uses dispatch, never a second direct allocation, keeps the same key for a retry, and does not send guessed branch IDs", async () => {
    const { fixture, write, onDone } = panel();
    write.mockResolvedValueOnce({ ok: false, error: "Response lost", data: {} });
    selectPosition(fixture, 0);
    press("Loading & Warehouse Transfer");
    expect(screen.queryByRole("option", { name: /DAMAAN Warehouse · ACC/ })).toBeNull();
    type("Destination warehouse", "warehouse2");
    type(/Quantity to transfer/, "1000");
    type("Truck or container number", "TRK-1234");
    type("Driver name", "Driver");
    type("Driver phone", "0500000000");
    type("Dispatch date", "2026-12-05");
    type("Transport details", "Sealed truck");
    type("Reason (required)", "Customer asked to move the goods");
    press("Confirm");
    await screen.findByRole("alert");
    press("Confirm");
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    const first = write.mock.calls[0][2];
    const second = write.mock.calls[1][2];
    expect(second).toEqual(first);
    expect(first).toMatchObject({
      purpose: "dgt_warehouse", warehouseIntent: "dispatch", qty: 1000,
      source: { warehouseId: "warehouse1", label: "", rack: "", stockRowId: "source", expectedQty: 2500 }, dest: { warehouseId: "warehouse2", rack: "" },
      transport: { vehicleNo: "TRK-1234", driverName: "Driver", driverPhone: "0500000000", dispatchDate: "2026-12-05", details: "Sealed truck" },
    });
    expect(first.dest).not.toHaveProperty("countryBranchId");
  });

  it("ties wrong-warehouse correction to its complete incoming transfer and requires an explicit reason", async () => {
    const { fixture, write, onDone } = panel();
    selectPosition(fixture, 0);
    press("Wrong Warehouse Correction");
    expect((screen.getByLabelText(/Quantity to transfer/) as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByLabelText("Truck or container number")).toBeNull();
    type("Destination warehouse", "warehouse2");
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    type("Reason (required)", "Wrong warehouse selected");
    press("Confirm");
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    const body = write.mock.calls[0][2];
    expect(body).toMatchObject({
      purpose: "own_warehouse", warehouseIntent: "correction", previousTransferId: "transfer-1",
      qty: 2500, notes: "Wrong warehouse selected",
    });
    expect(body).not.toHaveProperty("transport");
  });

  it("requires physical unloading and receipt confirmation and uses a controlled reverse endpoint", async () => {
    const transfer = { ...data().transfers[0], purpose: "dgt_warehouse", status: "in_transit" };
    const write = vi.fn().mockResolvedValue(goodResponse);
    const onDone = vi.fn().mockResolvedValue(undefined);
    const view = render(<WarehouseHistoryDialog s={lang()} voucherNo="LP-JRN-00000048" action={{ method: "receive", transfer }}
      write={write} onDone={onDone} close={() => undefined} />);
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    type("Unloading date", "2026-12-05");
    type("Receipt date", "2026-12-06");
    type("Unloading and receipt details", "Received all 2500 cartons");
    type("Destination rack/bin (optional)", "B-12");
    press("Confirm");
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(write).toHaveBeenLastCalledWith("POST", "/api/erp/goods-transfers/transfer-1",
      { action: "receive", rack: "B-12", unloading: { unloadingDate: "2026-12-05", receivedDate: "2026-12-06", details: "Received all 2500 cartons" } });
    view.unmount();
    render(<WarehouseHistoryDialog s={lang()} voucherNo="LP-JRN-00000048" action={{ method: "reverse", transfer }}
      write={write} onDone={onDone} close={() => undefined} />);
    type("Reason (required)", "Wrong destination recorded");
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    press("Confirm");
    expect(write).toHaveBeenLastCalledWith("POST", "/api/erp/goods-transfers/transfer-1",
      { action: "reverse_warehouse", reason: "Wrong destination recorded", stockAtSourceConfirmed: true });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(2));
  });

  it("shows the approved warning when a transfer was already reversed", async () => {
    const transfer = { ...data().transfers[0], purpose: "own_warehouse", status: "completed" };
    const write = vi.fn().mockResolvedValue({ ok: false, data: null, error: "HTTP 409", code: "TRANSFER_ALREADY_REVERSED" });
    const onDone = vi.fn();
    render(<WarehouseHistoryDialog s={lang()} voucherNo="LP-JRN-00000048" action={{ method: "reverse", transfer }}
      write={write} onDone={onDone} close={() => undefined} />);
    type("Reason (required)", "Wrong destination recorded");
    press("Confirm");
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "This transfer has already been reversed. Duplicate reversal is not allowed.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("offers receipt only for eligible transfers and restricts reverse by permission", () => {
    const transfer = { ...data().transfers[0], purpose: "dgt_warehouse", status: "in_transit" };
    const onOpen = vi.fn();
    render(<WarehouseHistoryMenu s={lang()} transfer={transfer} canReceive canReverse={false} onOpen={onOpen} />);
    expect(screen.queryByText("Reverse Transfer")).toBeNull();
    fireEvent.click(screen.getByLabelText("Transfer actions"));
    press("Confirm unloading & receipt");
    expect(onOpen).toHaveBeenCalledWith({ method: "receive", transfer });
  });

  it("prepares missing lots only from explicit intent on authorized posted bills", async () => {
    const { write, onDone } = panel({ lots: [], canInitializeWarehouseLots: true });
    expect(write).not.toHaveBeenCalled();
    press("Prepare the posted bill’s stock lots");
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(write).toHaveBeenCalledWith("POST", "/api/erp/purchases/local-purchase/purchase-48/goods-transfer", { action: "initialize_lots" });
  });

  it("does not guess across multiple positions, but recognizes a single recorded source automatically", () => {
    const { fixture, write } = panel({ lots: [data().lots[0]] });
    expect((screen.getByLabelText("Lot and current stock location") as HTMLSelectElement).value)
      .toBe(availableWarehouseSources(fixture.lots)[0].key);
    press("Review or start transfer");
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toMatch(/already been transferred/);
    expect(write).not.toHaveBeenCalled();
  });

  it.each([
    ["ur", "گودام اسٹاک ٹرانسفر"],
    ["ar", "نقل مخزون المستودع"],
    ["fa", "انتقال موجودی انبار"],
    ["ps", "د ګودام د موجودۍ لېږد"],
  ] as const)("renders translated title for %s", (code, title) => {
    panel({}, lang(code));
    expect(screen.getByRole("heading", { name: title })).not.toBeNull();
  });
});
