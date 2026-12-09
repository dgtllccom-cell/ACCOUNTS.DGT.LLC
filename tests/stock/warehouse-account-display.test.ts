import { describe, expect, it } from "vitest";
import { warehouseAccountLabels, warehouseMobileContact, warehouseMovementDates, warehouseStockDates } from "@/lib/stock/warehouse-account-display";

describe("warehouse account display", () => {
  it("formats the exact saved contract number with no invented digits", () => {
    expect(warehouseMobileContact('[{"type":"Contract Number","value":"+971"}]', "Contract Number")).toBe("Contract Number +971");
    expect(warehouseMobileContact('+971 50 000 0000', "Contract Number")).toBe('+971 50 000 0000');
    expect(warehouseMobileContact('[{"type":"Email Address","value":"a@example.test"}]', "Contract Number")).toBe("—");
    expect(warehouseMobileContact('[{"type":"Contract Number","value":""},{"type":"Phone Number","value":"123"}]', "Contract Number")).toBe("123");
    expect(warehouseMobileContact('[broken', "Contract Number")).toBe("—");
  });

  it("keeps receipt-specific outgoing dates blank without exact proof", () => {
    expect(warehouseMovementDates({ movement_type: "WAREHOUSE_CONFIRMATION", movement_date: "2026-12-05T18:35:00Z" })).toEqual({ dateIn: "2026-12-05", dateOut: null });
    expect(warehouseMovementDates({ movement_type: "TRANSFER", movement_date: "2026-12-06T18:35:00Z" })).toEqual({ dateIn: null, dateOut: null });
    expect(warehouseMovementDates({ movement_type: "TRANSFER", qty_direction: "out", movement_date: "2026-12-06T18:35:00Z", date_in: "2026-12-05" })).toEqual({ dateIn: "2026-12-05", dateOut: "2026-12-06" });
  });

  it("only reads dates belonging to the current lot when one was chosen", () => {
    const rows = [
      { movement_type: "STOCK_IN", movement_date: "2026-12-02", billing_lot_ref: "LOT-1" },
      { movement_type: "STOCK_IN", movement_date: "2026-12-04", billing_lot_ref: "LOT-10" },
      { movement_type: "STOCK_OUT", movement_date: "2026-12-08", billing_lot_ref: "LOT-10" },
    ];
    expect(warehouseStockDates(rows, "lot-1")).toEqual({ dateIn: "2026-12-02", dateOut: null });
    expect(warehouseStockDates(rows, "LOT-10")).toEqual({ dateIn: "2026-12-04", dateOut: "2026-12-08" });
    expect(warehouseStockDates(rows, "LOT-404")).toEqual({ dateIn: null, dateOut: null });
    expect(warehouseStockDates(rows)).toEqual({ dateIn: "2026-12-04", dateOut: "2026-12-08" });
  });

  it("provides action and date labels for all five languages", () => {
    for (const language of ["en", "ur", "ar", "fa", "ps"]) {
      expect(Object.values(warehouseAccountLabels(language)).every(Boolean)).toBe(true);
    }
  });
});
