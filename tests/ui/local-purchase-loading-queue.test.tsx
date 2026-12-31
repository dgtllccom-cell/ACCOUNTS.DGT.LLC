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

const TRUCK = { id: "11111111-1111-4111-8111-111111111111", truck_number: "TRK-A", truck_name: "Hino", registration_kind: "permanent", driver_name: "Rahim", driver_mobile: "+971500000001", transport_company: "Carrier" };
const HOUSE = { id: "22222222-2222-4222-8222-222222222222", warehouse_name: "Al Ras Warehouse", city_name: "Dubai", contact_number: "+971501234567", full_address: "Al Ras 5", is_active: true };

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
    if (u.includes("/master-data/trucks")) return { ok: true, status: 200, json: async () => ({ trucks: [TRUCK] }) };
    if (u.includes("/master-data/warehouses")) return { ok: true, status: 200, json: async () => ({ warehouses: [HOUSE] }) };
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

  async function openWindow() {
    fireEvent.click(document.querySelector("[data-row-menu] button") as HTMLElement);
    fireEvent.click((await screen.findByText("ADD LOADING")).closest("button") as HTMLElement);
    return screen.findByTestId("local-loading", {}, WAIT);
  }
  async function start() {
    render(<LocalPurchaseDestinationQueueView stage="loading" session={{ isSuperAdmin: true, roles: ["super_admin"] }} />);
    await screen.findAllByText(/LP-JRN-00000009/, {}, WAIT);
    return openWindow();
  }
  const verdict = () => screen.getByTestId("loading-verdict").textContent!;
  const complete = () => screen.getByTestId("loading-complete") as HTMLButtonElement;
  const byTruck = async () => {
    fireEvent.click(screen.getByTestId("loading-kind-truck"));
    fireEvent.click((await screen.findByText("TRK-A")).closest("button")!);
    await screen.findByRole("option", { name: "Al Ras Warehouse" });
    fireEvent.change(screen.getByRole("option", { name: "Al Ras Warehouse" }).closest("select")!, { target: { value: HOUSE.id } });
  };

  it("asks first which loading it is, and the live report says what is still missing", async () => {
    const box = await start();
    expect(box.textContent).toContain("LP-JRN-00000009");
    expect(verdict()).toContain("Choose which loading it is.");
    expect(complete().disabled).toBe(true);
    fireEvent.click(screen.getByTestId("loading-kind-truck"));
    expect((screen.getByTestId("loading-qty") as HTMLInputElement).value).toBe("2500");
    expect(verdict()).toContain("Still missing");
    expect(complete().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("local-loading")).toBeNull();
    expect(postBodies).toHaveLength(0);
  });

  it("takes a new truck's name, type and company from the Settings lists, not from free typing", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView ??= () => {};
    await start();
    fireEvent.click(screen.getByTestId("loading-kind-truck"));
    fireEvent.click(await screen.findByRole("button", { name: /New truck/ }));
    for (const k of ["truck_name", "truck_type", "transport_company"]) expect(screen.getByTestId(`loading-new-${k}`).querySelector("button[data-empty=true]")).toBeTruthy();
    fireEvent.click(screen.getByTestId("loading-new-truck_name").querySelector("button")!);
    fireEvent.click(await screen.findByText("Trailer 40FT"));
    expect(screen.getByTestId("loading-new-truck_name").textContent).toContain("Trailer 40FT");
    expect(screen.getByTestId("local-loading")).toBeTruthy();
  });

  it("shows the registered truck and the warehouse in the live report and saves one complete entry", async () => {
    const box = await start();
    await byTruck();
    for (const text of ["TRK-A", "Hino", "Rahim", "Carrier", "Permanent", "Al Ras 5", "Everything is written"]) expect(box.textContent).toContain(text);
    fireEvent.change(screen.getByTestId("loading-qty"), { target: { value: "2501" } });
    expect(complete().disabled).toBe(true); // more than the bill has
    fireEvent.change(screen.getByTestId("loading-qty"), { target: { value: "1000" } });
    fireEvent.click(complete());
    await waitFor(() => expect(postBodies).toHaveLength(1), WAIT);
    expect(postBodies[0]).toMatchObject({ purchaseId: lp9.id, stage: "loading", loadingEntry: {
      draft: false, loadingKind: "truck", truckId: TRUCK.id, truckNo: "TRK-A", driverMobile: "+971500000001", transportCompany: "Carrier", loadedQuantity: 1000, grossWeight: 10250, netWeight: 10000,
      destination: { kind: "warehouse", warehouse: { id: HOUSE.id, name: "Al Ras Warehouse", mobile: "+971501234567" } } } });
    await waitFor(() => expect(screen.queryByTestId("local-loading")).toBeNull(), WAIT);
  });

  it("saves an unfinished loading as a draft and opens it again to finish it", async () => {
    await start();
    fireEvent.click(screen.getByTestId("loading-kind-export"));
    fireEvent.click(screen.getByTestId("loading-draft"));
    await waitFor(() => expect(postBodies).toHaveLength(1), WAIT);
    expect(postBodies[0].loadingEntry).toMatchObject({ draft: true, loadingKind: "export", loadedQuantity: 2500 });
    cleanup();
    bills = [{ ...lp9, loading_details: { ...lp9.loading_details, drafts: [{ id: "d1", loadingKind: "truck", truckNo: "TRK-A", loadedQuantity: 700, loadingDate: "2026-12-28" }] } }];
    await start();
    expect((screen.getByTestId("loading-qty") as HTMLInputElement).value).toBe("700");
    await screen.findAllByText("Hino", { exact: false });
    await screen.findByRole("option", { name: "Al Ras Warehouse" });
    fireEvent.change(screen.getByRole("option", { name: "Al Ras Warehouse" }).closest("select")!, { target: { value: HOUSE.id } });
    fireEvent.click(complete());
    await waitFor(() => expect(postBodies).toHaveLength(2), WAIT);
    expect(postBodies[1].loadingEntry).toMatchObject({ draft: false, draftId: "d1", loadedQuantity: 700 });
  });

  it("reads string-encoded loading_details: the shifted entry shows its destination in red, and only what is left can be loaded", async () => {
    // Rows written by older code hold loading_details as a JSON string; the window must still count them like the API does.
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
    await openWindow();
    fireEvent.click(screen.getByTestId("loading-kind-truck"));
    expect((screen.getByTestId("loading-qty") as HTMLInputElement).value).toBe("1000");
  });

  it("shows a server refusal (the payment gate stays in force) in the window and keeps what was typed", async () => {
    refusal = "Cannot load bill: payment condition is not satisfied (CASH_PENDING). Outstanding: 0";
    await start();
    await byTruck();
    fireEvent.click(complete());
    expect((await screen.findByRole("alert", {}, WAIT)).textContent).toContain("payment condition is not satisfied");
    expect(screen.getByTestId("loading-truck").textContent).toContain("TRK-A");
    expect(screen.getByTestId("local-loading")).toBeTruthy();
  });
});
