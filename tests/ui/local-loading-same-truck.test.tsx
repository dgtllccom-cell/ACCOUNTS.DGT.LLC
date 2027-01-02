// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocalLoadingWindow } from "@/components/erp/local-loading-window";
import type { LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";

// A draft that shifts the goods to the very truck being loaded used to show "Everything is written", and only the server
// refused it after Complete ("new truck number must be a different truck"). The window must say it and keep Complete closed.
const draft = (toTruckNo: string): LocalLoadingLine => ({
  id: "d1", no: "", date: "2026-12-31", kind: "truck", truckNo: "DXB50661", truckName: "Open", registered: true, company: "", driver: "Driver", mobile: "0562007811",
  from: "", destination: { kind: "shift", shift: { toTruckNo, toDriverMobile: "0562007811", date: "2026-12-31" } } as any, quantity: 2500, gross: 25625, net: 25000, draft: true, by: "",
});
const bill = { no: "LP-JRN-00000003", goods: "Walnut Kernel", supplier: "", unit: "CARTONS", gross: 25625, net: 25000 };

describe("local loading window: shift to another truck", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const mount = (to: string) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ trucks: [], warehouses: [] }) })));
    render(<LocalLoadingWindow lang="en" bill={bill} booked={2500} loaded={0} saved={draft(to)} onClose={() => {}} onSave={async () => null} />);
  };

  it("keeps Complete closed and says why when the other truck is the same truck", () => {
    mount("dxb 50661");
    expect(screen.getByText("The new truck must be a different truck.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Complete" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("allows Complete when the other truck is a different truck", () => {
    mount("DXB77777");
    expect(screen.queryByText("The new truck must be a different truck.")).toBeNull();
    expect((screen.getByRole("button", { name: "Complete" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
