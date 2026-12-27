import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/reports/universal-print-engine", () => ({
  openUniversalPrintReport: vi.fn(),
}));
vi.mock("exceljs", () => ({
  default: {
    Workbook: vi.fn(() => ({
      addWorksheet: () => ({ addRow: vi.fn(), columns: [] }),
      xlsx: { writeBuffer: async () => new ArrayBuffer(8) },
    })),
  },
}));

import { PsJournalPurchaseSalesView } from "@/features/stock/components/ps-journal-view";
import WarehouseAccountRegisterPage from "@/app/dashboard/stock/warehouse-account-register/page";
import { calculateMonthlyWarehouseCharges, computeReceiptAllocations } from "@/lib/stock/warehouse-charges";

const whMovements = [
  {
    id: "mov-in-1",
    movement_type: "STOCK_IN",
    movement_date: "2026-11-05 10:15",
    quantity: 2250,
    reference_no: "LP-JRN-00000010",
    purchase_bill_no: "LP-JRN-00000010",
    unit: "Cartons",
    notes: "Initial receipt",
    goods_name: "Walnut Kernel",
    variation_name: "Yunan",
    lot_no: "LOT-2026-01",
    container_or_truck: "CONT-100",
    seal_no: "SEAL-11",
    gross_kg: 23062.5,
    net_kg: 22500,
    party_name: "Damaan Supplier LLC",
    created_by_name: "Super Admin",
    running_balance: 2250,
    created_at: "2026-11-05T10:15:00Z",
  },
  {
    id: "mov-out-1",
    movement_type: "STOCK_OUT",
    movement_date: "2026-12-01 14:30",
    quantity: 750,
    reference_no: "SL-JRN-00000022",
    purchase_bill_no: "SL-JRN-00000022",
    unit: "Cartons",
    notes: "Loaded to customer",
    goods_name: "Walnut Kernel",
    variation_name: "Yunan",
    lot_no: "LOT-2026-01",
    container_or_truck: "DXB-99881",
    seal_no: "",
    gross_kg: 7687.5,
    net_kg: 7500,
    party_name: "Al Noor Trading",
    created_by_name: "Super Admin",
    running_balance: 1500,
    created_at: "2026-12-01T14:30:00Z",
  },
];

const chargeMovements = whMovements.map((m) => ({
  id: m.id,
  date: m.movement_date.slice(0, 10),
  type: m.movement_type as "STOCK_IN" | "STOCK_OUT",
  qty: m.quantity,
  unit: m.unit,
  documentNo: m.purchase_bill_no,
  containerOrTruck: m.container_or_truck,
  goodsName: m.goods_name,
  lotNo: m.lot_no,
  partyName: m.party_name,
}));

const sampleRates = {
  currency: "AED",
  storageRatePerUnitMonth: 3,
  goodsInRate: 0.5,
  goodsOutRate: 0.25,
  freeDays: 0,
  capacity: "5,000 Cartons",
};

const sampleSummary = calculateMonthlyWarehouseCharges({
  movements: chargeMovements,
  rates: sampleRates,
  payments: [
    { id: "p-1", date: "2026-11-30", reference: "RV-1001", billingMonth: "2026-11", amount: 500 },
  ],
  dateFrom: "2026-11-01",
  dateTo: "2026-12-07",
  currentDate: "2026-12-07",
});

const alloc = computeReceiptAllocations(chargeMovements);

const lotTotalsByUnit = [
  { unit: "Carton", received: 2500, dispatched: 1000, remaining: 1500, available: 1500, reserved: 0, transit: 1000 },
  { unit: "Bag", received: 500, dispatched: 0, remaining: 500, available: 500, reserved: 0, transit: 0 },
];

