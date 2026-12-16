import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
import { ReportsCenter } from "@/features/reports/components/reports-center";
import { ReportsCenterNav } from "@/features/reports/components/reports-center-nav";

const B = "11111111-1111-4111-8111-111111111111", U = "22222222-2222-4222-8222-222222222222";
const row = { key: "purchase_orders:x", serial: 1, date: "2026-12-14", createdAt: "2026-12-14T08:30:00Z", domain: "business", type: "purchase_booking", entryNo: "AE-001-0007", referenceNo: "01", party: "Al Ras", countryName: "United Arab Emirates", branchName: "Dubai City Branch", userName: "Maker", currency: "PKR", amount: 100, balance: 0, status: "pending", counted: true, blNumber: "", container: "", truck: "", shipment: "", clearingStatus: "", vessel: "", port: "", paymentMode: "", source: { table: "purchase_orders", id: "x" }, serials: { global: "G-1", country: "C-2", branch: "B-3", entry: "E-4" } };
const data = { domain: "business", rows: [row], total: 1, page: 1, pageSize: 25, grand: [{ currency: "PKR", count: 1, amount: 100, balance: 0 }], totals: [], countsByType: {}, daily: { day: "2026-12-14", total: 1, grand: [{ currency: "PKR", count: 1, amount: 100, balance: 0 }], countsByType: { purchase_booking: 1 } }, truncated: false, statuses: ["pending"], currencies: ["PKR"], paymentModes: [],
  types: [{ key: "purchase_booking", labelKey: "rc.type.purchase_booking", fallback: "Purchase Booking" }], options: { countries: [], mainBranches: [], cityBranches: [{ id: B, name: "Dubai City Branch", countryId: "c", mainBranchId: null }], users: [{ id: U, name: "Maker", code: "" }] },
  viewer: { id: "v", name: "Admin", roles: ["country_admin"], level: "country", scopeLabel: "", domains: { business: true, shipping: false }, assigned: { countries: ["United Arab Emirates"], mainBranches: [], cityBranches: [] } } };
let urls: string[] = [];
beforeEach(() => { urls = []; vi.stubGlobal("React", React); vi.stubGlobal("fetch", vi.fn(async (u: string) => { urls.push(String(u)); return { ok: true, status: 200, json: async () => ({ ok: true, data }) }; })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const nav = <ReportsCenterNav lang="en" activeKey="branch" items={[{ key: "branch", href: "/b", labelKey: "rc.nav.branch", fallback: "Branch Reports" }, { key: "center", href: "/c", labelKey: "rc.nav.center", fallback: "Reports Center" }]} />;

it("three cards, the report list in one button, and filters that work as soon as they are chosen", async () => {
  render(<ReportsCenter lang="en" nav={nav} />);
  await screen.findByTestId("rc-row");
  expect(screen.getByTestId("rc-cards").children).toHaveLength(3);
  expect(screen.queryByTestId("rc-nav-center")).toBeNull();
  fireEvent.click(screen.getByTestId("rc-nav-toggle")); expect(screen.getByTestId("rc-nav-center")).toBeTruthy();
  expect(screen.queryByTestId("rc-filters")).toBeNull();
  fireEvent.click(screen.getByTestId("rc-filters-toggle"));
  await act(async () => { fireEvent.change(screen.getByTestId("rc-user"), { target: { value: U } }); });
  await waitFor(() => expect(urls.at(-1)).toContain(`userId=${U}`));
  expect(screen.getByTestId("rc-active").textContent).toContain("Maker");
  await act(async () => { fireEvent.click(screen.getByTestId("rc-reset")); });
  await waitFor(() => expect(urls.at(-1)).not.toContain("userId"));
});

it("each row shows the user and one serial; pointing at it shows all four; a click on the branch keeps only that branch", async () => {
  render(<ReportsCenter lang="en" nav={nav} />);
  const r = await screen.findByTestId("rc-row");
  expect(r.textContent).toContain("Maker"); expect(r.textContent).not.toContain("United Arab Emirates");
  expect(screen.getByTestId("rc-serial").textContent).toBe("B-3");
  fireEvent.mouseEnter(screen.getByTestId("rc-serial"));
  for (const v of ["G-1", "C-2", "B-3", "E-4"]) expect(screen.getByTestId("rc-serials").textContent).toContain(v);
  await act(async () => { fireEvent.click(screen.getByTestId("rc-branch")); });
  await waitFor(() => expect(urls.at(-1)).toContain(`branchId=${B}`));
});
