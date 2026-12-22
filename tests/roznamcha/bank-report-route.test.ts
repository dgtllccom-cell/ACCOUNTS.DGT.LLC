/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(), authorize: vi.fn(), createClient: vi.fn(),
  filterInvestment: vi.fn(), reversalIds: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: mocks.requireSession }));
vi.mock("@/lib/api/scope-middleware", () => ({
  authorizeApiScope: mocks.authorize,
  getScopeFromSearchParams: (request: NextRequest) => ({
    countryId: request.nextUrl.searchParams.get("countryId"),
    countryBranchId: request.nextUrl.searchParams.get("countryBranchId"),
    cityBranchId: request.nextUrl.searchParams.get("cityBranchId"),
  }),
}));
vi.mock("@/lib/api/supabase", () => ({ createApiSupabaseClient: mocks.createClient }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: async () => null }));
vi.mock("@/lib/investment/access", () => ({ filterInvestmentRows: mocks.filterInvestment, sqlInvestmentEntryVisible: vi.fn() }));
vi.mock("@/lib/roznamcha/reversal-pairs", () => ({ matchedReversalPairEntryIds: mocks.reversalIds }));
vi.mock("@/lib/roznamcha/daily-usd-rate", () => ({ canViewUsd: () => false, applyDailyUsdRates: vi.fn() }));
vi.mock("@/lib/roznamcha/local-purchase-source", () => ({ attachLocalPurchaseSource: async (rows: any[]) => rows }));
vi.mock("@/lib/permissions/middleware", () => ({ resolveReportScope: () => ({ level: "branch" }) }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));
vi.mock("@/lib/i18n/localize-records", () => ({
  localizeJoinedNames: async (rows: any[]) => rows,
  localizeRecordFields: async (rows: any[]) => rows,
}));
vi.mock("@/lib/api/response", () => ({
  apiOk: (data: any) => Response.json({ ok: true, data }),
  handleApiError: (error: Error & { status?: number }) =>
    Response.json({ ok: false, error: error.message }, { status: error.status ?? 500 }),
}));

import { GET } from "@/app/api/erp/roznamcha/reports/route";

const session = { isSuperAdmin: false, assignments: [{ cityBranchId: "city-a", countryBranchId: "branch-a", countryId: "country-a" }] };
const voucher = (id: string, code: string, debit: number, credit: number, fields: Record<string, unknown> = {}) => ({
  id, entry_category: "business", source_module: "purchase",
  journal_no: "PUR-" + id, voucher_no: "PV-" + id,
  country_id: "country-a", country_branch_id: "branch-a", city_branch_id: "city-a",
  entry_date: "2026-12-20T12:00:00.000Z", created_by: "user-a",
  status: "posted", deleted_at: null,
  roznamcha_lines: [
    { account_number: code, debit, credit: 0, currency: "AED", ledger_id: "bank-ledger", payment_entry_type: "bank_deposit", usd_rate: 2, usd_amount: debit / 2 },
    { account_number: "party", debit: 0, credit, currency: "AED", ledger_id: "party-ledger", payment_entry_type: "credit", usd_rate: 2, usd_amount: credit / 2 },
  ],
  ...fields,
});
const entries = [
  voucher("01-B", "A-B", 100, 100),
  voucher("02-BC", "A-BC", 200, 200, { source_module: "sales", entry_category: null, status: "pending" }),
  voucher("03-cash", "ONLY-CASH", 500, 500, { source_module: "cash_entry", entry_category: "bank" }),
  voucher("04-shipping", "ONLY-SHIP", 500, 500, { entry_category: "shipping" }),
  voucher("05-normal", "ORDINARY", 500, 500),
  voucher("06-other-city", "OTHER-CITY", 500, 500, { city_branch_id: "city-b" }),
  voucher("07-other-country", "OTHER-COUNTRY", 500, 500, { country_id: "country-b" }),
  voucher("08-deleted", "DELETED-VOUCHER", 500, 500, { deleted_at: "2026-12-21" }),
  voucher("09-investment", "PRIVATE-INVESTMENT", 500, 500),
  voucher("10-reversed", "REVERSAL", 500, 500),
  voucher("11-old", "OLD", 500, 500, { entry_date: "2026-12-01T12:00:00.000Z" }),
  voucher("12-other-user", "OTHER-USER", 500, 500, { created_by: "user-b" }),
  voucher("13-deleted-account", "DELETED-ACCOUNT", 500, 500),
];
const master = entries.map((e, i) => ({
  id: String(i), code: e.roznamcha_lines[0].account_number,
  category: e.id === "02-BC" ? "B/C" : e.id === "05-normal" ? "C" : "B",
  deleted_at: e.id === "13-deleted-account" ? "2026-12-20" : null,
}));