const warehouseDetailPayload = {
  role: "admin",
  warehouse: {
    warehouse_id: "wh-1",
    account_id: "acc-wh-1",
    account_name: "DAMAAN Warehouse A/C",
    account_no: "AE-AEDU-WH-001",
    warehouse_name: "DAMAAN Warehouse",
    warehouse_type: "Cold Storage",
    full_address: "Al Aweer Fruit & Veg Market, Dubai",
    contact_number: "+971500000001",
    status: "ACTIVE",
    owner_name: "Tariq",
    warehouse_code: "DMM",
    country_name: "United Arab Emirates",
    main_branch_name: "Dubai Main",
    city_branch_name: "Dubai",
    capacity: "5,000 Cartons",
    currency: "AED",
  },
  summary: {
    totalIn: 2250,
    totalOut: 750,
    remaining: 1500,
    reserved: 0,
    available: 1500,
    productCount: 1,
    lastMovement: "2026-12-01",
    lotTotalsByUnit,
    grossWeightKg: 15375,
    netWeightKg: 15000,
  },
  movements: whMovements,
  chargesSummary: sampleSummary,
  traceability: {
    receipts: Object.fromEntries(alloc.receiptsById.entries()),
    loadings: Object.fromEntries(alloc.loadingsById.entries()),
  },
};

const sampleLotRow = {
  lotKey: "LOT-2026-01",
  lotName: "LOT-2026-01",
  lotDisplayName: "LOT-2026-01",
  purchaseDate: "2026-11-05",
  entryCount: 1,
  branchCode: "DXB",
  sourceKind: "local_purchase" as const,
  countryId: "c-1",
  countryName: "UAE",
  branchId: "b-1",
  branchName: "Dubai Main",
  warehouseId: "wh-1",
  warehouseName: "DAMAAN Warehouse",
  goodsName: "Walnut Kernel",
  brand: "Yunan",
  size: "10kg",
  origin: "China",
  purchaseBills: ["LP-JRN-00000010"],
  salesBills: ["SL-JRN-00000022"],
  blNos: [],
  containerNos: ["CONT-100"],
  pQtyByUnit: { Cartons: 2250 },
  pGrossKg: 23062.5,
  pNetKg: 22500,
  sQtyByUnit: { Cartons: 750 },
  sGrossKg: 7687.5,
  sNetKg: 7500,
  transferredQtyByUnit: { Cartons: 2250 },
  adjustedQtyByUnit: {},
  balQtyByUnit: { Cartons: 1500 },
  balGrossKg: 15375,
  balNetKg: 15000,
  hasNegativeBalance: false,
  negativeReason: null,
  status: "partial" as const,
};

const psJournalListPayload = {
  mode: "ps_journal",
  role: "admin",
  cards: {
    purchase: { bills: 1, lots: 1, qtyByUnit: { Cartons: 2250 }, grossKg: 23062.5, netKg: 22500 },
    sales: { bills: 1, lots: 1, qtyByUnit: { Cartons: 750 }, grossKg: 7687.5, netKg: 7500 },
    balance: { bills: 1, lots: 1, qtyByUnit: { Cartons: 1500 }, grossKg: 15375, netKg: 15000 },
  },
  countrySummary: [],
  branchSummary: [],
  lots: [sampleLotRow],
  pagination: { page: 1, limit: 25, totalRecords: 1, totalPages: 1 },
  filterOptions: {
    countries: [{ id: "c-1", name: "UAE" }],
    branches: [{ id: "b-1", name: "Dubai Main", countryId: "c-1" }],
    warehouses: [{ id: "wh-1", name: "DAMAAN Warehouse" }],
    goods: ["Walnut Kernel"],
    origins: ["China"],
    lots: ["LOT-2026-01"],
  },
};

