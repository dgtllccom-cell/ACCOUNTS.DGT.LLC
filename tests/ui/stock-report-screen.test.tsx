// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StockBalanceReport } from "@/features/stock-balance/components/stock-balance-report";

const { router, search } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }, search: new URLSearchParams("") }));
vi.mock("next/navigation", () => ({ useSearchParams: () => search, useRouter: () => router, usePathname: () => "/dashboard/purchase/stock/report" }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));

const perms = { view: true, add: true, edit: true, delete: true, print: true, export: true, money: true };
const qty = { byUnit: { Cartons: { qty: 10, gross: 100, net: 90 } }, qty: 10, gross: 100, net: 90, top: { unit: "Cartons", qty: 10, more: 0 } };
const cards = {
  purchase: qty, sales: qty, remaining: { ...qty, reserved: 0, inTransit: 0 }, treatment: { received: 0, treated: 0, pending: 0, untreated: 0, loss: 0 }, lots: { lots: 1, entries: 1, bills: 1 },
  payment: { total: 900, paid: 0, pending: 900, currency: "USD", mixed: true, more: 2, byCurrency: { USD: { total: 900, paid: 0, pending: 900 }, AED: { total: 800, paid: 1, pending: 799 }, PKR: { total: 700, paid: 200, pending: 500 } } },
};
let urls: string[] = [];
const serve = (p = perms) => vi.stubGlobal("fetch", vi.fn(async (u: string) => {
  urls.push(u);
  const data = u.includes("/filters") ? { countries: [], branches: [], cities: [], companies: [], warehouses: [], perms: p }
    : { view: new URL(u, "http://x").searchParams.get("view"), cards, perms: p, rows: [], unlinkedSalesCount: 0, pagination: { page: 1, limit: 100, totalRecords: 0, totalPages: 1 } };
  return { ok: true, status: 200, json: async () => ({ ok: true, data }) };
}));
beforeEach(() => { vi.stubGlobal("React", React); urls = []; serve(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows every currency in the payment total, PKR first, never added together", async () => {
  render(<StockBalanceReport />);
  const text = (await waitFor(() => { const el = document.getElementById("sbr-card-payment"); if (!el) throw new Error("not yet"); return el; })).textContent!;
  const at = ["700", "800", "900"].map((n) => text.indexOf(n));
  expect(at.every((i) => i >= 0) && at[0] < at[1] && at[1] < at[2]).toBe(true);
  expect(text).toContain("Paid 200");
  expect(text).not.toContain("2,400");
});

it("report switcher holds the five tabs, the Filter button opens Search & Filters, and search sends one search word", async () => {
  render(<StockBalanceReport />);
  await waitFor(() => expect(document.getElementById("sbr-card-payment")).toBeTruthy());
  expect(screen.queryByTestId("sbr-filter-panel")).toBeNull();
  expect(screen.queryByTestId("sbr-lang-ur")).toBeNull();
  // three cards on top
  expect(screen.getByTestId("sbr-cards").querySelectorAll("section")).toHaveLength(3);
  expect(screen.getByTestId("sbr-card-stock")).toBeTruthy();
  expect(screen.getByTestId("sbr-card-pay")).toBeTruthy();
  expect(screen.getByTestId("sbr-card-role")).toBeTruthy();
  // filter panel (no session → branch view: no country / branch / city selectors)
  fireEvent.click(screen.getByTestId("sbr-filter-toggle"));
  const panel = screen.getByTestId("sbr-filter-panel");
  expect(panel.querySelector("[data-testid='sbr-f-country']")).toBeNull();
  for (const id of ["sbr-f-status", "sbr-f-company", "sbr-f-warehouse", "sbr-f-type", "sbr-f-search"]) expect(panel.querySelector(`[data-testid='${id}']`)).toBeTruthy();
  fireEvent.click(screen.getByTestId("sbr-q-available"));
  fireEvent.click(screen.getByTestId("sbr-apply"));
  await waitFor(() => expect(urls.some((u) => u.includes("status=available"))).toBe(true));
  expect(screen.queryByTestId("sbr-filter-panel")).toBeNull();
  // the five reports
  fireEvent.click(screen.getByTestId("sbr-tabs-toggle"));
  for (const k of ["bills", "sales", "stock", "payments", "treatments"]) expect(screen.getByTestId(`sbr-tab-${k}`)).toBeTruthy();
  fireEvent.click(screen.getByTestId("sbr-tab-sales"));
  await waitFor(() => expect(urls.some((u) => u.includes("view=sales"))).toBe(true));
  expect(screen.queryByTestId("sbr-tabs")).toBeNull();
  fireEvent.change(screen.getByTestId("sbr-search"), { target: { value: "almond" } });
  fireEvent.submit(screen.getByTestId("sbr-search").closest("form")!);
  await waitFor(() => expect(urls.some((u) => u.includes("search=almond"))).toBe(true));
});

it("super admin filter shows country, branch and city; ⚙ Columns hides a column and remembers it", async () => {
  window.localStorage.clear();
  render(<StockBalanceReport session={{ email: "a@b.c", isSuperAdmin: true }} />);
  await waitFor(() => expect(document.getElementById("sbr-card-payment")).toBeTruthy());
  expect(screen.getByTestId("stock-balance-report").getAttribute("data-level")).toBe("super");
  fireEvent.click(screen.getByTestId("sbr-filter-toggle"));
  for (const id of ["sbr-f-country", "sbr-f-branch", "sbr-f-city"]) expect(screen.getByTestId(id)).toBeTruthy();
  fireEvent.click(screen.getByTestId("sbr-filter-backdrop"));
  fireEvent.click(screen.getByTestId("sbr-cols-bills"));
  fireEvent.click(screen.getByTestId("sbr-cols-bills-origin"));
  const heads = [...screen.getByTestId("sbr-bills-table").querySelectorAll("th")].map((h) => h.textContent);
  expect(heads).not.toContain("Origin Country");
  expect(heads).toContain("Purchase Bill");
  expect(window.localStorage.getItem("erp_cols:sbr:bills:a@b.c")).toContain("origin");
});

it("⋮ offers print, PDF and Excel only with the permission", async () => {
  serve({ ...perms, print: false, export: false });
  render(<StockBalanceReport />);
  await waitFor(() => expect(document.getElementById("sbr-card-payment")).toBeTruthy());
  fireEvent.click(screen.getByTestId("sbr-menu"));
  expect(screen.getByTestId("sbr-refresh")).toBeTruthy();
  for (const id of ["sbr-print", "sbr-pdf", "sbr-excel"]) expect(screen.queryByTestId(id)).toBeNull();
});
