// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
const uuidLoad = { ...legacyLoad, id: loadId, loadingNo: "LL-UUID-18", linkable: true };
const detail: BillDetail = {
  kind: "bill", billType: "local", id: billId, purchaseNo: "LP-UNIT-380", purchaseDate: "2026-11-20", manualNo: "M-20",
  supplier: "Recorded Supplier", purchaseAccount: "Registered Purchase", salesAccount: "Registered Sales", country: "UAE", branch: "Dubai",
  currency: "AED", exchangeRate: 1, totalAmount: 10, paymentType: "credit", status: "posted", paymentStatus: "unpaid",
  goods: [
    { goodsName: "Walnuts", qty: 200, unit: "Carton", gross: 2000, net: 1950, totalAmount: 10, currency: "AED" },
    { goodsName: "Pistachios", qty: 10, unit: "Bag", gross: null, net: null, totalAmount: 25, currency: "USD" },
  ],
  loads: [legacyLoad, uuidLoad],
  transfers: [{ entryKind: "goods_transfer", id: "gt-109", transferNo: "GT-TEST-109", date: "2026-11-24",
    destination: "Warehouse", warehouse: "Recorded Warehouse", goodsName: "Walnuts", qty: 20, unit: "Carton", status: "dispatched", reference: "Ref" }],
  sales: [{ id: "sale-103", saleNo: "SO-TEST-103", date: "2026-11-25", customer: "Recorded Customer", goodsName: "Walnuts",
    qty: 7, unit: "Carton", net: 20, amount: 35, currency: "AED", status: "completed", paymentStatus: "paid", deliveryStatus: "delivered" }],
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
  it("renders the existing bill, all five flow destinations, scoped entries, and row actions", async () => {
    render(<WarehouseRegisterViewPage />);
    const heading = await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    expect(heading).toBeTruthy();
    const nav = screen.getByRole("navigation");
    expect(within(nav).getAllByRole("link").map((anchor) => anchor.getAttribute("href")))
      .toEqual(["#bill-details", "#loading", "#transfers", "#sales", "#remaining"]);
    expect(section("loading").getByText("LL-OLD-17", { selector: "td" })).toBeTruthy();
    expect(section("loading").getAllByText("TRUCK-1").length).toBeGreaterThan(0);
    const currentLoad = section("loading").getByText("LL-UUID-18", { selector: "td" }).closest("tr")!;
    const loadView = new URL(within(currentLoad).getByRole("link", { name: "VIEW" }).getAttribute("href")!, location.origin);
    expect(Object.fromEntries(loadView.searchParams)).toEqual({ kind: "loading", id: loadId, type: "local", billId });
    expect(section("transfers").getByRole("link", { name: "PRINT" }).getAttribute("href")).toContain("kind=goods_transfer&id=gt-109&print=a4");
    expect(section("sales").getByRole("link", { name: "VIEW" }).getAttribute("href")).toContain("sale=sale-103");
    expect(section("remaining").getByText("193")).toBeTruthy();
    expect(section("remaining").getByText("Bag")).toBeTruthy();
    expect(section("remaining").getAllByText("—")).toHaveLength(2);
    expect(document.getElementById("wbp-print-root")?.textContent).toContain("200 Carton / 10 Bag");
    expect(document.getElementById("wbp-print-root")?.textContent).toContain("10.00 AED / 25.00 USD");
    expect(document.getElementById("wbp-print-root")?.textContent).not.toContain("210");
  });

  it.each([
    ["en", "ltr", "TRANSFER", "NO ENTRIES FOUND"],
    ["ur", "rtl", "منتقلی", "کوئی اندراج نہیں ملا"],
    ["ar", "rtl", "تحويل", "لم يتم العثور على إدخالات"],
    ["fa", "rtl", "انتقال", "هیچ ورودی یافت نشد"],
    ["ps", "rtl", "لیږد", "هیڅ ننوتنه ونه موندل شوه"],
  ])("shows a localized empty transfer history and navigation in %s", async (lang, direction, transfer, empty) => {
    view.lang = lang;
    response = { ...detail, transfers: [] };
    render(<WarehouseRegisterViewPage />);
    await screen.findByRole("heading", { level: 1, name: /LP-UNIT-380/ });
    expect(screen.getByRole("navigation").closest("[dir]")?.getAttribute("dir")).toBe(direction);
    expect(within(screen.getByRole("navigation")).getByRole("link", { name: new RegExp(transfer) })).toBeTruthy();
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
    const legacyRow = section("loading").getByText("LL-OLD-17", { selector: "td" }).closest("tr")!;
    const historical = new URL(within(legacyRow).getByRole("link", { name: "VIEW" }).getAttribute("href")!, location.origin);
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
