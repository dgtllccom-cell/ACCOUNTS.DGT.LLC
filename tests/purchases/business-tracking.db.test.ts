// @vitest-environment node
/**
 * Business tracking against a real Postgres with the ERP schema. Runs only when TRACKING_TEST_DB names a throw-away database on this
 * machine; every row is written by the test itself. The rules without a database are in business-tracking.test.ts.
 */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TrackLine } from "@/lib/purchases/business-tracking";

const url = process.env.TRACKING_TEST_DB ?? "", ok = /^postgres(ql)?:\/\/[^@]*@(127\.0\.0\.1|localhost)[:/]/.test(url);
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AE = U(1), PK = U(2), AE_MAIN = U(3), PK_MAIN = U(4), DUBAI = U(5), QUETTA = U(6), ADMIN = U(7), USER = U(8);
const uae = { country_id: AE, country_branch_id: AE_MAIN, city_branch_id: DUBAI }, pak = { country_id: PK, country_branch_id: PK_MAIN, city_branch_id: QUETTA };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const login = (x: Record<string, unknown>) => ({ userId: USER, fullName: "Test", isSuperAdmin: false, roles: ["city_branch_admin"], permissions: ["purchases:*", "sales:*"], operationalDomains: ["business"], countryIds: [], countryBranchIds: [], cityBranchIds: [], assignments: [], clearingAgentIds: [], ...x }) as any;
const boss = login({ userId: ADMIN, isSuperAdmin: true, roles: ["super_admin"], permissions: ["*:*"], operationalDomains: ["both"] });
const dubai = login({ countryIds: [AE], countryBranchIds: [AE_MAIN], cityBranchIds: [DUBAI], assignments: [{ countryId: AE, countryBranchId: AE_MAIN, cityBranchId: DUBAI }] });
const quetta = login({ countryIds: [PK], countryBranchIds: [PK_MAIN], cityBranchIds: [QUETTA], assignments: [{ countryId: PK, countryBranchId: PK_MAIN, cityBranchId: QUETTA }] });

