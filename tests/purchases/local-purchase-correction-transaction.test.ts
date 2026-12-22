import { describe, expect, it, vi } from "vitest";
import { simulateLocalPurchaseCorrection, type LocalPurchaseCorrectionSnapshot } from "@/lib/purchases/local-purchase-correction-simulation";
import {
  applyLocalPurchaseCorrection, isLocalPurchaseCorrectionTestingConnection, testingLocalPurchaseCorrectionTransaction,
  type CorrectionReceipt, type LocalPurchaseCorrectionTransaction
} from "@/lib/purchases/local-purchase-correction-transaction";

const database = vi.hoisted(() => ({
  url: "", transactions: [] as string[], queries: [] as string[],
  respond: null as null | ((sql: string, values: unknown[]) => unknown),
}));
vi.mock("@/lib/db/local-postgres", () => ({
  getDbUrl: () => database.url,
  withLocalPg: (fn: (pg: unknown) => unknown) => fn({
    begin: async (isolation: string, work: (sql: unknown) => unknown) => {
      database.transactions.push(isolation);
      const sql = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => {
        const text = strings.join("?");
        database.queries.push(text);
        return database.respond ? database.respond(text, values) : [{ id: "bill" }];
      }, { json: (x: unknown) => x });
      return work(sql);
    },
  }),
}));

const scope = { companyId: "c", countryId: "ae", countryBranchId: "main", cityBranchId: "city" };
const snapshot = (): LocalPurchaseCorrectionSnapshot => ({
  actor: { id: "operator", correctionAuthorized: true, scope: { ...scope } },
  bill: { id: "bill", number: "LP-TEST-01", revision: "b1", scope, status: "posted", paymentMode: "credit",
    voucherId: "voucher", currency: "AED", total: "357000.0000", quantity: "2100.0000" },
  voucher: { id: "voucher", revision: "v1", originalForBillId: "bill", status: "posted",
    sourceType: "local_purchase_transfer", scope, domain: "business", reversed: false,
    lines: [
      { ledgerId: "wl", accountId: null, currency: "AED", rate: "3.6725", usdAmount: "97208.7134", debit: "357000", credit: "0" },
      { ledgerId: "pl", accountId: null, currency: "AED", rate: "3.6725", usdAmount: "97208.7134", debit: "0", credit: "357000" },
    ],
  },
  approval: { id: "approval", approved: true, approverId: "reviewer", expiresAt: "2026-12-14T00:00:00Z", billId: "bill",
    billRevision: "b1", voucherId: "voucher", voucherRevision: "v1", debitAccountId: "purchase", creditAccountId: "supplier",
    currency: "AED", total: "357000", quantity: "2100", correctionDate: "2026-12-13", reason: "Verified wrong book accounts" },
  plannedDate: "2026-12-13",
  observedAt: "2026-12-13T10:00:00Z",
  ledgers: [["wl", "warehouse"], ["pl", "purchase"], ["sl", "supplier"]].map(([id, accountId]) =>
    ({ id, accountId, scope: { ...scope }, active: true, currency: "AED", domain: "business" })),
  dependencies: { structuredPayments: "clear", legacyPayments: "clear", legacyMirror: "clear", taxOrExternalDocuments: "clear",
    derivedBalances: "clear", existingCorrection: "clear", openFinancialPeriod: "clear", financeReviewRef: "finance-review-fixture" },
});

const expected = simulateLocalPurchaseCorrection(snapshot());
if (expected.status !== "simulation_only") throw Error("Invalid test fixture");
type Plan = typeof expected.plan;
const request = { billId: "bill", approvalId: "approval", expectedSnapshotHash: expected.snapshotHash };

