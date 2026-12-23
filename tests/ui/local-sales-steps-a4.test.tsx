import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalSalesBookingView } from "@/features/sales/components/local-sales-booking-view";

vi.mock("@/components/ui/erp-date-picker", () => ({ ErpDatePicker: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

const accounts = [
  { id: "c1", code: "ACC-C1", name: "Kabul Customer", category: "S", status: "active", country_id: "AF", operational_domain: "business" },
  { id: "c2", code: "ACC-C2", name: "Other Country Customer", category: "S", status: "active", country_id: "PK", operational_domain: "business" },
  { id: "s1", code: "ACC-P1", name: "Branch Purchase Party", category: "P", status: "active", country_id: "AF", operational_domain: "business" },
];

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    const body = u.includes("/auth/session")
      ? { ok: true, data: { roles: ["branch_admin"], scopes: { summary: { level: "country", countryId: "AF" } } } }
      : u.includes("/accounting/accounts")
        ? { ok: true, data: { accounts } }
        : u.includes("available-lots")
          ? { ok: true, data: { lots: u.includes("source=local") ? [{ id: "L1", lotNo: "LOT-1", goodsName: "Rice", remainingQty: 50, qtyName: "Bag", purchaseAccountNo: "ACC-P1", origin: "Pakistan" }] : [] } }
          : { ok: true, data: {} };
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("walks the five steps in the Sales Booking design — one step name, reports in their cards, Transfer only when complete", async () => {
  render(<LocalSalesBookingView lang="en" />);
  await waitFor(() => expect(screen.getByTestId("ls-part-accounts")).toBeTruthy());
  expect(screen.getByTestId("sbk-step-name").textContent).toBe("Step 1 · Booking");
  // the goods table has no Total row; the totals stand in the card below it
  expect(screen.getByTestId("ls-goods-table").querySelector("tfoot")).toBeNull();

  // Step 2: the item list comes from stock, with an Open Stock panel button
  fireEvent.click(screen.getByTestId("ls-next"));
  expect(screen.getByTestId("sbk-step-name").textContent).toBe("Step 2 · Goods");
  expect(screen.getByTestId("ls-open-stock")).toBeTruthy();

  fireEvent.click(screen.getByTestId("ls-next"));
  expect((screen.getByTestId("ls-tab-5") as HTMLButtonElement).disabled).toBe(true);
  for (const name of ["Delivery report", "Payment report", "Goods report", "Bill report"]) expect(screen.getByLabelText(name)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Bill report"), { target: { value: "sold to the customer" } });
  expect(screen.getByTestId("sbk-status-finalBookingReport").textContent).toMatch(/Not Saved/i);

  fireEvent.click(screen.getByTestId("ls-next"));
  expect(screen.getByTestId("ls-step4-bill")).toBeTruthy();
  expect(screen.getByTestId("ls-report-bill").textContent).toContain("sold to the customer");
  expect(screen.getByTestId("ls-check-report").getAttribute("data-ok")).toBe("1");
  expect(screen.getByTestId("ls-check-goods").getAttribute("data-ok")).toBe("0");
  expect(screen.getAllByRole("button", { name: /transfer/i })).toHaveLength(1);
  expect((screen.getByTestId("ls-transfer") as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByTestId("ls-a4-bill")).toBeTruthy();
});

it("opens an existing Local Sale in its own form for editing — accounts, goods and reports loaded, saved with PATCH", async () => {
  const order = { id: "o1", sales_order_no: "SO-00000002", ledger_posting_status: "unposted", sales_status: "draft",
    form_data: { form: { customerAccountId: "c1", salesAccountNo: "ACC-P1", paymentCondition: "credit", remarks: "terms" },
      goodsEntries: [{ goodsName: "Walnut Kernel", qtyNo: 2500, qtyName: "Cartons", coursePrice: 180, stockLotNo: "LOT-13", netWeight: 25000, grossWeight: 25000 }],
      reports: { bill: "bill text" } } };
  const base = (globalThis.fetch as any);
  const calls: Array<[string, string]> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([String(url), String(init?.method || "GET")]);
    if (String(url).includes("/sales/orders/o1")) {
      const body = { ok: true, data: { order } };
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    }
    return base(url, init);
  }));
  render(<LocalSalesBookingView lang="en" orderId="o1" />);
  await waitFor(() => expect(screen.getByTestId("sbk-title").textContent).toContain("SO-00000002"));
  expect(screen.getByTestId("ls-a4-bill").textContent).toContain("Walnut Kernel");
  expect(screen.getByTestId("ls-a4-bill").textContent).toContain("bill text");
  fireEvent.click(screen.getByTestId("ls-save"));
  await waitFor(() => expect(calls.some(([u, m]) => u.includes("/sales/orders/o1") && m === "PATCH")).toBe(true));
  // after saving, the bill keeps its number (it never turns into a bare "Saved")
  expect((await screen.findByTestId("ls-saved-msg")).textContent).toContain("SO-00000002");
  expect(calls.some(([u, m]) => u.endsWith("/api/erp/sales/orders") && m === "POST")).toBe(false);
});
