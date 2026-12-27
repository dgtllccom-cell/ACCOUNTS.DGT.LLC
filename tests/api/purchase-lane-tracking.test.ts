// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const state = vi.hoisted(() => ({ session: null as any, list: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ ErpAuthError: class extends Error {}, requireErpSession: async () => state.session }));
vi.mock("@/lib/services/business-tracking-service", async (own) => ({ ...(await own<typeof import("@/lib/services/business-tracking-service")>()), listBusinessTracking: state.list, readBusinessTracking: state.read }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
import { GET } from "@/app/api/erp/purchases/lane/tracking/route";
const get = (q = "") => GET(new NextRequest(`http://localhost/api/erp/purchases/lane/tracking${q}`));
const ID = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  state.list.mockReset().mockResolvedValue({ rows: [], cut: false }); state.read.mockReset().mockResolvedValue(null);
  state.session = { isSuperAdmin: false, roles: ["staff_user"], permissions: ["purchase_logistics:read"], countryIds: ["pk"], cityBranchIds: ["chaman"], countryBranchIds: ["pk-main"], assignments: [], operationalDomains: ["business"] };
});
it("requires a loading permission before anything is read", async () => { state.session.permissions = ["reports:read"]; expect((await get()).status).toBe(403); expect(state.list).not.toHaveBeenCalled(); });
it("refuses a shipping login, whatever permission it holds", async () => {
  Object.assign(state.session, { operationalDomains: ["shipping"], permissions: ["purchases:read", "purchase_logistics:read", "sales:read", "shipping_records:read"] });
  expect((await get()).status).toBe(403); expect((await get(`?line=booking:${ID}`)).status).toBe(403); expect(state.list).not.toHaveBeenCalled(); expect(state.read).not.toHaveBeenCalled();
});
it("passes the login unchanged, so that the rows are limited to it", async () => { expect((await get("?q=BL-1")).status).toBe(200); expect(state.list).toHaveBeenCalledWith(state.session, { q: "BL-1" }); });
it("a sales login may open it too", async () => { state.session.permissions = ["sales:read"]; expect((await get()).status).toBe(200); });
it("refuses malformed identifiers before any database access", async () => { for (const q of ["?id=bad", "?line=booking:1", "?line=' or 1=1"]) expect((await get(q)).status).toBe(422); expect(state.list).not.toHaveBeenCalled(); expect(state.read).not.toHaveBeenCalled(); });
it("a load that is not there and a load of another branch answer the same", async () => { expect((await get(`?id=${ID}`)).status).toBe(404); expect(state.read).toHaveBeenCalledWith(state.session, { line: undefined, laneId: ID }); });
