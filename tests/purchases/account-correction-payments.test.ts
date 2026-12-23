// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

type Line = { roznamcha_entry_id: string; ledger_id: string; debit: number; credit: number; currency: string; usd_rate: number };
type Pay = Record<string, any>;
type State = { lines: Line[]; payments: Pay[]; formData: any; posts: number; paymentUpdates: string[][] };

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ORDER, P0, Y0, P1, Y1, CASH, E0, EP1, EP2, USER, COUNTRY, PAY1, PAY2] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(ID);

const mock = vi.hoisted(() => ({
  state: null as any, failOnPost: 0, closedPeriod: false, dates: [] as string[], downstream: false, loading: 0, history: [] as any[],
  deniedLedger: null as string | null, inactiveLedger: null as string | null,
}));

vi.mock("@/lib/api/scope-middleware", () => ({
  authorizeApiScope: () => {},
  recordInHierarchyScope: (_session: unknown, ledger: { id: string }) => ledger.id !== mock.deniedLedger,
}));
vi.mock("@/lib/api/record-change-history", () => ({ writeRecordChangeHistory: async (row: unknown) => { mock.history.push(row); } }));
vi.mock("@/lib/services/purchase-booking-transfer-routing", () => ({ canEditTransferredPurchaseBooking: (s: { admin?: boolean }) => s.admin === true }));
vi.mock("@/lib/services/purchase-order-local-pg", () => ({ savePurchaseOrderTranslations: async () => {} }));
vi.mock("@/lib/db/local-postgres", () => ({
  withLocalPg: async (fn: (sql: unknown) => unknown) => {
    const tag = (parts: TemplateStringsArray, ...values: unknown[]) => {
      const q = parts.join("?").replace(/\s+/g, " ").trim();
      const st: State = mock.state;
      const ids = () => (values.find(Array.isArray) as string[]) ?? [];
      if (q.includes("set_config")) return [];
      if (q.includes("from public.purchase_orders po")) {
        return [{ id: ORDER, purchase_order_no: "AE-001-0004", country_id: COUNTRY, country_branch_id: null, city_branch_id: null, order_total: 1000,
          currency_code: "AED", ledger_posting_status: "posted", base_currency: "AED", edit_version: "2026-12-18T10:00:00+00", form_data: st.formData }];
      }
      if (q.includes("as matches")) return [{ matches: true }];
      if (q.includes("from public.purchase_order_payments where purchase_order_id")) return st.payments;
      if (q.includes("from public.stock_movements")) return [{ downstream: mock.downstream }];
      if (q.includes("from public.purchase_loading_records")) return [{ n: mock.loading }];
      if (q.includes("from public.ledgers")) {
        return ids().map((id) => ({ id, code: `C-${id.slice(-2)}`, name: `Ledger ${id.slice(-2)}`, country_id: COUNTRY, country_branch_id: null, city_branch_id: null,
          enterprise_account_id: null, account_id: null, customer_id: null, is_active: id !== mock.inactiveLedger }));
      }
      if (q.includes("select id, type, country_id")) return [{ id: E0, type: "journal", country_id: COUNTRY, country_branch_id: null, city_branch_id: null, status: "posted", entry_date: "2026-03-05" }];
      if (q.includes("select id, status, entry_date::text as entry_date from public.roznamcha_entries where deleted_at is null and id = any")) return ids().map((id) => ({ id, status: "posted", entry_date: id === EP1 ? "2026-03-10" : "2026-03-20" }));
      if (q.includes("from public.roznamcha_lines")) return st.lines.filter((l) => ids().includes(l.roznamcha_entry_id));
      if (q.includes("select public.post_roznamcha_entry")) {
        mock.dates.push(String(values[6]));
        if (mock.closedPeriod) throw new Error("Financial period March 2026 is closed and cannot accept postings");
        if (++st.posts === mock.failOnPost) throw new Error("posting engine refused the entry");
        const id = ID(100 + st.posts);
        const posted = (values.find((v) => v && typeof v === "object" && "__json" in (v as object)) as { __json: any[] }).__json;
        for (const l of posted) st.lines.push({ roznamcha_entry_id: id, ledger_id: l.ledgerId, debit: l.debit, credit: l.credit, currency: l.currency, usd_rate: l.usdRate });
        return [{ id }];
      }
      if (q.includes("update public.roznamcha_entries")) return [{ super_admin_serial_number: "SA-1" }];
      if (q.includes("update public.purchase_order_payments set debit_ledger_id")) {
        const targets = ids();
        if (q.includes("credit_ledger_id")) { st.paymentUpdates.push(["booking"]); }
        else st.paymentUpdates.push(targets);
        return [];
      }
      if (q.includes("update public.purchase_orders set form_data")) { st.formData = (values[0] as { __json: any }).__json; return []; }
      if (q.includes("from public.purchase_orders where id")) return [{ id: ORDER, purchase_order_no: "AE-001-0004", version: "2026-12-18T11:00:00.000000Z" }];
      if (q.includes("insert into public.audit_logs")) return [];
      throw new Error("Unexpected query: " + q);
    };
    (tag as any).json = (v: unknown) => ({ __json: v });
    (tag as any).begin = async (cb: (tx: unknown) => unknown) => {
      const snapshot = structuredClone(mock.state);
      try { return await cb(tag); } catch (e) { mock.state = snapshot; throw e; }
    };
    return fn(tag);
  },
}));

import { correctPurchaseBookingAccounts } from "@/lib/services/purchase-booking-edit";

const line = (e: string, ledger: string, debit: number, credit: number): Line => ({ roznamcha_entry_id: e, ledger_id: ledger, debit, credit, currency: "AED", usd_rate: 0.27 });
const pay = (id: string, entry: string, kind = "advance", status = "posted", posted = true): Pay =>
  ({ id, kind, status, roznamcha_entry_id: entry, posted_to_journal: posted, debit_ledger_id: Y0, credit_ledger_id: CASH, reference_no: id.slice(-2) });
