import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ session: {} as any, calls: [] as any[], results: {} as Record<string, any>, order: null as any, serials: [] as any[], serial: null as any }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/services/form-serials", () => ({ allocateFormSerials: async (...a: any[]) => { h.serials.push(a); return h.serial; } }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => h.session }));
vi.mock("@/lib/api/supabase", async (real) => ({ ...(await real<any>()), writeAuditLog: async () => undefined }));
vi.mock("@/lib/services/enterprise-multilingual-service", () => ({ saveVerifiedEnterpriseRecordTranslations: async () => undefined }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordFields: async (r: any) => r, localizeJoinedNames: async (r: any) => r }));
vi.mock("@/lib/investment/access", () => ({ filterInvestmentRows: async (_s: any, _k: any, r: any) => r }));
vi.mock("@/lib/services/clearing-customer-order-service", () => ({ getCustomerOrderById: async () => h.order }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const call: any = { table, ops: [] }; h.calls.push(call);
      const chain: any = new Proxy({}, { get: (_t, op: string) => {
        if (op === "then") { const kind = call.ops.find((o: any) => ["insert", "update"].includes(o[0]))?.[0] ?? "select"; const v = h.results[`${table}.${kind}`] ?? { data: [], error: null }; return (ok: any, no: any) => Promise.resolve(v).then(ok, no); }
        return (...args: any[]) => { call.ops.push([op, ...args]); return chain; };
      } });
      return chain;
    }
  })
}));
import { DELETE, GET, PATCH, POST } from "@/app/api/erp/shipping/bl-records/route";

const ID = "11111111-1111-4111-8111-111111111111", ORDER = "22222222-2222-4222-8222-222222222222", LINK = "33333333-3333-4333-8333-333333333333", AGENT = "44444444-4444-4444-8444-444444444444", OTHER = "55555555-5555-4555-8555-555555555555";
const req = (url: string, body?: any) => { const r: any = new Request(`http://x${url}`, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }); r.nextUrl = new URL(r.url); return r; };
const opsOf = (table: string, op: string) => h.calls.filter((c) => c.table === table).flatMap((c) => c.ops.filter((o: any) => o[0] === op));
const row = (x = {}) => ({ id: ID, bl_number: "BL-1", shipping_line_name: "MSC", shipment_status: "draft", debit: 100, credit: 0, currency_code: "USD", report_payload: { shippingType: "By Sea", importer: "Old", exporter: "Old", booking: { bookingNo: "B1", loadDate: "2026-01-01" } }, ...x });
const entry = { transportMode: "road", shippingLineName: "Fast Trucks", blNumber: "CMR-1", containerNumber: "TKR-1", importer: "Buyer", exporter: "Seller", reportPayload: { shippingType: "By Road", transport: { driverName: "Ali" } } };
beforeEach(() => {
  h.calls = []; h.results = { "shipping_bl_records.insert": { data: { id: ID, bl_number: "CMR-1" }, error: null } }; h.order = null; h.serials = []; h.serial = null;
  h.session = { isSuperAdmin: true, userId: "u", fullName: "U", roles: ["super_admin"], permissions: ["*:*"], countryIds: [], countryBranchIds: [], cityBranchIds: [], clearingAgentIds: [], shippingLineIds: [], canViewFinancials: true, preferredLanguage: "en", operationalDomains: ["both"], assignments: [] };
});

