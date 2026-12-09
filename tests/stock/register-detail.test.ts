import { describe, expect, it } from "vitest";
import { DASH, billDetailOf, embeddedLoadDetail, entryNavigation, goodsLinesOf, loadDetailOf, localLoadingEntriesOf, mergeBillLoads, saleSummaryOf, transferDetailOf } from "@/lib/stock/register-detail";

describe("register detail views", () => {
  it("builds a purchase bill from its saved goods lines without mixing units or claiming an unverified balance", () => {
    const bill = {
      id: "b1", purchase_order_no: "PUR-1001", created_at: "2026-11-10T08:00:00Z", purchase_currency: "USD", exchange_rate: "3.6725",
      order_total: "9000", status: "Posted", payment_status: "completed", country_name: "UAE", branch_label: "Dubai HQ / Deira",
      form_data: { form: { supplierName: "Supplier A", manualBillNumber: "M-7", paymentType: "Credit" },
        goodsEntries: [{ goodsName: "Walnut", qtyNo: "100", qtyName: "CARTON", grossWeight: "1000", netWeight: "900", totalAmount: "5000", currencyType: "USD" },
                       { goodsName: "Almond", qtyNo: 50, qtyName: "BAGS", grossWeight: 500, netWeight: 450 }] },
    };
    const loads = [{ id: "l1", loaded_quantity: "60", unit: "CARTON", loading_record_no: "PLR-1", purchase_order_id: "b1" }];
    const transfers = [{ id: "t1", transfer_no: "TR-1", quantity: "20", unit: "CARTON", warehouse_id: "w1", destination_type: "warehouse" }];
    const d = billDetailOf("booking", bill, loads, transfers, new Map([["w1", "Dubai Main Warehouse"]]));
    expect(d.purchaseNo).toBe("PUR-1001");
    expect(d.supplier).toBe("Supplier A");
    expect(d.manualNo).toBe("M-7");
    expect(d.salesAccount).toBe(DASH);
    expect(d.goods).toHaveLength(2);
    expect(d.goods[0]).toMatchObject({ goodsName: "Walnut", qty: 100, unit: "CARTON", gross: 1000, net: 900 });
    expect(d.quantityGroups).toEqual([
      { unit: "CARTON", original: 100, loaded: 60, transferred: null, sold: null, remaining: null },
      { unit: "BAGS", original: 50, loaded: 0, transferred: 0, sold: null, remaining: null },
    ]);
    expect(d.transfers[0].warehouse).toBe("Dubai Main Warehouse");
    expect(d.loads[0].loadingNo).toBe("PLR-1");
  });

  it("builds one loading entry with its bill reference and history, and dashes for absent values", () => {
    const lane = { id: "l1", purchase_ref_no: "PUR-1001", loading_record_no: "PLR-1", loading_date: "2026-11-11", goods_name: "Walnut",
      loaded_quantity: "60", unit: "CARTON", gross_weight: "600", net_weight: "550", container_number: "CONT-9", truck_number: "TRK-4",
      driver_name: "Ali", bl_number: "BL-22", origin_text: "Karachi", destination_text: "Dubai", lane_status: "loaded",
      disposition: "warehouse", purchase_order_id: "b1", lane_stock_qty: "40" };
    const events = [{ event_type: "loaded", from_status: "pending", to_status: "loaded", detail: "Loaded at Karachi", actor_name: "Ops", created_at: "2026-11-11T09:30:00Z" }];
    const d = loadDetailOf(lane, events);
    expect(d.purchaseNo).toBe("PUR-1001");
    expect(d.container).toBe("CONT-9");
    expect(d.truck).toBe("TRK-4");
    expect(d.bl).toBe("BL-22");
    expect(d.seal).toBe(DASH);
    expect(d.billType).toBe("booking");
    expect(d.billId).toBe("b1");
    expect(d.history[0]).toMatchObject({ event: "loaded", to: "loaded", actor: "Ops" });
  });

  it("shows an event detail that is a JSON object as readable pairs, never as [object Object]", () => {
    const lane = { id: "l2", loaded_quantity: "5", purchase_order_id: "b2" };
    const events = [
      { event_type: "loaded", from_status: null, to_status: "loaded", detail: { weight: 900, note: "sealed", empty: null }, actor_name: "Ops", created_at: "2026-11-12T10:00:00Z" },
      { event_type: "moved", from_status: "loaded", to_status: "arrived", detail: "Arrived at Dubai", actor_name: null, created_at: "2026-11-12T12:00:00Z" },
    ];
    const d = loadDetailOf(lane, events);
    expect(d.history[0].detail).toBe("weight: 900; note: sealed");
    expect(d.history[1].detail).toBe("Arrived at Dubai");
    expect(d.history.some((h) => h.detail.includes("[object Object]"))).toBe(false);
  });

  it("builds one transfer with its warehouse and bill reference", () => {
    const t = { id: "t9", transfer_no: "TR-9", transfer_date: "2026-11-12", destination_type: "re_export", warehouse_id: null, goods_name: "Almond",
      quantity: "15", unit: "CARTON", status: "confirmed", remarks: "to export", confirmed_at: "2026-11-12T10:00:00Z" };
    const d = transferDetailOf(t, "", "local", "lp1", "LP-22");
    expect(d.destination).toBe("re_export");
    expect(d.warehouse).toBe(DASH);
    expect(d.qty).toBe(15);
    expect(d.purchaseNo).toBe("LP-22");
    expect(d.billType).toBe("local");
    expect(d.remarks).toBe("to export");
  });

  it("reads goods lines from a saved form given as text, and returns none for a missing form", () => {
    const text = JSON.stringify({ goodsEntries: [{ goodsName: "Rice", qtyNo: 5, qtyName: "BAG" }] });
    expect(goodsLinesOf(text, "USD")).toMatchObject([{ goodsName: "Rice", qty: 5, unit: "BAG", currency: "USD" }]);
    expect(goodsLinesOf(null, "USD")).toEqual([]);
    expect(goodsLinesOf("not json", "USD")).toEqual([]);
  });

  it("local purchase: loading entries kept on the bill and the sale that sold its lot both appear", () => {
    const bill = {
      id: "lp1", journal_serial_no: "LP-JRN-00000056", created_at: "2026-12-01T00:54:32Z", goods_name: "Walnut Kernel", quantity_name: "Cartons",
      quantity_kgs: "2100", total_gross_weight: "21525", net_weight: "21000", purchase_cost: "354000", final_cost: "354000", purchase_currency: "AED",
      status: "posted", payment_mode: "Credit (Due: 2026-12-31)",
      loading_details: JSON.stringify({ entries: [{ id: "e1", loadingNumber: "LD-LP-JRN-00000056-01", loadingDate: "2026-12-02", goodsName: "Walnut Kernel",
        quantityName: "Cartons", loadedQuantity: 2100, grossWeight: 21525, netWeight: 21000, truckNo: "0000", driverName: "—", blOrContainerNo: "01", route: "Local → Warehouse" }] }),
    };
    const sale = { id: "s1", sales_order_no: "SO-00000002", order_date: "2026-12-02", customer_name: "SUN FOODS STAR", quantity: "2100", total_weight: "21000",
      order_total: "36750", currency_code: "AED", sales_status: "draft", payment_status: "pending", delivery_status: "pending",
      form_data: { form: { lotPurchaseId: "lp1", lotRef: "LOT-2612-000011" }, goodsEntries: [{ goodsName: "Walnut Kernel", quantity: 2100, qtyName: "Box", netWeight: 21000, finalAmount: 36750, lotNo: "LOT-2612-000011@Purchase location" }] } };
    const d = billDetailOf("local", bill, [], [], new Map(), [sale], ["LOT-2612-000011"]);
    expect(d.loads).toHaveLength(1);
    expect(d.loads[0]).toMatchObject({ loadingNo: "LD-LP-JRN-00000056-01", qty: 2100, unit: "Cartons", truck: "0000", linkable: true });
    expect(d.sales).toHaveLength(1);
    expect(d.sales[0]).toMatchObject({ saleNo: "SO-00000002", customer: "SUN FOODS STAR", qty: 2100, amount: 36750, status: "draft" });
    expect(d.quantityGroups[0]).toMatchObject({ original: 2100, loaded: 2100, transferred: 0, sold: null, remaining: null });
  });

  it("a warehouse transfer names only the truck or container tied to its own loading record", () => {
    const bill = { id: "b1", purchase_order_no: "PO-1", form_data: { goodsEntries: [{ goodsName: "Rice", quantity: 100, unit: "Bags" }] } };
    const loads = [
      { id: "l1", loading_record_no: "LD-1", loaded_quantity: "60", truck_number: "TRK-11", container_number: "MSCU1", driver_name: "Ali", driver_phone: "0300", tare_weight: "50" },
      { id: "l2", loading_record_no: "LD-2", loaded_quantity: "40", truck_number: "TRK-22", container_number: "MSCU2", driver_name: "Khan" },
    ];
    const transfers = [{ id: "t1", transfer_no: "TR-1", warehouse_id: "w1", quantity: "60", loading_record_id: "l2" }, { id: "t2", transfer_no: "TR-2", quantity: "10" }];
    const d = billDetailOf("booking", bill, loads, transfers, new Map([["w1", "Dubai Main Warehouse"]]));
    expect(d.loads[0]).toMatchObject({ truck: "TRK-11", driverPhone: "0300", tare: 50 });
    expect(d.transfers[0]).toMatchObject({ warehouse: "Dubai Main Warehouse", loadingNo: "LD-2", truck: "TRK-22", container: "MSCU2", driver: "Khan" });
    // Two loadings and no link: never guess which truck.
    expect(d.transfers[1]).toMatchObject({ loadingNo: "—", truck: "—" });
    const one = billDetailOf("booking", bill, [loads[0]], [transfers[1]], new Map());
    expect(one.transfers[0]).toMatchObject({ loadingNo: DASH, truck: DASH, container: DASH });
  });

  it("ignores loading entries with nothing loaded and unreadable loading_details", () => {
    expect(localLoadingEntriesOf("{bad json", "X", "Bags")).toEqual([]);
    expect(localLoadingEntriesOf({ entries: [{ loadedQuantity: 0 }] }, "X", "Bags")).toEqual([]);
  });

  it("reads a stored destination object (warehouse / shift / export) and an old plain-text destination, never [object Object]", () => {
    const entries = [
      { id: "e1", loadedQuantity: 10, truckNo: "TRK-A", warehouseName: "Dubai Main", destination: { kind: "warehouse", warehouse: { id: "w1", name: "Dubai Main" } } },
      { id: "e2", loadedQuantity: 5, truckNo: "TRK-A", destination: { kind: "shift", shift: { toTruckNo: "TRK-B" } } },
      { id: "e3", loadedQuantity: 8, truckNo: "TRK-C", destination: { kind: "export", export: { mode: "sea", fields: { blNo: "BL-7" } } } },
      { id: "e4", loadedQuantity: 3, truckNo: "TRK-D", destination: "Jebel Ali port" },
      { id: "e5", loadedQuantity: 2, truckNo: "TRK-E", warehouseName: "Sharjah Store" },
    ];
    const rows = localLoadingEntriesOf({ entries }, "Rice", "Bags");
    expect(rows[0]).toMatchObject({ receivingPort: "Dubai Main", warehouse: "Dubai Main" });
    expect(rows[1]).toMatchObject({ receivingPort: "TRK-B", warehouse: DASH });
    expect(rows[2]).toMatchObject({ receivingPort: "BL-7", warehouse: DASH });
    expect(rows[3]).toMatchObject({ receivingPort: "Jebel Ali port", warehouse: "Jebel Ali port" });
    expect(rows[4]).toMatchObject({ receivingPort: "Sharjah Store", warehouse: "Sharjah Store" });
    // The same entries when loading_details arrives as a JSON string, as the database returns it.
    expect(localLoadingEntriesOf(JSON.stringify({ entries }), "Rice", "Bags")).toEqual(rows);
    expect(JSON.stringify(rows)).not.toContain("[object Object]");
  });

  it("does not double count the canonical loading row and its exact lane projection", () => {
    const lanes = [{ id: "lane-a", source_id: "record-a", source_type: "purchase_booking", loaded_quantity: 10 }];
    const records = [
      { id: "record-a", loaded_quantity: 10 },
      { id: "record-b", loading_record_no: "PLR-B", loaded_quantity: 30, vehicle_no: "TRK", driver_mobile: "0000",
        report_payload: { goodsEntries: [{ goodsName: "Walnuts", quantityName: "Cartons" }] } },
    ];
    expect(mergeBillLoads(lanes, records)).toMatchObject([
      { id: "lane-a", loaded_quantity: 10 },
      { id: "record-b", loaded_quantity: 30, truck_number: "TRK", driver_phone: "0000", goods_name: "Walnuts", unit: "Cartons" },
    ]);
  });

  it("preserves actual consolidated stock when the same goods pass through two warehouses", () => {
    const unit = "Cartons";
    const bill = { id: "lp", quantity_kgs: 2500, quantity_name: unit };
    const transfers = [
      { id: "first", journal: "goods", quantity: 2500, unit, status: "confirmed" },
      { id: "second", journal: "goods", quantity: 2500, unit, status: "received" },
    ];
    const balances = [{ unit_name: unit, original: 2500, total: 2500, remaining: 2500, sold: 0, transferred: 2500 }];
    const detail = billDetailOf("local", bill, [], transfers, new Map(), [], [], balances);
    expect(detail.transfers).toHaveLength(2);
    expect(detail.transfers[0].entryKind).toBe("goods_transfer");
    expect(detail.quantityGroups[0]).toMatchObject({ original: 2500, remaining: 2500, sold: 0, transferred: 2500 });
    const inconsistent = billDetailOf("local", bill, [], transfers, new Map(), [], [], [{ ...balances[0], total: 5000 }]);
    expect(inconsistent.quantityGroups[0].remaining).toBeNull();
  });

  it("reports legacy shortage separately while retaining raw transfer history and purchase quantity", () => {
    const unit = "Cartons";
    const bill = { id: "lp", quantity_kgs: 2500, quantity_name: unit };
    const row = { unit_name: unit, original: 2500, total: 2500, sold: 0 };
    const history = [{ id: "gt", journal: "goods", quantity: 100, unit, status: "completed" }];
    const build = (balance: Record<string, unknown>) => billDetailOf("local", bill, [], history, new Map(), [], [], [{ ...row, ...balance }]);
    const shortage = build({ remaining: 2400, transferred: 2400, shortage: 100 });
    expect(shortage.quantityGroups[0]).toMatchObject({ original: 2500, remaining: 2400, transferred: 2400, shortage: 100 });
    expect(shortage.transfers[0]).toMatchObject({ qty: 100 });
    expect(build({ remaining: 2500, transferred: 2500, shortage: 0 }).quantityGroups[0]).toMatchObject({ remaining: 2500, transferred: 2500 });
    expect(build({ remaining: null, transferred: null }).quantityGroups[0]).toMatchObject({ remaining: null, transferred: null });
  });

  it("includes only exactly linked lines and never falls back to every sales line", () => {
    const row = { id: "s", quantity: 110, order_total: 10000, form_data: {
      form: { lotPurchaseId: "bill-a" },
      goodsEntries: [
        { lotNo: "LOT-001@Warehouse", quantity: 10, qtyName: "Cartons", finalAmount: 1000 },
        { lotNo: "LOT-0010@Warehouse", quantity: 50, qtyName: "Cartons", finalAmount: 4000 },
        { managedLotId: "different-id", lotNo: "LOT-001", quantity: 50, qtyName: "Cartons", finalAmount: 5000 },
      ],
    } };
    expect(saleSummaryOf(row, "bill-a", ["LOT-001"])).toMatchObject({ qty: 10, amount: 1000 });
    expect(saleSummaryOf(row, "bill-b", ["LOT-00"])).toBeNull();
  });

  it("generates stable scoped links for embedded records and safe navigation", () => {
    const rows = [{ loadedQuantity: 12, truckNo: "AB" }, { id: "saved non-UUID", loadedQuantity: 8 }];
    const format = (entries: unknown) => localLoadingEntriesOf({ entries }, "Rice", "Bags", "original-bill");
    const first = format(rows);
    expect(first).toEqual(format(rows));
    expect(first[0]).toMatchObject({ id: expect.stringMatching(/^lp-load-[a-f0-9]{64}$/), linkable: true, entryBillId: "original-bill" });
    expect(embeddedLoadDetail(first[0], "LP-1")).toMatchObject({ billType: "local", billId: "original-bill", truck: "AB", qty: 12 });
    expect(first[0].id).not.toBe(format([...rows].reverse())[1].id);
    const entries = first.map((row) => ({ kind: "loading" as const, id: row.id, type: "local" as const, billId: row.entryBillId }));
    expect(entryNavigation(entries, "loading", first[0].id)).toEqual({ previous: null, next: entries[1] });
  });
});
