import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ lang: "en", calls: [] as Array<{ url: string; method: string; body: any }>, fail: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => "/dashboard/purchase/shipment-tracking", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-erp-screen", async () => { const { t } = await import("@/lib/i18n/ui"); return { useErpScreen: () => ({ lang: state.lang, dir: state.lang === "en" ? "ltr" : "rtl", t: (_k: string, f: string) => f, tGlobal: (k: string, f: string) => t(state.lang, k, f) }) }; });
vi.mock("@/lib/hooks/use-branch-user-context", () => ({ useBranchUserContext: () => ({ context: { isSuperAdmin: false, roles: ["city_branch_admin"] }, loading: false, error: null }) }));
import { PurchaseLoadTracking } from "@/features/purchases/components/purchase-load-tracking";
import { buildLine, type RawLoad } from "@/lib/purchases/business-tracking";

const raw = (id: string, x: Partial<RawLoad>): RawLoad => ({ id, source: "booking", kind: "purchase", no: id, loadingNo: "LD-1", date: "2026-12-01", party: "Kabul Mill", goods: "Rice", qty: 1000, unit: "Bags", gross: 0, net: 0, way: "road", container: "", bl: "", seal: "", vessel: "", voyage: "", truck: "TKA-1", driver: "Khan", mobile: "", flight: "", awb: "", rail: "", carrier: "", from: "Quetta", to: "Dubai", stops: [], departure: "", eta: "", loadedBy: "Ali", left: false, arrivedOn: "", customs: "", customsOn: "", finished: false, finishedOn: "", finishedBy: "", finishedPlace: "", part: null, shift: null, lane: null, events: [], country: "UAE", branch: "Dubai", links: [{ key: "loading", href: "/dashboard/purchase/purchase-loading-records/1" }], orderId: "o", shipmentNo: "", ...x });
const today = "2026-12-27";
const rows = [
  buildLine(raw("DONE-1", { finished: true, finishedOn: "2026-12-20", finishedPlace: "Store A" }), today),
  buildLine(raw("SEA-1", { way: "sea", vessel: "MSC ANNA", container: "MSCU1234567", departure: "2026-12-20", eta: "2026-12-25" }), today),
  buildLine(raw("RED-1", { kind: "sale", source: "local_sale" }), today),
  buildLine(raw("AIR-1", { way: "air", flight: "EK 601" }), today)];
beforeEach(() => {
  Object.assign(state, { lang: "en", calls: [], fail: false }); vi.stubGlobal("React", React); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: any, init?: any) => {
    const method = init?.method ?? "GET"; state.calls.push({ url: String(url), method, body: init?.body ? JSON.parse(init.body) : null });
    if (state.fail) return new Response(JSON.stringify({ ok: false, error: { code: "X", message: "no" } }), { status: 500 });
    const params = new URL(String(url), "http://localhost").searchParams;
    const data = method === "PATCH" ? { result: {} } : params.has("line") || params.has("id") ? { line: rows[1], messages: [{ type: "lane_status_changed", at: "2026-12-20T10:00:00Z", by: "Naseeb", from: "loaded", to: "in_transit", place: "", note: "Left at noon" }], lane: { id: "lane-1", next: ["arrived"] } } : { rows, cut: false };
    return new Response(JSON.stringify({ ok: true, data }), { headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const nos = () => screen.getAllByTestId("load-row").map((r) => r.querySelector("[data-print-text]")!.textContent);

it("one bar, red first, complete last, counts on every way", async () => {
  const { container } = render(<PurchaseLoadTracking />);
  await screen.findAllByTestId("load-row");
  expect(nos()).toEqual(["RED-1", "AIR-1", "SEA-1", "DONE-1"]);
  expect(screen.getByTestId("way-all").textContent).toContain("4"); expect(screen.getByTestId("way-sea").textContent).toContain("1"); expect(screen.getByTestId("way-rail").textContent).toContain("0");
  expect(container.querySelectorAll("[data-testid=clearing-band]")).toHaveLength(1);
  expect(container.querySelectorAll("h1")).toHaveLength(1);
});
it("ways, kinds and colours filter together", async () => {
  render(<PurchaseLoadTracking />); await screen.findAllByTestId("load-row");
  fireEvent.click(screen.getByTestId("way-sea")); expect(nos()).toEqual(["SEA-1"]);
  fireEvent.click(screen.getByTestId("way-all")); fireEvent.change(screen.getByTestId("kind"), { target: { value: "sale" } }); expect(nos()).toEqual(["RED-1"]);
  expect(screen.getByTestId("way-sea").textContent).toContain("0");
  fireEvent.change(screen.getByTestId("kind"), { target: { value: "" } }); fireEvent.click(screen.getByTestId("tone-done")); expect(nos()).toEqual(["DONE-1"]);
});
it("search asks the server", async () => {
  render(<PurchaseLoadTracking />); await screen.findAllByTestId("load-row");
  fireEvent.change(screen.getByTestId("clearing-band-search"), { target: { value: "MSCU" } });
  await waitFor(() => expect(state.calls.some((c) => c.url.includes("q=MSCU"))).toBe(true));
});
it("opens a load with route, messages and pages, and saves the next step on the lane's own route", async () => {
  render(<PurchaseLoadTracking />); await screen.findAllByTestId("load-row");
  fireEvent.click(screen.getByText("SEA-1"));
  const view = await screen.findByTestId("load-view"); await within(view).findByTestId("step-list");
  expect(within(view).getByTestId("now").textContent).toBe("On the way");
  expect(within(view).getByTestId("messages").textContent).toMatch(/Step changed.*Loaded → In Transit.*Left at noon.*Naseeb/);
  expect(view.textContent).toContain("Nobody confirmed it");
  expect(within(view).getByText("Open the loading").closest("a")!.getAttribute("href")).toBe("/dashboard/purchase/purchase-loading-records/1");
  fireEvent.click(within(view).getByTestId("step-arrived"));
  await waitFor(() => expect(state.calls.find((c) => c.method === "PATCH")).toMatchObject({ url: "/api/erp/purchases/lane/lane-1", body: { action: "status", to: "arrived" } }));
});
it("an old link opens its load", async () => { render(<PurchaseLoadTracking laneId="lane-9" />); await screen.findByTestId("load-view"); expect(state.calls.some((c) => c.url.includes("id=lane-9"))).toBe(true); });
it("a failed read says so and does not claim that there is nothing", async () => { state.fail = true; render(<PurchaseLoadTracking />); expect((await screen.findByRole("alert")).textContent).toContain("could not be read"); expect(screen.queryByText(/No load yet/)).toBeNull(); });
for (const lang of ["ur", "ar", "fa", "ps"]) it(`${lang}: no English words of the page are left`, async () => {
  state.lang = lang; render(<PurchaseLoadTracking />); await screen.findAllByTestId("load-row");
  const text = screen.getByTestId("purchase-load-tracking").textContent!;
  for (const w of ["Business Tracking", "Not started", "Running", "Complete", "On the way", "Vessel", "Truck", "Train", "Departure", "Expected", "Left ", "Local Sale", "Next"]) expect(text).not.toContain(w);
});
