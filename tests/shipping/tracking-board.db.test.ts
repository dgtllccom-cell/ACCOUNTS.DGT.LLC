// @vitest-environment node
/**
 * The Shipping tracking register against a real (throw-away, local) PostgreSQL, through its routes. Runs only when TRACKING_TEST_DB
 * points at a local database with the migrations applied; never against a remote one.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { NextRequest } from "next/server";

const URL_ = process.env.TRACKING_TEST_DB || "", local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const holder = vi.hoisted(() => ({ session: null as any, audit: [] as any[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session }));
vi.mock("@/lib/api/supabase", async (real) => ({ ...(await real<any>()), writeAuditLog: async (x: any) => { holder.audit.push(x); } }));
import { GET as list } from "@/app/api/erp/tracking/list/route";
import { GET as detail } from "@/app/api/erp/tracking/[id]/route";
import { POST as write } from "@/app/api/erp/tracking/[id]/events/route";
import { clearingMenuAllowsApi } from "@/lib/permissions/clearing-menu";

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const [AE, PK, MAIN_AE, MAIN_PK, DXB, QTA, ADMIN, AGENT, OTHER_AGENT, LINE, O_SEA, O_PLAIN, O_PK, LEG, BL, TRK_ORDER, TRK, AIR, RAIL, BL_PK, PURCHASE, LOADING, BL_LEG, BL_AGENT] = Array.from({ length: 24 }, (_, i) => id(i + 1));
const base = { userId: ADMIN, email: "a@test", fullName: "Tracking Admin", isSuperAdmin: false, isGlobalScope: false, canViewFinancials: true, preferredLanguage: "en", permissions: ["shipping_records:read", "shipping_records:update"], countryIds: [] as string[], countryBranchIds: [] as string[], cityBranchIds: [] as string[], clearingAgentIds: [] as string[], shippingLineIds: [] as string[], assignments: [], isShippingScoped: false, operationalDomains: ["shipping"], roles: ["city_branch_admin"] };
const boss = { ...base, isSuperAdmin: true, isGlobalScope: true, roles: ["super_admin"], permissions: ["*:*"], operationalDomains: ["business", "shipping"] }, dubai = { ...base, countryIds: [AE], countryBranchIds: [MAIN_AE], cityBranchIds: [DXB] };
const read = async (query = "") => { const res = await list(new NextRequest(`http://localhost/api/erp/tracking/list?view=board&domain=shipping&q=T-TRK${query}`)); return { status: res.status, data: (await res.json()).data }; };
const find = async (q: string) => (await (await list(new NextRequest(`http://localhost/x?view=board&q=${encodeURIComponent(q)}`))).json()).data.rows.map((r: any) => r.no);
const open = async (key: string) => { const res = await detail(new NextRequest("http://localhost/x?view=board"), { params: Promise.resolve({ id: key }) }); return { status: res.status, data: (await res.json()).data }; };
const post = async (key: string, position: any) => { const res = await write(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ position }) }), { params: Promise.resolve({ id: key }) }); return { status: res.status, body: await res.json() }; };
const HOUR = 3_600_000, ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

describe.skipIf(!local)("Shipping tracking (local database)", () => {
  const sql = local ? postgres(URL_, { max: 1, onnotice: () => undefined }) : (null as any);
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    const put = async (table: string, r: any) => {
      const need = (await sql`select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = ${table} and is_nullable = 'NO' and column_default is null`) as any[], full: any = { ...r };
      for (const c of need) if (!(c.column_name in full)) full[c.column_name] = /char|text/.test(c.data_type) ? `T${Math.random().toString(36).slice(2, 8)}` : c.data_type === "uuid" ? ADMIN : c.data_type === "boolean" ? false : 0;
      await sql`insert into ${sql(table)} ${sql(full)} on conflict do nothing`;
    };
    await sql`set session_replication_role = replica`;
    // what an earlier run left behind
    await sql`delete from shipping_bl_records where id::text like '00000000-0000-4000-9000-%'`; await sql`delete from shipment_tracking_events where order_id::text like '00000000-0000-4000-9000-%'`; await sql`delete from clearing_customer_orders where id::text like '00000000-0000-4000-9000-%'`;
    for (const [c, m, b, n, iso2] of [[AE, MAIN_AE, DXB, "Dubai", "XA"], [PK, MAIN_PK, QTA, "Quetta", "XB"]]) { await put("countries", { id: c, name: `Country ${n}`, iso2, iso3: `${iso2}X`, currency_code: "USD" }); await put("country_branches", { id: m, name: `${n} Main`, country_id: c, local_currency: "USD" }); await put("city_branches", { id: b, name: `${n} Branch`, city_name: n, country_id: c, country_branch_id: m, local_currency: "USD" }); }
    await put("profiles", { id: ADMIN, full_name: "Tracking Admin" });
    const inDubai = { country_id: AE, country_branch_id: MAIN_AE, city_branch_id: DXB, created_by: ADMIN }, inQuetta = { country_id: PK, country_branch_id: MAIN_PK, city_branch_id: QTA, created_by: ADMIN };
    const flow = { loading_customs_required: false, receiving_customs_required: false, loading_country_name: "UAE", loading_place: "Dubai", receiving_country_name: "Pakistan", receiving_place: "Lahore" };
    await put("clearing_customer_orders", { id: O_SEA, order_no: "T-TRK-1", customer_name: "Ahmad", transport_mode: "by_sea", exit_border_port_name: "Jebel Ali", entry_border_port_name: "Karachi Port", ...flow, ...inDubai });
    await put("clearing_customer_order_legs", { id: LEG, order_id: O_SEA, leg_no: 1, transport_mode: "by_sea", bl_number: "T-LEG 500" });
    await put("clearing_customer_orders", { id: O_PLAIN, order_no: "T-TRK-2", customer_name: "Sara", transport_mode: "by_road", exit_border_port_name: "Chaman", ...flow, ...inDubai, clearing_agent_id: AGENT });
    await put("clearing_customer_orders", { id: O_PK, order_no: "T-TRK-3", customer_name: "Quetta Customer", transport_mode: "by_road", ...flow, ...inQuetta });
    const rec = (r: any, payload: any, place: any = inDubai) => put("shipping_bl_records", { shipping_line_name: "Carrier", shipment_status: "booked", created_at: ago(240), ...place, ...r, report_payload: payload });
    await rec({ id: BL, order_id: O_SEA, bl_number: "T-TRK-BL1", vessel_name: "Sea Star", voyage_number: "V-9", container_number: "SSTU 111-1" }, { shippingType: "By Sea" });
    await rec({ id: TRK_ORDER, bl_number: "T-TRK-CMR1", container_number: "DXB-777" }, { shippingType: "By Road", orderId: O_SEA, orderNo: "T-TRK-1", transport: { driverName: "Karim" } });
    await rec({ id: BL_LEG, bl_number: "t-leg-500" }, { shippingType: "By Sea" });
    await rec({ id: TRK, bl_number: "T-TRK-CMR2", container_number: "QTA-12", loading_port: "Dubai", discharge_port: "Kandahar", etd: "2026-12-01", eta: "2026-12-30" }, { shippingType: "By Road", exporter: "Seller", importer: "Buyer", transport: { borderPoint: "Chaman" }, booking: { bookingNo: "keep" } });
    await rec({ id: AIR, bl_number: "T-TRK-AWB", voyage_number: "EK 600", shipment_status: "in_transit" }, { shippingType: "By Air", transport: { hawbNo: "H-5" } });
    await rec({ id: RAIL, bl_number: "T-TRK-RWB", voyage_number: "Train 12", container_number: "WG-9", shipment_status: "cancelled" }, { shippingType: "By Rail" });
    await rec({ id: BL_PK, bl_number: "T-TRK-PKBL" }, { shippingType: "By Sea" }, inQuetta);
    await rec({ id: PURCHASE, bl_number: "T-TRK-PO", purchase_order_id: ADMIN }, { shippingType: "By Sea" });
    await rec({ id: LOADING, bl_number: "T-TRK-LD", loading_record_id: ADMIN, order_id: O_SEA }, { shippingType: "By Sea" });
    await rec({ id: BL_AGENT, bl_number: "T-TRK-AG", clearing_agent_id: AGENT, shipping_line_id: LINE }, { shippingType: "By Sea" });
  }, 60_000);
  beforeEach(() => { holder.session = boss; holder.audit = []; });
  afterAll(async () => { await sql.end(); });

  it("one line per order and per entry without an order; Business records and linked entries do not stand alone", async () => {
    const { data } = await read();
    expect(data.rows.map((r: any) => r.no).sort()).toEqual(["T-TRK-1", "T-TRK-2", "T-TRK-3", "T-TRK-AG", "T-TRK-AWB", "T-TRK-CMR2", "T-TRK-PKBL", "T-TRK-RWB"]);
    expect(data.counts).toEqual({ all: 8, by_sea: 3, by_road: 4, by_air: 1, by_rail: 1 });
    expect(data.rows[0].tone).toBe("red"); expect(data.rows.at(-1).no).toBe("T-TRK-RWB");
    const o = data.rows.find((r: any) => r.no === "T-TRK-1");
    expect(o.refs.map((r: any) => r.doc)).toEqual(expect.arrayContaining(["T-TRK-BL1", "T-TRK-CMR1", "t-leg-500"])); expect(o.branch).toBe("Dubai Branch");
  });
  it("every number of every way finds its line", async () => {
    for (const [q, no] of [["sstu1111", "T-TRK-1"], ["Sea Star", "T-TRK-1"], ["V9", "T-TRK-1"], ["karim", "T-TRK-1"], ["dxb777", "T-TRK-1"], ["T-LEG-500", "T-TRK-1"], ["H5", "T-TRK-AWB"], ["ek600", "T-TRK-AWB"], ["wg9", "T-TRK-RWB"], ["train 12", "T-TRK-RWB"], ["qta12", "T-TRK-CMR2"]]) expect(await find(q), q).toContain(no);
    expect(await find("T-TRK-PO")).toEqual([]); expect(await find("T-TRK-LD")).toEqual([]);
  });
  it("a branch sees its own; an agent only his entries; another agent nothing; a Business login is refused", async () => {
    holder.session = dubai;
    const mine = (await read()).data.rows.map((r: any) => r.no); expect(mine).toContain("T-TRK-1"); expect(mine).not.toContain("T-TRK-3"); expect(mine).not.toContain("T-TRK-PKBL");
    for (const key of [O_PK, BL_PK, "T-TRK-PKBL"]) expect((await open(key)).status).toBe(404);
    expect((await post(BL_PK, { code: "arrived", place: "X" })).status).toBe(404);
    const menu = { ...dubai, permissions: ["clearing_menu:restricted", ...base.permissions], roles: ["agent_user"], clearingAgentIds: [AGENT] };
    holder.session = menu; expect((await read()).data.rows.map((r: any) => r.no).sort()).toEqual(["T-TRK-2", "T-TRK-AG"]);
    holder.session = { ...menu, clearingAgentIds: [OTHER_AGENT] }; expect((await read()).data.rows).toEqual([]);
    holder.session = { ...dubai, isShippingScoped: true, clearingAgentIds: [AGENT] }; expect((await read()).data.rows.filter((r: any) => r.kind === "entry").map((r: any) => r.no)).toEqual(["T-TRK-AG"]);
    holder.session = { ...dubai, shippingLineIds: [LINE] }; expect((await read()).data.rows.filter((r: any) => r.kind === "entry").map((r: any) => r.no)).toEqual(["T-TRK-AG"]);
    holder.session = { ...dubai, operationalDomains: ["business"], permissions: ["purchases:read", ...base.permissions] };
    expect((await read()).status).toBe(403); expect((await open(O_SEA)).status).toBe(404); expect((await post(TRK, { code: "arrived", place: "X" })).status).toBe(403);
    // reading tracking through another page's right does not open the entries
    holder.session = { ...dubai, permissions: ["dashboard:read"] }; expect((await read()).data.rows.every((r: any) => r.kind === "order" && !r.refs.some((x: any) => x.entryId))).toBe(true);
    // the restricted clearing login reaches these addresses
    for (const [p, m] of [["/api/erp/tracking/list?view=board", "GET"], [`/api/erp/tracking/${TRK}?view=board`, "GET"], [`/api/erp/tracking/${TRK}/events`, "POST"]]) expect(clearingMenuAllowsApi(p, m)).toBe(true);
  });
  it("an entry without an order keeps its positions itself: place, time, note, writer, and its status moves on", async () => {
    expect((await open(TRK)).data).toMatchObject({ canWrite: true, line: { now: { kind: "status", status: "booked" } }, messages: [{ written: true, by: "Tracking Admin" }] });
    for (const bad of [{ code: "arrived", place: " " }, { code: "nothing", place: "X" }, { code: "arrived", place: "X", at: ago(-2) }, { code: "arrived", place: "X", eta: "2026-11-01" }, { code: "arrived", place: "X", eta: "soon" }]) expect((await post(TRK, bad)).status, JSON.stringify(bad)).toBe(400);
    holder.session = { ...dubai, permissions: ["shipping_records:read"] }; expect((await open(TRK)).data.canWrite).toBe(false); expect((await post(TRK, { code: "arrived", place: "X" })).status).toBe(403);
    holder.session = dubai;
    expect((await post(TRK, { code: "vessel_departed", place: "Dubai", at: ago(5) })).status).toBe(200);
    expect((await post(TRK, { code: "transshipment", place: "Chaman", at: ago(1), note: "Gate 2", eta: "2027-01-03" })).status).toBe(200);
    const [row] = await sql`select shipment_status, eta::text, order_id, report_payload from shipping_bl_records where id = ${TRK}`;
    expect(row).toMatchObject({ shipment_status: "in_transit", eta: "2027-01-03", order_id: null, report_payload: { exporter: "Seller", booking: { bookingNo: "keep" } } }); expect(row.report_payload.tracking).toHaveLength(2);
    expect(row.report_payload.tracking[1]).toMatchObject({ place: "Chaman", note: "Gate 2", by: "Tracking Admin", byId: ADMIN });
    expect(holder.audit).toHaveLength(2); expect(holder.audit[1]).toMatchObject({ entityId: TRK, before: { shipment_status: "in_transit" } });
    const { data } = await open("t-trk-cmr2");
    expect(data.line).toMatchObject({ tone: "yellow", now: { place: "Chaman" }, next: { place: "Kandahar" }, arrival: "2027-01-03" });
    expect(data.messages.map((m: any) => m.position?.place ?? "written")).toEqual(["Chaman", "Dubai", "written"]);
    holder.session = boss; expect((await post(RAIL, { code: "arrived", place: "X" })).status).toBe(409);
  });
  it("two positions written at the same moment are both kept", async () => {
    await Promise.all(["A1", "A2", "A3"].map((place) => post(AIR, { code: "transshipment", place, at: ago(1) })));
    const [row] = await sql`select report_payload->'tracking' as l from shipping_bl_records where id = ${AIR}`; expect(row.l.map((p: any) => p.place).sort()).toEqual(["A1", "A2", "A3"]);
  });
  it("a position of an order, or of an entry that belongs to one, stands once, on the order", async () => {
    expect((await open(TRK_ORDER)).data.line.no).toBe("T-TRK-1"); expect((await open(BL_LEG)).data.line.no).toBe("T-TRK-1"); expect((await open("t-trk-1")).data.line.refs).toHaveLength(3);
    expect((await post(O_SEA, { code: "vessel_departed", place: "Jebel Ali", at: ago(9), note: "On time" })).status).toBe(200);
    expect((await post(TRK_ORDER, { code: "arrived", place: "Karachi Port", at: ago(2) })).status).toBe(200);
    const events = await sql`select event_code, location_name, remarks, created_by from shipment_tracking_events where order_id = ${O_SEA} order by event_time`;
    expect(events.map((e: any) => [e.event_code, e.location_name, e.remarks])).toEqual([["vessel_departed", "Jebel Ali", "On time"], ["arrived", "Karachi Port", null]]);
    const [own] = await sql`select report_payload from shipping_bl_records where id = ${TRK_ORDER}`; expect(own.report_payload.tracking).toBeUndefined();
    const { data } = await open(O_SEA);
    expect(data.line).toMatchObject({ tone: "yellow", now: { kind: "position", place: "Karachi Port", by: "Tracking Admin" }, next: { place: "Lahore, Pakistan", way: "by_road" } });
    expect(data.steps.find((s: any) => s.state === "now").key).toBe("move-from-port");
    // the BL form notes a changed date or status as an event without a place: the last known place stays
    await sql`insert into shipment_tracking_events (order_id, event_code, event_name, location_name, remarks, event_time) values (${O_SEA}, 'vessel_voyage_change', 'Schedule Update', 'Karachi', 'Status updated to cleared', now()), (${O_SEA}, 'vessel_voyage_change', 'Schedule Update', null, 'New date', now())`;
    const listed = (await read()).data.rows.find((r: any) => r.no === "T-TRK-1"), opened = (await open(O_SEA)).data.line;
    for (const l of [listed, opened]) expect(l.now).toMatchObject({ place: "Karachi Port", code: "arrived" });
    expect((await read("&mode=by_sea&tone=yellow")).data.rows.map((r: any) => r.no)).toContain("T-TRK-1");
  });
});
