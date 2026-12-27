import { describe, expect, it, vi } from "vitest";
import { createSalesLoadingSchema, loadContainerSchema, loadingDestinationIssues, loadingProgress, loadingReadiness, loadingValues, localLoadingContainer, localLoadingPanelEntries, planSalesLoading, repeatTruckNumber, toLoadingOrder, type LoadingRecord } from "@/lib/sales/loading-workflow";
import { blankEntryValues, truckBoard, type LoadingEntryValues } from "@/lib/loading/entry-model";
import { goodsTotals } from "@/lib/sales/sales-transfer-context";
import { t } from "@/lib/i18n/ui";

// goodsTotals lives next to a database reader; the unit test only needs the pure function.
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: vi.fn() }));

const source = {
  id: "e73b8a60-042e-4ff5-a7e1-fce71c64a502", sales_order_no: "SB-QA-009", ledger_posting_status: "posted", order_date: "2026-11-23", currency_code: "AED", country_id: "ae",
  form_data: { form: { bookingCurrencyConfigured: true, currencyType: "USD", secondaryCurrency: "AED", exchangeRate: 3.6725, salesAccountName: "Walnut Sales" }, goodsEntries: [
    { goodsName: "Walnuts", lotNo: "LOT-101", qtyNo: 5000, qtyName: "Cartons", finalAmount: 367.25, purchaseAccountName: "Supplier A", purchaseAccountNo: "P-23" },
    { goodsName: "Almonds", lotRef: "LOT-102", qtyNo: 50, qtyName: "KG", finalAmount: 10 },
  ] },
};
const item = (line: number, quantity: number) => ({ line, quantity, gross: 4200, net: 4100 });
const container = (containerNumber: string, items: ReturnType<typeof item>[]) => createSalesLoadingSchema.parse({ orderId: source.id,
  containers: [{ containerNumber, containerType: "40 FT", loadingDate: "2026-11-24", items }] }).containers[0];
const existing = (line: number, quantity: number, received_date: string | null = null): LoadingRecord => ({ id: "example", entry_no: 1, sales_order_id: source.id, sales_booking_no: source.sales_order_no, container_number: "ABC1", container_type: "40 FT", loading_date: "2026-11-24", received_date, details: {}, created_by_name: "A", goods: [item(line, quantity)] });