const psLotDetailPayload = {
  mode: "lot_detail",
  role: "admin",
  canEditInvoiceType: true,
  canViewFinancials: true,
  invoiceTypes: [],
  filterOptions: psJournalListPayload.filterOptions,
  detail: {
    lot: sampleLotRow,
    purchasedItems: [
      {
        chunkId: "pur-1",
        sourceKind: "local_purchase" as const,
        purchaseBillId: "pur-1",
        entryRef: "PE-01",
        purchaseBillNo: "LP-JRN-00000010",
        entryType: "Local Purchase",
        date: "2026-11-05",
        purchaseAccountNo: "AE-AEDU-PS-001",
        purchaseAccountName: "Local Purchase",
        supplierAccountNo: "AE-AEDU-SP-001",
        supplierName: "Damaan Supplier LLC",
        accountNo: "AE-AEDU-PS-001",
        accountName: "Damaan Supplier LLC",
        loadingId: "load-in-1",
        loadingNo: "LD-IN-01",
        blNo: "",
        containerNo: "CONT-100",
        containers: [
          {
            containerNo: "CONT-100",
            sealNo: "SEAL-11",
            truckNo: "DXB-11223",
            unit: "Cartons",
            qty: 2250,
            grossKg: 23062.5,
            netKg: 22500,
          },
        ],
        goodsName: "Walnut Kernel",
        size: "10kg",
        brand: "Yunan",
        origin: "China",
        unit: "Cartons",
        qty: 2250,
        grossKg: 23062.5,
        netKg: 22500,
        transferredQty: 2250,
        adjustedQty: 0,
        warehouseId: "wh-1",
        warehouseName: "DAMAAN Warehouse",
        inTransitQty: 0,
        notLoaded: false,
        arrivals: [
          {
            chunkId: "arr-1",
            entryRef: "PE-01",
            date: "2026-11-05",
            loadingNo: "LD-IN-01",
            containerNo: "CONT-100",
            qty: 2250,
            grossKg: 23062.5,
            netKg: 22500,
            inTransitQty: 0,
            notLoaded: false,
            warehouseId: "wh-1",
            warehouseName: "DAMAAN Warehouse",
            containers: [
              {
                containerNo: "CONT-100",
                sealNo: "SEAL-11",
                truckNo: "DXB-11223",
                unit: "Cartons",
                qty: 2250,
                grossKg: 23062.5,
                netKg: 22500,
              },
            ],
            soldAllocations: [],
            remainingQty: 1500,
          },
        ],
        soldAllocations: [
          {
            saleId: "sale-1",
            salesOrderId: "sale-1",
            salesBillNo: "SL-JRN-00000022",
            date: "2026-12-01",
            accountNo: "AE-AEDU-SL-004",
            accountName: "Al Noor Trading",
            qty: 750,
            grossKg: 7687.5,
            netKg: 7500,
            unit: "Cartons",
          },
        ],
        remainingQty: 1500,
      },
    ],
    soldItems: [
      {
        id: "sale-1",
        salesOrderId: "sale-1",
        salesBillNo: "SL-JRN-00000022",
        manualBillNo: "",
        saleType: "Local Sale",
        date: "2026-12-01",
        accountNo: "AE-AEDU-SL-004",
        accountName: "Al Noor Trading",
        blNo: "",
        containerNo: "DXB-99881",
        goodsName: "Walnut Kernel",
        brand: "Yunan",
        size: "10kg",
        origin: "China",
        warehouseId: "wh-1",
        warehouseName: "DAMAAN Warehouse",
        unit: "Cartons",
        qty: 750,
        grossKg: 7687.5,
        netKg: 7500,
        loadings: [
          {
            loadingId: "load-1",
            loadingNo: "LD-01",
            date: "2026-12-01",
            takenFromPurchaseRef: "PE-01",
            warehouseId: "wh-1",
            warehouseName: "DAMAAN Warehouse",
            qty: 750,
            grossKg: 7687.5,
            netKg: 7500,
            containerNo: "DXB-99881",
            containers: [
              {
                containerNo: "",
                truckNo: "DXB-99881",
                unit: "Cartons",
                qty: 750,
                grossKg: 7687.5,
                netKg: 7500,
              },
            ],
          },
        ],
      },
    ],
  },
};

