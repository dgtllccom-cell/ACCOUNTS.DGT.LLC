import React from "react";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toLoadingOrder } from "@/lib/sales/loading-workflow";
import { SalesLoadingView } from "@/features/sales/components/sales-loading-view";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
// The top bar's role + scope dropdown reads the session; keep these tests' fetch counts about Sales Loading only.
vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({ loading: false, error: null, isSuperAdmin: true, mode: "super_admin", countryName: null, branchDisplayName: null, cityBranchName: null }) }));
// The existing shared ERP controls use the browser JSX runtime. Vitest's
// classic SWC transform needs React in the global scope to mount them.
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const order = { ...toLoadingOrder({ id: "e73b8a60-042e-4ff5-a7e1-fce71c64a502", sales_order_no: "SB-QA-055", customer_name: "Sample Buyer", country_id: "ae", country_name: "UAE", order_date: "2026-11-24",
  form_data: { form: { shippingMode: "By Sea", secondaryCurrency: "AED" }, goodsEntries: [{ goodsName: "Walnut kernels", lotNo: "LOT-100", qtyNo: 1000, qtyName: "Cartons", finalAmount: 47000 }] } }, true), readiness: "ready" };
const response = (x: unknown) => new Response(JSON.stringify({ ok: true, data: x }), { status: 200 });
const locationOf = ({countryId, country, mainBranchId, mainBranch, cityBranchId, cityBranch}: typeof order) => ({countryId, country, mainBranchId, mainBranch, cityBranchId, cityBranch});
const getData = (canLoad: boolean, o: typeof order = order) => ({ orders: [o], records: [], nextCursor: null, scopeKey: "QA", locations: [locationOf(o)], canLoad, canManage: canLoad, financials: true });
const emptyBill = { dr: null, cr: null, notify: [], branchCompany: null };
// The booking's own route pre-fills Step 1 (brief §3: prefilled from the sales booking, can be changed).
const routedOrder = { ...order, loadingCountry: "Vietnam", loadingPort: "Cat Lai", receivedCountry: "Pakistan", receivedPort: "Karachi" };

it("renders the register and shows a read-only View for users without loading write access", async () => {
  vi.stubGlobal("fetch", vi.fn(async (route: string) => response(route.startsWith("/api/erp/sales/loading/bill") ? emptyBill : getData(false))));
  render(<SalesLoadingView/>);
  await screen.findByText("SB-QA-055");
  // Owner-approved demo (26 Dec): the 3 cards and the grouped TOTAL / ROUTE / LOADED / BALANCE table of Purchase Loading Booking.
  for (const title of ["Sales Loading Summary", "Loading Status", "Countries (1)"]) expect(screen.getByRole("heading", { name: title })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: /Purchase DR/ })).toBeTruthy();
  for (const group of ["Total (whole bill)", "Route", "Loaded", "Balance (still to load)"]) expect(screen.getByRole("columnheader", { name: group })).toBeTruthy();
  // Owner 26-Dec: Loading no. column (frozen with SR# and Booking no.) and money in three steps in each group.
  expect(screen.getByRole("columnheader", { name: /^Loading no\./ })).toBeTruthy();
  expect(screen.getAllByRole("columnheader", { name: /Full amount/ })).toHaveLength(3);
  expect(screen.getByText("No loading yet")).toBeTruthy();
  expect(screen.getAllByRole("columnheader", { name: /^Quantity/ })).toHaveLength(3);
  expect(screen.getByText("Pending")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /New Loading/ })).toBeNull();
  const row = screen.getByText("SB-QA-055").closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: "Actions" }));
  // Brief §1: New Loading Entry comes first and is greyed without loading permission; View still opens.
  expect((screen.getByTestId("sld-menu-new") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getAllByRole("button", { name: "View" }).at(-1)!);
  expect(screen.getByRole("dialog", { name: /SB-QA-055/ })).toBeTruthy();
});

