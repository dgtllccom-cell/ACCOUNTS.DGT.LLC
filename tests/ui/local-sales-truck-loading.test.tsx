import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSalesLoadingSchema, toLoadingOrder } from "@/lib/sales/loading-workflow";
import { SalesLoadingView } from "@/features/sales/components/sales-loading-view";

/** Purchase loading asks first: no truck / temporary / permanent (Truck Registration). */
const pickTruckMode = (m: "temporary" | "permanent") => { if (m === "temporary") { const b = screen.queryByTestId("lent-truck-temp-entry"); if (b) fireEvent.click(b); } };


vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/warehouses/warehouse-api", () => ({
  fetchWarehouses: vi.fn(async () => [{ id: "w1", warehouse_name: "Main Warehouse", contact_number: JSON.stringify([{ type: "mobile", value: "+971500000001" }]), is_active: true }]),
}));
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const order = { ...toLoadingOrder({ id: "e73b8a60-042e-4ff5-a7e1-fce71c64a502", sales_order_no: "SO-QA-077", customer_name: "Local Buyer", country_id: "ae", country_name: "UAE", order_date: "2026-11-26",
  form_data: { form: { saleMode: "local", saleSource: "local", shippingMode: "By Road", secondaryCurrency: "AED" }, goodsEntries: [{ goodsName: "Walnut kernels", lotNo: "LOT-100", qtyNo: 1000, qtyName: "Cartons", grossWeight: 20000, netWeight: 19000, finalAmount: 47000 }] } }, true), readiness: "ready" };
const response = (x: unknown, status = 200) => new Response(JSON.stringify({ ok: status < 400, data: x }), { status });
const refusal = (code: string, message: string) => new Response(JSON.stringify({ ok: false, error: { code, message } }), { status: 409 });
const record = (entry_no: number, truck: string, quantity: number, destination: unknown) => ({ id: `rec-${entry_no}`, entry_no, sales_order_id: order.id, sales_booking_no: order.bookingNo, container_number: truck.replace(/\s+/g, ""),
  container_type: "Truck", loading_date: "2026-11-26", received_date: null, created_by_name: "QA", details: { vehicle: truck, destination },
  goods: [{ line: 0, goods: "Walnut kernels", unit: "Cartons", quantity, gross: quantity * 20, net: quantity * 19 }] });
const dataWith = (records: unknown[] = []) => ({ orders: [order], records, nextCursor: null, scopeKey: "QA", locations: [{ countryId: order.countryId, country: order.country, mainBranchId: order.mainBranchId, mainBranch: order.mainBranch, cityBranchId: order.cityBranchId, cityBranch: order.cityBranch }], canLoad: true, financials: true });
const registered = { id: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b", truck_number: "DXB-A-12345", truck_name: "Truck A", driver_name: "Rahim Khan", driver_mobile: "+971500000001" };

type Post = (init: RequestInit) => Response | Promise<Response>;
function server(records: unknown[] = [], post: Post = () => response({ records: [{ id: "saved" }] })) {
  return vi.fn(async (path: string, init?: RequestInit) => path.startsWith("/api/erp/master-data/trucks") ? new Response(JSON.stringify({ trucks: [registered] }), { status: 200 })
    : init?.method === "POST" ? post(init) : response(dataWith(records)));
}
async function openPanel(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  render(<SalesLoadingView source="local"/>);
  await screen.findAllByText("SO-QA-077"); // one register row per saved loading
  fireEvent.click(screen.getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Loading" }));
  await screen.findByTestId("lent-panel");
}
const field = (id: string) => screen.getByTestId(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const click = async (id: string) => { await act(async () => { fireEvent.click(screen.getByTestId(id)); }); };
const posted = (fetchMock: ReturnType<typeof vi.fn>) => JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")?.[1]?.body));
const wasPosted = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.some(([, init]) => init?.method === "POST");

it("opens the shared New Loading Entry side panel over the register instead of the old four-tab page", async () => {
  await openPanel(server());
  expect(screen.getByTestId("sales-loading-dashboard")).toBeTruthy(); // the register stays behind the panel
  expect(screen.queryByRole("button", { name: "Next: Parties" })).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
  const panel = within(screen.getByTestId("lent-panel"));
  expect(panel.getByText("New Loading Entry")).toBeTruthy();
  expect(screen.getByText(/SO-QA-077 · Walnut kernels/)).toBeTruthy();
  expect(screen.getByTestId("lent-remaining").textContent).toBe("1,000 Cartons");
  expect(panel.getByText("Payment is separate from loading and never blocks it.")).toBeTruthy();
  // the quantity starts at what is left, the weights follow the quantity proportionally and stay editable
  expect(field("lent-qty").value).toBe("1000");
  expect(field("lent-gross").value).toBe("20000.00");
  type("lent-qty", "200");
  expect(field("lent-gross").value).toBe("4000.00");
  expect(field("lent-net").value).toBe("3800.00");
  // Local Sales keeps no Route & Location Master picker
  expect(screen.queryByTestId("sales-loading-route-0")).toBeNull();
  await click("lent-close");
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(screen.getByTestId("sales-loading-dashboard")).toBeTruthy();
});

it("saves a registered truck going to a warehouse: one POST with the truck id, the destination and one quantity", async () => {
  const fetchMock = server();
  await openPanel(fetchMock);
  pickTruckMode("permanent"); fireEvent.click((await screen.findAllByTestId("lent-registered-truck-row"))[0]);
  expect(field("lent-truck-no").value).toBe("DXB-A-12345");
  expect(field("lent-driver-name").value).toBe("Rahim Khan");
  type("lent-qty", "200");
  await screen.findByRole("option", { name: "Main Warehouse" });
  fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "w1" } });
  // the warehouse is picked by its account — no mobile to type
  expect(screen.queryByTestId("lent-wh-mobile")).toBeNull();
  expect(screen.getByTestId("lent-wh-account")).toBeTruthy();
  await click("lent-submit");
  await waitFor(() => expect(wasPosted(fetchMock)).toBe(true));
  const body = posted(fetchMock);
  expect(body).toMatchObject({ source: "local", orderId: order.id, containers: [{ containerNumber: "DXB-A-12345", containerType: "Truck", truckRegistrationType: "registered", truckId: registered.id,
    vehicle: "DXB-A-12345", truckName: "Truck A", driver: "Rahim Khan", driverMobile: "+971500000001",
    destination: { kind: "warehouse", warehouse: { id: "w1", name: "Main Warehouse", mobile: "+971500000001" } }, items: [{ line: 0, quantity: 200, gross: 4000, net: 3800 }] }] });
  expect(body.containers).toHaveLength(1); // a destination never adds a second quantity row
  expect(createSalesLoadingSchema.safeParse(body).success).toBe(true);
  expect(await screen.findByText("Sales Loading saved")).toBeTruthy();
  expect(screen.queryByTestId("lent-panel")).toBeNull();
});