describe("reading one register", () => {
  it("asks for its own way, leaves Business records out, and drops them even if the database sends them", async () => {
    h.results["shipping_bl_records.select"] = { error: null, data: [row({ id: "road", report_payload: { shippingType: "By Road" } }), row({ id: "sea" }), row({ id: "business", report_payload: { shippingType: "By Road" }, purchase_order_id: "p" }), row({ id: "loading", report_payload: { shippingType: "By Road" }, loading_record_id: "l" })] };
    const json = await (await GET(req("/api?mode=road&q=a,b)"))).json();
    expect(json.data.records.map((r: any) => r.id)).toEqual(["road"]);
    const ors = opsOf("shipping_bl_records", "or").map((o) => o[1]);
    expect(ors[0]).toBe('report_payload->>shippingType.in.("By Road","by_road")');
    expect(ors[1]).toContain('bl_number.ilike."%a b%"');
    expect(ors[1]).toContain('report_payload->transport->>driverName.ilike."%a b%"');
    expect(opsOf("shipping_bl_records", "is").map((o) => o[1])).toEqual(expect.arrayContaining(["purchase_order_id", "sales_order_id", "loading_record_id"]));
  });
  it("is closed for a Business-only login; the shared read without a way stays as it was", async () => {
    h.session = { ...h.session, isSuperAdmin: false, operationalDomains: ["business"] };
    expect((await GET(req("/api?mode=sea"))).status).toBe(403);
    expect((await POST(req("/api", entry))).status).toBe(403);
    expect((await PATCH(req("/api", { id: ID }))).status).toBe(403);
    expect((await DELETE(req(`/api?id=${ID}`))).status).toBe(403);
    expect(h.calls).toEqual([]);
  });
});

describe("saving", () => {
  it("writes the way and refuses a Business purchase, sale or loading", async () => {
    expect((await POST(req("/api", entry))).status).toBe(201);
    expect(opsOf("shipping_bl_records", "insert")[0][1]).toMatchObject({ bl_number: "CMR-1", container_number: "TKR-1", order_id: null, report_payload: { shippingType: "By Road", importer: "Buyer", transport: { driverName: "Ali" } } });
    for (const key of ["purchaseOrderId", "salesOrderId", "loadingRecordId"]) expect((await POST(req("/api", { ...entry, [key]: LINK }))).status).toBe(400);
    expect(opsOf("shipping_bl_records", "insert")).toHaveLength(1);
  });
  it("gives the next serial of the branch only when no number was written", async () => {
    h.serial = { branchSerial: "CHM-TRK-00000007", superAdminSerial: "S", countrySerial: "C", entrySerial: "E" };
    expect((await POST(req("/api", entry))).status).toBe(201); expect(h.serials).toEqual([]);
    expect((await POST(req("/api", { ...entry, blNumber: "TRK-123456789", autoNumber: true }))).status).toBe(201);
    expect(h.serials[0][0]).toBe("transport_road");
    const saved = opsOf("shipping_bl_records", "insert");
    expect(saved[0][1].bl_number).toBe("CMR-1"); expect(saved[1][1]).toMatchObject({ bl_number: "CHM-TRK-00000007", report_payload: { serials: { branch: "CHM-TRK-00000007" } } });
    h.serial = null; await POST(req("/api", { ...entry, blNumber: "TRK-123456789", autoNumber: true }));
    expect(opsOf("shipping_bl_records", "insert")[2][1].bl_number).toBe("TRK-123456789");
  });
  it("a number that is already used is said in words, not as a database error", async () => {
    h.results["shipping_bl_records.insert"] = { data: null, error: { code: "23505", message: "duplicate key" } };
    const res = await POST(req("/api", entry));
    expect(res.status).toBe(409); expect((await res.json()).error.message).toBe("The number CMR-1 is already used by another entry.");
  });
  it("keeps the customer order, its branch and agent; only a sea BL is the order's BL in tracking", async () => {
    h.order = { id: ORDER, order_no: "CO-7", country_id: "c", country_branch_id: "cb", city_branch_id: "ci", clearing_agent_id: AGENT };
    await POST(req("/api", { ...entry, orderId: ORDER }));
    await POST(req("/api", { ...entry, transportMode: "sea", reportPayload: {}, orderId: ORDER }));
    const [road, sea] = opsOf("shipping_bl_records", "insert").map((o) => o[1]);
    expect(road).toMatchObject({ order_id: null, country_id: "c", city_branch_id: "ci", clearing_agent_id: AGENT, report_payload: { orderId: ORDER, orderNo: "CO-7" } });
    expect(sea).toMatchObject({ order_id: ORDER, report_payload: { shippingType: "By Sea" } });
    h.order = null;
    expect((await POST(req("/api", { ...entry, orderId: ORDER }))).status).toBe(403);
  });
});

