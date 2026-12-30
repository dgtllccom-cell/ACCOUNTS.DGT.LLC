import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/companies/components/company-picker", () => ({ CompanyPicker: () => null }));
vi.mock("@/features/shipping/components/shipping-line-picker", () => ({ ShippingLinePicker: () => null }));
vi.mock("@/lib/purchases/lane-client", () => ({ fetchLaneStates: async () => ({}), readLaneStates: async () => ({}), ensureLaneForLoading: vi.fn(), laneReportHref: () => "#" }));
import { LoadDetailsModal } from "@/features/purchases/components/purchase-loading-records-view";

/** Purchase loading asks first: no truck / temporary / permanent (Truck Registration). */
const pickTruckMode = (m: "temporary" | "permanent") => { if (m === "temporary") { const b = screen.queryByTestId("lent-truck-temp-entry"); if (b) fireEvent.click(b); } };

const record: any = { id: "saved-pending", loading_record_no: "L1", purchase_order_no: "P1", purchase_order_id: "p1", loading_status: "pending", container_number: "", created_at: "2026-11-01", report_payload: {}, purchase_orders: { id: "p1", order_total: 1000, advance_paid: 100, form_data: { form: { paymentType: "Advance", advancePercent: 10 }, goodsEntries: [
  { goodsName: "Walnuts", qtyNo: 1000, qtyName: "CARTON", grossWeight: 10100, netWeight: 10000 },
  { goodsName: "Almonds", qtyNo: 1000, qtyName: "BAG", qtyKgs: 25, emptyKgs: 0 },
  { goodsName: "Missing", qtyNo: 1000, qtyName: "PCS" },
] } } };
// A bill with ONE goods line: the panel pre-fills that line's own per-unit gross/net.
const singleRecord: any = { ...record, purchase_orders: { ...record.purchase_orders, form_data: { ...record.purchase_orders.form_data, goodsEntries: [record.purchase_orders.form_data.goodsEntries[0]] } } };
const warehouses = [{ id: "w1", warehouse_name: "Main Warehouse", contact_number: JSON.stringify([{ type: "mobile", value: "+971500000001" }]), is_active: true }];
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
let allowSave = false, postReply: { status: number; body: unknown } = { status: 200, body: { ok: true } };
let sent: { url: string; method: string; body: any } | null = null, historyRecords: any[] = [], billRows: any[] = [];
beforeEach(() => {
  allowSave = false; sent = null; historyRecords = []; billRows = []; postReply = { status: 200, body: { ok: true } };
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: any) => {
    if (options?.method && options.method !== "GET") {
      if (!allowSave) throw Error("No database writes");
      sent = { url, method: options.method, body: JSON.parse(options.body) };
      return reply(postReply.status, postReply.body);
    }
    if (url.includes("/master-data/warehouses")) return reply(200, { warehouses });
    if (url.includes("/master-data/trucks")) return reply(200, { trucks: [] });
    if (url.includes("loading-records?limit=1000&q=")) return reply(200, { ok: true, data: { records: historyRecords, ports: [], countries: [] } });
    if (url.includes("loading-records?q=")) return reply(200, { ok: true, data: { records: billRows } });
    return reply(200, { ok: true, data: { records: historyRecords, ports: [], countries: [] } });
  }));
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function openPanel(rec: any = singleRecord) {
  await act(async () => { render(<LoadDetailsModal record={rec} onClose={vi.fn()} useSharedPanel />); });
  await act(async () => { fireEvent.click(screen.getByTestId("new-loading-btn")); });
}
const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;
const type = (id: string, text: string) => fireEvent.change(screen.getByTestId(id), { target: { value: text } });
const click = async (id: string) => { await act(async () => { fireEvent.click(screen.getByTestId(id)); }); };
const fillTruckAndWarehouse = () => {
  pickTruckMode("temporary"); type("lent-truck-no", "dxb 123"); type("lent-driver-name", "Ali");
  fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "__other__" } });
  type("lent-wh-other-name", "Kabul Store"); type("lent-wh-mobile", "+93700000000");
};
// A saved loading of bill P1 the way GET /api/erp/purchases/loading-records returns it.
let seq = 0;
const row = (over: any = {}): any => ({ ...record, id: `r-${++seq}`, loading_status: "loaded", container_number: "DXB 1", vehicle_no: "DXB 1", loaded_quantity: 100, report_payload: { goodsName: "Walnuts", loadedQuantity: 100 }, created_at: "2026-12-01T10:00:00Z", ...over });

