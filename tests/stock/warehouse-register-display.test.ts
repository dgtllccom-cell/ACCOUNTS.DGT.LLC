import { describe, expect, it } from "vitest";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";

const row = (unit: string, available: number, transit = 0): WarehouseLotUnitTotal => ({
  unit, available, transit, remaining: available, received: available + transit, dispatched: transit, reserved: 0,
});

describe("warehouse register quantities", () => {
  it("never adds cartons to an unrelated unit", () => {
    expect(formatWarehouseLotTotals([row("Cartons", 2500), row("Pallets", 4)], "available")).toBe("2,500 Cartons / 4 Pallets");
  });

  it("distinguishes a confirmed zero from unavailable information", () => {
    expect(formatWarehouseLotTotals([row("Cartons", 0, 2500)], "available")).toBe("0 Cartons");
    expect(formatWarehouseLotTotals([row("Cartons", 0, 2500)], "transit")).toBe("2,500 Cartons");
    expect(formatWarehouseLotTotals([], "available")).toBe("—");
  });
});