function harness(options: { denied?: boolean; failReplacement?: boolean; badStock?: boolean; badBalance?: boolean; hideContra?: boolean; failAudit?: boolean; stalePaymentTarget?: boolean } = {}) {
  const original = {
    voucher: "voucher", activePurchaseAccount: "warehouse", activeSupplierAccount: "purchase", paymentSupplier: "purchase", reversed: false,
    originalHash: "immutable-original-2-lines", billHash: "immutable-bill-2100", stockHash: "stock-lots-unchanged",
    paymentsHash: "no-late-payments", writes: [] as Plan["contra"][], receipt: null as CorrectionReceipt | null,
  };
  let persisted = structuredClone(original);
  let serialized = Promise.resolve();
  let attemptCount = 0;
  const transaction = <T>(billId: string, fn: (tx: LocalPurchaseCorrectionTransaction) => Promise<T>): Promise<T> => {
    expect(billId).toBe("bill");
    const run = serialized.then(async () => {
      const stage = structuredClone(persisted);
      let locked = false;
      let latestPlan: Plan | null = null;
      const before = () => ({
        immutableBillHash: stage.billHash,
        immutableOriginalVoucherHash: stage.originalHash,
        stockHash: stage.stockHash,
        paymentsHash: stage.paymentsHash,
      });
      const result = await fn({
        lockFinanceScope: async () => { locked = true; return true; },
        authorizeOperator: async () => locked && !options.denied,
        findReceiptForBill: async () => stage.receipt,
        verifyPersistedReceipt: async receipt => stage.voucher === receipt.replacementVoucherId && stage.reversed &&
          stage.paymentSupplier === receipt.paymentAutoDebitAccountId && receipt.paymentAutoDebitLedgerId === "sl",
        loadAuthorizedSnapshot: async () => snapshot(),
        captureIntegrityBefore: async () => before(),
        postContra: async plan => { expect(locked).toBe(true); attemptCount++; stage.writes.push(plan.contra); return "contra"; },
        retainAndMarkOriginalReversed: async (_plan, id) => { expect(id).toBe("contra"); stage.reversed = true; },
        postReplacement: async plan => {
          expect(stage.reversed).toBe(true);
          if (options.failReplacement) throw Error("Canonical writer failed");
          latestPlan = plan;
          stage.writes.push(plan.replacement);
          return "replacement";
        },
        updateEffectiveBillPosting: async (plan, id) => {
          stage.voucher = id;
          stage.activePurchaseAccount = plan.replacement[0].accountId;
          stage.activeSupplierAccount = plan.replacement[1].accountId;
          if (!options.stalePaymentTarget) stage.paymentSupplier = plan.replacement[1].accountId;
          if (options.badStock) stage.stockHash = "unexpected-stock-change";
        },
        inspectResult: async receipt => ({
          ...before(),
          currentVoucherId: stage.voucher,
          originalRetainedAndReversed: stage.reversed && receipt.originalVoucherId === "voucher",
          replacementLinkedToBill: receipt.replacementVoucherId === stage.voucher,
          currentDebitAccountId: stage.activePurchaseAccount,
          currentCreditAccountId: stage.activeSupplierAccount,
          paymentAutoDebitAccountId: stage.paymentSupplier,
          paymentAutoDebitLedgerId: stage.paymentSupplier === "supplier" ? "sl" : "pl",
          contraLines: stage.writes[0] ?? [],
          replacementLines: stage.writes[1] ?? [],
          ledgerBalanceDelta: options.badBalance ? [] : latestPlan?.accountDelta ?? [],
          detailedLedgerVoucherIds: options.hideContra ? ["voucher", "replacement"] : ["voucher", "replacement", "contra"],
          activeBusinessVoucherIds: ["replacement"],
        }),
        appendUniqueAuditReceipt: async receipt => {
          if (options.failAudit) throw Error("Audit insert failed");
          expect(stage.receipt).toBe(null);
          stage.receipt = receipt;
        },
      });
      persisted = stage;
      return result;
    });
    serialized = run.then(() => {}, () => {});
    return run;
  };
  return { deps: { actorId: "operator", transaction }, data: () => persisted, calls: () => attemptCount, original };
}

