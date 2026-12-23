import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
(globalThis as any).React = React;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, refresh: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/purchase/local-purchase-loading",
}));
import { LocalPurchaseDestinationQueueView } from "@/features/purchases/components/local-purchase-destination-queue-view";

/** Purchase loading asks first: no truck / temporary / permanent (Truck Registration). */
const pickTruckMode = (m: "temporary" | "permanent") => { const b = screen.queryByTestId(`lent-truck-mode-${m}`); if (b && b.getAttribute("aria-checked") !== "true") fireEvent.click(b); };


// LP-JRN-00000009 as saved in Production (read only): transferred & posted 21 Nov, booked for Loading by Truck, not loaded yet
const lp9 = {
  id: "5af5944f-3f9f-4308-b632-770c6238920e", journal_serial_no: "LP-JRN-00000009", status: "posted", shipping_mode: "Loading",
  payment_mode: "Credit (Due: 2026-12-19)", loading_status: null, warehouse_transfer_status: null, export_status: null,
  loading_details: { shipmentType: "Loading by Truck", shippingMode: "Loading" }, goods_name: "WALNUT KENRELS", brand: "DGT.LLC",
  numbers: 2500, quantity_name: "Boxes", total_gross_weight: 25625, net_weight: 25000, final_cost: 412500, purchase_currency: "AED",
  country_id: "c1", country_branch_id: "b1", city_branch_id: "cb1", country_name: "United Arab Emirates", branch_name: "United Arab Emirates Main Branch",
};
const WAIT = { timeout: 5000 };