it("opens the Load Details Form from New Loading Entry and saves a 2-step container loading with the original booking ID", { timeout: 30000 }, async () => {
  const mockedFetch = vi.fn(async (route: string, init?: RequestInit) => response(
    init?.method === "POST" ? { records: [{ id: "saved" }] } : route.startsWith("/api/erp/sales/loading/bill") ? emptyBill
      : route.startsWith("/api/erp/sales/loading") ? getData(true, routedOrder) : {},
  ));
  vi.stubGlobal("fetch", mockedFetch);
  render(<SalesLoadingView/>);
  fireEvent.click(within((await screen.findByText("SB-QA-055")).closest("tr")!).getByRole("button", { name: "Actions" }));
  fireEvent.click(screen.getByTestId("sld-menu-new"));
  const page = within(await screen.findByTestId("sales-load-details"));
  expect(page.getByRole("heading", { name: /Sales Loading/ })).toBeTruthy();
  for (const id of ["sld-card-bill", "sld-card-dr", "sld-card-cr", "sld-card-summary", "sld-report", "sld-history"]) expect(page.getByTestId(id)).toBeTruthy();
  const panel = within(page.getByTestId("sld-panel"));
  expect(panel.getByText("New Loading (Step 1 of 2)")).toBeTruthy();
  // Step 1 refuses Next until B/L number, B/L date and vessel are entered (By Sea).
  fireEvent.click(panel.getByTestId("sld-next"));
  expect(panel.getByTestId("sld-errors").textContent).toMatch(/B\/L number/);
  fireEvent.change(panel.getByPlaceholderText("BL12345"), { target: { value: "BL-77" } });
  fireEvent.change(panel.getByPlaceholderText("MSC Anna"), { target: { value: "MSC ANNA" } });
  fireEvent.change(panel.getByLabelText("B/L date *"), { target: { value: "2026-11-25" } });
  fireEvent.click(panel.getByTestId("sld-next"));
  expect(panel.getByText("New Loading (Step 2 of 2)")).toBeTruthy();
  fireEvent.change(panel.getByLabelText("Quantity (Cartons) *"), { target: { value: "200" } });
  fireEvent.change(panel.getByPlaceholderText("CAAU8020851"), { target: { value: "msku1234567" } });
  fireEvent.change(panel.getByLabelText("Seal no. *"), { target: { value: "SEAL-9" } });
  fireEvent.change(panel.getByLabelText("Gross (kg) *"), { target: { value: "5000" } });
  fireEvent.change(panel.getByLabelText("Tare (kg)"), { target: { value: "100" } });
  expect((panel.getByLabelText("Net (kg) *") as HTMLInputElement).value).toBe("4900");
  fireEvent.click(panel.getByTestId("sld-save"));
  await waitFor(() => expect(mockedFetch.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
  const post = mockedFetch.mock.calls.find(([, init]) => init?.method === "POST");
  expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ source: "booking", orderId: order.id, containers: [{
    containerNumber: "MSKU1234567", containerType: "40 FT", transportMode: "By Sea", bl: "BL-77", blDate: "2026-11-25", vessel: "MSC ANNA", seal: "SEAL-9", tare: "100",
    loadingCountry: "Vietnam", receivedPort: "Karachi", items: [{ line: 0, quantity: 200, gross: 5000, net: 4900 }] }] });
  expect(await page.findByText("Loading saved")).toBeTruthy();
  // Loading writes stay on the loading API; everything else is a read.
  expect(mockedFetch.mock.calls.every(([path, init]) => path.startsWith("/api/erp/sales/loading") || !init?.method || init.method === "GET")).toBe(true);
});

