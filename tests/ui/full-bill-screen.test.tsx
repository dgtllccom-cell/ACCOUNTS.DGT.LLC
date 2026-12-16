import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";

const urls: string[] = [];
const reply = (data: unknown, ok = true) => ({ ok, status: ok ? 200 : 404, json: async () => ({ ok, data }) });
beforeEach(() => {
  urls.length = 0; vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("read only");
    urls.push(u);
    if (u.includes("source=booking")) return reply(null, false);
    if (u.includes("source=local")) return reply({ records: [{ entry_no: 1, container_number: "TRK-9", loading_date: "2026-12-10", received_date: null, details: {}, goods: [{ goods: "Almond", quantity: 4, gross: 40, net: 36 }] }] });
    return reply(null, false);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("a local sale shows its loadings from the sales API, and never asks the purchase API", async () => {
  render(<OpenFullBillModal isOpen onClose={vi.fn()} payments={[{ amount: 50, currency_code: "AED", status: "posted", kind: "advance" }]} order={{ id: "s1", sales_order_no: "SL-1", currency_code: "AED", ledger_posting_status: "posted",
    form_data: { form: { customerAccountName: "Buyer" }, goodsEntries: [{ goodsName: "Almond", qtyNo: 10, qtyName: "BAGS", totalAmount: 100 }] } }} />);
  await waitFor(() => expect(screen.getByTestId("fb-loadings").textContent).toContain("TRK-9"));
  expect(screen.getByTestId("fb-place").textContent).toBe("Loading is going on");
  expect(screen.getByTestId("fb-card-loading").textContent).toContain("6 ");
  expect(screen.getByTestId("fb-card-bill").textContent).toContain("Sales bill");
  expect(screen.getByTestId("fb-payments").textContent).toContain("50.00");
  expect(urls.some((u) => u.includes("/purchases/"))).toBe(false);
});

it("a local purchase reads loadings from its own row and shows no invented bank, branch code or bill number", async () => {
  render(<OpenFullBillModal isOpen onClose={vi.fn()} payments={[]} order={{ id: "l1", goods_name: "Rice", numbers: 10, purchase_currency: "AED", local_currency: "AED", purchase_cost: 100, final_cost: 100, journal_serial_no: "LP-7", transferred_at: null,
    loading_details: { entries: [{ loadedQuantity: 10, truckNo: "DXB 5", loadingDate: "2026-12-11" }] } }} />);
  await waitFor(() => expect(screen.getByTestId("fb-loadings").textContent).toContain("DXB 5"));
  expect(screen.getByTestId("fb-place").textContent).toBe("Fully loaded, not received yet");
  expect(screen.getByTestId("fb-card-posting").textContent).toContain("Waiting for transfer");
  expect(screen.getByTestId("full-bill").textContent).not.toMatch(/Bank - Dubai|AEG-ALMIN|BILL-2026/);
});