it("opens the shared New Loading side panel for a new loading, weights pre-filled from the goods line's own per-unit weights", async () => {
  await openPanel();
  expect(screen.getByTestId("lent-panel")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Next Step" })).toBeNull();
  expect(screen.getByTestId("lent-remaining").textContent).toBe("1,000 CARTON");
  expect(value("lent-qty")).toBe("1000"); expect(Number(value("lent-gross"))).toBe(10100); expect(Number(value("lent-net"))).toBe(10000);
  type("lent-qty", "100");
  expect(Number(value("lent-gross"))).toBe(1010); expect(Number(value("lent-net"))).toBe(1000);
  type("lent-gross", "1020");
  expect(Number(value("lent-gross"))).toBe(1020);
  type("lent-qty", "200");
  expect(Number(value("lent-gross"))).toBe(2020); expect(Number(value("lent-net"))).toBe(2000);
});

it("never estimates weights from the whole contract on a multi-goods bill, and the chosen goods line caps the quantity", async () => {
  billRows = [row({ loaded_quantity: 800, report_payload: { goodsName: "Walnuts", loadedQuantity: 800, goodsEntries: [{ goodsName: "Walnuts", quantityNo: 800 }] } })];
  await openPanel(record);
  expect(value("lent-gross")).toBe(""); expect(value("lent-net")).toBe("");
  expect(screen.getByTestId("lent-remaining").textContent).toBe("2,200 CARTON");
  // first goods line with something left is Walnuts: 1000 booked - 800 loaded
  expect(value("lent-qty")).toBe("200");
  fireEvent.change(screen.getByTestId("lent-goods"), { target: { value: "1" } });
  expect(value("lent-qty")).toBe("1000");
});

it("counts every non-cancelled loading of THIS bill, not only 'loaded' rows of the latest 150 across all bills", async () => {
  billRows = [
    row({ loaded_quantity: 300 }),
    row({ loading_status: "received", loaded_quantity: 500, vehicle_no: "DXB 2", container_number: "DXB 2" }),
    row({ loading_status: "cancelled", loaded_quantity: 200 }),
    row({ purchase_order_id: "p2", purchase_order_no: "P2", loaded_quantity: 999 }),
  ];
  await openPanel(record);
  expect(screen.getByTestId("lent-remaining").textContent).toBe("2,200 CARTON"); // 3000 booked - 300 - 500
  expect(screen.getAllByTestId("lent-entry")).toHaveLength(2);
});

it("sends the existing loading POST with the validated destination as an attribute of ONE quantity", async () => {
  allowSave = true;
  await openPanel();
  fillTruckAndWarehouse();
  type("lent-qty", "100");
  await click("lent-submit");
  expect(sent?.method).toBe("POST"); expect(sent?.url).toBe("/api/erp/purchases/loading-records");
  expect(sent?.body).toMatchObject({
    containerNumber: "DXB 123", vehicleNo: "DXB 123", driverName: "Ali", loadedQuantity: 100, loadingStatus: "loaded", transportMode: "By Road",
    grossWeight: 1010, netWeight: 1000, tareWeight: 10, purchaseOrderNo: "P1",
    destination: { kind: "warehouse", warehouse: { name: "Kabul Store", mobile: "+93700000000", other: true } },
  });
  expect(sent?.body.reportPayload.goodsEntries).toEqual([{ goodsName: "Walnuts", quantityNo: 100, qtyName: "CARTON" }]);
  expect(sent?.body.reportPayload).not.toHaveProperty("destination");
  expect(sent?.body).not.toHaveProperty("exchangeRate"); expect(sent?.body).not.toHaveProperty("receivingWarehouseId");
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(screen.getByTestId("ld-message").textContent).toBe("Saved Loading P1");
});

it.each([
  ["sea", { containerNo: "MSKU1", blNo: "BL9", portOfUnloading: "Jebel Ali", sealNo: "S1", vesselVoyage: "MV Star 12" }, { containerNumber: "MSKU1", transportMode: "By Sea", blNumber: "BL9", sealNumber: "S1", vesselName: "MV Star 12", receivingLocation: "Jebel Ali" }],
  ["train", { wagonNo: "WG-7", trainNo: "T-55", fromStation: "Quetta", toStation: "Zahedan" }, { containerNumber: "DXB 123", transportMode: "By Rail", railReference: "WG-7 / T-55", loadingLocation: "Quetta", receivingLocation: "Zahedan" }],
  ["air", { awbNo: "176-1234", flightNo: "EK 612", fromAirport: "DXB", toAirport: "KBL" }, { containerNumber: "DXB 123", transportMode: "By Air", awbNumber: "176-1234", flightDetails: "EK 612" }],
  ["road", { exportTruckNo: "KBL 987", driverMobile: "+93700000001", gatePassNo: "GP-1", destinationCountry: "Afghanistan" }, { containerNumber: "DXB 123", transportMode: "By Road", transportReference: "GP-1" }],
])("maps an export by %s onto the existing loading columns", async (mode, fields, expected) => {
  allowSave = true;
  await openPanel();
  pickTruckMode("temporary"); type("lent-truck-no", "dxb 123");
  await click("lent-dest-export"); await click(`lent-export-mode-${mode}`);
  for (const [key, text] of Object.entries(fields)) type(`lent-exp-${key}`, text);
  type("lent-qty", "100");
  await click("lent-submit");
  expect(sent?.body).toMatchObject({ vehicleNo: "DXB 123", loadedQuantity: 100, ...expected, destination: { kind: "export", export: { mode, fields } } });
});

it("shows a server refusal inside the panel and keeps the form open", async () => {
  allowSave = true;
  postReply = { status: 422, body: { ok: false, error: { message: "Loading blocked: the booking is not fully paid." } } };
  await openPanel();
  fillTruckAndWarehouse();
  await click("lent-submit");
  expect(screen.getByTestId("lent-error").textContent).toContain("Loading blocked: the booking is not fully paid.");
  expect(screen.getByTestId("lent-panel")).toBeTruthy();
  expect(value("lent-truck-no")).toBe("dxb 123"); // what the user typed is kept
});

it("blocks a quantity above what is left before anything is sent", async () => {
  allowSave = true;
  await openPanel();
  fillTruckAndWarehouse();
  type("lent-qty", "1001");
  await click("lent-submit");
  expect(screen.getByTestId("lent-err-quantity").textContent).toContain("1,000");
  expect(sent).toBeNull();
});

it("preserves saved measured weights on Edit until the quantity is deliberately changed", async () => {
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", loaded_quantity: 100, gross_weight: 1015, net_weight: 995, tare_weight: 20, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", oneQtyKgs: "10.1", oneEmptyKgs: 0, loadedQuantity: 100 } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(value("ld-qty")).toBe("100"); expect(value("ld-gross")).toBe("1015"); expect(value("ld-net")).toBe("995"); expect(value("ld-tare")).toBe("20");
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "50" } });
  expect(value("ld-gross")).toBe("505"); expect(value("ld-net")).toBe("505");
});