describe("Sales Loading", () => {
  it("maps saved goods and does not expose accounts or amounts for operational roles", () => {
    const full = toLoadingOrder(source, true);
    expect(full.finalCurrency).toBe("AED");
    expect(full.goods[0]).toMatchObject({ lot: "LOT-101", purchaseDR: ["P-23", "Supplier A"], amount: 367.25 });
    expect(full.orderDate).toBe("2026-11-23");
    const limited = toLoadingOrder(source, false);
    expect(limited.finalCurrency).toBe("");
    expect(limited.salesCR).toEqual([]);
    expect(limited.goods[0]).toMatchObject({ lot: "LOT-101", purchaseDR: [], amount: 0 });
  });
  it("loads multiple containers against the same booking and tracks line quantities rather than mixing units", () => {
    const order = toLoadingOrder(source, true);
    const planned = planSalesLoading(order.goods, [], [container(" ab c1 ", [item(0, 1000)]), container("ABC2", [item(0, 4000), item(1, 50)])]);
    expect(planned[0].containerNumber).toBe("ABC1");
    expect(planned[0].items[0]).toMatchObject({ goods: "Walnuts", lot: "LOT-101", quantity: 1000, unit: "Cartons" });
    expect(loadingProgress(order.goods, [existing(0, 1000)]).status).toBe("partial");
    expect(loadingProgress(order.goods, planned.map(p => ({ goods: p.items }))).status).toBe("loaded");
  });
  it("rejects a duplicate container, another booking's line, and excess against saved and same-request containers", () => {
    const goods = toLoadingOrder(source, true).goods;
    const prior = [existing(0, 1000)];
    expect(() => planSalesLoading(goods, prior, [container("abc1", [item(0, 100)])])).toThrow("already belongs");
    expect(() => planSalesLoading(goods, prior, [container("ABC2", [item(999, 1)])])).toThrow("does not belong");
    expect(() => planSalesLoading(goods, prior, [container("ABC2", [item(0, 3900)]), container("ABC3", [item(0, 101)])])).toThrow("exceeds");
  });
  it("checks before parsing duplicate goods or reversed weights", () => {
    expect(() => container("ABC1", [item(0, 10), item(0, 15)])).toThrow("only once");
    expect(() => container("ABC1", [{ ...item(0, 10), gross: 10 }])).toThrow("cannot exceed gross");
  });
  it("values actually received containers separately from loaded containers", () => {
    const order = toLoadingOrder(source, true);
    const totals = loadingValues(order, [existing(0, 1000), existing(1, 50, "2026-11-25")]);
    expect(totals.total).toBeCloseTo(377.25);
    expect(totals.loading).toBeCloseTo(83.45);
    expect(totals.received).toBeCloseTo(10);
  });
  it.each(["stock", "local"])("uses the same verified loading policy for %s", saleSource => {
    const onFile = (paymentType: string, overrides: Record<string, unknown> = {}) => ({
      ...source, paid_amount: 0, ...overrides,
      form_data: { ...source.form_data, form: { ...source.form_data.form, saleSource, paymentType } },
    });
    for (const label of ["Cash", "Credit", "Final", "Final Payment", "Account Transfer"]) {
      expect(loadingReadiness(onFile(label))).toBe("ready");
      expect(loadingReadiness(onFile(label, { ledger_posting_status: "pending" }))).toBe("not_transferred");
      expect(loadingReadiness(onFile(label, { ledger_posting_status: "transferred" }))).toBe("ready");
    }
    expect(loadingReadiness(onFile("Invoice", { invoice_finalized: false }))).toBe("awaiting_invoice");
    expect(loadingReadiness(onFile("Invoice", { invoice_finalized: true }))).toBe("ready");
    for (const label of ["Advance", "Advance Payment"]) {
      expect(loadingReadiness(onFile(label, { paid_amount: 0 }))).toBe("payment_not_eligible");
      expect(loadingReadiness(onFile(label, { paid_amount: 999 }))).toBe("ready");
    }
    for (const label of ["", "Cash Advance"]) {
      expect(loadingReadiness(onFile(label, { paid_amount: 999, invoice_finalized: true }))).toBe("payment_not_eligible");
    }
    const endorse = onFile("Cash");
    expect(loadingReadiness({ ...endorse, form_data: { form: { ...endorse.form_data.form, saleType: "endorse" }, goodsEntries: [{ qtyNo: 2 }] } })).toBe("awaiting_lot");
  });
  it("uses original transfer type ahead of the journal lane and never uses later receipts", () => {
    const withRoute = (paymentType: string, kind: string, trace: Record<string, unknown> = {}) => ({
      ...source, form_data: { ...source.form_data, form: { paymentType },
        transferTrace: { paymentKind: kind, ...trace }, workflow: { paymentKind: "cash" },
        lastPaymentTrace: { paymentKind: "cash" } },
    });
    expect(loadingReadiness(withRoute("Credit", "advance"))).toBe("payment_not_eligible");
    expect(loadingReadiness(withRoute("Account Transfer", "advance"))).toBe("ready");
    expect(loadingReadiness(withRoute("Account Transfer", "advance", { paymentType: "Advance Payment" }))).toBe("payment_not_eligible");
    expect(loadingReadiness(withRoute("Advance Payment", "account_transfer"))).toBe("ready");
  });
  it("provides the Sales Loading title and error labels in all five locales", () => {
    for (const key of ["title", "save_error", "duplicate_container", "entry_title", "main_branch", "city_branch"]) {
      const labels = (["en", "ur", "ar", "fa", "ps"] as const).map(lang => t(lang, `sales_loading.${key}` as never, ""));
      expect(labels.every(Boolean)).toBe(true);
      expect(new Set(labels).size).toBe(5);
    }
  });
});