describe("accounting-only correction transaction execution", () => {
  it("retains original and quantity, commits actual staged contra, replacement and audit, and replays once", async () => {
    const h = harness();
    const [first, second] = await Promise.all([
      applyLocalPurchaseCorrection(h.deps, request),
      applyLocalPurchaseCorrection(h.deps, request),
    ]);
    expect(first.status).toBe("applied");
    expect(second.status).toBe("replayed");
    expect(first.receipt).toEqual(second.receipt);
    expect(h.calls()).toBe(1);
    expect(h.data()).toMatchObject({
      voucher: "replacement", reversed: true, activePurchaseAccount: "purchase", activeSupplierAccount: "supplier",
      stockHash: h.original.stockHash, billHash: h.original.billHash, originalHash: h.original.originalHash,
      paymentsHash: h.original.paymentsHash, writes: [expected.plan.contra, expected.plan.replacement],
    });
  });

  it("rolls back all staged work when the replacement or durable audit fails", async () => {
    for (const options of [{ failReplacement: true }, { failAudit: true }]) {
      const h = harness(options);
      await expect(applyLocalPurchaseCorrection(h.deps, request)).rejects.toThrow();
      expect(h.data()).toEqual(h.original);
    }
  });

  it("rolls back if stock changes or resulting ledger balances/visibility cannot be proved", async () => {
    for (const options of [{ badStock: true }, { badBalance: true }, { hideContra: true }]) {
      const h = harness(options);
      await expect(applyLocalPurchaseCorrection(h.deps, request)).rejects.toThrow();
      expect(h.data()).toEqual(h.original);
    }
  });

  it("rolls back the bill and voucher correction when Credit Payment still uses the old supplier", async () => {
    const h = harness({ stalePaymentTarget: true });
    await expect(applyLocalPurchaseCorrection(h.deps, request)).rejects.toThrow("CREDIT_PAYMENT_TARGET_NOT_VERIFIED");
    expect(h.data()).toEqual(h.original);
  });

  it("refuses a stale preview and unauthorized account operator before the first write", async () => {
    const h = harness();
    await expect(applyLocalPurchaseCorrection(h.deps, { ...request, expectedSnapshotHash: "a".repeat(64) }))
      .rejects.toThrow("APPROVED_SNAPSHOT_CHANGED");
    expect(h.calls()).toBe(0);
    const denied = harness({ denied: true });
    await expect(applyLocalPurchaseCorrection(denied.deps, request)).rejects.toThrow("CORRECTION_FORBIDDEN");
    expect(denied.calls()).toBe(0);
  });

  it("blocks a different request for the same original already corrected", async () => {
    const h = harness();
    await applyLocalPurchaseCorrection(h.deps, request);
    await expect(applyLocalPurchaseCorrection(h.deps, { ...request, approvalId: "another" }))
      .rejects.toThrow("BILL_ALREADY_CORRECTED_DIFFERENT_REQUEST");
    expect(h.calls()).toBe(1);
  });

  it("accepts the exact TESTING direct or pooler identities, not lookalikes, localhost or production", () => {
    const development = "csesvyxxjivnkkozgopt";
    expect(isLocalPurchaseCorrectionTestingConnection("postgres://postgres@db." + development + ".supabase.co/postgres")).toBe(true);
    expect(isLocalPurchaseCorrectionTestingConnection("postgres://postgres." + development + "@aws-0-test.pooler.supabase.com/postgres")).toBe(true);
    for (const url of ["", "not a url", "postgres://postgres@localhost/postgres", "postgres://postgres@db.inmayhrxucimxqhgseqi.supabase.co/postgres",
      "postgres://postgres." + development + "@fake.pooler.supabase.com.example.org/postgres",
      "postgres://postgres.inmayhrxucimxqhgseqi@aws-0-test.pooler.supabase.com/postgres"]) {
      expect(isLocalPurchaseCorrectionTestingConnection(url)).toBe(false);
    }
  });

  it("starts the mocked PostgreSQL boundary SERIALIZABLE and locks the purchase before entering the adapter", async () => {
    database.url = "postgres://postgres@db.csesvyxxjivnkkozgopt.supabase.co/postgres";
    database.transactions.length = 0; database.queries.length = 0;
    const transaction = testingLocalPurchaseCorrectionTransaction(() => {
      expect(database.queries[0]).toMatch(/from public\.local_purchases[\s\S]*for update/i);
      return {} as LocalPurchaseCorrectionTransaction;
    });
    expect(await transaction("bill", async () => "fixture-ok")).toBe("fixture-ok");
    expect(database.transactions).toEqual(["isolation level serializable"]);
    database.url = "postgres://postgres@db.inmayhrxucimxqhgseqi.supabase.co/postgres";
    await expect(transaction("bill", async () => "must-not-run")).rejects.toThrow("TESTING_DATABASE_REQUIRED");
    expect(database.transactions).toHaveLength(1);
  });
  it("calls the canonical ERP writer without bypass, preserves FX and links only a verified posting", async () => {
    database.url = "postgres://postgres@db.csesvyxxjivnkkozgopt.supabase.co/postgres";
    let corruptFx = false;
    database.respond = (q, values) => {
      if (q.includes("public.local_purchases")) return [{ id: "bill" }];
      if (q.includes("auth.uid")) return [{ id: "operator" }];
      if (q.includes("public.financial_periods")) return [{ id: "open", status: "open" }];
      if (q.includes("public.post_roznamcha_entry")) {
        expect(q).toMatch(/,\s*false\s*\)/);
        expect(values[values.length - 1]).toMatchObject([
          { ledgerId: "pl", paymentEntryType: "debit", debit: "357000.0000", credit: "0", currency: "AED" },
          { ledgerId: "sl", paymentEntryType: "credit", debit: "0", credit: "357000.0000", currency: "AED" },
        ]);
        return [{ id: "replacement" }];
      }
      if (q.includes("public.roznamcha_lines")) return expected.plan.replacement.map(row =>
        corruptFx ? { ...row, usdAmount: "1.0000" } : row);
      if (q.includes("update public.roznamcha_entries")) {
        expect(values[0]).toBe("local_purchase_transfer");
        expect(values[1]).toBe("bill");
        return [{ id: "replacement" }];
      }
      throw Error(q);
    };
    try {
      let post: Parameters<Parameters<typeof testingLocalPurchaseCorrectionTransaction>[0]>[1] | undefined;
      const run = testingLocalPurchaseCorrectionTransaction((_tx, writer) => {
        post = writer;
        return {} as LocalPurchaseCorrectionTransaction;
      });
      const execute = () => run("bill", async () => {
        if (!post) throw Error("Writer not installed");
        return post(expected.plan, "replacement");
      });
      expect(await execute()).toBe("replacement");
      corruptFx = true;
      await expect(execute()).rejects.toThrow("CANONICAL_POSTING_LINE_OR_FX_MISMATCH");
    } finally {
      database.respond = null;
    }
  });

});