const fresh = (): State => ({
  lines: [line(E0, P0, 1000, 0), line(E0, Y0, 0, 1000), line(EP1, Y0, 400, 0), line(EP1, CASH, 0, 400), line(EP2, Y0, 300, 0), line(EP2, CASH, 0, 300)],
  payments: [{ id: ID(20), kind: "booking", status: "posted", roznamcha_entry_id: E0, posted_to_journal: true, debit_ledger_id: P0, credit_ledger_id: Y0 },
    pay(PAY1, EP1), pay(PAY2, EP2, "remaining")],
  formData: { form: {}, workflow: {} }, posts: 0, paymentUpdates: [],
});
const run = (body: Record<string, unknown>, admin = true) => correctPurchaseBookingAccounts({
  session: { userId: USER, admin } as never, orderId: ORDER, ipAddress: null,
  body: { expectedUpdatedAt: "2026-12-18T10:00:00.000Z", reason: "Wrong accounts", ...body } as never });
const net = (ledger: string) => mock.state.lines.filter((l: Line) => l.ledger_id === ledger).reduce((t: number, l: Line) => t + l.debit - l.credit, 0);

beforeEach(() => { mock.state = fresh(); mock.failOnPost = 0; mock.closedPeriod = false; mock.dates = []; mock.downstream = false; mock.loading = 0; mock.history = []; mock.deniedLedger = null; mock.inactiveLedger = null; });

describe("correcting a posted booking that has posted payments", () => {
  it("DR-only: moves the purchase ledger with one entry and leaves the payments alone", async () => {
    const result = await run({ debitLedgerId: P1 });
    expect(mock.state.posts).toBe(1);
    expect(net(P0)).toBe(0); expect(net(P1)).toBe(1000);
    expect(net(Y0)).toBe(-1000 + 400 + 300);
    expect(mock.state.paymentUpdates).toEqual([["booking"]]);
    expect((result as any).correction.payments).toEqual([]);
  });

  it("CR-only with two payments: one entry for the booking plus one per payment, old payable nets to zero", async () => {
    const result = await run({ creditLedgerId: Y1 });
    expect(mock.state.posts).toBe(3);
    expect(net(Y0)).toBe(0);
    expect(net(Y1)).toBe(-1000 + 400 + 300);
    expect((result as any).correction.payments).toHaveLength(2);
    expect(mock.state.paymentUpdates).toEqual([["booking"], [PAY1, PAY2]]);
    expect(mock.state.formData.workflow.accountCorrections).toHaveLength(1);
    expect(mock.history).toHaveLength(1);
  });

  it("dates every correcting entry on the original date of the journal it corrects", async () => {
    await run({ creditLedgerId: Y1 });
    expect(mock.dates).toEqual(["2026-03-05", "2026-03-10", "2026-03-20"]);
  });

  it("refuses with a clear message, and posts nothing, when the original date is in a closed period", async () => {
    mock.closedPeriod = true;
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow(/period of 2026-03-05 is closed/);
    expect(mock.state.posts).toBe(0);
    expect(mock.history).toEqual([]);
  });

  it("both accounts: purchase and payable ledgers all move", async () => {
    await run({ debitLedgerId: P1, creditLedgerId: Y1 });
    expect(mock.state.posts).toBe(3);
    expect(net(P0)).toBe(0); expect(net(P1)).toBe(1000);
    expect(net(Y0)).toBe(0); expect(net(Y1)).toBe(-300);
  });

  it("is all or nothing: a failure on the second payment leaves everything as it was", async () => {
    mock.failOnPost = 3;
    const before = structuredClone(mock.state);
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow("posting engine refused");
    expect(mock.state.lines).toEqual(before.lines);
    expect(mock.state.paymentUpdates).toEqual([]);
    expect(mock.state.formData).toEqual(before.formData);
    expect(mock.history).toEqual([]);
  });

  it("refuses when a posted payment is not on the booking's payable ledger", async () => {
    mock.state.payments[1].debit_ledger_id = CASH;
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow(/does not|not posted on/);
    expect(mock.state.posts).toBe(0);
  });

  it("refuses a payable change when a posted payment is not in the ledger, but allows a DR-only change", async () => {
    mock.state.payments[2].posted_to_journal = false;
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow(/PAYMENT_NOT_IN_LEDGER/);
    await expect(run({ debitLedgerId: P1 })).resolves.toBeTruthy();
  });

  it("rejects an unauthorized new ledger before posting anything", async () => {
    mock.deniedLedger = P1;
    const before = structuredClone(mock.state);
    await expect(run({ debitLedgerId: P1 })).rejects.toThrow(/outside your authorized branch scope/);
    expect(mock.state).toEqual(before);
    expect(mock.history).toEqual([]);
  });

  it("rejects an inactive new ledger before posting anything", async () => {
    mock.inactiveLedger = Y1;
    const before = structuredClone(mock.state);
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow(/ledger is inactive/);
    expect(mock.state).toEqual(before);
    expect(mock.history).toEqual([]);
  });

  it("is still blocked by loading, stock, sales or transfer dependencies and for non-admins", async () => {
    mock.loading = 1;
    await expect(run({ creditLedgerId: Y1 })).rejects.toThrow(/LOADING/);
    mock.loading = 0; mock.downstream = true;
    await expect(run({ debitLedgerId: P1 })).rejects.toThrow(/DOWNSTREAM/);
    mock.downstream = false;
    await expect(run({ debitLedgerId: P1 }, false)).rejects.toThrow(/administrator/i);
    expect(mock.state.posts).toBe(0);
  });
});