const truckRecord = (entryNo: number, truck: string, quantity: number, destination: unknown): LoadingRecord => ({
  id: `r${entryNo}`, entry_no: entryNo, sales_order_id: source.id, sales_booking_no: source.sales_order_no, container_number: truck.replace(/\s+/g, ""),
  container_type: "Truck", loading_date: "2026-12-03", received_date: null, created_by_name: "A",
  details: { vehicle: truck, destination } as unknown as Record<string, string>, goods: [{ line: 0, quantity, gross: quantity, net: quantity }],
});
const warehouseDest = { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971500000001" } };
const shiftTo = (toTruckNo: string) => ({ kind: "shift", shift: { toTruckNo, toDriverMobile: "+971500000009" } });
const panelValues = (overrides: Partial<LoadingEntryValues> = {}): LoadingEntryValues => blankEntryValues("2026-12-03", {
  truckNo: "DXB 11111", truckName: "Truck A", driverName: "Ali", driverMobile: "+971500000002", quantity: "300", warehouseName: "Main Warehouse", warehouseMobile: "+971500000001", ...overrides });

describe("Sales Local loading entry (side panel)", () => {
  const order = toLoadingOrder(source, true);

  it("keeps weights optional but still refuses a net weight above the gross weight", () => {
    const parsed = loadContainerSchema.parse({ containerNumber: "T1", containerType: "Truck", loadingDate: "2026-12-03", vehicle: "T1", truckRegistrationType: "temporary", items: [{ line: 0, quantity: 5 }] });
    expect(parsed.items[0]).toMatchObject({ gross: 0, net: 0 });
    expect(() => loadContainerSchema.parse({ containerNumber: "T1", containerType: "Truck", loadingDate: "2026-12-03", items: [{ line: 0, quantity: 5, gross: 4, net: 5 }] })).toThrow("cannot exceed gross");
    expect(() => loadContainerSchema.parse({ containerNumber: "T1", containerType: "Truck", loadingDate: "2026-12-03", items: [{ line: 0, quantity: 5, gross: -1, net: 0 }] })).toThrow();
    expect(() => loadContainerSchema.parse({ containerNumber: "T1", containerType: "Truck", loadingDate: "2026-12-03", items: [{ line: 0, quantity: 0, gross: 1, net: 1 }] })).toThrow();
  });

  it("lets the same truck load again on one booking by numbering the repeat, without a schema change", () => {
    const truck = (number: string) => createSalesLoadingSchema.parse({ orderId: source.id, source: "local", containers: [{ containerNumber: number, containerType: "Truck", loadingDate: "2026-12-03", vehicle: number, truckRegistrationType: "temporary", items: [item(0, 100)] }] }).containers[0];
    const first = planSalesLoading(order.goods, [], [truck("dxb 11111")], "local");
    expect(first[0].containerNumber).toBe("DXB11111");
    const second = planSalesLoading(order.goods, [truckRecord(1, "DXB 11111", 100, null)], [truck("DXB 11111")], "local");
    expect(second[0].containerNumber).toBe("DXB11111 (2)");
    const third = planSalesLoading(order.goods, [truckRecord(1, "DXB 11111", 100, null), { ...truckRecord(2, "DXB 11111", 100, null), container_number: "DXB11111 (2)" }], [truck("DXB 11111")], "local");
    expect(third[0].containerNumber).toBe("DXB11111 (3)");
    // two loads of the same truck inside one request are numbered too, and the real truck number stays in details
    const both = planSalesLoading(order.goods, [], [truck("DXB 11111"), truck("DXB 11111")], "local");
    expect(both.map(c => c.containerNumber)).toEqual(["DXB11111", "DXB11111 (2)"]);
    expect(both[1].vehicle).toBe("DXB 11111");
    // Booking loading (the default source) keeps the strict uniqueness: a repeat truck is refused, not renumbered
    expect(() => planSalesLoading(order.goods, [truckRecord(1, "DXB 11111", 100, null)], [truck("DXB 11111")])).toThrow("already belongs");
    // a container that is not a truck still may not repeat
    expect(() => planSalesLoading(order.goods, [existing(0, 100)], [container("ABC1", [item(0, 10)])], "local")).toThrow("already belongs");
    // the numbered reference always fits the container_number column (160 characters)
    const long = "A".repeat(160);
    expect(repeatTruckNumber(long, new Set([long]))).toHaveLength(160);
    expect(repeatTruckNumber(long, new Set([long]))).toMatch(/ \(2\)$/);
  });

  it("counts a shifted entry once: ONE record = ONE quantity toward loaded, remaining, value and the transfer report", () => {
    const records = [truckRecord(1, "DXB 11111", 3000, warehouseDest), truckRecord(2, "DXB 22222", 1000, shiftTo("DXB 33333"))];
    expect(loadingProgress(order.goods, records).loadedByLine.get(0)).toBe(4000);
    expect(loadingProgress(order.goods, records).status).toBe("partial");
    expect(records.reduce((total, record) => total + goodsTotals(record.goods).quantity, 0)).toBe(4000);
    expect(loadingValues(order, records).loading).toBeCloseTo(367.25 * 4000 / 5000, 5);
    // 1,000 cartons are left: exactly that much can still be loaded, one more carton is refused
    const more = (quantity: number) => planSalesLoading(order.goods, records, [container("DXB44444", [item(0, quantity)])]);
    expect(more(1000)[0].items[0].quantity).toBe(1000);
    expect(() => more(1001)).toThrow("exceeds");
  });

  it("shows the old truck EMPTY and the new truck on board from the same records (brief example)", () => {
    const records = [truckRecord(1, "DXB 11111", 3000, warehouseDest), truckRecord(2, "DXB 22222", 1000, shiftTo("DXB 33333")), truckRecord(3, "DXB 44444", 500, shiftTo("DXB 55555"))];
    const entries = localLoadingPanelEntries([...records].reverse(), "Cartons");
    expect(entries.map(e => e.id)).toEqual(["r1", "r2", "r3"]); // oldest first, whatever order the API returned
    expect(entries[1]).toMatchObject({ truckNo: "DXB 22222", quantity: 1000, unit: "Cartons", destination: { kind: "shift" } });
    const board = Object.fromEntries(truckBoard(entries).map(card => [card.truckNo, card]));
    expect(board["DXB 11111"]).toMatchObject({ onBoard: 3000, empty: false });
    expect(board["DXB 22222"]).toMatchObject({ onBoard: 0, empty: true });
    expect(board["DXB 33333"]).toMatchObject({ onBoard: 1000, empty: false });
    expect(board["DXB 44444"]).toMatchObject({ onBoard: 0, empty: true });
    expect(board["DXB 55555"]).toMatchObject({ onBoard: 500, empty: false });
    // 3,000 + 1,000 + 500 loaded: the shifts did not add a second quantity
    expect(loadingProgress(order.goods, records).loadedByLine.get(0)).toBe(4500);
  });

  it("builds the one POST container: registered trucks keep their id, others are temporary, the destination rides along", () => {
    const loaded = new Map<number, number>();
    const temporary = localLoadingContainer(order, loaded, panelValues());
    expect(temporary).toMatchObject({ containerType: "Truck", containerNumber: "DXB 11111", vehicle: "DXB 11111", truckName: "Truck A", driver: "Ali", driverMobile: "+971500000002",
      truckRegistrationType: "temporary", truckId: "", destination: { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971500000001" } }, items: [{ line: 0, quantity: 300, gross: 0, net: 0 }] });
    const id = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    const registered = localLoadingContainer(order, loaded, panelValues({ truckId: id, grossWeight: "1,200.5", netWeight: "1100" }));
    expect(registered).toMatchObject({ truckRegistrationType: "registered", truckId: id, items: [{ gross: 1200.5, net: 1100 }] });
    for (const c of [temporary, registered]) {
      const parsed = createSalesLoadingSchema.parse({ source: "local", orderId: source.id, containers: [c] }).containers[0];
      expect(parsed.destination).toEqual(c!.destination);
      expect(parsed.containerNumber).toBe("DXB11111");
    }
    // the selected goods line, or else the first line that still has a balance
    expect(localLoadingContainer(order, loaded, panelValues({ goodsKey: "1", quantity: "5" }))!.items[0].line).toBe(1);
    expect(localLoadingContainer(order, new Map([[0, 5000]]), panelValues({ quantity: "5" }))!.items[0].line).toBe(1);
    expect(localLoadingContainer({ ...order, goods: [] }, loaded, panelValues())).toBeNull();
  });

  it("fills the existing details keys for an export destination so B/L, vessel, ports and search keep working", () => {
    const sea = localLoadingContainer(order, new Map(), panelValues({ destinationKind: "export", exportMode: "sea",
      exportFields: { containerNo: "MSKU1234567", sealNo: "S-1", vesselVoyage: "MV Star 12", blNo: "BL-77", portOfLoading: "Jebel Ali", portOfUnloading: "Karachi" } }))!;
    expect(sea).toMatchObject({ seal: "S-1", vessel: "MV Star 12", bl: "BL-77", loadingPort: "Jebel Ali", receivedPort: "Karachi", destination: { kind: "export", export: { mode: "sea" } } });
    const road = localLoadingContainer(order, new Map(), panelValues({ destinationKind: "export", exportMode: "road", exportFields: { exportTruckNo: "KHI 99", driverMobile: "+923001234567", destinationCountry: "Pakistan" } }))!;
    expect(road).toMatchObject({ receivedCountry: "Pakistan", vehicle: "DXB 11111" });
    const air = localLoadingContainer(order, new Map(), panelValues({ destinationKind: "export", exportMode: "air", exportFields: { awbNo: "176-1234", flightNo: "EK 614", fromAirport: "DXB", toAirport: "KHI" } }))!;
    expect(air).toMatchObject({ awb: "176-1234", flight: "EK 614", loadingPort: "DXB", receivedPort: "KHI" });
    const train = localLoadingContainer(order, new Map(), panelValues({ destinationKind: "export", exportMode: "train", exportFields: { wagonNo: "W-9", fromStation: "Karachi Cantt", toStation: "Lahore" } }))!;
    expect(train).toMatchObject({ rail: "W-9", loadingPort: "Karachi Cantt", receivedPort: "Lahore" });
    // the warehouse and shift destinations add none of them
    expect(localLoadingContainer(order, new Map(), panelValues())).not.toHaveProperty("bl");
    for (const c of [sea, road, air, train]) expect(createSalesLoadingSchema.safeParse({ source: "local", orderId: source.id, containers: [c] }).success).toBe(true);
  });

  it("re-validates the destination on the server: Local needs one, a Booking may skip it, the required fields never pass empty", () => {
    expect(loadingDestinationIssues("local", undefined, "DXB 11111")).toMatchObject({ "destination.kind": "lent.err_required" });
    expect(loadingDestinationIssues("booking", undefined, "ABC1")).toBeNull();
    const parse = (destination: unknown) => loadContainerSchema.parse({ containerNumber: "DXB 11111", containerType: "Truck", loadingDate: "2026-12-03", destination, items: [item(0, 1)] }).destination;
    expect(loadingDestinationIssues("local", parse(warehouseDest), "DXB 11111")).toBeNull();
    // Local Sales loads like Local Purchase: a warehouse needs only the warehouse, export details are optional
    expect(loadingDestinationIssues("local", parse({ kind: "warehouse", warehouse: { name: "Main Warehouse" } }), "DXB 11111")).toBeNull();
    expect(loadingDestinationIssues("local", parse({ kind: "warehouse", warehouse: {} }), "DXB 11111")).toMatchObject({ "warehouse.name": "lent.err_required" });
    expect(loadingDestinationIssues("local", parse({ kind: "shift", shift: { toTruckNo: "dxb 11111", toDriverMobile: "+971500000009" } }), "DXB 11111")).toMatchObject({ "shift.toTruckNo": "lent.err_same_truck" });
    expect(loadingDestinationIssues("local", parse({ kind: "export", export: { mode: "sea", fields: { containerNo: "C1" } } }), "DXB 11111")).toBeNull();
    expect(loadingDestinationIssues("booking", parse({ kind: "export", export: { mode: "sea", fields: { containerNo: "C1" } } }), "DXB 11111")).toMatchObject({ "export.blNo": "lent.err_required", "export.portOfUnloading": "lent.err_required" });
    expect(loadingDestinationIssues("local", parse("not a destination"), "DXB 11111")).toMatchObject({ "destination.kind": "lent.err_required" });
    // unknown keys never reach the stored details
    expect(parse({ ...warehouseDest, price: 5, warehouse: { ...warehouseDest.warehouse, rate: 1 } })).toEqual({ kind: "warehouse", warehouse: warehouseDest.warehouse });
  });
});