let storedInvoices: any[] = [];
let storedTemplateHtml = "<html><body><h1>{{warehouse_name}} {{invoice_no}}</h1></body></html>";

beforeEach(() => {
  storedInvoices = [];
  vi.stubGlobal("React", React);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/erp/stock/ps-journal") && url.includes("lotKey=")) {
        return new Response(JSON.stringify(psLotDetailPayload), { status: 200 });
      }
      if (url.includes("/api/erp/stock/ps-journal")) {
        return new Response(JSON.stringify(psJournalListPayload), { status: 200 });
      }
      if (url.includes("/api/erp/stock/warehouse-account-register/wh-1")) {
        return new Response(JSON.stringify(warehouseDetailPayload), { status: 200 });
      }
      if (url.includes("/api/erp/stock/warehouse-account-register")) {
        return new Response(
          JSON.stringify({
            role: "admin",
            summary: {
              totalWarehouses: 1,
              lotTotalsByUnit,
              activeWarehouses: 1,
              inactiveWarehouses: 0,
              totalIn: 2250,
              totalOut: 750,
              totalRemaining: 1500,
              totalReserved: 0,
              totalAvailable: 1500,
              totalChargesDue: 1200,
              currency: "AED",
            },
            filters: { mainBranches: ["Dubai Main"], warehouseTypes: ["Cold Storage"] },
            rows: [
              {
                warehouse_id: "wh-1",
                account_id: "acc-wh-1",
                account_no: "AE-AEDU-WH-001",
                warehouse_name: "DAMAAN Warehouse",
                warehouse_type: "Cold Storage",
                status: "ACTIVE",
                contact_number: "+971500000001",
                full_address: "Al Aweer",
                country_name: "UAE",
                main_branch_name: "Dubai Main",
                city_branch_name: "Dubai",
                goods_names: ["Walnut Kernel"],
                lot_nos: ["LOT-2026-01"],
                lot_totals_by_unit: lotTotalsByUnit,
                total_in: 2250,
                total_out: 750,
                remaining_qty: 1500,
                reserved_qty: 0,
                available_qty: 1500,
                currency: "AED",
                charges_this_month: 700,
                due_all_months: 1200,
                last_movement: "2026-12-01",
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/erp/stock/warehouse-charges") && init?.method === "POST") {
        const body = JSON.parse(String(init.body || "{}"));
        if (body.action === "generate_invoice") {
          const inv = {
            id: "inv-1",
            invoice_no: "WHI-2612-0001",
            warehouse_id: "wh-1",
            lot_key: "",
            lot_no: "LOT-2026-01",
            goods_name: "Walnut Kernel",
            billing_month: body.billingMonth || "2026-12",
            currency: "AED",
            storage_box_days: 10500,
            storage_amount: 1050,
            goods_in_qty: 0,
            goods_in_amount: 0,
            goods_out_qty: 750,
            goods_out_amount: 187.5,
            total_amount: 1237.5,
            paid_amount: 0,
            due_amount: 1237.5,
            closing_qty: 1500,
            unit: "Cartons",
            bill_to_name: "DAMAAN GROUP",
            bill_to_account: "AE-AEDU-WH-001",
            lines_json: [
              { no: "1", description: "Storage", qty: "10,500", rate: "0.10", amount: "1050.00" },
            ],
            movements_json: [],
            created_at: "2026-12-07T00:00:00Z",
          };
          storedInvoices = [inv];
          return new Response(JSON.stringify({ created: true, invoice: inv }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/erp/stock/warehouse-charges")) {
        return new Response(
          JSON.stringify({
            warehouse: warehouseDetailPayload.warehouse,
            rates: sampleRates,
            summary: sampleSummary,
            payments: [{ id: "p-1", date: "2026-11-30", reference: "RV-1001", billingMonth: "2026-11", amount: 500 }],
            invoices: storedInvoices,
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/erp/stock/warehouse-invoice-template") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body || "{}"));
        storedTemplateHtml = String(body.htmlTemplate || storedTemplateHtml);
        return new Response(JSON.stringify({ htmlTemplate: storedTemplateHtml }), { status: 200 });
      }
      if (url.includes("/api/erp/stock/warehouse-invoice-template")) {
        return new Response(JSON.stringify({ htmlTemplate: storedTemplateHtml }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Part A-D: P/S Lot Stock Report & Warehouse Register + Charges + Invoice UI", () => {
  it("Part A: renders P/S Journal lot detail with compare strip, left summary, 3-level drilldown, and opens Warehouse modal on click", async () => {
    render(<PsJournalPurchaseSalesView lang="en" />);

    const lotLink = await screen.findByTestId("psj-lot-link");
    fireEvent.click(lotLink);

    const lotDetail = await screen.findByTestId("psj-lot-detail");
    expect(within(lotDetail).getByTestId("date-range-trigger")).toBeTruthy();
    expect(within(lotDetail).getByTestId("psj-compare-strip")).toBeTruthy();
    expect(within(lotDetail).getByTestId("psj-where-is-goods")).toBeTruthy();
    // owner 27-Dec: left column removed — lot summary is a compact card on the top row, with the 4 quantity cards
    expect(within(lotDetail).getByTestId("psj-lot-summary")).toBeTruthy();
    expect(within(lotDetail).getByTestId("psj-flow-total")).toBeTruthy();
    expect(within(lotDetail).queryByTestId("psj-balance-by-entry")).toBeNull();
    expect(within(lotDetail).getByTestId("psj-bill-strip")).toBeTruthy();
    // sold rows carry their booked (red) / loaded (green) state
    expect(within(lotDetail).getAllByTestId("psj-sold-row")[0].getAttribute("data-load-state")).toBe("loaded");
    expect(within(lotDetail).getByTestId("psj-lot-purchased-table")).toBeTruthy();
    expect(within(lotDetail).getByTestId("psj-lot-sold-table")).toBeTruthy();
    expect(within(lotDetail).getByTestId("psj-lot-3dot")).toBeTruthy();

    // Expand Level 2 Arrivals via chevron button, then open WarehouseDetailWindowModal
    const toggleBtn = within(lotDetail).getAllByRole("button", { name: /Toggle containers/i })[0];
    fireEvent.click(toggleBtn);
    const entries = await within(lotDetail).findByTestId("psj-loading-entries");
    expect(within(entries).getByText(/LD-IN-01/)).toBeTruthy();
    expect(within(entries).getAllByTestId("psj-loading-entry-row").length).toBeGreaterThan(0);

    // Purchase entry opens the wide "How did this come to me" panel with one line per loading / container
    fireEvent.click(within(lotDetail).getByTestId("psj-open-purchase-PE-01"));
    const panel = await screen.findByTestId("psj-purchase-detail-modal");
    // a Local Purchase shows its own facts (seller, warehouse, received date), not empty loading / B/L columns
    expect(within(panel).getByTestId("psj-lp-arrival-lines")).toBeTruthy();
    expect(within(panel).queryByTestId("psj-arrival-lines")).toBeNull();
    expect(within(panel).getAllByTestId("psj-arrival-row").length).toBeGreaterThan(0);
    const soldRows = within(panel).getAllByTestId("psj-sold-from-purchase-row");
    expect(soldRows.length).toBe(1);
    // sold row opens the wide "How was this sold" panel tracing back to the purchase
    fireEvent.click(within(soldRows[0]).getByRole("button", { name: /SL-JRN-00000022/ }));
    const salePanel = await screen.findByTestId("psj-sale-detail-modal");
    expect(within(salePanel).getByText(/How was this sold/i)).toBeTruthy();
    expect(within(salePanel).getAllByTestId("psj-sale-source-purchase").length).toBe(1);
    expect(within(salePanel).getByTestId("psj-lp-arrival-lines")).toBeTruthy();
    fireEvent.click(within(salePanel).getByRole("button", { name: /Close/i }));
    await waitFor(() => expect(screen.queryByTestId("psj-sale-detail-modal")).toBeNull());

    // Clicking warehouse link opens shared WarehouseDetailWindowModal
    const whButtons = within(lotDetail).getAllByRole("button", { name: /DAMAAN Warehouse/i });
    fireEvent.click(whButtons[0]);
    const whModal = await screen.findByTestId("wh-detail-window-modal");
    expect(within(whModal).getByText(/CONT-100/)).toBeTruthy();
  });

  it("Part B, C & D: renders Warehouse Register with separated warehouse/goods columns, opens nested movement modal, monthly charges, and editable HTML invoice", async () => {
    render(<WarehouseAccountRegisterPage />);

    const page = await screen.findByTestId("warehouse-register-page");
    expect(within(page).getByTestId("war-3-cards")).toBeTruthy();
    const table = within(page).getByTestId("war-table");
    expect(within(table).getByText("DAMAAN Warehouse")).toBeTruthy();
    // One line per warehouse account with totals only — goods / lots / available / in transit live in the warehouse view.
    expect(within(table).queryByText("Walnut Kernel")).toBeNull();
    expect(within(table).getAllByText("1,500 Carton / 500 Bag").length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText("1,000 Carton / 0 Bag").length).toBeGreaterThanOrEqual(1);
    expect(within(table).queryByText("2,000")).toBeNull();

    // Open Warehouse Detail Window Modal by clicking warehouse name
    fireEvent.click(within(table).getByText("DAMAAN Warehouse"));
    const whModal = await screen.findByTestId("wh-detail-window-modal");
    expect(within(whModal).getByText("GOODS IN")).toBeTruthy();

    // Click movement row to open second modal on top (WarehouseMovementDetailModal)
    fireEvent.click(within(whModal).getByText("CONT-100"));
    const mvModal = await screen.findByTestId("wh-movement-detail-modal");
    expect(within(mvModal).getByRole("heading", { level: 3, name: /Receipt detail/i })).toBeTruthy();
    expect(within(mvModal).getByText(/BALANCE OF THIS RECEIPT/i)).toBeTruthy();

    // Close both detail modals
    fireEvent.click(within(mvModal).getByRole("button", { name: /Close/i }));
    await waitFor(() => expect(screen.queryByTestId("wh-movement-detail-modal")).toBeNull());
    fireEvent.click(within(whModal).getByRole("button", { name: /Close/i }));
    await waitFor(() => expect(screen.queryByTestId("wh-detail-window-modal")).toBeNull());

    // Open row 3-dot menu -> Monthly charges -> Generate invoice -> Edit HTML Template
    const rowMenus = within(table).getAllByRole("button", { name: /Actions/i });
    fireEvent.click(rowMenus[0]);
    fireEvent.click(await screen.findByText(/Monthly charges/i));

    const chargesModal = await screen.findByTestId("wh-monthly-charges-modal");
    expect(within(chargesModal).getAllByText(/MONTH BY MONTH/i).length).toBeGreaterThan(0);
    expect(within(chargesModal).getByText("RV-1001")).toBeTruthy();

    const genBtns = within(chargesModal).getAllByRole("button", { name: /Generate invoice/i });
    fireEvent.click(genBtns[genBtns.length - 1]);

    const invModal = await screen.findByTestId("wh-invoice-preview-modal");
    expect(within(invModal).getByText(/WHI-2612-0001/)).toBeTruthy();

    fireEvent.click(within(invModal).getByRole("button", { name: /Edit HTML Template/i }));
    const textarea = invModal.querySelector("textarea");
    expect(textarea).toBeTruthy();
    fireEvent.change(textarea!, { target: { value: "<html><body>Custom {{invoice_no}}</body></html>" } });
    fireEvent.click(within(invModal).getByRole("button", { name: /Save Template/i }));
    await waitFor(() => expect(within(invModal).getByText(/Template saved/i)).toBeTruthy());
  });
});
