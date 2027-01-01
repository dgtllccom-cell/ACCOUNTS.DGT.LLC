import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toLoadingOrder, type LoadingRecord } from "@/lib/sales/loading-workflow";

const lang = vi.hoisted(() => ({ value: "en" }));
const print = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => lang.value }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint: print.open } }));
import { SalesLoadDetails } from "@/features/sales/components/sales-load-details";

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  lang.value = "en";
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); print.open.mockReset(); });

const order = { ...toLoadingOrder({ id: "e73b8a60-042e-4ff5-a7e1-fce71c64a502", sales_order_no: "SO-00000004", order_date: "2026-12-04",
  form_data: { form: { shippingMode: "By Sea", loadingCountry: "Vietnam", loadingPort: "Cat Lai", receivedCountry: "Pakistan", receivedPort: "Karachi" },
    goodsEntries: [{ goodsName: "Cashew Kernel", brand: "PROSI", qtyNo: 1300, qtyName: "CARTONS", grossWeight: 26000, netWeight: 26000 }] } }, false), readiness: "ready" };
const record = (id: string, entry: number, qty: number, container: string): LoadingRecord => ({ id, entry_no: entry, sales_order_id: order.id, sales_booking_no: order.bookingNo,
  container_number: container, container_type: "40 FT", loading_date: "2026-12-04", received_date: null, created_by_name: "Super Admin",
  details: { bl: "BL-1", blDate: "2026-12-04", vessel: "MSC ANNA", voyage: "024E", seal: "S-1", tare: "950", transportMode: "By Sea", loadingPort: "Cat Lai", receivedPort: "Karachi", loadingCountry: "Vietnam", receivedCountry: "Pakistan" },
  goods: [{ line: 0, quantity: qty, gross: 10950, net: 10000, goods: "Cashew Kernel", unit: "CARTONS" }] });
const bill = { dr: null, cr: null, notify: [], branchCompany: { name: "DAMAAN GENERAL TRADING L.L.C", address: "Deira, Dubai", phone: "+971", email: "a@b.c", trn: "1041" } };
const ok = (x: unknown) => new Response(JSON.stringify({ ok: true, data: x }), { status: 200 });

function mount(records: LoadingRecord[], opts: { canManage?: boolean } = {}) {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ok(init?.method === "DELETE" ? { deleted: {} } : init?.method === "PATCH" ? { record: {} } : bill));
  vi.stubGlobal("fetch", fetchMock);
  const onChanged = vi.fn();
  render(<SalesLoadDetails order={order} records={records} canLoad canManage={opts.canManage ?? true} financials={false} onBack={() => {}} onChanged={onChanged} />);
  return { fetchMock, onChanged };
}

it("shows the cards, report and history; 500 of 1,300 loaded is Partial 38 % with 800 remaining; the entries popup lists the running balance", async () => {
  mount([record("a", 1, 500, "MSKU1234567")]);
  const summary = within(screen.getByTestId("sld-card-summary"));
  expect(summary.getByText("38% Loaded")).toBeTruthy();
  expect(summary.getByTestId("sld-remaining").textContent).toBe("800");
  expect(within(screen.getByTestId("sld-card-bill")).getByText("Partial 38%")).toBeTruthy();
  fireEvent.click(summary.getByRole("button", { name: /500 CARTONS/ }));
  const entries = within(screen.getByTestId("sld-entries"));
  expect(entries.getByText("LE-000001")).toBeTruthy();
  expect(entries.getAllByText("800").length).toBeGreaterThan(0);
});

