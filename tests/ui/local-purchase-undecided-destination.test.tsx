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

// Like LP-JRN-00000006 on Production: posted (transferred) but saved with no Shipment Type, so it was in no queue at all.
const noDest = {
  id: "6af5944f-3f9f-4308-b632-770c6238920e", journal_serial_no: "LP-JRN-00000006", status: "posted", shipping_mode: null,
  loading_details: {}, goods_name: "Walnut Kernel", quantity: 2000, unit: "Boxes", purchase_currency: "AED",
  country_id: "c1", country_branch_id: "b1", city_branch_id: "cb1",
};
let posts: Array<{ url: string; body: any }> = [];
let bills: any[] = [];
beforeEach(() => {
  posts = [];
  bills = [{ ...noDest }];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: { method?: string; body?: string }) => {
    const u = String(url);
    if (init?.method === "POST" && u.includes("/destination")) {
      const body = JSON.parse(String(init.body));
      posts.push({ url: u, body });
      bills = [{ ...noDest, shipping_mode: "Loading", loading_details: { shipmentType: "Loading by Truck" } }];
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (u.includes("/master-data/")) return { ok: true, status: 200, json: async () => ({ trucks: [], warehouses: [] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { purchases: bills } }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("posted Local Purchase with no destination", { timeout: 20000 }, () => {
  it("is shown on the Loading page with Truck / Warehouse choices, and moves into the queue once sent to truck loading", async () => {
    render(<LocalPurchaseDestinationQueueView stage="loading" session={{ isSuperAdmin: true, roles: ["super_admin"] }} />);
    const box = await screen.findByTestId("lp-undecided", {}, { timeout: 5000 });
    expect(box.textContent).toContain("LP-JRN-00000006");
    expect(box.textContent).toContain("Send to warehouse transfer");
    fireEvent.click(screen.getByRole("button", { name: "Send to truck loading" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].url).toContain(`/local-purchase/${noDest.id}/destination`);
    expect(posts[0].body).toEqual({ stage: "loading" });
    await waitFor(() => expect(screen.queryByTestId("lp-undecided")).toBeNull());
    expect((await screen.findAllByText(/LP-JRN-00000006/)).length).toBeGreaterThan(0);
  });
});
