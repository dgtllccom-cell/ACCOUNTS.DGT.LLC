// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ session: null as any, queries: [] as string[], order: null as any, handover: null as any }));

/** Minimal tagged-template double: nested fragments are flattened into the SQL text of the query that is awaited. */
function fakeSql(strings: TemplateStringsArray | unknown[], ...values: any[]): any {
  if (!("raw" in (strings as any))) return { text: "(list)" };
  const text = (strings as string[]).reduce((out, part, i) => out + part + (i < values.length ? (values[i]?.text ?? "?") : ""), "");
  return {
    text,
    then: (ok: any, fail: any) => {
      state.queries.push(text);
      let rows: any[] = [];
      if (/FROM public\.clearing_customer_orders\s+WHERE/i.test(text) && state.order) rows = [state.order];
      if (/FROM public\.business_shipping_handovers h\s+WHERE/i.test(text) && state.handover) rows = [state.handover];
      return Promise.resolve(rows).then(ok, fail);
    },
  };
}
fakeSql.unsafe = (text: string) => ({ text });

vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => state.session, ErpAuthError: class extends Error {} }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: async (run: any) => run(fakeSql) }));

import { GET as list } from "@/app/api/erp/tracking/list/route";
import { GET as search } from "@/app/api/erp/tracking/search/route";
import { GET as summary } from "@/app/api/erp/tracking/summary/route";
import { GET as detail } from "@/app/api/erp/tracking/[id]/route";
import { GET as businessLoads } from "@/app/api/erp/purchases/lane/tracking/route";
import { shipmentTrackingService } from "@/lib/services/shipment-tracking-service";
import { effectiveTrackingDomain, isBusinessTrackingLogin } from "@/lib/api/tracking-access";

const login = (domains: string[], extra: Record<string, unknown> = {}) => ({
  isSuperAdmin: false, userId: "u", roles: ["staff_user"], permissions: ["dashboard:read", "purchases:read", "shipping_records:read", "shipping_records:update"],
  countryIds: [], countryBranchIds: [], cityBranchIds: ["chaman"], clearingAgentIds: [], assignments: [], operationalDomains: domains, ...extra,
});
const superAdmin = { ...login(["business", "shipping"]), isSuperAdmin: true, roles: ["super_admin"] };
const req = (path: string) => new NextRequest(`http://localhost/api/erp/${path}`);
const HANDOVER_ONLY = "EXISTS (SELECT 1 FROM public.business_shipping_handovers dh WHERE dh.shipping_request_id = o.id";
const orderQueries = () => state.queries.filter((q) => q.includes("clearing_customer_orders o"));

beforeEach(() => { state.queries = []; state.order = null; state.handover = null; });

describe("tracking API domains", () => {
  const routes = { list, search, summary } as const;
  for (const name of ["list", "search", "summary"] as const) {
    it(`${name}: a Business-only login gets handed-over shipments only, even when it asks for shipping`, async () => {
      state.session = login(["business"]);
      for (const asked of ["shipping", "both", "business"]) {
        state.queries = [];
        expect((await routes[name](req(`tracking/${name}?domain=${asked}`))).status).toBe(200);
        expect(orderQueries().length).toBeGreaterThan(0);
        for (const q of orderQueries()) expect(q).toContain(HANDOVER_ONLY);
      }
    });
    it(`${name}: domain=shipping reads the shipping register and never a business load table`, async () => {
      for (const s of [superAdmin, login(["shipping"]), login(["both"])]) {
        state.session = s; state.queries = [];
        expect((await routes[name](req(`tracking/${name}?domain=shipping`))).status).toBe(200);
        expect(orderQueries().length).toBeGreaterThan(0);
        for (const q of state.queries) {
          expect(q).not.toMatch(/purchase_lane_loads|purchase_loading_records|sales_loading_records|purchase_orders|sales_orders/);
          expect(q).not.toContain(HANDOVER_ONLY);
        }
      }
    });
  }

  it("detail: a Business-only login gets 404 for a shipment that is not from a Business handover", async () => {
    state.order = { id: "o1", order_no: "CO-1", city_branch_id: "chaman" };
    const open = () => detail(req("tracking/CO-1?domain=shipping"), { params: Promise.resolve({ id: "CO-1" }) });
    state.session = login(["business"]);
    expect((await open()).status).toBe(404);
    state.handover = { id: "h1", handover_no: "HND-1" };
    expect((await open()).status).toBe(200);
    state.handover = null; state.session = login(["shipping"]);
    expect((await open()).status).toBe(200);
  });

  it("events: a Business-only login cannot write to a shipment it cannot see", async () => {
    await expect(shipmentTrackingService.recordTrackingEvent({ orderId: "o1", eventCode: "gate_in" }, login(["business"]) as any)).rejects.toThrow("Shipment not found");
    expect(state.queries).toHaveLength(1);
    expect(state.queries[0]).toContain(HANDOVER_ONLY);
  });

  it("a Shipping-only login is refused the business loads feed before any database access", async () => {
    state.session = login(["shipping"], { permissions: ["purchases:read", "purchase_logistics:read"] });
    expect((await businessLoads(req("purchases/lane/tracking"))).status).toBe(403);
    expect(state.queries).toEqual([]);
    // the operational permission alone must not be a way round it
    state.session = login(["shipping"], { permissions: ["purchase_logistics:read"] });
    expect((await businessLoads(req("purchases/lane/tracking"))).status).toBe(403);
    expect(state.queries).toEqual([]);
  });

  it("an agent saved without a domain stays a shipping login; one-domain logins are capped to their side", () => {
    expect(isBusinessTrackingLogin(login(["business"], { roles: ["agent_user"] }) as any)).toBe(false);
    expect(isBusinessTrackingLogin(login(["business"], { isShippingScoped: true }) as any)).toBe(false);
    expect(effectiveTrackingDomain(login(["shipping"]) as any, "business")).toBe("shipping");
    expect(effectiveTrackingDomain(login(["business"]) as any, "shipping")).toBe("business");
    expect(effectiveTrackingDomain(superAdmin as any, "shipping")).toBe("shipping");
  });
});