it("Edit opens the left panel prefilled as EDIT LOADING LE-000002 and sends PATCH to that loading", async () => {
  const { fetchMock, onChanged } = mount([record("a", 1, 500, "MSKU1234567"), record("b", 2, 300, "CAAU8020851")]);
  const history = within(screen.getByTestId("sld-history"));
  // both containers share B/L + date + vessel → one loading entry: [0] = entry ⋮, [1] / [2] = each container's ⋮
  // containers stay closed until the entry's + is pressed
  expect(history.queryByText("CAAU8020851")).toBeNull();
  fireEvent.click(history.getByTestId("pd-expand"));
  fireEvent.click(history.getAllByRole("button", { name: "Actions" })[2]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
  const panel = within(await screen.findByTestId("sld-panel"));
  expect(panel.getByText("Edit Loading LE-000002")).toBeTruthy();
  expect((panel.getByPlaceholderText("BL12345") as HTMLInputElement).value).toBe("BL-1");
  fireEvent.click(panel.getByTestId("sld-next"));
  expect((panel.getByPlaceholderText("CAAU8020851") as HTMLInputElement).value).toBe("CAAU8020851");
  // limit = remaining (500) + old (300) = 800
  fireEvent.change(panel.getByLabelText("Quantity (CARTONS) *"), { target: { value: "801" } });
  fireEvent.click(panel.getByTestId("sld-save"));
  expect(panel.getByTestId("sld-errors").textContent).toMatch(/Remaining to Load \(800\)/);
  fireEvent.change(panel.getByLabelText("Quantity (CARTONS) *"), { target: { value: "800" } });
  fireEvent.click(panel.getByTestId("sld-save"));
  await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === "/api/erp/sales/loading/b" && i?.method === "PATCH")).toBe(true));
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
});

it("Delete asks for confirmation and calls DELETE; Edit / Delete are greyed without permission", async () => {
  const { fetchMock } = mount([record("a", 1, 500, "MSKU1234567")]);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  expect(screen.getByRole("dialog", { name: "Delete loading LE-000001?" })).toBeTruthy();
  fireEvent.click(screen.getByTestId("sld-confirm-delete"));
  await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === "/api/erp/sales/loading/a" && i?.method === "DELETE")).toBe(true));
  cleanup();
  mount([record("a", 1, 500, "MSKU1234567")], { canManage: false });
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  expect((screen.getByRole("menuitem", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("menuitem", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
});

it("New loading (copy shipping) copies B/L, vessel and ports but leaves container, seal and quantity empty; a full bill blocks New Loading", async () => {
  mount([record("a", 1, 500, "MSKU1234567")]);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "New loading (copy shipping)" }));
  const panel = within(await screen.findByTestId("sld-panel"));
  expect((panel.getByPlaceholderText("BL12345") as HTMLInputElement).value).toBe("BL-1");
  expect((panel.getByPlaceholderText("MSC Anna") as HTMLInputElement).value).toBe("MSC ANNA");
  fireEvent.click(panel.getByTestId("sld-next"));
  expect((panel.getByPlaceholderText("CAAU8020851") as HTMLInputElement).value).toBe("");
  expect((panel.getByLabelText("Seal no. *") as HTMLInputElement).value).toBe("");
  cleanup();
  mount([record("a", 1, 1300, "MSKU1234567")]);
  expect((screen.getByTestId("sld-new") as HTMLButtonElement).disabled).toBe(true);
});

