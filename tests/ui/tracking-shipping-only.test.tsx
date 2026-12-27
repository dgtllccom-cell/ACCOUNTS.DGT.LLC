import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as any, calls: [] as string[] }));
class Stop extends Error { constructor(public kind: string, public to = "") { super(`${kind} ${to}`); } }
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Stop("redirect", to); },
  forbidden: () => { throw new Stop("forbidden"); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => "/dashboard/tracking", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => state.session }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
const language = { lang: "en", dir: "ltr", isRtl: false, textStart: "text-left", textEnd: "text-right", t: (_k: string, f: string) => f, tGlobal: (_k: string, f: string) => f };
vi.mock("@/lib/i18n/use-erp-screen", () => ({ useErpScreen: () => language }));
vi.mock("@/components/reports/journal-print-button", () => ({ JournalPrintButton: () => null }));

import TrackingPage from "@/app/dashboard/tracking/page";
import BusinessTrackingPage from "@/app/dashboard/purchase/shipment-tracking/page";

const login = (domains: string[], permissions: string[], extra: Record<string, unknown> = {}) => ({ isSuperAdmin: false, roles: ["staff_user"], permissions, operationalDomains: domains, canViewFinancials: true, ...extra });
const superAdmin = login(["business", "shipping"], ["*:*"], { isSuperAdmin: true, roles: ["super_admin"] });
const open = (params: Record<string, string> = {}) => TrackingPage({ searchParams: Promise.resolve(params) });
const stopped = (params?: Record<string, string>) => open(params).then(() => null, (e) => { if (e instanceof Stop) return { kind: e.kind, to: e.to }; throw e; });

const shipment = (id: string, currentStage: string) => ({ id, orderNo: `CO-${id}`, customerName: "C", currentStage, blNumber: "—", containerNumber: "—", truckNumber: "—", shippingLine: "—", vesselVoyage: "—", from: "A", to: "B", transportMode: "by_sea", legCount: 1, legModes: ["by_sea"], currentLocation: "—", eta: null });
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.calls = [];
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: any) => {
    state.calls.push(String(url));
    const data = String(url).includes("/tracking/list") ? { total: 3, rows: [shipment("1", "booking"), shipment("2", "shipment_bl"), shipment("3", "completed")] } : String(url).includes("/lane/tracking") ? { rows: [], cut: false } : null;
    return new Response(JSON.stringify({ ok: true, data }), { headers: { "content-type": "application/json" } });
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
    const tracking = state.calls.filter((u) => u.includes("/api/erp/tracking/"));
    expect(tracking.length).toBeGreaterThan(0);
    for (const u of tracking) expect(new URL(u, "http://localhost").searchParams.get("domain")).toBe("shipping");
    expect(container.querySelector("[data-shtrk-root]")?.firstElementChild).toBe(screen.getByTestId("demo-top"));
    expect(container.firstElementChild?.firstElementChild).toBe(container.querySelector("[data-shtrk-root]"));
  });
}

it("shows not started red, running amber, finished green", async () => {
  state.session = superAdmin;
  render(await open());
  const pill = async (order: string) => ((await screen.findByText(order)).closest("tr")!.querySelector(".rounded-full") as HTMLElement).className;
  expect(await pill("CO-1")).toContain("bg-rose-500");
  expect(await pill("CO-2")).toContain("bg-amber-500");
  expect(await pill("CO-3")).toContain("bg-emerald-500");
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