it("saves a temporary truck whose goods shift to another truck", async () => {
  const fetchMock = server();
  await openPanel(fetchMock);
  pickTruckMode("temporary"); type("lent-truck-no", "sharjah 777");
  type("lent-qty", "300");
  await click("lent-dest-shift");
  type("lent-shift-truck-no", "sharjah 888");
  type("lent-shift-truck-name", "Truck C");
  type("lent-shift-mobile", "+971500000009");
  await click("lent-submit");
  await waitFor(() => expect(wasPosted(fetchMock)).toBe(true));
  const body = posted(fetchMock);
  expect(body.containers[0]).toMatchObject({ truckRegistrationType: "temporary", truckId: "", vehicle: "SHARJAH 777", containerNumber: "SHARJAH 777",
    destination: { kind: "shift", shift: { toTruckNo: "SHARJAH 888", toTruckName: "Truck C", toDriverMobile: "+971500000009" } }, items: [{ line: 0, quantity: 300 }] });
  expect(createSalesLoadingSchema.safeParse(body).success).toBe(true);
});

it("saves an export by sea and fills the existing B/L, vessel, seal and port keys", async () => {
  const fetchMock = server();
  await openPanel(fetchMock);
  pickTruckMode("temporary"); type("lent-truck-no", "dxb 555");
  await click("lent-dest-export");
  for (const [id, value] of [["lent-exp-containerNo", "MSKU1234567"], ["lent-exp-blNo", "BL-77"], ["lent-exp-portOfUnloading", "Karachi"], ["lent-exp-sealNo", "S-1"]]) type(id, value);
  await click("lent-submit");
  await waitFor(() => expect(wasPosted(fetchMock)).toBe(true));
  expect(posted(fetchMock).containers[0]).toMatchObject({ bl: "BL-77", seal: "S-1", receivedPort: "Karachi",
    destination: { kind: "export", export: { mode: "sea", fields: { containerNo: "MSKU1234567", blNo: "BL-77", portOfUnloading: "Karachi", sealNo: "S-1" } } } });
});

it("does not save until the chosen destination is complete (the truck is optional)", async () => {
  const fetchMock = server();
  await openPanel(fetchMock);
  await click("lent-submit");
  expect(screen.queryByTestId("lent-err-truckNo")).toBeNull();
  expect(screen.getByTestId("lent-err-warehouse-name")).toBeTruthy();
  type("lent-qty", "1001");
  expect(screen.getByTestId("lent-err-quantity").textContent).toMatch(/1,000/);
  expect(wasPosted(fetchMock)).toBe(false);
});

it("keeps a server refusal visible in the panel and keeps what was typed", async () => {
  const fetchMock = server([], () => refusal("OVERLOAD", "Loading quantity exceeds the booking balance for a goods line"));
  await openPanel(fetchMock);
  pickTruckMode("temporary"); type("lent-truck-no", "dxb 555");
  fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "__other__" } });
  type("lent-wh-mobile", "+971500000001");
  type("lent-wh-other-name", "Yard 4");
  await click("lent-submit");
  expect((await screen.findByTestId("lent-error")).textContent).toBe("The quantity exceeds the remaining balance of a goods line.");
  expect(field("lent-truck-no").value).toBe("dxb 555");
  expect(screen.queryByText("Sales Loading saved")).toBeNull();
});