describe.skipIf(!ok)("business tracking on a real database", () => {
  let sql: ReturnType<typeof postgres>, svc: typeof import("@/lib/services/business-tracking-service"), lane: typeof import("@/lib/services/purchase-lane-service");
  const list = async (who: any, q = "") => (await svc.listBusinessTracking(who, { q })).rows, by = (rows: TrackLine[], id: string) => rows.find((r) => r.id.startsWith(id));
  const booking = (n: number, x: Record<string, any>) => sql`insert into purchase_loading_records ${sql({ id: U(n), purchase_order_id: U(100), purchase_order_no: "PB-100", loading_record_no: `LD-${n}`, container_number: "pending", loaded_quantity: 10, total_quantity: 100, loading_status: "loaded", loaded_at: "2026-12-01T00:00:00Z", created_by: ADMIN, ...uae, ...x } as any)}`;

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url);
    sql = postgres(url, { max: 2 });
    svc = await import("@/lib/services/business-tracking-service"); lane = await import("@/lib/services/purchase-lane-service");
    await sql`insert into purchase_orders ${sql({ id: U(100), purchase_order_no: "PB-100", ...uae, form_data: sql.json({ form: { supplierName: "Kabul Dry Fruit", qtyName: "Bags" }, goodsEntries: [{ goodsName: "Almond" }] }) } as any)}`;
    // an older booking keeps its form as text
    await sql`insert into purchase_orders (id, purchase_order_no, country_id, country_branch_id, city_branch_id, form_data) values (${U(101)}, 'PB-101', ${PK}, ${PK_MAIN}, ${QUETTA}, to_jsonb(${JSON.stringify({ form: { supplierName: "Old Text Supplier" } })}::text))`;
    await booking(201, { transport_mode: "By Sea", container_number: "MSCU1234567", vessel_name: "MSC ANNA", voyage_no: "26W", bl_number: "BL-77", origin_text: "Karachi", destination_text: "Jebel Ali", departure_date: inDays(-3), expected_arrival_date: inDays(4) });
    await booking(202, { transport_mode: "By Air", awb_number: "176-555", flight_details: "EK 601", origin_text: "KHI", destination_text: "DXB" });
    await booking(203, { transport_mode: "By Rail", rail_reference: "WG-9", origin_text: "Quetta", destination_text: "Taftan", departure_date: inDays(2), expected_arrival_date: inDays(-1) });
    await booking(204, { transport_mode: "By Road", vehicle_no: "TKA-1", driver_name: "Rahim", loading_status: "received", received_quantity: 10, received_at: "2026-12-20T09:00:00Z" });
    await booking(205, { loading_status: "cancelled" });
    await booking(206, { purchase_order_id: U(101), purchase_order_no: "PB-101", transport_mode: "By Road", vehicle_no: "QTA-5", ...pak });
    const entry = (id: string, x: object) => ({ id, loadedQuantity: 50, loadingDate: "2026-12-05", loadingNumber: `LD-LP-${id}`, responsibleUser: "Naseeb", createdAt: "2026-12-05T08:00:00Z", route: "Pakistan → Store A", ...x });
    await sql`insert into local_purchases ${sql({ id: U(300), goods_name: "Rice", supplier_name: "Local Mill", journal_serial_no: "LP-300", quantity_name: "Bags", created_by: ADMIN, ...uae, loading_details: sql.json({ entries: [entry("a", { truckNo: "LHR-7", driverName: "Khan", destination: { kind: "warehouse", warehouse: { name: "Store A" } } }), entry("b", { truckNo: "LHR-8", destination: { kind: "shift", shift: { toTruckNo: "LHR-99", toDriverMobile: "0300", date: "2026-12-06" } } }), entry("c", { truckNo: "LHR-9", destination: { kind: "export", export: { mode: "sea", fields: { containerNo: "TEMU7654321", blNo: "EXP-1", portOfLoading: "Karachi", portOfUnloading: "Sohar" } } } })] }) } as any)}`;
    for (const [n, src, no] of [[400, "stock", "SB-400"], [401, "local", "LS-401"]] as const) await sql`insert into sales_orders ${sql({ id: U(n), sales_order_no: no, customer_name: `Customer ${n}`, ...uae, form_data: sql.json({ form: { saleSource: src } }) } as any)}`;
    const goods = sql.json([{ line: 0, goods: "Pistachio", quantity: 5, unit: "Ctn", gross: 60, net: 50 }] as any);
    await sql`insert into sales_loading_records ${sql({ created_by: ADMIN, id: U(410), sales_order_id: U(400), sales_booking_no: "SB-400", container_number: "TGHU1111111", container_type: "40 FT", loading_date: "2026-12-10", created_by_name: "Sales Man", goods, details: sql.json({ transportMode: "By Sea", vessel: "EVER GIVEN", bl: "S-BL-1", loadingPort: "Jebel Ali", receivedPort: "Hamburg", departureDate: inDays(-1), expectedArrival: inDays(20) }) } as any)}`;
    await sql`insert into sales_loading_records ${sql({ created_by: ADMIN, id: U(411), sales_order_id: U(401), sales_booking_no: "LS-401", container_number: "DXB555", container_type: "Truck", loading_date: "2026-12-11", received_date: "2026-12-12", goods, details: sql.json({ driver: "Ali", receivedPort: "Sharjah" }) } as any)}`;
    await sql`insert into sales_orders ${sql({ id: U(402), sales_order_no: "SB-402", customer_name: "Old Sale", ...uae, form_data: sql.json({ form: {} }) } as any)}`;
    await lane.ensureLaneFromSalesOrder(sql, U(402), boss);
    // transfers: one on the road to another country, one put on the shelf without a truck
    await sql`insert into warehouses ${sql([{ id: U(500), warehouse_name: "Store A", country_id: AE }, { id: U(501), warehouse_name: "Quetta Store", country_id: PK }] as any)}`;
    await sql`insert into purchase_lots ${sql({ id: U(510), local_purchase_id: U(300), lot_ref: "L1", line_key: "1", goods_name: "Rice", unit_name: "Bags", qty_purchased: 150, ...uae } as any)}`;
    const move = (n: number, x: object) => sql`insert into goods_transfers ${sql({ id: U(n), transfer_no: `GT-${n}`, idempotency_key: `k${n}`, local_purchase_id: U(300), lot_id: U(510), qty: 5, source_warehouse_id: U(500), dest_warehouse_id: U(501), dest_country_id: PK, dest_country_branch_id: PK_MAIN, dest_city_branch_id: QUETTA, created_by: ADMIN, ...x } as any)}`;
    await move(520, { purpose: "export_dgt_branch", status: "in_transit", transport: sql.json({ vehicleNo: "GT-TRUCK-1", driverName: "Gul", dispatchDate: "2026-12-15" }) });
    await move(521, { purpose: "own_warehouse", status: "completed", transport: sql.json({}) });
    // shipping side: one order from a business handover for the container of 201, one of its own
    await sql`insert into clearing_customer_orders ${sql([{ id: U(600), order_no: "CO-600", customer_name: "Kabul Dry Fruit", ...uae }, { id: U(601), order_no: "CO-601-SHIPPING-ONLY", customer_name: "Shipping customer", ...uae }, { id: U(602), order_no: "CO-602", customer_name: "Handed alone", ...uae }] as any)}`;
    for (const [n, order, c] of [[610, 600, "MSCU1234567"], [612, 602, "ZZZU0000000"]] as const) await sql`insert into business_shipping_handovers ${sql({ id: U(n), handover_no: `HND-${n}`, action_type: "create_shipping_request", business_source_module: "purchase_orders", business_source_id: U(n === 610 ? 100 : 103), business_reference_no: "PB-100", shipping_request_id: U(order), container_numbers: [c], status: "accepted", ...uae } as any)}`;
    await sql`insert into shipment_tracking_events ${sql({ order_id: U(600), event_code: "transshipment", event_name: "Transshipment", location_name: "Salalah", event_time: "2026-12-26T10:00:00Z", status: "completed", created_by: ADMIN, remarks: "Changed vessel" } as any)}`;
  }, 60000);
  afterAll(async () => { await sql?.end(); vi.unstubAllEnvs(); });

  it("shows every kind and every way, once, and nothing of the shipping side alone", async () => {
    const rows = await list(boss);
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining([
      ...[201, 202, 203, 204, 206].map((n) => `booking:${U(n)}`), ...["a", "b", "c"].map((e) => `local:${U(300)}:${e}`), `sale:${U(410)}`, `sale:${U(411)}`, `salelane:${U(402)}`, `transfer:${U(520)}`, `shipment:${U(602)}`]));
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const no of [`booking:${U(205)}`, `transfer:${U(521)}`, `shipment:${U(600)}`]) expect(by(rows, no)).toBeUndefined();
    expect(rows.some((r) => r.no.includes("CO-601") || r.shipmentNo.includes("CO-601"))).toBe(false);
    expect(new Set(rows.map((r) => r.way))).toEqual(new Set(["sea", "road", "air", "rail"]));
  });

  it("knows where each load is, and says when only a written date says so", async () => {
    const rows = await list(boss);
    expect(by(rows, `booking:${U(201)}`)).toMatchObject({ tone: "yellow", way: "sea", party: "Kabul Dry Fruit", goods: "Almond", from: "Karachi", to: "Jebel Ali", shipmentNo: "CO-600", now: { step: "way", place: "Salalah", leftFrom: false, by: "Test Admin", byDate: false }, next: { place: "Jebel Ali" } });
    expect(by(rows, `booking:${U(202)}`)).toMatchObject({ tone: "red", way: "air", awb: "176-555", now: { step: "loaded", place: "KHI" } });
    expect(by(rows, `booking:${U(203)}`)).toMatchObject({ tone: "red", way: "rail", late: true });
    expect(by(rows, `booking:${U(204)}`)).toMatchObject({ tone: "done", now: { step: "received", at: expect.stringContaining("2026-12-20") } });
    expect(by(rows, `booking:${U(206)}`)).toMatchObject({ party: "Old Text Supplier", branch: "Quetta City Branch" });
    expect(by(rows, `local:${U(300)}:b`)).toMatchObject({ way: "road", shift: { truck: "LHR-99" }, truck: "LHR-8" });
    expect(by(rows, `local:${U(300)}:c`)).toMatchObject({ way: "sea", container: "TEMU7654321", to: "Sohar" });
    expect(by(rows, `sale:${U(410)}`)).toMatchObject({ tone: "yellow", now: { step: "way", place: "Jebel Ali", leftFrom: true, byDate: true }, next: { place: "Hamburg" } });
    expect(by(rows, `sale:${U(411)}`)).toMatchObject({ source: "local_sale", way: "road", truck: "DXB555", tone: "done" });
    expect(by(rows, `transfer:${U(520)}`)).toMatchObject({ kind: "transfer", way: "road", tone: "yellow", to: "Quetta Store, Islamic Republic of Pakistan" });
  });

  it("keeps each branch to its own loads, plus what is on its way to it", async () => {
    const mine = await list(dubai), theirs = await list(quetta);
    expect(mine.some((r) => r.id === `booking:${U(206)}`)).toBe(false);
    expect(theirs.map((r) => r.id)).toEqual(expect.arrayContaining([`booking:${U(206)}`, `transfer:${U(520)}`]));
    expect(theirs).toHaveLength(2);
    // the receiving branch learns the transfer, not the bill or the supplier of the other branch
    expect(by(theirs, `transfer:${U(520)}`)).toMatchObject({ party: "", loadingNo: "", links: [] });
    expect(await svc.readBusinessTracking(quetta, { line: `booking:${U(201)}` })).toBeNull();
    expect(await list(login({}))).toEqual([]);
  });

  it("gives sales only to a login that may read sales, and the other way round", async () => {
    const kinds = async (permissions: string[]) => [...new Set((await list({ ...dubai, permissions })).filter((r) => r.source !== "shipment").map((r) => r.kind))].sort();
    expect(await kinds(["purchase_logistics:read"])).toEqual(["local_purchase", "purchase"]);
    expect(await kinds(["sales:read"])).toEqual(["sale"]);
  });

  it("searches by every number and name, without minding spaces and dashes", async () => {
    const ids = async (q: string) => (await list(boss, q)).map((r) => r.id);
    expect(await ids("mscu 123-4567")).toEqual([`booking:${U(201)}`]);
    expect(await ids("ever given")).toEqual([`sale:${U(410)}`]);
    expect(await ids("s-bl-1")).toEqual([`sale:${U(410)}`]);
    expect(await ids("176555")).toEqual([`booking:${U(202)}`]);
    expect(await ids("LHR-99")).toEqual([`local:${U(300)}:b`]);
    expect(await ids("rahim")).toEqual([`booking:${U(204)}`]);
    expect(await ids("Old Text")).toEqual([`booking:${U(206)}`]);
    expect(await ids("CO-600")).toEqual([`booking:${U(201)}`]);
    expect(await ids("GT-TRUCK")).toEqual([`transfer:${U(520)}`]);
    expect(await ids("100%")).toEqual([]);
  });

  it("follows the lane: status, second leg, handover, and the login that may set the next step", async () => {
    const made = await lane.ensureLaneFromLoadingRecord(sql, U(202), dubai), id = made!.id, line = `booking:${U(202)}`;
    expect((await svc.readBusinessTracking(dubai, { line }))!.lane).toEqual({ id, next: ["in_transit", "arrived"] });
    await lane.changeStatus(dubai, id, "in_transit", "Left with EK 601");
    let open = (await svc.readBusinessTracking(dubai, { laneId: id }))!;
    expect(open.line).toMatchObject({ id: line, tone: "yellow", now: { step: "way", leftFrom: true, by: "Test", byDate: false } });
    expect(open.messages.find((m) => m.type === "lane_status_changed")).toMatchObject({ from: "loaded", to: "in_transit", note: "Left with EK 601", by: "Test" });
    await lane.changeStatus(dubai, id, "arrived");
    // handed to Quetta: it sees the load now, and it is still where it was
    await sql`update purchase_lane_loads set lane_status = 'transfer_pending', owner_country_id = ${PK}, owner_country_branch_id = ${PK_MAIN}, owner_city_branch_id = ${QUETTA}, expected_location = 'Chaman' where id = ${id}`;
    open = (await svc.readBusinessTracking(quetta, { line }))!;
    expect(open.line).toMatchObject({ tone: "yellow", lane: { holder: "Quetta City Branch", waiting: true, step: "arrived" }, now: { step: "waiting", place: "DXB" } });
    expect(open.line.links.map((x) => x.key)).toEqual(["loading", "lane"]);
    expect((await svc.readBusinessTracking({ ...quetta, permissions: ["purchases:read"] }, { line }))!.lane).toBeNull();
    await sql`update purchase_lane_loads set lane_status = 'in_transit', leg_no = 2 where id = ${id}`;
    await sql`insert into purchase_lane_events (lane_load_id, event_type, from_status, to_status, actor_name, created_at) values (${id}, 'disposition', 'customs_cleared', 'in_transit', 'Test', now() + interval '1 second')`;
    expect((await svc.readBusinessTracking(dubai, { line }))!.line).toMatchObject({ to: "Chaman", now: { step: "way", place: "DXB", leftFrom: true }, next: { place: "Chaman" } });
  });

  it("paper routing to expenses does not move the goods", async () => {
    const made = await lane.ensureLaneFromSalesLoadingRecord(sql, U(410), dubai);
    await sql`update purchase_lane_loads set lane_status = 'assigned', owner_type = 'module', expected_location = 'general_sales_expenses', transfer_destination = 'general_sales_expenses' where id = ${made!.id}`;
    const l = (await svc.readBusinessTracking(dubai, { line: `sale:${U(410)}` }))!.line;
    expect(l).toMatchObject({ to: "Hamburg", now: { step: "way", byDate: true }, next: { place: "Hamburg" } });
    expect(l.lane?.next).toBe("");
  });

  it("closes a truck of a local purchase only when all that was loaded was received", async () => {
    const got = (n: number, qty: number) => sql`insert into goods_transfers ${sql({ id: U(n), transfer_no: `GT-${n}`, idempotency_key: `k${n}`, local_purchase_id: U(300), lot_id: U(510), purpose: "own_warehouse", status: "completed", qty, dest_warehouse_id: U(500), transport: sql.json({ flow: "warehouse", direct: false }) } as any)}`;
    await got(530, 60);
    expect((await list(boss)).filter((r) => r.source === "local").every((r) => r.tone === "red")).toBe(true);
    await got(531, 90);
    expect((await list(boss)).filter((r) => r.source === "local").every((r) => r.tone === "done")).toBe(true);
    // receipts of a loading are part of its own line, not lines of their own
    expect((await list(boss)).filter((r) => r.source === "transfer").map((r) => r.id)).toEqual([`transfer:${U(520)}`]);
  });

  it("writes nothing", async () => {
    const count = async () => (await sql`select (select count(*) from purchase_lane_loads)::int a, (select count(*) from purchase_lane_events)::int b, (select count(*) from stock_movements)::int c, (select count(*) from goods_transfers)::int d`)[0];
    const before = await count(); await list(boss); await svc.readBusinessTracking(boss, { line: `shipment:${U(602)}` });
    expect(await count()).toEqual(before);
    expect(JSON.stringify(await list(boss))).not.toMatch(/amount|price|rate"|currency/i);
  });
});
