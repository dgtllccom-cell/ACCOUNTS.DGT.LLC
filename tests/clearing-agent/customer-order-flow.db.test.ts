// @vitest-environment node
/**
 * Customer order flow against a real (throw-away, local) PostgreSQL: saving, bill numbers, office work, transfer, return and posting.
 * Runs only when ORDER_FLOW_TEST_DB points at a local database with the migrations applied; never against a remote one.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [AE, PK, MAIN_AE, MAIN_PK, DXB, QTA, ADMIN, QUSER, CUST, EXP, CASH, EXPL, CASHL] = Array.from({ length: 13 }, (_, i) => id(i + 1));
const holder = vi.hoisted(() => ({ session: null as any, sql: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));
// the ERP's Supabase admin client, answered by the same local database
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: async () => ({ data: null, error: { message: "not here" } }),
    from: (table: string) => {
      const where: Array<[string, unknown]> = []; let patch: any = null, row: any = null, single = false;
      const run = async () => {
        const s = holder.sql;
        try {
          if (row) return { data: await s`insert into ${s(table)} ${s(row)} returning *`, error: null };
          let cond = s`true`;
          for (const [k, v] of where) cond = v === null ? s`${cond} and ${s(k)} is null` : s`${cond} and ${s(k)} = ${v as any}`;
          const rows = patch ? await s`update ${s(table)} set ${s(patch)} where ${cond} returning *` : await s`select * from ${s(table)} where ${cond}`;
          return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e: any) { return { data: null, error: { message: e.message } }; }
      };
      const chain: any = { select: () => chain, order: () => chain, limit: () => chain, in: () => chain, eq: (k: string, v: unknown) => { where.push([k, v]); return chain; }, is: (k: string) => { where.push([k, null]); return chain; }, update: (p: any) => { patch = p; return chain; }, insert: (p: any) => { row = p; return chain; }, maybeSingle: () => { single = true; return run(); }, single: () => { single = true; return run(); }, then: (a: any, b: any) => run().then(a, b) };
      return chain;
    }
  })
}));

const session = (over: any = {}) => ({ userId: ADMIN, email: "a@test", fullName: "Test Admin", isSuperAdmin: true, isGlobalScope: true, canViewFinancials: true, roles: ["super_admin"], permissions: ["*:*"], countryIds: [AE, PK], countryBranchIds: [MAIN_AE, MAIN_PK], cityBranchIds: [DXB, QTA], clearingAgentIds: [], preferredLanguage: "en", ...over });
const quetta = () => session({ userId: QUSER, fullName: "Quetta User", isSuperAdmin: false, isGlobalScope: false, operationalDomains: ["shipping"], roles: ["city_branch_user"], permissions: ["shipping_records:read", "shipping_records:update"], countryIds: [], countryBranchIds: [], cityBranchIds: [QTA] });
const form = (over: any = {}) => ({
  operation_type: "import", movement_scenario: "Import", bill_choices: {}, transport_mode: "by_road", movement_type: "import", customer_id: null, customer_name: "Test Customer",
  loading_country_id: PK, loading_country_name: "Pakistan", receiving_country_id: AE, receiving_country_name: "United Arab Emirates",
  loading_customs_required: true, loading_customs_handled_by: "our_branch", loading_customs_branch_id: QTA, loading_customs_branch_name: "Quetta City Branch", loading_customs_user_id: QUSER, loading_customs_user_name: "Quetta User",
  receiving_customs_required: true, receiving_customs_handled_by: "external_agent", receiving_customs_agent_account_id: CASH, receiving_customs_agent_account_name: "Test Cash",
  intermediate_stages: [], carriers: { "leg-1": { truckNumber: "T-2" } }, other_bills: [], legs: [], city_branch_id: DXB, country_branch_id: MAIN_AE, country_id: AE, ...over
});

describe.skipIf(!local)("customer order flow (local database)", () => {
  const sql = local ? postgres(URL_, { max: 1, onnotice: () => undefined }) : (null as any);
  const post = async (route: any, body: any, orderId?: string) => { const { NextRequest } = await import("next/server"); const res = await route(new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: orderId ?? "" }) }); return { status: res.status, body: await res.json() }; };
  const put = async (table: string, rows: any[]) => {
    for (const r of rows) {
      // the columns this schema insists on and the test does not care about
      const need = await sql`select column_name, data_type, udt_name from information_schema.columns where table_schema = 'public' and table_name = ${table} and is_nullable = 'NO' and column_default is null`;
      const known = new Set((await sql`select column_name from information_schema.columns where table_schema = 'public' and table_name = ${table}`).map((c: any) => c.column_name));
      const full: any = Object.fromEntries(Object.entries(r).filter(([k]) => known.has(k)));
      for (const c of need as any[]) if (!(c.column_name in full)) full[c.column_name] = /char|text/.test(c.data_type) ? `T${Math.random().toString(36).slice(2, 8)}` : c.data_type === "uuid" ? ADMIN : c.data_type === "boolean" ? false : 0;
      await sql`insert into ${sql(table)} ${sql(full)} on conflict do nothing`;
    }
  };  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; holder.sql = sql; holder.session = session();

    await sql`insert into auth.users (id, email) values (${ADMIN}, 'a@test'), (${QUSER}, 'q@test') on conflict do nothing`;
    await sql`set session_replication_role = replica`;
    await put("countries", [{ id: AE, name: "United Arab Emirates", iso2: "AE", currency_code: "AED" }, { id: PK, name: "Pakistan", iso2: "PK", currency_code: "PKR" }]);
    const [ae] = await sql`select id from countries where iso2 = 'AE'`, [pk] = await sql`select id from countries where iso2 = 'PK'`;
    if (ae.id !== AE) await sql`update countries set id = ${AE} where iso2 = 'AE'`; if (pk.id !== PK) await sql`update countries set id = ${PK} where iso2 = 'PK'`;
    await put("profiles", [{ id: ADMIN, full_name: "Test Admin", email: "a@test" }, { id: QUSER, full_name: "Quetta User", email: "q@test" }]);
    await put("country_branches", [{ id: MAIN_AE, name: "UAE Main", country_id: AE, local_currency: "AED", currency: "AED" }, { id: MAIN_PK, name: "Pakistan Main", country_id: PK, local_currency: "PKR", currency: "PKR" }]);
    await put("city_branches", [{ id: DXB, name: "Dubai City Branch", country_id: AE, country_branch_id: MAIN_AE, local_currency: "AED", city_name: "Dubai" }, { id: QTA, name: "Quetta City Branch", country_id: PK, country_branch_id: MAIN_PK, local_currency: "PKR", city_name: "Quetta" }]);
    await put("enterprise_accounts", [{ id: EXP, name: "Custom Expenses", code: "EXP-1", country_id: PK, country_branch_id: MAIN_PK, city_branch_id: QTA, scope: "city_branch", currency: "PKR", kind: "expense", account_kind: "expense" }, { id: CASH, name: "Test Cash", code: "CASH-1", country_id: PK, country_branch_id: MAIN_PK, city_branch_id: QTA, scope: "city_branch", currency: "PKR", kind: "asset", account_kind: "asset" }]);
    await put("ledgers", [{ id: EXPL, name: "Custom Expenses", code: "EXP-1", enterprise_account_id: EXP, country_id: PK, country_branch_id: MAIN_PK, city_branch_id: QTA, currency: "PKR", is_active: true, scope: "city_branch", kind: "expense", account_kind: "expense" }, { id: CASHL, name: "Test Cash", code: "CASH-1", enterprise_account_id: CASH, country_id: PK, country_branch_id: MAIN_PK, city_branch_id: QTA, currency: "PKR", is_active: true, scope: "city_branch" }]);
    await sql`set session_replication_role = origin`;
  }, 60_000);
  afterAll(async () => { await sql?.end(); });

  it("saves, numbers, sends, returns and posts", async () => {
    const orders = await import("@/app/api/erp/clearing-agent/customer-order/route"), one = await import("@/app/api/erp/clearing-agent/customer-order/[id]/route");
    const bills = await import("@/app/api/erp/clearing-agent/customer-order/[id]/bills/route"), office = await import("@/app/api/erp/clearing-agent/customer-order/[id]/office-work/route");
    const accounts = await import("@/app/api/erp/clearing-agent/expense-accounts/route");
    const made = await post(orders.POST, form());
    expect(made.body, JSON.stringify(made.body)).toMatchObject({ success: true });
    const order = made.body.data;
    expect(order.movement_scenario).toBe("Import"); expect(order.carriers["leg-1"].truckNumber).toBe("T-2");
    const own = order.expense_bills.find((b: any) => b.partyKind === "branch"), other = order.expense_bills.find((b: any) => b.partyKind === "account");
    expect(own.serials.entry).toMatch(/^EXP\/\w+\/\d{8}$/); expect(own.serials.country).toMatch(/^PK-EXP-/); expect(other.serials.country).toMatch(/^AE-EXP-/);
    expect(own).toMatchObject({ baseCurrency: "PKR", branchId: QTA });

    // office work goes to the Quetta user once, and does not hide the order's own hand-over
    const sent = await post(office.POST, { action: "send" }, order.id);
    expect(sent.body.data, JSON.stringify(sent.body)).toMatchObject({ names: ["Quetta User"], failed: "" });
    expect((await post(office.POST, { action: "send" }, order.id)).body.data.names).toEqual([]);
    const get = async () => (await (await one.GET(new (await import("next/server")).NextRequest("http://localhost/api"), { params: Promise.resolve({ id: order.id }) })).json()).data;
    expect((await get()).latest_handover).toBeNull();

    // the user's task opens this order
    const { listTransferCenterItems } = await import("@/lib/services/inter-country-transfer-service");
    const inbox = await listTransferCenterItems({ session: quetta() as any, tab: "incoming", transferType: "all", limit: 50, offset: 0 });
    expect(inbox.transfers.find((x: any) => x.source_id === order.id)?.metadata.targetUrl).toBe(`/dashboard/clearing-agent/export-customs-entry?work=${encodeURIComponent(`${order.id}|loading`)}`);

    // the DR account of Pakistan, by the admin
    const { NextRequest } = await import("next/server");
    const saved_ = await accounts.PUT(new NextRequest("http://localhost/api", { method: "PUT", body: JSON.stringify({ branchId: QTA, kind: "customs", accountId: EXP }) }));
    expect(saved_.status, await saved_.clone().text()).toBe(200);

    // the Quetta user writes and transfers; the browser's own totals are ignored
    holder.session = quetta();
    const bill = { date: "2026-12-27", remarks: "", branchId: QTA, credit: { id: CASH }, lines: [{ id: "1", details: "Customs fee", qty: "2", unitPrice: "500", amount: "", currency: "PKR", operation: "*", exchangeRate: "", taxPct: "", converted: 9, total: 999999 }, { id: "2", details: "Agent", qty: "", unitPrice: "", amount: "10", currency: "USD", operation: "*", exchangeRate: "280", taxPct: "" }] };
    const saved = await post(bills.POST, { action: "transfer", key: own.key, bill }, order.id);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const at = (list: any[]) => list.find((b: any) => b.key === own.key);
    expect(at(saved.body.data.expense_bills)).toMatchObject({ amount: "3800", status: "with_admin", debit: { id: EXP }, credit: { id: CASH } });
    expect((await post(bills.POST, { action: "post", key: own.key }, order.id)).status).toBe(403);
    expect((await post(bills.POST, { action: "save", key: own.key, bill }, order.id)).status).toBe(409);
    expect((await post(office.POST, { action: "complete", key: "loading" }, order.id)).body.data.office_tasks.loading.status).toBe("completed");

    holder.session = session();
    expect(at((await post(bills.POST, { action: "return", key: own.key, reason: "Receipt missing" }, order.id)).body.data.expense_bills)).toMatchObject({ status: "returned", returnReason: "Receipt missing" });
    await post(bills.POST, { action: "transfer", key: own.key, bill }, order.id);

    // saving the order again (even with a forged bill) never touches a bill that is with the admin
    const again = await (await one.PATCH(new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify({ ...form(), expense_bills: [{ ...own, amount: "1", status: "posted" }] }) }), { params: Promise.resolve({ id: order.id }) })).json();
    expect(at(again.data.expense_bills), JSON.stringify(again)).toMatchObject({ amount: "3800", status: "with_admin", serials: own.serials });
    // a save from a screen that does not know the flow keeps it
    const { movement_scenario: _a, bill_choices: _b, ...old } = form() as any;
    const legacy = await (await one.PATCH(new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify(old) }), { params: Promise.resolve({ id: order.id }) })).json();
    expect(at(legacy.data.expense_bills).status).toBe("with_admin"); expect(legacy.data.movement_scenario).toBe("Import");

    const posted = await post(bills.POST, { action: "post", key: own.key }, order.id);
    expect(posted.status, JSON.stringify(posted.body)).toBe(200);
    expect(at(posted.body.data.expense_bills)).toMatchObject({ status: "posted", postedBy: "Test Admin" });
    const [real] = await sql`select * from expenses_bills where reference_no = ${order.order_no}`;
    expect(real).toMatchObject({ bill_title: "customs_expenses", transferred_to_roznamcha: true, base_currency: "PKR", branch_id: QTA });
    const lines = await sql`select ledger_id, debit::float, credit::float from roznamcha_lines where roznamcha_entry_id = ${real.roznamcha_entry_id} order by debit desc`;
    expect(lines.map((l: any) => [l.ledger_id, l.debit, l.credit])).toEqual([[EXPL, 3800, 0], [CASHL, 0, 3800]]);
    expect((await post(bills.POST, { action: "post", key: own.key }, order.id)).status).toBe(409);
    expect((await sql`select count(*)::int as n from expenses_bills where reference_no = ${order.order_no}`)[0].n).toBe(1);
    const del = await one.DELETE(new NextRequest("http://localhost/api", { method: "DELETE" }), { params: Promise.resolve({ id: order.id }) });
    expect(del.status).not.toBe(200);
  }, 120_000);

  it("an order picked from the masters is saved through every step to the end", async () => {
    holder.session = session();
    const { NextRequest } = await import("next/server");
    const orders = await import("@/app/api/erp/clearing-agent/customer-order/route"), one = await import("@/app/api/erp/clearing-agent/customer-order/[id]/route"), flow = await import("@/app/api/erp/clearing-agent/customer-order/[id]/workflow/route");
    // two places of the Location master: a border that is no port, and a harbour that is also in Ports
    const BORDER = id(51), HARBOUR = id(52), PORT = id(53), WH = id(54), TRUCK = id(55), GOODS = id(56), CU = id(57);
    await sql`set session_replication_role = replica`;
    await sql`insert into ports (id, country_id, port_name) values (${PORT}, ${AE}, 'Test Harbour') on conflict do nothing`;
    await sql`insert into erp_locations (id, location_type, name, country_id, status, legacy_port_id) values (${BORDER}, 'land_border', 'Test Border', ${PK}, 'active', null), (${HARBOUR}, 'seaport', 'Test Harbour', ${AE}, 'active', ${PORT}) on conflict do nothing`;
    await put("customers", [{ id: CU, customer_name: "Real Customer", name: "Real Customer" }]); await put("warehouses", [{ id: WH, name: "Test Warehouse", warehouse_name: "Test Warehouse", country_id: AE }]);
    await put("goods", [{ id: GOODS, goods_name: "Raisins", name: "Raisins" }]); await put("trucks", [{ id: TRUCK, truck_number: "TRK-55", truck_name: "Test", country_id: AE }]);
    // the live database has this link; no migration in the repository creates it
    await sql`alter table enterprise_accounts add column if not exists customer_id uuid`;
    await sql`update enterprise_accounts set customer_id = ${CU} where id = ${EXP}`;
    await sql`set session_replication_role = origin`;
    const goods = [{ goodsId: GOODS, goodsName: "Raisins", goodsChsCode: "080620", unit: "Cartons", quantity: "200", kgPerQty: "50.25", totalKg: "10050", grossWeight: "10050", emptyKgPerUnit: "0.25", emptyWeight: "50", netWeight: "10000", warehouseSourceType: "company_warehouse", warehouseId: WH, warehouseName: "Test Warehouse" }];
    const full = form({
      customer_id: EXP, loading_port_id: BORDER, exit_border_port_id: BORDER, exit_border_port_name: "Test Border", destination_port_id: HARBOUR, entry_border_port_id: HARBOUR, entry_border_port_name: "Test Harbour",
      legs: [{ legNo: 1, fromCountryId: PK, fromCountryName: "Pakistan", toCountryId: AE, toCountryName: "United Arab Emirates", transportMode: "by_road", handlerType: "external_partner", partnerType: "clearing_agent", partnerAccountId: CASH, partnerName: "Test Cash", customsOfficeId: BORDER, truckId: TRUCK, truckRegistrationType: "registered", truckNumber: "TRK-55" }]
    });
    const made = await post(orders.POST, full);
    expect(made.body, JSON.stringify(made.body)).toMatchObject({ success: true });
    const order = made.body.data;
    expect(order).toMatchObject({ customer_id: CU, loading_port_id: null, exit_border_port_id: BORDER, exit_border_port_name: "Test Border", destination_port_id: PORT, entry_border_port_id: HARBOUR });
    const [leg] = await sql`select * from clearing_customer_order_legs where order_id = ${order.id}`;
    expect(leg).toMatchObject({ partner_account_id: CASHL, partner_name: "Test Cash", customs_office_id: null });

    const truck = { truckNumber: "TRK-55", truckDriverName: "Driver", truckDriverMobile: "+971500000001", truckRegistrationType: "registered" };
    const patch = async (more: any) => (await (await one.PATCH(new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify({ ...full, ...more }) }), { params: Promise.resolve({ id: order.id }) })).json());
    const more = { truck_id: TRUCK, truck_number: "TRK-55", truck_driver_name: "Driver", truck_driver_mobile: "+971500000001", truck_registration_type: "registered", truck_assignment_mode: "permanent" };
    expect(await patch(more)).toMatchObject({ success: true });
    const confirmed = await post(flow.POST, { action: "confirm_truck", ...truck, continueMyself: true }, order.id);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    const kept = await patch({ ...more, goods_items: goods, goods_id: GOODS, goods_quantity: 200, goods_gross_weight: 10050, goods_empty_weight: 50, goods_net_weight: 10000, loadingAllocations: [{ rowSerial: 1, warehouseId: WH, quantity: 200, unit: "Cartons" }] });
    expect(kept, JSON.stringify(kept)).toMatchObject({ success: true });
    const done = await post(flow.POST, { action: "complete_goods", goodsItems: goods }, order.id);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const [row] = await sql`select status, goods_gross_weight::float as gross, goods_empty_weight::float as empty, goods_net_weight::float as net, goods_items from clearing_customer_orders where id = ${order.id}`;
    expect(row).toMatchObject({ status: "completed", gross: 10050, empty: 50, net: 10000 });

    // the registers: contact, customer bill and the steps after the goods
    const office = await import("@/app/api/erp/clearing-agent/customer-order/[id]/office-work/route"), { orderStages, currentStage } = await import("@/lib/clearing/order-stages");
    await sql`update customers set mobile = '+971500000009' where id = ${CU}`;
    const read = async () => (await (await orders.GET(new NextRequest("http://localhost/api"))).json()).data.find((o: any) => o.id === order.id);
    let now = await read();
    expect(now).toMatchObject({ customer_phone: "+971500000009", created_by_name: "Test Admin", branch_name: "Dubai City Branch" });
    expect(now.customer_bill, JSON.stringify(now.customer_bill)).toMatchObject({ status: "draft", amount: "", type: "invoice" });
    expect(now.progress).toMatchObject({ truck: { by: "Test Admin" }, goods: { by: "Test Admin" } });
    expect((await post(office.POST, { action: "progress", key: "truck", done: true }, order.id)).status).toBe(404);
    for (let i = 0; i < 12 && currentStage(orderStages(now)); i++) {
      const step = currentStage(orderStages(now))!;
      const marked = await post(office.POST, { action: "progress", key: step.key, done: true, note: "GP-1" }, order.id);
      expect(marked.status, `${step.key} ${JSON.stringify(marked.body)}`).toBe(200);
      now = await read();
    }
    expect(currentStage(orderStages(now))).toBeNull();
    const last = orderStages(now).at(-1)!.key;
    await post(office.POST, { action: "progress", key: last, done: false }, order.id);
    expect(currentStage(orderStages(await read()))!.key).toBe(last);
  }, 120_000);

  it("a business request is only a message: accepting makes no order, the one who enters it is linked to it once", async () => {
    const { NextRequest } = await import("next/server"), one = await import("@/app/api/erp/handovers/[id]/route"), list = await import("@/app/api/erp/handovers/route"), orders = await import("@/app/api/erp/clearing-agent/customer-order/route");
    const H = id(71), OTHER = id(72), AGENT = id(73), FOREIGN = id(74), count = async () => (await sql`select count(*)::int as n from clearing_customer_orders`)[0].n, read = async () => (await sql`select status, shipping_request_id from business_shipping_handovers where id = ${H}`)[0];
    await sql`set session_replication_role = replica`;
    await put("clearing_agents", [{ id: AGENT, name: "Own Agent" }, { id: FOREIGN, name: "Other Agent" }]);
    const row = { action_type: "create_shipping_request", status: "submitted", business_source_module: "purchase_orders", business_source_id: id(75), country_id: PK, shared_payload: sql.json({ supplierName: "Shipper A" }) };
    await sql`delete from business_shipping_handovers where id in (${H}, ${OTHER})`;
    await put("business_shipping_handovers", [{ ...row, id: H, handover_no: "HO-71", clearing_agent_id: AGENT }, { ...row, id: OTHER, handover_no: "HO-72", clearing_agent_id: FOREIGN }]);
    await sql`set session_replication_role = origin`;
    const call = async (method: "GET" | "PATCH", which: string, body?: any) => { const res = await one[method](new NextRequest("http://localhost/api", { method, body: body && JSON.stringify(body) }), { params: Promise.resolve({ id: which }) }); return { status: res.status, body: await res.json() }; };
    const agent = session({ userId: QUSER, isSuperAdmin: false, isGlobalScope: false, isShippingScoped: true, operationalDomains: ["shipping"], roles: ["agent_user"], permissions: ["shipping_records:read", "shipping_records:create", "shipping_records:update"], clearingAgentIds: [AGENT] });
    const before = await count();

    // the business side does not answer its own request, and an agent answers only what was given to him
    holder.session = { ...agent, isShippingScoped: false, clearingAgentIds: [], operationalDomains: ["business"], roles: ["country_admin"] };
    expect((await call("PATCH", H, { action: "approve" })).status).toBe(403);
    holder.session = agent;
    expect((await call("PATCH", OTHER, { action: "approve" })).status).not.toBe(200);
    expect((await call("GET", OTHER)).status).toBe(404);
    const seen = (await (await list.GET(new NextRequest("http://localhost/api?as=agent"))).json()).data.rows;
    expect(seen.map((x: any) => x.handover_no)).toEqual(["HO-71"]);

    expect((await call("PATCH", H, { action: "approve" })).status).toBe(200);
    expect(await count()).toBe(before); expect(await read()).toMatchObject({ status: "accepted", shipping_request_id: null });
    expect((await call("GET", H)).body.data.handover).toMatchObject({ handover_no: "HO-71", shared_payload: { supplierName: "Shipper A" } });

    // his own order is tied to the request; a second order never takes it over, nor does the request of another agent
    holder.session = session();
    const made = (await post(orders.POST, form({ handover_id: H }))).body.data;
    expect((await read()).shipping_request_id).toBe(made.id);
    expect((await post(orders.POST, form({ handover_id: H }))).body.success).toBe(true);
    expect((await read()).shipping_request_id).toBe(made.id);
    expect((await call("PATCH", H, { action: "reject", reason: "late" })).status).not.toBe(200);
  }, 60_000);

  it("an order without a branch gets its bill numbers again when the branch is chosen", async () => {
    holder.session = session();
    const orders = await import("@/app/api/erp/clearing-agent/customer-order/route"), bills = await import("@/app/api/erp/clearing-agent/customer-order/[id]/bills/route");
    const order = (await post(orders.POST, form({ city_branch_id: null, country_branch_id: null, country_id: null, loading_customs_required: false }))).body.data;
    const b = order.expense_bills[0];
    expect(b.serials.country).toMatch(/^GLB-/); expect(b.branchId).toBeUndefined();
    const lines = [{ id: "1", details: "Fee", qty: "", unitPrice: "", amount: "100", currency: "AED", operation: "*", exchangeRate: "", taxPct: "" }];
    expect((await post(bills.POST, { action: "save", key: b.key, bill: { lines } }, order.id)).status).toBe(422);
    const ok = await post(bills.POST, { action: "save", key: b.key, bill: { lines, branchId: DXB } }, order.id);
    expect(ok.body.data.expense_bills.find((x: any) => x.key === b.key), JSON.stringify(ok.body)).toMatchObject({ branchId: DXB, baseCurrency: "AED", amount: "100", status: "draft", no: b.no });
    expect(b.no).toBe(1); expect(ok.body.data.expense_bills.map((x: any) => x.no)).toEqual(order.expense_bills.map((x: any) => x.no));

    // written, transferred to the Roznamcha, and posted by the admin of the bill's own branch; another country's account is never taken
    const { waitingBills } = await import("@/lib/services/clearing-order-flow-service");
    const pkr = lines.map((l) => ({ ...l, currency: "PKR", amount: "700" })), entry = { lines: pkr, branchId: QTA, debit: { id: EXP }, credit: { id: CASH } };
    expect((await post(bills.POST, { action: "transfer", key: b.key, bill: { lines, branchId: DXB, debit: { id: EXP }, credit: { id: CASH } } }, order.id)).status).toBe(422);
    expect((await post(bills.POST, { action: "transfer", key: b.key, bill: entry }, order.id)).status).toBe(200);
    const branchAdmin = (city: string, main: string, land: string) => session({ userId: QUSER, fullName: "Branch Admin", isSuperAdmin: false, isGlobalScope: false, operationalDomains: ["shipping"], roles: ["city_branch_admin"], permissions: ["shipping_records:read", "shipping_records:update", "roznamcha:create", "roznamcha:read", "roznamcha:post"], countryIds: [], countryBranchIds: [], cityBranchIds: [city], assignments: [{ role: "city_branch_admin", countryId: land, countryBranchId: main, cityBranchId: city }] });
    const waits = async (who: any) => (await waitingBills(who)).some((x) => x.order.id === order.id && x.keys.includes(b.key));
    expect(await waits(branchAdmin(QTA, MAIN_PK, PK))).toBe(true); expect(await waits(branchAdmin(DXB, MAIN_AE, AE))).toBe(false); expect(await waits(session())).toBe(true);
    holder.session = branchAdmin(DXB, MAIN_AE, AE);
    expect((await post(bills.POST, { action: "post", key: b.key }, order.id)).status).toBe(403);
    holder.session = branchAdmin(QTA, MAIN_PK, PK);
    const booked = await post(bills.POST, { action: "post", key: b.key }, order.id);
    expect(booked.status, JSON.stringify(booked.body)).toBe(200);
    expect(booked.body.data.expense_bills.find((x: any) => x.key === b.key)).toMatchObject({ status: "posted", postedBy: "Branch Admin", amount: "700", baseCurrency: "PKR" });
    holder.session = session();
    expect(await waits(session())).toBe(false);
  }, 60_000);

  it("customs work goes to the chosen form, and the agent's entry clears it", async () => {
    const orders = await import("@/app/api/erp/clearing-agent/customer-order/route"), work = await import("@/app/api/erp/clearing-agent/customer-order/[id]/office-work/route");
    const { customsWorks } = await import("@/lib/clearing/customs-entries"), { getCustomerOrderById } = await import("@/lib/services/clearing-customer-order-service"), { withFlow } = await import("@/lib/clearing/order-flow");
    holder.session = session();
    const made = await post(orders.POST, form()); expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const orderId = made.body.data.id, act = (b: any) => post(work.POST, b, orderId), works = async () => customsWorks(withFlow((await getCustomerOrderById(orderId)) as any));
    const sent = await act({ action: "customs_form", key: "loading", form: "down_transit" });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body.data.customs_forms).toEqual({ loading: "down_transit" });
    const [task] = await sql`select metadata from inter_country_transfers where id = ${sent.body.data.office_tasks.loading.id}`, meta = typeof task.metadata === "string" ? JSON.parse(task.metadata) : task.metadata;
    expect(meta.targetUrl).toBe(`/dashboard/clearing-agent/down-transit-entry?work=${encodeURIComponent(`${orderId}|loading`)}`);
    expect((await works()).map((w) => [w.key, w.form, w.sent])).toEqual([["loading", "down_transit", true], ["receiving", "import", false]]);

    holder.session = session({ userId: CUST, isSuperAdmin: false, roles: ["city_branch_user"], permissions: ["shipping_records:read", "shipping_records:update"], cityBranchIds: [QTA], countryBranchIds: [], countryIds: [] });
    expect((await act({ action: "customs_entry", key: "loading", status: "submitted", values: {} })).status).toBe(403);
    holder.session = quetta();
    const values: any = { declarationNo: "GD-1", declarationDate: "2026-12-27", station: "Chaman", transitFee: "500", duty: "not of this form" };
    expect((await act({ action: "customs_entry", key: "loading", status: "submitted", values: { ...values, transitFee: "-1" } })).status).toBe(422);
    const saved = await act({ action: "customs_entry", key: "loading", status: "under_inspection", values });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const entry = saved.body.data.customs_entries.loading;
    expect(entry).toMatchObject({ form: "down_transit", status: "under_inspection", values: { declarationNo: "GD-1", transitFee: "500" } });
    expect(entry.values.duty).toBeUndefined(); expect(entry.serials.entry).toMatch(/^CDT\//);
    expect((await act({ action: "customs_entry", key: "loading", status: "cleared", values })).status).toBe(422);
    const full = { ...values, permitNo: "TP-1", entryPoint: "Chaman", entryDate: "2026-12-26", exitPoint: "Karachi Port", exitDate: "2026-12-27" };
    const done = await act({ action: "customs_entry", key: "loading", status: "cleared", values: full });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.data.customs_entries.loading.serials).toEqual(entry.serials);
    expect(done.body.data.progress["customs-loading"].note).toBe("GD-1"); expect(done.body.data.office_tasks.loading.status).toBe("completed");
    expect((await act({ action: "customs_entry", key: "loading", status: "submitted", values: full })).status).toBe(409);
    holder.session = session();
    expect((await act({ action: "customs_form", key: "loading", form: "import" })).status).toBe(409);
  }, 60_000);
});
