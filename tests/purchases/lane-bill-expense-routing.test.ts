import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import { routeLaneToBillExpenses, transferLoads } from "@/lib/services/purchase-lane-service";

const state = vi.hoisted(() => ({ sql: null as any }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (run: any) => run(state.sql) }));

function sqlFor(db: Pick<PGlite, "query">) {
  class Query {
    constructor(readonly render: (params: unknown[]) => string) {}
    then(resolve: (rows: any[]) => unknown, reject?: (error: unknown) => unknown) {
      const params: unknown[] = [];
      return db.query(this.render(params), params).then(result => resolve(result.rows), reject);
    }
  }
  return Object.assign((parts: TemplateStringsArray, ...values: unknown[]) => new Query(params =>
    parts.reduce((q, text, i) => {
      const part = values[i - 1];
      return q + (i === 0 ? "" : part instanceof Query ? part.render(params) : "$" + params.push(part)) + text;
    }, "")), { unsafe: (text: string) => new Query(() => text), json: (value: unknown) => JSON.stringify(value) });
}

const id = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const admin = {
  userId: id(500), fullName: "DEV Finance", roles: ["super_admin"], isSuperAdmin: true, canViewFinancials: true,
  permissions: ["*:*"], assignments: [], cityBranchIds: [], countryIds: [], countryBranchIds: [],
} as unknown as ErpSession;
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  state.sql = Object.assign(sqlFor(db), { begin: (work: (tx: ReturnType<typeof sqlFor>) => Promise<unknown>) => db.transaction(tx => work(sqlFor(tx))) });
  await db.exec(`
    create table public.purchase_lane_loads(id uuid primary key, source_type text, source_id uuid, sales_order_id uuid, purchase_order_id uuid,
      lane_status text, transfer_destination text, lane_stock_qty numeric, deleted_at timestamptz);
    create table public.purchase_lane_events(id uuid default gen_random_uuid(), lane_load_id uuid, purchase_order_id uuid,
      event_type text, from_status text, to_status text, detail jsonb, actor_id uuid, actor_name text, created_at timestamptz default now());
    create table public.purchase_lane_expenses(lane_load_id uuid, status text, deleted_at timestamptz, bill_expense_line_id uuid);
    create table public.bill_expenses(id uuid, source_module text, source_id uuid, eligibility text, deleted_at timestamptz);
    insert into public.purchase_lane_loads values
      ('${id(1)}','sales_booking','${id(12)}','${id(11)}',null,'loaded',null,2500,null),
      ('${id(2)}','sales_booking','${id(13)}','${id(11)}',null,'loaded','general_sales_expenses',2500,null),
      ('${id(3)}','sales_booking','${id(14)}','${id(19)}',null,'loaded',null,2500,null),
      ('${id(4)}','sales_booking','${id(15)}','${id(11)}',null,'loaded',null,2500,null);
    insert into public.bill_expenses values ('${id(21)}','sales_booking','${id(11)}','active',null);
    insert into public.purchase_lane_expenses values ('${id(4)}','reviewed',null,null);
  `);
});
afterAll(async () => { await db?.close(); });

it("links the exact sales booking, records only one event on retry and never changes stock or creates a bill/expense", async () => {
  const before = await db.query("select * from purchase_lane_loads order by id");
  await expect(routeLaneToBillExpenses(admin, id(1))).resolves.toEqual({ billExpenseId: id(21) });
  await expect(routeLaneToBillExpenses(admin, id(1))).resolves.toEqual({ billExpenseId: id(21) });
  const events = (await db.query("select event_type, detail from purchase_lane_events")).rows;
  expect(events).toEqual([{ event_type: "bill_expenses_routed", detail: { transferType: "bill_expenses", billExpenseId: id(21), sourceId: id(11) } }]);
  expect((await db.query("select * from purchase_lane_loads order by id")).rows).toEqual(before.rows);
  expect((await db.query("select * from bill_expenses")).rows).toHaveLength(1);
  expect((await db.query("select * from purchase_lane_expenses")).rows).toHaveLength(1);
  await expect(transferLoads(admin, [id(1)], { type: "general_sales_expenses" })).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
});

it("refuses General Expenses history, missing active bill, ambiguous reviewed history, and finance-denied roles", async () => {
  await expect(routeLaneToBillExpenses(admin, id(2))).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
  await expect(routeLaneToBillExpenses(admin, id(3))).rejects.toMatchObject({ code: "BILL_EXPENSE_UNAVAILABLE" });
  await expect(routeLaneToBillExpenses(admin, id(4))).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
  await expect(routeLaneToBillExpenses({ ...admin, isSuperAdmin: false, canViewFinancials: false }, id(4))).rejects.toThrow(/outside your access/);
});