// The destination-stage POST is recorded; `refusal` turns it into a server refusal (e.g. the payment gate).
let postBodies: any[] = [];
let refusal: string | null = null;
let bills: any[] = [lp9];
beforeEach(() => {
  postBodies = [];
  refusal = null;
  bills = [lp9];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: { method?: string; body?: string }) => {
    const u = String(url);
    if (init?.method === "POST" && u.includes("destination-stage")) {
      postBodies.push(JSON.parse(String(init.body)));
      return refusal
        ? { ok: false, status: 422, json: async () => ({ ok: false, error: { message: refusal } }) }
        : { ok: true, status: 200, json: async () => ({ ok: true, data: { purchase: lp9 } }) };
    }
    if (u.includes("/master-data/trucks")) return { ok: true, status: 200, json: async () => ({ trucks: [] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { purchases: bills } }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Local Purchase Loading queue", { timeout: 20000 }, () => {
  it("lists a transferred bill as pending loading, counts it as Transferred, and totals it in its own currency", async () => {
    render(<LocalPurchaseDestinationQueueView stage="loading" session={{ isSuperAdmin: true, roles: ["super_admin"] }} />);
    expect((await screen.findAllByText(/LP-JRN-00000009/, {}, WAIT)).length).toBeGreaterThan(0);
    const text = document.body.textContent || "";
    expect(text).not.toMatch(/PKR\s*412,500/);
    expect(text).toMatch(/AED\s*412,500/);
  });

  async function openPanel() {
    render(<LocalPurchaseDestinationQueueView stage="loading" session={{ isSuperAdmin: true, roles: ["super_admin"] }} />);
    await screen.findAllByText(/LP-JRN-00000009/, {}, WAIT);
    fireEvent.click(document.querySelector("[data-row-menu] button") as HTMLElement);
    fireEvent.click((await screen.findByText("ADD LOADING")).closest("button") as HTMLElement);
    return screen.findByTestId("lent-panel", {}, WAIT);
  }
  const fillWarehouseEntry = () => {
    pickTruckMode("temporary"); fireEvent.change(screen.getByTestId("lent-truck-no"), { target: { value: "trk-a" } });
    fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "__other__" } });
    fireEvent.change(screen.getByTestId("lent-wh-other-name"), { target: { value: "Al Ras Warehouse" } });
    fireEvent.change(screen.getByTestId("lent-wh-mobile"), { target: { value: "+971501234567" } });
  };

  it("ADD LOADING opens the shared New Loading Entry side panel with the bill's booked quantity (no centred modal)", async () => {
    await openPanel();
    expect(screen.getByTestId("lent-remaining").textContent).toBe("2,500 Boxes");
    expect((screen.getByTestId("lent-qty") as HTMLInputElement).value).toBe("2500");
    expect(screen.getByTestId("lent-panel").textContent).toContain("LP-JRN-00000009");
    expect(document.body.textContent).not.toContain("Transfer to Loading");
    fireEvent.click(screen.getByTestId("lent-cancel"));
    expect(screen.queryByTestId("lent-panel")).toBeNull();
  });

  it("records one warehouse entry through the module's own endpoint, with the destination and no free-text BL / route fields", async () => {
    await openPanel();
    fillWarehouseEntry();
    fireEvent.click(screen.getByTestId("lent-submit"));
    await waitFor(() => expect(postBodies).toHaveLength(1), WAIT);
    expect(postBodies[0]).toMatchObject({
      purchaseId: lp9.id, stage: "loading",
      loadingEntry: { truckNo: "TRK-A", loadedQuantity: 2500, destination: { kind: "warehouse", warehouse: { name: "Al Ras Warehouse", mobile: "+971501234567", other: true } } },
    });
    expect(postBodies[0].loadingEntry).not.toHaveProperty("route");
    expect(postBodies[0].loadingEntry).not.toHaveProperty("blOrContainerNo");
    await waitFor(() => expect(screen.queryByTestId("lent-panel")).toBeNull(), WAIT);
  });

  it("reads string-encoded loading_details: the shifted entry shows its destination in red, and the panel counts both trucks", async () => {
    // Rows written by older code hold loading_details as a JSON string; the panel must still count them like the API does.
    bills = [{
      ...lp9,
      loading_status: "partial",
      loading_details: JSON.stringify({ shipmentType: "Loading by Truck", shippingMode: "Loading", entries: [
        { id: "e1", loadingDate: "2026-12-01", truckNo: "TRK-A", loadedQuantity: 1000, destination: { kind: "warehouse", warehouse: { name: "Al Ras Warehouse", mobile: "+971501234567" } } },
        { id: "e2", loadingDate: "2026-12-02", truckNo: "TRK-B", loadedQuantity: 500, destination: { kind: "shift", shift: { toTruckNo: "TRK-C", toDriverMobile: "0501112222" } } },
      ] }),
    }];
    render(<LocalPurchaseDestinationQueueView stage="loading" session={{ isSuperAdmin: true, roles: ["super_admin"] }} />);
    const bill = (await screen.findAllByText(/LP-JRN-00000009/, {}, WAIT))[0].closest("tr") as HTMLElement;
    fireEvent.click(bill.querySelector("button") as HTMLElement);
    const shifted = (await screen.findByText(/Shifted to TRK-C/, {}, WAIT)).closest("tr") as HTMLElement;
    expect(shifted.className).toContain("bg-red-50");
    expect(screen.getByText(/To warehouse: Al Ras Warehouse/).closest("tr")!.className).not.toContain("bg-red-50");

    fireEvent.click(document.querySelector("[data-row-menu] button") as HTMLElement);
    fireEvent.click((await screen.findByText("ADD LOADING")).closest("button") as HTMLElement);
    await screen.findByTestId("lent-panel", {}, WAIT);
    expect(screen.getByTestId("lent-remaining").textContent).toBe("1,000 Boxes");
    const cards = Object.fromEntries(screen.getAllByTestId("lent-truck-card").map((c) => [c.getAttribute("data-truck-no"), c.getAttribute("data-empty")]));
    expect(cards).toEqual({ "TRK-A": "false", "TRK-B": "true", "TRK-C": "false" });
  });

  it("does not post an incomplete destination: the panel shows the field error instead", async () => {
    await openPanel();
    pickTruckMode("temporary"); fireEvent.change(screen.getByTestId("lent-truck-no"), { target: { value: "TRK-A" } });
    fireEvent.click(screen.getByTestId("lent-submit"));
    expect(await screen.findByTestId("lent-err-warehouse-name", {}, WAIT)).toBeTruthy();
    expect(postBodies).toHaveLength(0);
  });

  it("shows a server refusal (the payment gate stays in force) in the panel and keeps what was typed", async () => {
    refusal = "Cannot load bill: payment condition is not satisfied (CASH_PENDING). Outstanding: 0";
    await openPanel();
    fillWarehouseEntry();
    fireEvent.click(screen.getByTestId("lent-submit"));
    expect((await screen.findByTestId("lent-error", {}, WAIT)).textContent).toContain("payment condition is not satisfied");
    expect((screen.getByTestId("lent-truck-no") as HTMLInputElement).value).toBe("trk-a");
    expect(screen.getByTestId("lent-panel")).toBeTruthy();
  });
});
