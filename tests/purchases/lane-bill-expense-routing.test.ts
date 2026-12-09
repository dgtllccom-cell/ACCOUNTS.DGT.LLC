import { beforeEach, expect, it, vi } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import { routeLaneToBillExpenses, transferLoads } from "@/lib/services/purchase-lane-service";

const state = vi.hoisted(() => ({ sql: null as any }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (run: any) => run(state.sql) }));

const id = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const admin = {
  userId: id(500), fullName: "DEV Finance", roles: ["super_admin"], isSuperAdmin: true, canViewFinancials: true,
  permissions: ["*:*"], assignments: [], cityBranchIds: [], countryIds: [], countryBranchIds: [],
} as unknown as ErpSession;

// Isolate the service's database boundary. Fail on any unexpected write/query.
const events: Array<{ laneId: string; detail: Record<string, unknown> }> = [];
const lanes = new Map([
  [id(1), { sales_order_id: id(11), transfer_destination: null }],
  [id(2), { sales_order_id: id(11), transfer_destination: "general_sales_expenses" }],
  [id(3), { sales_order_id: id(19), transfer_destination: null }],
  [id(4), { sales_order_id: id(11), transfer_destination: null }],
]);
let billScope = true;

function sqlDouble() {
  class Query {
    constructor(readonly text: string, readonly args: unknown[]) {}
    then(resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve().then(() => execute(this.text, this.args)).then(resolve, reject);
    }
  }
  function execute(query: string, args: unknown[]): unknown[] {
    if (query.startsWith("select * from public.purchase_lane_loads")) {
      expect(query).toContain("for update");
      const lane = lanes.get(String(args[0]));
      return lane ? [{ ...lane, id: args[0], source_type: "sales_booking", source_id: id(12), lane_status: "loaded", lane_stock_qty: 2500 }] : [];
    }
    if (query.startsWith("select be.id from public.bill_expenses")) {
      expect(query).toContain("be.eligibility = 'active'");
      expect(query).toContain("for share");
      expect(args[0]).toBe("sales_booking");
      return args[1] === id(11) && billScope ? [{ id: id(21) }] : [];
    }
    if (query.startsWith("select coalesce(")) {
      const laneId = String(args[0]);
      const destination = events.some(e => e.laneId === laneId) ? "bill_expenses"
        : lanes.get(laneId)?.transfer_destination ? "general_expenses" : null;
      return [{ destination, reviewed: laneId === id(4) }];
    }
    if (query.startsWith("insert into public.purchase_lane_events")) {
      const [laneId, , type, from, to, detail] = args;
      expect(type).toBe("bill_expenses_routed");
      expect(from).toBe(to);
      events.push({ laneId: String(laneId), detail: detail as Record<string, unknown> });
      return [];
    }
    throw new Error("Unexpected database command: " + query);
  }
  const sql = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const args: unknown[] = [];
    const text = parts.reduce((q, part, i) => {
      const value = values[i - 1];
      if (i === 0) return part;
      if (value instanceof Query) { args.push(...value.args); return q + value.text + part; }
      args.push(value); return q + "?" + part;
    }, "").trim().replace(/\s+/g, " ");
    return new Query(text, args);
  };
  return Object.assign(sql, {
    unsafe: (text: string) => new Query(text, []),
    json: (value: unknown) => value,
    begin: (run: (tx: typeof sql) => Promise<unknown>) => run(sql),
  });
}

beforeEach(() => {
  events.length = 0;
  billScope = true;
  state.sql = sqlDouble();
});

it("links the exact original bill, records only one event on retry and refuses a General transfer afterwards", async () => {
  await expect(routeLaneToBillExpenses(admin, id(1))).resolves.toEqual({ billExpenseId: id(21) });
  await expect(routeLaneToBillExpenses(admin, id(1))).resolves.toEqual({ billExpenseId: id(21) });
  expect(events).toEqual([{ laneId: id(1), detail: { transferType: "bill_expenses", billExpenseId: id(21), sourceId: id(11) } }]);
  await expect(transferLoads(admin, [id(1)], { type: "general_sales_expenses" })).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
});

it("refuses existing General Expenses, missing or inaccessible bills, undisclosed legacy destination, and finance-denied roles", async () => {
  await expect(routeLaneToBillExpenses(admin, id(2))).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
  await expect(routeLaneToBillExpenses(admin, id(3))).rejects.toMatchObject({ code: "BILL_EXPENSE_UNAVAILABLE" });
  await expect(routeLaneToBillExpenses(admin, id(4))).rejects.toMatchObject({ code: "DUPLICATE_TRANSFER" });
  billScope = false;
  await expect(routeLaneToBillExpenses(admin, id(1))).rejects.toMatchObject({ code: "BILL_EXPENSE_UNAVAILABLE" });
  await expect(routeLaneToBillExpenses({ ...admin, isSuperAdmin: false, canViewFinancials: false }, id(4))).rejects.toThrow(/outside your access/);
  expect(events).toHaveLength(0);
});
