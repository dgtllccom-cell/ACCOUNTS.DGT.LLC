import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toLoadingOrder } from "@/lib/sales/loading-workflow";
import { SalesLoadingView } from "@/features/sales/components/sales-loading-view";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/warehouses/warehouse-api", () => ({
  fetchWarehouses: vi.fn(async () => []),
}));

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const baseForm = {
  saleMode: "local",
  saleSource: "local",
  shippingMode: "By Road",
  secondaryCurrency: "AED",
  salesAccountNo: "AE-AEDU-SL-001",
  salesAccountName: "Local Buyer",
};

const partialOrder = {
  ...toLoadingOrder({
    id: "11111111-1111-4111-8111-111111111111",
    sales_order_no: "LS-2026-00000010",
    customer_name: "Al Noor Trading",
    country_id: "ae",
    country_name: "United Arab Emirates",
    country_branch_id: "br-main",
    main_branch_name: "United Arab Emirates Main Branch",
    city_branch_id: "br-city",
    city_branch_name: "Dubai Market",
    order_date: "2026-12-05",
    form_data: {
      form: baseForm,
      goodsEntries: [{
        goodsName: "Walnut Kernel",
        brand: "Yunan Quality",
        qtyNo: 2000,
        qtyName: "Cartons",
        grossWeight: 20500,
        netWeight: 20000,
        finalAmount: 360000,
      }],
    },
  }, true),
  readiness: "ready",
};

const loadedOrder = {
  ...toLoadingOrder({
    id: "22222222-2222-4222-8222-222222222222",
    sales_order_no: "LS-2026-00000011",
    customer_name: "Gulf Foods",
    country_id: "ae",
    country_name: "United Arab Emirates",
    country_branch_id: "br-main",
    main_branch_name: "United Arab Emirates Main Branch",
    city_branch_id: "br-city",
    city_branch_name: "Dubai Market",
    order_date: "2026-12-04",
    form_data: {
      form: baseForm,
      goodsEntries: [{
        goodsName: "Pistachio Kernel",
        qtyNo: 1000,
        qtyName: "Bags",
        grossWeight: 10200,
        netWeight: 10000,
        finalAmount: 200000,
      }],
    },
  }, true),
  readiness: "ready",
};

const partialRecord = {
  id: "rec-1",
  entry_no: 1,
  sales_order_id: partialOrder.id,
  sales_booking_no: partialOrder.bookingNo,
  container_number: "DXB-101",
  container_type: "Truck",
  loading_date: "2026-12-06",
  received_date: null,
  created_by_name: "Admin",
  details: {
    vehicle: "DXB-101",
    driver: "Ali",
    destination: { kind: "warehouse", warehouse: { id: "w1", name: "DAMAAN Warehouse", mobile: "+971500000001" } },
  },
  goods: [{ line: 0, goods: "Walnut Kernel", unit: "Cartons", quantity: 1000, gross: 10250, net: 10000 }],
};

const fullRecord = {
  id: "rec-2",
  entry_no: 2,
  sales_order_id: loadedOrder.id,
  sales_booking_no: loadedOrder.bookingNo,
  container_number: "DXB-202",
  container_type: "Truck",
  loading_date: "2026-12-05",
  received_date: null,
  created_by_name: "Admin",
  details: {
    vehicle: "DXB-202",
    driver: "Omar",
    destination: { kind: "warehouse", warehouse: { id: "w1", name: "DAMAAN Warehouse", mobile: "+971500000001" } },
  },
  goods: [{ line: 0, goods: "Pistachio Kernel", unit: "Bags", quantity: 1000, gross: 10200, net: 10000 }],
};

function mockFetch(orders = [partialOrder, loadedOrder], records = [partialRecord, fullRecord]) {
  return vi.fn(async (url: string) => {
    if (url.startsWith("/api/erp/master-data/trucks")) {
      return new Response(JSON.stringify({ trucks: [] }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        data: {
          orders,
          records,
          nextCursor: null,
          scopeKey: "QA",
          locations: [{
            countryId: "ae",
            country: "United Arab Emirates",
            mainBranchId: "br-main",
            mainBranch: "United Arab Emirates Main Branch",
            cityBranchId: "br-city",
            cityBranch: "Dubai Market",
          }],
          canLoad: true,
          financials: true,
        },
      }),
      { status: 200 }
    );
  });
}

it("matches Local Purchase Loading Queue layout on ?source=local and keeps dispatch expand + LoadingEntryPanel", async () => {
  vi.stubGlobal("fetch", mockFetch());
  render(<SalesLoadingView source="local" />);

  expect(await screen.findByText("LOCAL SALES LOADING QUEUE")).toBeTruthy();
  expect(screen.getByText("TRANSACTION LOG & SEARCH REPORT (LOCAL SALES LOADING)")).toBeTruthy();

  // 5 KPI cards + 3 Loading Summary cards
  expect(screen.getByText("TOTAL ORDERED")).toBeTruthy();
  expect(screen.getAllByText("TOTAL LOADED").length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText("REMAINING TO LOAD").length).toBeGreaterThanOrEqual(2);
  expect(screen.getByText("3,000")).toBeTruthy();
  expect(screen.getByText("2,000")).toBeTruthy();
  expect(screen.getByText("1,000")).toBeTruthy();

  // Table headers matching Local Purchase Loading Queue
  for (const label of [
    "BILL NO. / DATE",
    "COUNTRY",
    "BRANCH NAME",
    "Purchase / Sales Accounts",
    "GOODS NAME (BRAND / SIZE)",
    "Origin",
    "ORIGINAL SALES Qty · G.W. · N.W.",
    "LOADING STATUS",
    "ACTIONS",
  ]) {
    expect(screen.getByRole("columnheader", { name: label })).toBeTruthy();
  }

  // Country group header + status pills
  expect(screen.getByText("United Arab Emirates (2 RECORDS)")).toBeTruthy();
  expect(screen.getByText("PARTIALLY LOADED (50%)")).toBeTruthy();
  expect(screen.getByText("FULLY LOADED")).toBeTruthy();

  // Expand first bill row to view nested loading dispatch records
  const row = screen.getByText("LS-2026-00000010").closest("tr") as HTMLTableRowElement;
  const expandBtn = within(row).getAllByRole("button")[0];
  fireEvent.click(expandBtn);
  expect(screen.getByText("Recorded Loading Dispatch Records (1 entries)")).toBeTruthy();
  expect(screen.getByText("DXB-101")).toBeTruthy();

  // Actions ⋮ -> Add Loading opens shared LoadingEntryPanel
  fireEvent.click(within(row).getByRole("button", { name: "Actions" }));
  fireEvent.click(screen.getByRole("button", { name: "Loading" }));
  expect(await screen.findByTestId("lent-panel")).toBeTruthy();
});

it("keeps source=booking Sales Booking Loading view unchanged", async () => {
  vi.stubGlobal("fetch", mockFetch([partialOrder], []));
  render(<SalesLoadingView source="booking" />);
  expect(await screen.findByRole("heading", { name: "Sales Loading Summary" })).toBeTruthy();
  expect(screen.queryByText("LOCAL SALES LOADING QUEUE")).toBeNull();
});