// A deliberately tiny server row cap, including on account lookups. Every
// filter is ANDed across calls, equivalent to PostgREST's query semantics.
function makeClient() {
  const lookedUpCodes: string[] = [];
  const readTables: string[] = [];
  const client = {
    from(table: string) {
      readTables.push(table);
      assert.ok(table === "roznamcha_entries" || table === "enterprise_accounts");
      let records: any[] = (table === "roznamcha_entries" ? entries : master).slice();
      let counted = false;
      const sort: Array<{ column: string; ascending: boolean }> = [];
      const query = {
        select(_columns: string, options?: { count: string }) {
          counted = options?.count === "exact";
          return query;
        },
        is(column: string, value: null) {
          records = records.filter((r) => (r[column] ?? null) === value);
          return query;
        },
        eq(column: string, value: string) {
          records = records.filter((r) => r[column] === value);
          return query;
        },
        or(filter: string) {
          const clauses = filter.split(",").map((clause) => clause.split("."));
          records = records.filter((r) => clauses.some(([column, op, value]) => {
            if (op === "is") return r[column] == null && value === "null";
            if (op === "eq") return r[column] === value;
            if (op === "neq") return r[column] != null && r[column] !== value;
            throw new Error("Unexpected OR operator: " + op);
          }));
          return query;
        },
        gte(column: string, value: string) {
          records = records.filter((r) => r[column] >= value);
          return query;
        },
        lte(column: string, value: string) {
          records = records.filter((r) => r[column] <= value);
          return query;
        },
        in(column: string, values: string[]) {
          if (column === "code") lookedUpCodes.push(...values);
          records = records.filter((r) => values.includes(r[column]));
          return query;
        },
        order(column: string, options: { ascending: boolean }) {
          sort.push({ column, ascending: options.ascending });
          return query;
        },
        async range(from: number, to: number) {
          assert.ok(counted);
          records.sort((a, b) => {
            for (const { column, ascending } of sort) {
              const delta = String(a[column]).localeCompare(String(b[column]));
              if (delta) return ascending ? delta : -delta;
            }
            return 0;
          });
          return { data: records.slice(from, Math.min(to + 1, from + 2)), count: records.length, error: null };
        },
      };
      return query;
    },
  };
  return { client, lookedUpCodes, readTables };
}

function request(query = "") {
  return { nextUrl: new URL("http://localhost/api/erp/roznamcha/reports?entryCategory=bank&" + query) } as NextRequest;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireSession.mockResolvedValue(session);
  mocks.filterInvestment.mockImplementation(async (_session, _kind, rows: any[]) => rows.filter((r) => r.id !== "09-investment"));
  mocks.reversalIds.mockResolvedValue(new Set(["10-reversed"]));
});

test("GET fallback preserves branch/explicit/date/user/investment/reversal scopes and voucher totals before pagination", async () => {
  const db = makeClient();
  mocks.createClient.mockResolvedValue(db.client);
  const original = JSON.stringify(entries);
  const response = await GET(request("countryId=country-a&fromDate=2026-12-20&toDate=2026-12-20&userId=user-a&sortDir=asc&page=2&pageSize=1"));
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.totalCount, 2);
  assert.equal(data.totalDebit, 300);
  assert.equal(data.totalCredit, 300);
  assert.equal(data.netBalance, 0);
  assert.equal(data.postedCount, 1);
  assert.equal(data.pendingCount, 1);
  assert.deepEqual(data.entries.map((e: any) => e.id), ["02-BC"]);
  assert.equal(data.entries[0].roznamcha_lines.length, 2);
  assert.equal(data.entries[0].roznamcha_lines[0].debit, 200);
  assert.equal(data.entries[0].roznamcha_lines[1].credit, 200);
  assert.equal(data.entries[0].roznamcha_lines[0].usd_rate, null);
  assert.equal(data.entries[0].roznamcha_lines[0].usd_amount, null);
  assert.equal(JSON.stringify(entries), original);
  assert.deepEqual([...new Set(db.lookedUpCodes)].sort(), ["A-B", "A-BC", "ORDINARY", "DELETED-ACCOUNT", "party"].sort());
  assert.equal(mocks.authorize.mock.calls.length, 1);
  assert.deepEqual(mocks.authorize.mock.calls[0][1], {
    resource: "roznamcha", action: "read", countryId: "country-a", countryBranchId: null, cityBranchId: null,
  });
});

test("GET fallback cannot widen a restricted user's empty assignment list", async () => {
  const db = makeClient();
  mocks.createClient.mockResolvedValue(db.client);
  mocks.requireSession.mockResolvedValue({ isSuperAdmin: false, assignments: [] });
  const response = await GET(request());
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.entries, []);
  assert.equal(data.totalCount, 0);
  assert.equal(data.totalDebit, 0);
  assert.deepEqual(db.lookedUpCodes, []);
});

test("GET fallback denies unauthorized scope before any data read", async () => {
  mocks.authorize.mockImplementation(() => { throw Object.assign(new Error("Forbidden"), { status: 403 }); });
  const response = await GET(request("cityBranchId=city-b"));
  assert.equal(response.status, 403);
  assert.equal(mocks.createClient.mock.calls.length, 0);
});

test("GET fallback fails closed on investment permission lookup failure", async () => {
  const db = makeClient();
  mocks.createClient.mockResolvedValue(db.client);
  mocks.filterInvestment.mockRejectedValueOnce(new Error("permission check failed"));
  const response = await GET(request());
  assert.equal(response.status, 500);
  assert.deepEqual(db.lookedUpCodes, []);
});