it("keeps the destination and truck of an entry through an Edit Entry save, and returns to the list instead of opening the panel", async () => {
  allowSave = true;
  const destination = { kind: "shift", shift: { toTruckNo: "DXB 9", toDriverMobile: "+971500000009", date: "2026-12-02" } };
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", container_number: "DXB 1", vehicle_no: "DXB 1", loaded_quantity: 100, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", loadedQuantity: 100, truckNo: "DXB 1", truckName: "Truck A", destination } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  expect(sent?.method).toBe("PATCH");
  expect(sent?.body.reportPayload).toMatchObject({ destination, truckNo: "DXB 1", truckName: "Truck A" });
  expect(screen.queryByTestId("lent-panel")).toBeNull();
});

it("shows the refusal of an Edit Entry save in a red banner instead of failing silently", async () => {
  allowSave = true;
  postReply = { status: 422, body: { ok: false, error: { message: "Loading blocked: the booking is not fully paid." } } };
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", container_number: "DXB 1", vehicle_no: "DXB 1", loaded_quantity: 100, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", loadedQuantity: 100 } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  const banner = screen.getByTestId("ld-message");
  expect(banner.textContent).toBe("Loading blocked: the booking is not fully paid.");
  expect(banner.className).toContain("text-red-700");
});

it("opens the restored original New Loading Step 1 / Step 2 form by default for Purchase Booking", async () => {
  await act(async () => { render(<LoadDetailsModal record={singleRecord} onClose={vi.fn()} />); });
  await act(async () => { fireEvent.click(screen.getByTestId("new-loading-btn")); });
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(screen.getByRole("button", { name: "Next Step" })).toBeTruthy();
});
