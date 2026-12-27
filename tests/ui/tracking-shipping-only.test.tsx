import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as any, calls: [] as string[], sent: [] as any[] }));
class Stop extends Error { constructor(public kind: string, public to = "") { super(`${kind} ${to}`); } }
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Stop("redirect", to); },
  forbidden: () => { throw new Stop("forbidden"); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => "/dashboard/tracking", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => state.session }));
vi.mock("@/lib/hooks/use-branch-user-context", () => ({ useBranchUserContext: () => ({ context: { isSuperAdmin: true, roles: ["super_admin"] } }) }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
const language = { lang: "en", dir: "ltr", isRtl: false, textStart: "text-left", textEnd: "text-right", t: (_k: string, f: string) => f, tGlobal: (_k: string, f: string) => f };
vi.mock("@/lib/i18n/use-erp-screen", () => ({ useErpScreen: () => language }));
vi.mock("@/components/reports/journal-print-button", () => ({ JournalPrintButton: () => null }));

import TrackingPage from "@/app/dashboard/tracking/page";
import ShippingLineTrackingPage from "@/app/dashboard/shipping-line/tracking/page";
import { entryLine, orderLine } from "@/lib/shipping/tracking-lines";
import BusinessTrackingPage from "@/app/dashboard/purchase/shipment-tracking/page";

const login = (domains: string[], permissions: string[], extra: Record<string, unknown> = {}) => ({ isSuperAdmin: false, roles: ["staff_user"], permissions, operationalDomains: domains, canViewFinancials: true, ...extra });
const superAdmin = login(["business", "shipping"], ["*:*"], { isSuperAdmin: true, roles: ["super_admin"] });
const open = (params: Record<string, string> = {}) => TrackingPage({ searchParams: Promise.resolve(params) });
const stopped = (params?: Record<string, string>) => open(params).then(() => null, (e) => { if (e instanceof Stop) return { kind: e.kind, to: e.to }; throw e; });

const order = (id: string, over: any = {}) => orderLine({ id, order_no: `CO-${id}`, customer_name: "Ahmad", created_at: "2026-12-20", transport_mode: "by_sea", loading_country_name: "UAE", loading_place: "Dubai", exit_border_port_name: "Jebel Ali", receiving_country_name: "Pakistan", receiving_place: "Lahore", entry_border_port_name: "Karachi Port", loading_customs_required: false, receiving_customs_required: false, branch_name: "Dubai Branch", branch_country: "UAE", ...over }, [], over.entries ?? [], over.positions ?? []);
const at = (place: string, code: any) => ({ id: place, at: "2026-12-26T10:00:00.000Z", place, code, note: "Gate 2", by: "Ali", eta: "" });
const truck = entryLine({ id: "t1", bl_number: "CMR-9", container_number: "TKR-55", shipping_line_name: "Fast", loading_port: "Quetta", discharge_port: "Kandahar", shipment_status: "delivered", created_at: "2026-12-19", report_payload: { shippingType: "By Road", exporter: "Seller", transport: { driverName: "Karim" } } });
const sea = { id: "e", bl_number: "MSC-771", vessel_name: "MSC Anna", container_number: "MSCU1", shipment_status: "in_transit", report_payload: { shippingType: "By Sea" } };
const running = order("2", { entries: [sea], positions: [at("Karachi Port", "arrived")] }), lines = [order("1").line, running.line, truck.line];
const board = { rows: lines, total: 3, counts: { all: 3, by_sea: 2, by_road: 1, by_air: 0, by_rail: 0 }, tones: { red: 1, yellow: 1, done: 1 } };
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.calls = []; state.sent = [];
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: any, init?: any) => {
    const u = String(url); state.calls.push(u);
    if (init?.method === "POST") state.sent.push([u, JSON.parse(init.body)]);
    const data = u.includes("view=board") ? (u.includes("/tracking/list") ? board : { ...running, canWrite: true, messages: [{ id: "m", at: "2026-12-26T10:00:00.000Z", by: "Ali", position: at("Karachi Port", "arrived") }] }) : u.includes("/tracking/list") ? { total: 0, rows: [] } : u.includes("/lane/tracking") ? { rows: [], cut: false } : null;
    return new Response(JSON.stringify({ ok: true, success: true, data: u.includes("customer-order") ? [] : data }), { headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

for (const [name, session] of Object.entries({
  "Super Admin": superAdmin,
  "a both-domain login": login(["both"], ["purchases:read", "purchase_logistics:read", "shipping_records:read"]),
  "a shipping login": login(["shipping"], ["shipping_records:read"]),
})) {
  it(`${name}: only shipping records are requested, no business load panel, title bar first`, async () => {
    state.session = session;
    const { container } = render(await open());
    await screen.findByText("CO-1");
    expect(screen.queryByTestId("purchase-load-tracking")).toBeNull();
    expect(state.calls.some((u) => u.includes("/purchases/"))).toBe(false);
    const tracking = state.calls.filter((u) => u.includes("/api/erp/tracking/list"));
    expect(tracking.length).toBeGreaterThan(0);
    for (const u of tracking) expect(new URL(u, "http://localhost").searchParams.get("domain")).toBe("shipping");
    const page = screen.getByTestId("shipping-tracking");
    expect(container.firstElementChild?.firstElementChild).toBe(page);
    expect(page.firstElementChild).toBe(screen.getByTestId("clearing-band"));
  });
}

it("not started red, running yellow, finished plain and last; each line says where it is and what comes next", async () => {
  state.session = superAdmin;
  render(await open());
  await screen.findByText("CO-1");
  const rows = screen.getAllByTestId("track-row");
  expect(rows.map((r) => r.dataset.tone).sort()).toEqual(["done", "red", "yellow"]);
  const line = screen.getByText("CO-2").closest("tr")!;
  expect(within(line).getByTestId("now-cell").textContent).toContain("Karachi Port");
  expect(line.textContent).toContain("MSC-771"); expect(line.textContent).toContain("MSC Anna"); expect(line.textContent).toContain("Lahore");
  // a cell has two lines at most
  for (const cell of rows.flatMap((r) => [...r.querySelectorAll("td")])) expect(cell.querySelectorAll("span.block.text-\\[10\\.5px\\]").length).toBeLessThanOrEqual(1);
  expect(screen.getByTestId("way-by_sea").textContent).toContain("2");
  fireEvent.click(screen.getByTestId("way-by_road"));
  await waitFor(() => expect(state.calls.some((u) => u.includes("mode=by_road"))).toBe(true));
});

it("opens a line: route, messages, and a new position with place, time and note", async () => {
  state.session = superAdmin;
  render(await open());
  fireEvent.click(await screen.findByText("CO-2"));
  const form = await screen.findByTestId("position-form");
  expect(within(screen.getByTestId("step-list")).getAllByRole("listitem")).toHaveLength(6);
  expect(screen.getByTestId("track-messages").textContent).toContain("Gate 2");
  fireEvent.submit(form); expect((await screen.findByRole("alert")).textContent).toBe("Write the place."); expect(state.sent).toEqual([]);
  fireEvent.change(within(form).getByLabelText("Place"), { target: { value: " Chaman " } });
  fireEvent.change(within(form).getByLabelText("Note"), { target: { value: "Waiting" } });
  fireEvent.submit(form);
  await waitFor(() => expect(state.sent).toHaveLength(1));
  expect(state.sent[0][0]).toBe("/api/erp/tracking/2/events"); expect(state.sent[0][1].position).toMatchObject({ code: "transshipment", place: "Chaman", note: "Waiting" });
});

it("the Shipping Line page has one blue bar; the orders for the bill desks open under it", async () => {
  state.session = superAdmin;
  const { container } = render(await ShippingLineTrackingPage({ searchParams: Promise.resolve({ type: "vessel" }) }));
  await screen.findByText("CO-1");
  expect(state.calls.some((u) => u.includes("mode=by_sea"))).toBe(true);
  fireEvent.click(screen.getByTestId("way-bills"));
  await screen.findByTestId("order-tracking-desk");
  expect(screen.queryByTestId("track-row")).toBeNull();
  expect(container.querySelectorAll("h1")).toHaveLength(1); expect(container.querySelectorAll('input[type="search"]')).toHaveLength(0);
});

it("sends an old load link to the business page with the same parameters", async () => {
  state.session = superAdmin;
  expect(await stopped({ purchaseLaneId: "lane-1", id: "x" })).toEqual({ kind: "redirect", to: "/dashboard/purchase/shipment-tracking?purchaseLaneId=lane-1&id=x" });
});

it("sends a Business-only login to the business page, which renders for it and does not send it back", async () => {
  state.session = login(["business"], ["dashboard:read", "purchases:read"]);
  expect(await stopped()).toEqual({ kind: "redirect", to: "/dashboard/purchase/shipment-tracking" });
  render(await BusinessTrackingPage({ searchParams: Promise.resolve({}) }));
  const loads = await screen.findByTestId("purchase-load-tracking");
  // the business page is one list of the business loads; the register of the shipping side is not read by the browser at all
  await waitFor(() => expect(state.calls.some((u) => u.includes("/api/erp/purchases/lane/tracking"))).toBe(true));
  expect(state.calls.some((u) => u.includes("/api/erp/tracking/"))).toBe(false);
  expect(loads.querySelectorAll("[data-testid=clearing-band]")).toHaveLength(1);
});

it("refuses a Business-only login that may not open the business page, and never widens a shipping login", async () => {
  state.session = login(["business"], ["dashboard:read"]);
  expect(await stopped()).toEqual({ kind: "forbidden", to: "" });
  state.session = login(["shipping"], ["shipping_records:read", "purchases:read"]);
  expect(await stopped({ purchaseLaneId: "lane-1" })).toBeNull();
});
