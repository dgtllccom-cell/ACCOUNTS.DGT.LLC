import { describe, expect, it } from "vitest";
import { simulateLocalPurchaseCorrection, type LocalPurchaseCorrectionSnapshot } from "@/lib/purchases/local-purchase-correction-simulation";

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

function blocked(row: LocalPurchaseCorrectionSnapshot, code: string) {
  expect(simulateLocalPurchaseCorrection(row)).toMatchObject({ status: "blocked", blockers: expect.arrayContaining([code]) });
}

describe("posted Local Purchase financial-only correction simulation", () => {
  it("shows exact balanced counter-posting and replacement for a ledger-only original, with no mutation", () => {
    const input = snapshot(); const before = JSON.stringify(input);
    const result = simulateLocalPurchaseCorrection(input);
    expect(result.status).toBe("simulation_only");
    if (result.status !== "simulation_only") throw Error(result.blockers.join(", "));
    expect(result.plan.originalQuantityUnchanged).toBe("2100.0000");
    expect(result.plan.contra).toMatchObject([
      { accountId: "purchase", side: "debit", amount: "357000.0000", usdAmount: "97208.7134" },
      { accountId: "warehouse", side: "credit", amount: "357000.0000", usdAmount: "97208.7134" },
    ]);
    expect(result.plan.replacement).toMatchObject([
      { accountId: "purchase", side: "debit", amount: "357000.0000", rate: "3.6725" },
      { accountId: "supplier", side: "credit", amount: "357000.0000", rate: "3.6725" },
    ]);
    expect(result.plan.accountDelta).toEqual([
      { accountId: "purchase", signedDebit: "714000.0000" },
      { accountId: "warehouse", signedDebit: "-357000.0000" },
      { accountId: "supplier", signedDebit: "-357000.0000" },
    ]);
    expect(simulateLocalPurchaseCorrection(input)).toEqual(result);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("never equates no structured payments with resolved legacy Daily Payment evidence", () => {
    const input = snapshot();
    input.dependencies.legacyPayments = "unknown";
    blocked(input, "LEGACY_PAYMENTS_REQUIRE_FINANCE_REVIEW");
    input.dependencies.legacyPayments = "clear";
    input.dependencies.financeReviewRef = null;
    blocked(input, "LEGACY_PAYMENTS_REQUIRE_FINANCE_REVIEW");
  });

  it("requires a live matching approval for exact bill, voucher, amount, currency, quantity and business date", () => {
    const input = snapshot();
    const cases = [
      { expiresAt: input.observedAt }, { billId: "other" }, { billRevision: "changed" }, { voucherRevision: "changed" },
      { quantity: "2200" }, { currency: "USD" }, { total: "357000.0001" }, { correctionDate: "2026-12-12" },
      { reason: "  " }, { approverId: input.actor.id },
    ];
    for (const change of cases) blocked({ ...input, approval: { ...input.approval, ...change } }, "MISSING_OR_STALE_EXACT_APPROVAL");
  });

  it("blocks an unauthorized or different-branch actor", () => {
    const input = snapshot();
    blocked({ ...input, actor: { ...input.actor, correctionAuthorized: false } }, "UNAUTHORIZED_SCOPE");
    blocked({ ...input, actor: { ...input.actor, scope: { ...scope, cityBranchId: "elsewhere" } } }, "UNAUTHORIZED_SCOPE");
  });

  it("blocks out-of-scope, duplicate, and inactive intended ledgers", () => {
    const input = snapshot();
    const [w, p, s] = input.ledgers;
    for (const ledgers of [
      [w, p, { ...s, scope: { ...scope, countryId: "other" } }],
      [w, p, { ...s, active: false }],
      [w, p, s, { ...s, id: "another-supplier-ledger" }],
    ]) blocked({ ...input, ledgers }, "TARGET_LEDGER_MISSING_AMBIGUOUS_OR_OUT_OF_SCOPE");
  });

  it("rejects stale vouchers, repeated corrections and closed or unknown periods", () => {
    const input = snapshot();
    blocked({ ...input, voucher: { ...input.voucher, reversed: true } }, "UNSUPPORTED_ORIGINAL_VOUCHER");
    blocked({ ...input, dependencies: { ...input.dependencies, existingCorrection: "present" } }, "CORRECTION_EXISTS_OR_UNVERIFIED");
    blocked({ ...input, dependencies: { ...input.dependencies, openFinancialPeriod: "unknown" } }, "FINANCIAL_PERIOD_NOT_VERIFIED_OPEN");
  });

  it("does not tolerate a mixed, mismatched or partially linked original", () => {
    const input = snapshot();
    const [dr, cr] = input.voucher.lines;
    for (const broken of [
      { ...cr, credit: "356999.9999" }, { ...cr, currency: "USD" }, { ...cr, accountId: "wrong" },
      { ...cr, rate: "3.64" }, { ...cr, usdAmount: "97208.7133" }, { ...cr, credit: "3.57e5" },
    ]) blocked({ ...input, voucher: { ...input.voucher, lines: [dr, broken] } }, "ORIGINAL_LINES_UNSUPPORTED_OR_UNBALANCED");
  });

  it("refuses non-credit or a tax, GL, or derived-balance exception", () => {
    const input = snapshot();
    blocked({ ...input, bill: { ...input.bill, paymentMode: "cash" } }, "UNSUPPORTED_BILL_STATE");
    blocked({ ...input, dependencies: { ...input.dependencies, taxOrExternalDocuments: "unknown" } }, "TAX_OR_EXTERNAL_DOCUMENTS_REQUIRE_REVIEW");
    blocked({ ...input, dependencies: { ...input.dependencies, legacyMirror: "present" } }, "LEGACY_GL_MIRROR_REQUIRES_RECONCILIATION");
    blocked({ ...input, dependencies: { ...input.dependencies, derivedBalances: "unknown" } }, "EXISTING_BALANCES_REQUIRE_RECONCILIATION");
  });
});
