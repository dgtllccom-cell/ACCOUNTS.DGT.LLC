import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WarehouseBillsStrip } from "@/features/stock/components/warehouse-bills-strip";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet }));
vi.mock("@/lib/i18n/use-erp-screen", () => ({
  useErpScreen: () => ({ dir: "ltr", t: (_key: string, fallback: string) => fallback }),
}));

const bill = (over: Record<string, unknown>) => ({
  id: "b", billNo: "WHB-PK-0001", dateFrom: "2026-12-01", dateTo: "2026-12-31", currency: "PKR", totalAmount: 50000, paid: 20000, due: 30000,
  status: "part", roznamchaEntryId: "e1", entryNo: "DR-000123", lotRefs: ["LOT-1"], ...over,
});

describe("Warehouse bills strip (stock side, read-only)", () => {
  afterEach(() => { cleanup(); apiGet.mockReset(); });

  it("shows paid / due / status and the Roznamcha entry, with no create or pay button", async () => {
    vi.stubGlobal("React", React);
    apiGet.mockResolvedValue({ bills: [bill({}), bill({ id: "c", billNo: "WHB-PK-0002", lotRefs: ["LOT-2"], status: "due", paid: 0, due: 50000, roznamchaEntryId: null, entryNo: null })] });
    render(<WarehouseBillsStrip warehouseId="00000000-0000-4000-8000-000000000001" lotRef="LOT-1" />);
    expect(await screen.findByText("WHB-PK-0001")).toBeTruthy();
    expect(screen.queryByText("WHB-PK-0002")).toBeNull(); // per lot: only bills that cover this lot
    expect(screen.getByText("Part paid")).toBeTruthy();
    expect(screen.getByText("(DR-000123)")).toBeTruthy();
    expect(screen.getByText(/PKR 50,000.00/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(apiGet).toHaveBeenCalledWith("/api/erp/stock/warehouse-bill?warehouseId=00000000-0000-4000-8000-000000000001&view=bills");
    vi.unstubAllGlobals();
  });
});