describe("changing", () => {
  it("saves importer, exporter, amount and currency too (they were dropped), and keeps fields the form does not know and the way", async () => {
    h.results["shipping_bl_records.select"] = { data: row(), error: null }; h.results["shipping_bl_records.update"] = { data: row(), error: null };
    const res = await PATCH(req("/api", { id: ID, importer: "New", exporter: "New", notifyParty: "Bank", debit: 250, currencyCode: "AED", eta: null, reportPayload: { shippingType: "By Air", booking: { bookingNo: "B2" } } }));
    expect(res.status).toBe(200);
    expect(opsOf("shipping_bl_records", "update")[0][1]).toMatchObject({ debit: 250, currency_code: "AED", shipping_line_name: "MSC", eta: null, report_payload: { shippingType: "By Sea", importer: "New", exporter: "New", notifyParty: "Bank", booking: { bookingNo: "B2", loadDate: "2026-01-01" } } });
  });
  it("a login without money rights cannot change the amount", async () => {
    h.session.canViewFinancials = false;
    h.results["shipping_bl_records.select"] = { data: row(), error: null }; h.results["shipping_bl_records.update"] = { data: row(), error: null };
    await PATCH(req("/api", { id: ID, debit: 0, currencyCode: "USD", reportPayload: { goodsItems: [] } }));
    expect(opsOf("shipping_bl_records", "update")[0][1]).not.toHaveProperty("debit");
  });
  it("written positions belong to the tracking page: the form can neither bring nor change them", async () => {
    const real = [{ id: "1", place: "Chaman" }], forged = { ...row().report_payload, tracking: [{ id: "x", place: "Nowhere" }] };
    await POST(req("/api", { ...entry, reportPayload: { ...entry.reportPayload, tracking: forged.tracking } }));
    expect(opsOf("shipping_bl_records", "insert")[0][1].report_payload.tracking).toBeUndefined();
    h.results["shipping_bl_records.select"] = { data: row({ report_payload: { ...row().report_payload, tracking: real } }), error: null }; h.results["shipping_bl_records.update"] = { data: row(), error: null };
    await PATCH(req("/api", { id: ID, reportPayload: forged }));
    expect(opsOf("shipping_bl_records", "update")[0][1].report_payload.tracking).toEqual(real);
  });
  it("a ship that left is written at its port of loading, one that arrived at the port of discharge", async () => {
    const ports = { order_id: ORDER, loading_port: "Jebel Ali", discharge_port: "Karachi" };
    for (const [shipmentStatus, place] of [["in_transit", "Jebel Ali"], ["arrived", "Karachi"], ["cleared", null]] as const) {
      h.calls = []; h.results["shipping_bl_records.select"] = { data: row(ports), error: null }; h.results["shipping_bl_records.update"] = { data: row(ports), error: null };
      await PATCH(req("/api", { id: ID, shipmentStatus }));
      expect(opsOf("shipment_tracking_events", "insert")[0][1].location_name, shipmentStatus).toBe(place);
    }
  });
  it("another agent's entry is not found, for change and for delete; an unknown status is refused", async () => {
    h.results["shipping_bl_records.select"] = { data: row({ clearing_agent_id: OTHER }), error: null }; h.results["shipping_bl_records.update"] = { data: row(), error: null };
    h.session = { ...h.session, isSuperAdmin: false, roles: ["agent_user"], operationalDomains: ["shipping"], isShippingScoped: true, clearingAgentIds: [AGENT] };
    expect((await PATCH(req("/api", { id: ID, blNumber: "X-1" }))).status).toBe(404);
    expect((await DELETE(req(`/api?id=${ID}`))).status).toBe(404);
    expect(opsOf("shipping_bl_records", "update")).toEqual([]);
    h.session = { ...h.session, isSuperAdmin: true, isShippingScoped: false };
    expect((await PATCH(req("/api", { id: ID, shipmentStatus: "nonsense" }))).status).toBeGreaterThanOrEqual(400);
    expect(opsOf("shipping_bl_records", "update")).toEqual([]);
  });
});
