// @vitest-environment node
/** The sales journal against a real (throw-away, local) PostgreSQL: every bill comes with its loading and money facts. Never against a remote database. */
import { afterAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "", local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const [ORDER, ADMIN] = [id(1), id(2)];
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => ({ userId: ADMIN, email: "a@test", fullName: "Test Admin", isSuperAdmin: true, isGlobalScope: true, canViewFinancials: true, roles: ["super_admin"], permissions: ["*:*"], countryIds: [], countryBranchIds: [], cityBranchIds: [], preferredLanguage: "en" }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));

describe.skipIf(!local)("sales journal (local database)", () => {
  const sql = local ? postgres(URL_, { max: 1, onnotice: () => undefined }) : (null as any);
  afterAll(async () => { await sql?.end(); });
  it("returns the step facts of a bill", async () => {
    process.env.DATABASE_URL = URL_;
    const put = async (table: string, row: any) => {
      const cols = await sql`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = ${table} and is_generated = 'NEVER' and is_identity = 'NO'`;
      const known = new Set(cols.map((c: any) => c.column_name)), full: any = Object.fromEntries(Object.entries(row).filter(([k]) => known.has(k)));
      for (const c of cols as any[]) if (c.is_nullable === "NO" && c.column_default == null && !(c.column_name in full)) full[c.column_name] = /char|text/.test(c.data_type) ? "T" : c.data_type === "uuid" ? ADMIN : c.data_type === "boolean" ? false : c.data_type === "jsonb" ? sql.json({}) : /date|time/.test(c.data_type) ? "2026-12-27" : 0;
      await sql`insert into ${sql(table)} ${sql(full)} on conflict do nothing`;
    };
    await sql`set session_replication_role = replica`;
    await put("sales_orders", { id: ORDER, sales_order_no: "SO-T-1", customer_name: "Buyer", currency_code: "AED", order_total: 100, total_goods_original: 100, paid_amount: 0, remaining_amount: 100, sales_status: "Transferred", payment_status: "pending", ledger_posting_status: "posted", form_data: sql.json({ form: { currencyType: "AED", paymentType: "Credit" }, goodsEntries: [{ goodsName: "Rice", qtyNo: 10, totalAmount: 100, finalAmount: 100 }] }) });
    await put("sales_loading_records", { id: id(3), sales_order_id: ORDER, sales_booking_no: "SO-T-1", container_number: "C1", container_type: "Truck", loading_date: "2026-12-26", goods: sql.json([{ lineIndex: 0, goodsName: "Rice", quantity: 10 }]), details: sql.json({}) });
    await sql`set session_replication_role = origin`;
    const { GET } = await import("@/app/api/erp/sales/booking-journal-report/route"), { NextRequest } = await import("next/server"), { saleStage } = await import("@/lib/sales/sale-stage");
    const body = await (await GET(new NextRequest("http://localhost/api?limit=50"))).json(), bill = (body.data?.reports ?? body.reports ?? []).find((r: any) => r.id === ORDER);
    expect(bill, JSON.stringify(body).slice(0, 400)).toBeTruthy();
    expect(bill.loading).toMatchObject({ records: 1, received: 0, firstAt: "2026-12-26" });
    expect(bill.finance, JSON.stringify(bill.finance)).toBeTruthy();
    expect(saleStage(bill)).toBe("delivered");
  }, 60_000);
});