it("View opens a one-page A4 Bill of Loading with shipper, container, seal, TOTAL and balance", async () => {
  mount([record("a", 1, 500, "MSKU1234567")]);
  await waitFor(() => expect(screen.getByTestId("sld-card-bill")).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
  expect(print.open).toHaveBeenCalledTimes(1);
  const [html, title] = print.open.mock.calls[0];
  expect(title).toContain("BILL OF LOADING");
  for (const text of ["BILL OF LOADING", "DAMAAN GENERAL TRADING L.L.C", "MSKU1234567", "S-1", "BL-1", "TOTAL", "Terms &amp; Conditions of Loading", "@page{size:A4"]) expect(html).toContain(text);
  expect(html).toMatch(/Balance to load<b>800<\/b>/);
});

it("renders right-to-left in Urdu with no English chrome", async () => {
  lang.value = "ur";
  mount([record("a", 1, 500, "MSKU1234567")]);
  const root = screen.getByTestId("sales-load-details");
  expect(root.getAttribute("dir")).toBe("rtl");
  for (const en of ["Load Details Form", "Loading History", "Current Bill Loading Report", "Purchase Account (DR)", "Add notify party", "New Loading"]) expect(screen.queryByText(en)).toBeNull();
  expect(screen.getByTestId("sld-top").textContent).toContain("SO-00000004");
  expect(screen.queryByText("Sale amount")).toBeNull();
});

it("opens the row 3-dot menu in a floating layer outside the scrolling table, so it is never clipped", async () => {
  mount([record("a", 1, 500, "MSKU1234567")]);
  const history = screen.getByTestId("sld-history");
  fireEvent.click(within(history).getAllByRole("button", { name: "Actions" })[0]);
  const menu = screen.getByRole("menu");
  expect(history.contains(menu)).toBe(false);
  expect(menu.parentElement).toBe(document.body);
  expect(menu.style.position).toBe("fixed");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});

it("Transfer sends only this loading to Remaining Payment, shows the destination link, and then locks Edit / Delete", async () => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => ok(url.endsWith("/transfer") && init?.method === "POST"
    ? { result: { to: "assigned" }, destinationRoute: "/dashboard/journal/sales-order-payment/remaining?orderId=o&fromLoading=true&loadingRecordId=a" } : bill));
  vi.stubGlobal("fetch", fetchMock);
  const onChanged = vi.fn();
  const { rerender } = render(<SalesLoadDetails order={order} records={[record("a", 1, 500, "MSKU1234567")]} canLoad canManage financials={false} onBack={() => {}} onChanged={onChanged} />);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Transfer" }));
  const modal = within(screen.getByTestId("sld-transfer-modal"));
  // default: the P/S General Transfer Journal (owner 09-Dec-2026); Remaining Payment is still one choice away
  expect((modal.getByTestId("sld-transfer-type") as HTMLSelectElement).value).toBe("ps_general_transfer_journal");
  expect(modal.getByTestId("sld-journal-note")).toBeTruthy();
  expect(modal.queryByRole("option", { name: "General Purchase Expenses" })).toBeNull();
  fireEvent.change(modal.getByTestId("sld-transfer-type"), { target: { value: "remaining_payment" } });
  fireEvent.click(modal.getByTestId("sld-transfer-confirm"));
  await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === "/api/erp/sales/loading/a/transfer" && i?.method === "POST")).toBe(true));
  const body = JSON.parse(String(fetchMock.mock.calls.find(([u]) => String(u).endsWith("/transfer"))?.[1]?.body));
  expect(body.transfer.type).toBe("remaining_payment");
  expect(await screen.findByText(/transferred to Remaining Payment/)).toBeTruthy();
  expect(screen.getByTestId("sld-open-destination").getAttribute("href")).toContain("loadingRecordId=a");
  expect(onChanged).toHaveBeenCalled();
  // after refresh the record carries its lane state: badge shown, Edit / Delete closed; the module routing can still be
  // changed while nothing is recorded there ("Change transfer"), and is locked once something is.
  const transferred = { ...record("a", 1, 500, "MSKU1234567"), lane: { laneId: "l", laneStatus: "assigned", transferDestination: "remaining_payment", assignedTo: null, rerouteLocked: false } };
  rerender(<SalesLoadDetails order={order} records={[transferred]} canLoad canManage financials={false} onBack={() => {}} onChanged={onChanged} />);
  expect(within(screen.getByTestId("sld-history")).getByTestId("sld-transferred").textContent).toContain("Remaining Payment");
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  for (const name of ["Edit", "Delete"]) expect((screen.getByRole("menuitem", { name }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("menuitem", { name: "Change transfer" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  const locked = { ...transferred, lane: { ...transferred.lane, rerouteLocked: true } };
  rerender(<SalesLoadDetails order={order} records={[locked]} canLoad canManage financials={false} onBack={() => {}} onChanged={onChanged} />);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  expect((screen.getByRole("menuitem", { name: "Change transfer" }) as HTMLButtonElement).disabled).toBe(true);
});

it("sends a loading to the P/S General Transfer Journal by default and shows money per loading", async () => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => ok(url.endsWith("/transfer") && init?.method === "POST"
    ? { result: { to: "loaded" }, destinationRoute: "/dashboard/purchase/purchase-transit-lane?source=sales_booking" } : bill));
  vi.stubGlobal("fetch", fetchMock);
  const finance = { finalCurrency: "AED", originalCurrency: "USD", rate: 3.6724, operator: "*" as const, billFinal: 1000, billOriginal: 272.3, received: 400, advance: 300, remaining: 600 };
  render(<SalesLoadDetails order={{ ...order, finance }} records={[record("a", 1, 500, "MSKU1234567")]} canLoad canManage financials onBack={() => {}} onChanged={vi.fn()} />);
  expect(screen.getByTestId("sld-finance").textContent).toContain("Total received");
  // whole bill: Sale amount (USD, final AED below), Advance received, Remaining; this loading = 500 / 1,300 of it
  expect(screen.getByTestId("sld-report").textContent).toContain("Advance received");
  expect(screen.getByTestId("pd-bill-purchase").textContent).toContain("1,000.00 AED");
  expect(within(screen.getByTestId("sld-history")).getByTestId("sld-entry-LE-000001").textContent).toContain("384.62 AED");
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Transfer" }));
  fireEvent.click(within(screen.getByTestId("sld-transfer-modal")).getByTestId("sld-transfer-confirm"));
  await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/transfer"))).toBe(true));
  const body = JSON.parse(String(fetchMock.mock.calls.find(([u]) => String(u).endsWith("/transfer"))?.[1]?.body));
  expect(body.transfer.type).toBe("ps_general_transfer_journal");
  expect(await screen.findByText(/transferred to P\/S General Transfer Journal/)).toBeTruthy();
});

it("a branch / agent transfer needs its fields before it is sent", async () => {
  const { fetchMock } = mount([record("a", 1, 500, "MSKU1234567")]);
  fireEvent.click(within(screen.getByTestId("sld-history")).getAllByRole("button", { name: "Actions" })[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Transfer" }));
  const modal = within(screen.getByTestId("sld-transfer-modal"));
  fireEvent.change(modal.getByTestId("sld-transfer-type"), { target: { value: "other_branch" } });
  fireEvent.click(modal.getByTestId("sld-transfer-confirm"));
  expect(modal.getByTestId("sld-transfer-errors").textContent).toMatch(/highlighted/);
  expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/transfer"))).toBe(false);
});

it("the name field follows how it goes: vessel, aircraft, train or truck; voyage and shipping line only by sea", async () => {
  mount([record("a", 1, 500, "MSKU1234567")]);
  const history = within(screen.getByTestId("sld-history"));
  fireEvent.click(history.getByTestId("pd-expand"));
  fireEvent.click(history.getAllByRole("button", { name: "Actions" })[1]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
  const panel = within(await screen.findByTestId("sld-panel"));
  const mode = panel.getByLabelText(/Transport mode/) as HTMLSelectElement;
  expect(panel.getByTestId("sld-vessel")).toBeTruthy();
  for (const [value, id] of [["By Air", "sld-aircraft"], ["By Train", "sld-train"], ["By Road", "sld-truck-name"]]) {
    fireEvent.change(mode, { target: { value } });
    expect(panel.getByTestId(id)).toBeTruthy();
    expect(panel.queryByTestId("sld-vessel")).toBeNull();
    expect(panel.queryByPlaceholderText("024E")).toBeNull();
  }
  expect(panel.getByTestId("party-importer")).toBeTruthy();
  expect(panel.getByTestId("party-exporter")).toBeTruthy();
});