it("keeps search and scoped filters in one popup, applies them together, and clears them together", async () => {
  const otherOrder = { ...order, id: "eb6072b8-4d29-43a1-a3f0-be89f08953aa", bookingNo: "SB-QA-060", customer: "Another Buyer", countryId: "pk", country: "Pakistan", mainBranchId: "branch-pk", mainBranch: "Pakistan Main", cityBranchId: "branch-pk-city", cityBranch: "Chaman" };
  const scopedOrder = { ...order, mainBranchId: "branch-ae", mainBranch: "UAE Main", cityBranchId: "branch-ae-city", cityBranch: "Dubai" };
  const fetchData = vi.fn(async (path: string) => response({ ...getData(true), locations: [locationOf(scopedOrder), locationOf(otherOrder)], orders: path.includes("countryId=ae") ? [scopedOrder] : [scopedOrder, otherOrder] }));
  vi.stubGlobal("fetch", fetchData);
  render(<SalesLoadingView/>);
  await screen.findByText(order.bookingNo);
  expect(screen.queryByRole("textbox", { name: /Search bill/ })).toBeNull();
  const open = screen.getByRole("button", { name: "Filters" });
  fireEvent.click(open);
  let popup = within(screen.getByRole("dialog", { name: "Advanced Search & Filter" }));
  fireEvent.change(popup.getByRole("textbox", { name: /Search bill/ }), { target: { value: "Sample Buyer" } });
  fireEvent.change(popup.getByRole("combobox", { name: "Country" }), { target: { value: "ae" } });
  expect(popup.queryByRole("option", { name: "Pakistan Main" })).toBeNull();
  fireEvent.change(popup.getByRole("combobox", { name: "Main Branch" }), { target: { value: "branch-ae" } });
  fireEvent.change(popup.getByRole("combobox", { name: "City Branch" }), { target: { value: "branch-ae-city" } });
  fireEvent.change(popup.getByRole("combobox", { name: "Loading Status" }), { target: { value: "pending" } });
  expect(popup.getByRole("group", { name: "Loading (Origin)" })).toBeTruthy();
  expect(popup.getByRole("group", { name: "Received (Destination)" })).toBeTruthy();
  expect(popup.getByRole("group", { name: "Dates" })).toBeTruthy();
  // Radix marks the underlying register aria-hidden while the modal is open;
  // its rows are only updated after applying search.
  expect(screen.getByText(otherOrder.bookingNo)).toBeTruthy();
  fireEvent.click(popup.getByRole("button", { name: "Search" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(await screen.findByText(order.bookingNo)).toBeTruthy();
  expect(screen.queryByText(otherOrder.bookingNo)).toBeNull();
  expect(fetchData.mock.calls.at(-1)?.[0]).toContain("countryId=ae&mainBranchId=branch-ae&cityBranchId=branch-ae-city");

  fireEvent.click(open);
  popup = within(screen.getByRole("dialog", { name: "Advanced Search & Filter" }));
  expect((popup.getByRole("textbox", { name: /Search bill/ }) as HTMLInputElement).value).toBe("Sample Buyer");
  fireEvent.click(popup.getByRole("button", { name: "Reset" }));
  expect((popup.getByRole("textbox", { name: /Search bill/ }) as HTMLInputElement).value).toBe("");
  expect(popup.getAllByRole("combobox").every(select => !(select as HTMLSelectElement).value)).toBe(true);
  fireEvent.click(popup.getByRole("button", { name: "Search" }));
  expect(await screen.findByText(otherOrder.bookingNo)).toBeTruthy();
  expect(fetchData).toHaveBeenCalledTimes(3);
});

it("matches Sales Loading container and origin, destination and actual dates without showing unrelated containers", async () => {
  const makeRecord = (id: string, entryNo: number, container: string, date: string, receivedDate: string | null, loadingPort: string) => ({
    id, entry_no: entryNo, sales_order_id: order.id, sales_booking_no: order.bookingNo, container_number: container,
    container_type: "40 FT", loading_date: date, received_date: receivedDate, created_by_name: "Tester",
    details: { loadingCountry: "China", loadingPort, receivedCountry: "UAE", receivedPort: "Jebel Ali" },
    goods: [{ ...order.goods[0], quantity: 100 }],
  });
  const records = [makeRecord("first", 101, "SALES-QA-1", "2026-11-18", null, "Shanghai"), makeRecord("second", 102, "SALES-QA-2", "2026-11-25", "2026-11-26", "Qingdao")];
  vi.stubGlobal("fetch", vi.fn(async () => response({ ...getData(true), records })));
  render(<SalesLoadingView/>);
  // One row per booking (owner demo): record-level filters keep or drop the booking; the route shows the matching loading.
  await screen.findByText(order.bookingNo);
  expect(screen.getByText(/2 loadings/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  const popup = within(screen.getByRole("dialog", { name: "Advanced Search & Filter" }));
  for (const [label, value] of [["Container Number", "SALES-QA-2"], ["Loading Port", "Qingdao"], ["Receiving Port", "Jebel Ali"]]) {
    fireEvent.change(popup.getByLabelText(label), { target: { value } });
  }
  // Dates use the ERP picker: From → To as one range field, Actual Received Date as a single date.
  const pickDays = async (fieldText: RegExp, days: string[]) => {
    const field = popup.getByText(fieldText).parentElement as HTMLElement;
    fireEvent.click(within(field).getAllByRole("button")[0]);
    for (let i = 0; i < 24 && !screen.queryByRole("button", { name: days[0] }); i++) fireEvent.click(screen.getAllByRole("button", { name: /previous month/i })[0]);
    for (const day of days) fireEvent.click(screen.getByRole("button", { name: day }));
    const apply = screen.queryAllByRole("button", { name: /^apply$/i });
    if (apply.length) fireEvent.click(apply[apply.length - 1]);
  };
  await pickDays(/From Date → To Date/, ["25 Nov 2026", "25 Nov 2026"]);
  await pickDays(/^Actual Received Date$/, ["26 Nov 2026"]);
  fireEvent.click(popup.getByRole("button", { name: "Search" }));
  expect(await screen.findByText(order.bookingNo)).toBeTruthy();
  expect(screen.getByText("Qingdao")).toBeTruthy();
  expect(screen.queryByText("Shanghai")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  const again = within(screen.getByRole("dialog", { name: "Advanced Search & Filter" }));
  fireEvent.change(again.getByLabelText("Container Number"), { target: { value: "SALES-QA-9" } });
  fireEvent.click(again.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(screen.queryByText(order.bookingNo)).toBeNull());
});

it("loads only the original scoped booking from a direct Loading link and returns to the full register", async () => {
  const fetchData = vi.fn(async (_url: string) => response(getData(true)));
  vi.stubGlobal("fetch", fetchData);
  render(<SalesLoadingView initialOrderId={order.id} initialAction="loading"/>);
  const page = await screen.findByTestId("sales-load-details");
  expect(await within(page).findByTestId("sld-panel")).toBeTruthy();
  expect(fetchData.mock.calls[0][0]).toContain(`orderId=${order.id}`);
  fireEvent.click(within(page).getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.queryByTestId("sales-load-details")).toBeNull());
  expect((await screen.findAllByText(order.bookingNo)).length).toBeGreaterThan(0);
  expect(fetchData.mock.calls.at(-1)?.[0]).not.toContain("orderId=");
});

it("clears superseded rows and ignores a late response from an aborted refresh", async () => {
  let resolveOld: (response: Response) => void = () => {};
  const newer = { ...order, bookingNo: "SB-QA-NEW" };
  const fetchData = vi.fn(async (_url: string, _init?: RequestInit) => response({ ...getData(false), orders: [newer] }))
    .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
  vi.stubGlobal("fetch", fetchData);
  render(<SalesLoadingView/>);
  await waitFor(() => expect(fetchData).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText(newer.bookingNo);
  expect(fetchData.mock.calls[0][1]?.signal?.aborted).toBe(true);
  resolveOld(response(getData(true)));
  await waitFor(() => expect(screen.queryByText(order.bookingNo)).toBeNull());
  expect(screen.queryByRole("button", { name: "New Loading" })).toBeNull();
});

it("does not present partial loading scope as real summary totals", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response({ ...getData(false), limitReached: true, orders: [], records: [] })));
  render(<SalesLoadingView/>);
  expect(await screen.findByText(/Narrow by country, branch, booking or date/)).toBeTruthy();
  const summary = screen.getByRole("heading", { name: "Sales Loading Summary" }).closest("section")!;
  // 3 figures (Booked / Loaded / Left to load) + 5 money rows (loading, received, in transit, payments received, remaining)
  expect(within(summary).getAllByText("—")).toHaveLength(8);
  expect(within(summary).queryByText("0")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(screen.getByRole("option", { name: "UAE" })).toBeTruthy();
});

it("opens Local Sales Loading by document scope in the side panel, and sends Local scope on receipt", async () => {
  const localOrder = { ...order, bookingNo: "LS-QA-005" };
  const localRecord = { id: "local-container", entry_no: 553, sales_order_id: order.id, sales_booking_no: localOrder.bookingNo,
    container_number: "LS-LOCAL-005", container_type: "40 FT", loading_date: "2026-11-25", received_date: null,
    details: {}, goods: [{ ...order.goods[0], quantity: 30 }], created_by_name: "QA" };
  const fetchData = vi.fn(async (_path: string, init?: RequestInit) => response(init?.method === "PATCH" ? { record: localRecord } : {
    ...getData(true), orders: [localOrder], records: [localRecord],
  }));
  vi.stubGlobal("fetch", fetchData);
  render(<SalesLoadingView source="local" initialOrderId={order.id} initialAction="loading"/>);
  // Local Sales opens the shared New Loading Entry side panel (its saved loading already shows in the right column)
  const panel = await screen.findByTestId("lent-panel");
  expect(within(panel).getByText("New Loading Entry")).toBeTruthy();
  expect(screen.getByText(/LS-QA-005 · Walnut kernels/)).toBeTruthy();
  expect(screen.getByTestId("lent-remaining").textContent).toBe("970 Cartons");
  expect(within(screen.getByTestId("lent-entries")).getAllByTestId("lent-entry")).toHaveLength(1);
  expect(fetchData.mock.calls[0][0]).toContain(`source=local&orderId=${order.id}`);
  fireEvent.click(screen.getByTestId("lent-close"));
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  await screen.findByText(localOrder.bookingNo);
  expect(screen.getByRole("heading", { name: /LOCAL SALES LOADING QUEUE/i })).toBeTruthy();
  expect(screen.getByRole("button", { name: /NEW LOCAL SALE/i })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: /BILL NO\. \/ DATE/i })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Actions" }));
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  const details = within(screen.getByRole("dialog", { name: /LS-QA-005/ }));
  fireEvent.change(details.getByLabelText("Actual Received Date"), { target: { value: "2026-11-26" } });
  fireEvent.click(details.getByRole("button", { name: "Save Receiving" }));
  await waitFor(() => expect(fetchData.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(true));
  const patch = fetchData.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ source: "local", id: localRecord.id, receivedDate: "2026-11-26" });
});
