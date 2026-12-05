import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  availableWarehouseSources,
  WarehouseHistoryDialog,
  WarehouseHistoryMenu,
  WarehouseTransferPanel,
} from "@/features/purchases/components/warehouse-transfer-workflow";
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