it("shows the server's own message for a refusal the screen has no text for (a payment or eligibility gate)", async () => {
  const fetchMock = server([], () => refusal("PAYMENT_NOT_ELIGIBLE", "This booking has not met its loading requirements."));
  await openPanel(fetchMock);
  pickTruckMode("temporary"); type("lent-truck-no", "dxb 555");
  fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "__other__" } });
  type("lent-wh-other-name", "Yard 4");
  type("lent-wh-mobile", "+971500000001");
  await click("lent-submit");
  expect((await screen.findByTestId("lent-error")).textContent).toBe("This booking has not met its loading requirements.");
});

it("shows the saved entries of the bill: trucks now (green / red EMPTY), remaining, and one quantity per entry", async () => {
  const records = [record(2, "DXB 22222", 100, { kind: "shift", shift: { toTruckNo: "DXB 33333", toTruckName: "Truck C", toDriverMobile: "+971500000009" } }),
    record(1, "DXB 11111", 300, { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971500000001" } })];
  await openPanel(server(records));
  expect(screen.getByTestId("lent-remaining").textContent).toBe("600 Cartons"); // 1,000 - (300 + 100): the shift is not counted twice
  expect(field("lent-qty").value).toBe("600");
  const cards = Object.fromEntries(screen.getAllByTestId("lent-truck-card").map(card => [card.getAttribute("data-truck-no"), card]));
  expect(cards["DXB 11111"].getAttribute("data-empty")).toBe("false");
  expect(cards["DXB 11111"].textContent).toContain("300 Cartons on board");
  expect(cards["DXB 22222"].getAttribute("data-empty")).toBe("true");
  expect(cards["DXB 33333"].textContent).toContain("100 Cartons on board");
  const rows = within(screen.getByTestId("lent-entries")).getAllByTestId("lent-entry");
  expect(rows.map(row => row.getAttribute("data-shifted"))).toEqual(["true", "false"]); // newest first
  expect(rows[0].textContent).toContain("DXB 22222 is now empty (goods moved to DXB 33333)");
  expect(rows[1].textContent).toContain("To warehouse");
});

it("the server schema rejects a registered truck without its id and a temporary truck without a number", () => {
  const base = { containerNumber: "T1", containerType: "Truck", loadingDate: "2026-11-26", items: [{ line: 0, quantity: 1, gross: 1, net: 1 }] };
  expect(createSalesLoadingSchema.safeParse({ source: "local", orderId: order.id, containers: [{ ...base, truckRegistrationType: "registered" }] }).success).toBe(false);
  expect(createSalesLoadingSchema.safeParse({ source: "local", orderId: order.id, containers: [{ ...base, truckRegistrationType: "temporary" }] }).success).toBe(false);
  expect(createSalesLoadingSchema.safeParse({ source: "local", orderId: order.id, containers: [{ ...base, truckRegistrationType: "temporary", vehicle: "TMP-1" }] }).success).toBe(true);
  expect(createSalesLoadingSchema.safeParse({ source: "booking", orderId: order.id, containers: [{ ...base, containerType: "40 FT" }] }).success).toBe(true);
});

it("records a loading with no truck: a unique row key, no truck on the board", async () => {
  const fetchMock = server();
  await openPanel(fetchMock);
  type("lent-qty", "50");
  await screen.findByRole("option", { name: "Main Warehouse" });
  fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "w1" } });
  await click("lent-submit");
  await waitFor(() => expect(wasPosted(fetchMock)).toBe(true));
  const c = posted(fetchMock).containers[0];
  expect(c.containerNumber).toMatch(/^LOAD-/);
  expect(c.vehicle).toBe("");
  expect(c.truckRegistrationType).toBe("");
});

it("labels a master truck as Registered and a typed-in truck as Temporary, and shows the quantity name from the master", async () => {
  await openPanel(server());
  expect((screen.getByTestId("lent-qty-name") as HTMLSelectElement).value).toBe("Cartons");
  const row = (await screen.findAllByTestId("lent-registered-truck-row"))[0];
  expect(within(row).getByTestId("lent-registered-truck-kind").textContent).toBe("Permanent");
  expect(screen.getByTestId("lent-truck-register-new").getAttribute("href")).toContain("truck-registration");
  fireEvent.click(row);
  expect(screen.getByTestId("lent-truck-kind-note").textContent).toMatch(/Registered truck/);
  expect(field("lent-truck-no").readOnly).toBe(true);
  await click("lent-truck-change");
  await click("lent-truck-temp-entry");
  type("lent-truck-no", "sharjah 777");
  expect(screen.getByTestId("lent-truck-kind-note").textContent).toMatch(/Temporary truck/);
  expect(field("lent-truck-no").readOnly).toBe(false);
});
