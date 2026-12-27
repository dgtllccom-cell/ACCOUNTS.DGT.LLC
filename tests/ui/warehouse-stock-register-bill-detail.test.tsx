// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { printStore } from "@/lib/store/print-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WarehouseRegisterViewPage from "@/app/dashboard/stock/warehouse-register/view/page";
import type { BillDetail, LaneSummary } from "@/lib/stock/register-detail";

const view = vi.hoisted(() => ({ query: "", lang: "en", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(view.query),
  useRouter: () => ({ push: view.push }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => view.lang }));

const billId = "f1bfa3cd-f61a-40e0-957d-b0e4909e5984";
const loadId = "8c08d998-730d-4d96-8cfe-6be52e3d91cc";
const legacyToken = `lp-load-${"b".repeat(64)}`;
const legacyLoad: LaneSummary = {
  id: legacyToken, loadingNo: "LL-OLD-17", loadingDate: "2026-11-22", goodsName: "Walnuts", qty: 20, unit: "Carton", gross: 150, net: 145,
  container: "CONT-1", truck: "TRUCK-1", driver: "Recorded Driver", bl: "BL-1", loadingPort: "Dubai", receivingPort: "Kabul",
  status: "loaded", disposition: "recorded", linkable: true, entryType: "local", entryBillId: billId,
};
const uuidLoad = { ...legacyLoad, id: loadId, loadingNo: "LL-UUID-18", linkable: true, container: "CONT-2", bl: "BL-2", loadingDate: "2026-11-23", receivedAt: "2026-11-24" };
const detail: BillDetail = {
  kind: "bill", billType: "local", id: billId, purchaseNo: "LP-UNIT-380", purchaseDate: "2026-11-20", manualNo: "M-20",
  supplier: "Recorded Supplier", purchaseAccount: "Registered Purchase", salesAccount: "Registered Sales", country: "UAE", branch: "Dubai",
  currency: "AED", exchangeRate: 1, totalAmount: 10, paymentType: "credit", status: "posted", paymentStatus: "unpaid",
  goods: [
    { goodsName: "Walnuts", qty: 200, unit: "Carton", gross: 2000, net: 1950, totalAmount: 10, currency: "AED", brand: "Golden", size: "Large", packing: 10 },
    { goodsName: "Pistachios", qty: 10, unit: "Bag", gross: null, net: null, totalAmount: 25, currency: "USD" },
  ],
  loads: [legacyLoad, uuidLoad],
  transfers: [{ entryKind: "goods_transfer", id: "gt-109", transferNo: "GT-TEST-109", date: "2026-11-24",
    destination: "Warehouse", warehouse: "Recorded Warehouse", goodsName: "Walnuts", qty: 20, unit: "Carton", status: "dispatched", reference: "Ref" }],
  sales: [{ id: "sale-103", saleNo: "SO-TEST-103", date: "2026-11-25", customer: "Recorded Customer", goodsName: "Walnuts",
    qty: 7, unit: "Carton", net: 20, amount: 35, currency: "AED", status: "completed", paymentStatus: "paid", deliveryStatus: "delivered", entrySerial: "SALE/DXB/1" }],
  serials: { superAdmin: "SA-9", country: "AE-9", branch: "DXB-9", entry: "E-9" },
  quantities: { original: null, loaded: null, transferred: null, sold: null, remaining: null },
  quantityGroups: [
    { unit: "Carton", original: 200, loaded: 40, transferred: 20, sold: 7, remaining: 193 },
    { unit: "Bag", original: 10, loaded: 0, transferred: 0, sold: null, remaining: null },
  ],
};

let response = detail;
let request: ReturnType<typeof vi.fn>;
const billQuery = new URLSearchParams({ kind: "bill", type: "local", id: billId }).toString();
const section = (id: string) => within(document.getElementById(id)!);

beforeEach(() => {
  vi.stubGlobal("React", React);
  view.query = billQuery;
  view.lang = "en";
  response = detail;
  request = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: { detail: response } }) }));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("print", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("warehouse bill detail page", () => {
  it("renders the bill, goods, loadings with their containers, sales, transfers and the three cards", async () => {
    render(<WarehouseRegisterViewPage />);
    const heading = await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    expect(heading.textContent).toContain("2026-11-20");
    expect(heading.textContent).toContain("SA-9");
    expect(section("goods").getByText("Pistachios")).toBeTruthy();
    expect(section("goods").getByText("Golden")).toBeTruthy();
    // two loading entries (different B/L), each expands to its container / truck rows
    expect(screen.getAllByTestId("wsrb-loading-row")).toHaveLength(2);
    expect(screen.queryAllByTestId("wsrb-loading-sub")).toHaveLength(0);
    fireEvent.click(section("loading").getAllByRole("button", { name: "Show containers / trucks" })[1]);
    const sub = screen.getAllByTestId("wsrb-loading-sub");
    expect(sub).toHaveLength(1);
    expect(within(sub[0]).getByText("CONT-2")).toBeTruthy();
    const loadView = new URL(within(sub[0]).getByRole("link", { name: "View" }).getAttribute("href")!, location.origin);
    expect(Object.fromEntries(loadView.searchParams)).toEqual({ kind: "loading", id: loadId, type: "local", billId });
    expect(section("transfers").getByRole("link", { name: "View" }).getAttribute("href")).toContain("kind=goods_transfer&id=gt-109");
    expect(section("sales").getByRole("link", { name: "View" }).getAttribute("href")).toContain("sale=sale-103");
    expect(section("sales").getByText("SALE/DXB/1")).toBeTruthy();
    // cards reconcile: 200 Carton purchased, 40 loaded (20 received), 7 sold, 193 remaining
    const cards = within(screen.getByTestId("wsrb-cards"));
    expect(cards.getByText("10 Bag · 200 Carton")).toBeTruthy();
    expect(cards.getAllByText("0 Bag · 20 Carton").length).toBe(2);
    expect(cards.getByText("10 Bag · 160 Carton")).toBeTruthy();
    expect(cards.getByText("10 Bag · 193 Carton")).toBeTruthy();
  });

  it("puts Print, PDF, invoice template, refresh, open bill and open loading in the ⋮ menu and prints through the shared preview", async () => {
    render(<WarehouseRegisterViewPage />);
    await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    fireEvent.click(screen.getByTestId("wsrb-more"));
    expect(screen.getByRole("link", { name: "Open bill" }).getAttribute("href")).toBe(`/dashboard/purchase/local-purchase/${billId}`);
    expect(screen.getByRole("link", { name: "Open loading" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Invoice template" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    const state = printStore.getState();
    expect(state.isOpen).toBe(true);
    expect(state.htmlContent).toContain("size: A4 portrait");
    expect(state.htmlContent).toContain("LP-UNIT-380");
    expect(state.rebuild?.({ lang: "ur", orientation: "portrait" })).toContain('dir="rtl"');
    printStore.closePrint();
  });

  it.each([
    ["en", "ltr", "Transfer history", "No entries found."],
    ["ur", "rtl", "ٹرانسفر کی تاریخ", "کوئی اندراج نہیں ملا۔"],
    ["ar", "rtl", "سجل التحويلات", "لم يتم العثور على قيود."],
    ["fa", "rtl", "تاریخچه انتقال", "هیچ ثبتی یافت نشد."],
    ["ps", "rtl", "د لېږد تاریخچه", "هیڅ ثبت ونه موندل شو."],
  ])("shows a localized empty transfer history in %s", async (lang, direction, title, empty) => {
    view.lang = lang;
    response = { ...detail, transfers: [] };
    render(<WarehouseRegisterViewPage />);
    await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    expect(document.getElementById("transfers")!.closest("[dir]")?.getAttribute("dir")).toBe(direction);
    expect(section("transfers").getByText(title)).toBeTruthy();
    expect(section("transfers").getByText(empty)).toBeTruthy();
  });

  it("opens only the sale belonging to the fetched bill and prints only that entry", async () => {
    view.query += "&sale=sale-103&print=a4";
    const mounted = render(<WarehouseRegisterViewPage />);
    expect(await screen.findByRole("heading", { level: 1, name: /SO-TEST-103/ })).toBeTruthy();
    expect(document.getElementById("register-print-area")?.textContent).toContain("Recorded Customer");
    expect(document.getElementById("register-print-area")?.textContent).not.toContain("TRUCK-1");
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    view.query = billQuery + "&sale=another-bill-order&print=a4";
    mounted.rerender(<WarehouseRegisterViewPage />);
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it("forwards a historical loading token to the API with the original bill scope", async () => {
    const mounted = render(<WarehouseRegisterViewPage />);
    await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    fireEvent.click(section("loading").getAllByRole("button", { name: "Show containers / trucks" })[0]);
    const legacyRow = screen.getAllByTestId("wsrb-loading-sub")[0];
    const historical = new URL(within(legacyRow).getByRole("link", { name: "View" }).getAttribute("href")!, location.origin);
    expect(Object.fromEntries(historical.searchParams)).toEqual({ kind: "loading", id: legacyToken, type: "local", billId });
    view.query = historical.search.slice(1);
    request.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, data: {
      detail: { ...legacyLoad, kind: "loading", billType: "local", billId, purchaseNo: detail.purchaseNo, history: [],
        navigation: { previous: null, next: { kind: "loading", id: loadId, type: "local", billId } } },
    } }) });
    mounted.rerender(<WarehouseRegisterViewPage />);
    expect(await screen.findByRole("heading", { level: 1, name: /LL-OLD-17/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /PRINT A5/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /NEXT ENTRY/ }).getAttribute("href")).toContain(loadId);
    expect(request.mock.calls[1]?.[0]).toContain(`kind=loading&id=${legacyToken}&lang=en&type=local&billId=${billId}`);
  });
});
