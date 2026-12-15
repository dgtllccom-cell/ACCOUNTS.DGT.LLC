import { createHash } from "node:crypto";

/**
 * Read-only simulation for an already-posted, unpaid, two-line Local Purchase.
 * This module has no entry point that can post, reverse, update, or approve a bill.
 * All input is assembled by trusted server-side reads and finance review;
 * never deserialize a client request as a LocalPurchaseCorrectionSnapshot.
 */
type Scope = {
  companyId: string;
  countryId: string;
  countryBranchId: string;
  cityBranchId: string | null;
};

type Ledger = {
  id: string;
  accountId: string | null;
  scope: Scope;
  active: boolean;
  currency: string;
  domain: "business" | "both" | "shipping";
};

type SourceLine = {
  ledgerId: string;
  accountId: string | null; // legacy ledger-linked lines leave this blank
  currency: string;
  rate: string;
  usdAmount: string;
  debit: string;
  credit: string;
};

type Evidence = "clear" | "present" | "unknown";

export type LocalPurchaseCorrectionSnapshot = {
  actor: { id: string; correctionAuthorized: boolean; scope: Scope | null };
  bill: {
    id: string; number: string; revision: string; scope: Scope;
    status: string; paymentMode: string; voucherId: string; currency: string;
    total: string; quantity: string;
  };
  voucher: {
    id: string; revision: string; originalForBillId: string; status: string;
    sourceType: string; scope: Scope; domain: "business" | "shipping" | null;
    reversed: boolean; lines: readonly SourceLine[];
  };
  approval: {
    id: string; approved: boolean; expiresAt: string; approverId: string;
    billId: string; billRevision: string; voucherId: string; voucherRevision: string;
    debitAccountId: string; creditAccountId: string; currency: string; total: string;
    quantity: string; correctionDate: string; reason: string;
  };
  plannedDate: string;
  observedAt: string;
  ledgers: readonly Ledger[];
  dependencies: {
    structuredPayments: Evidence;
    // No exact bill ID was stored by the legacy Daily Payment writer.
    // A zero result on structured joins is NEVER evidence that this is clear.
    legacyPayments: Evidence;
    legacyMirror: Evidence;
    taxOrExternalDocuments: Evidence;
    derivedBalances: Evidence;
    existingCorrection: Evidence;
    openFinancialPeriod: Evidence; // "clear" means verified open
    financeReviewRef: string | null;
  };
};

type Side = "debit" | "credit";
type PostingLine = {
  side: Side;
  ledgerId: string;
  accountId: string;
  currency: string;
  amount: string;
  rate: string;
  usdAmount: string;
};

const DECIMAL = /^\d{1,14}(?:\.\d{1,4})?$/;
const RATE = /^\d{1,10}(?:\.\d{1,8})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function scaled(value: string, places = 4, format = DECIMAL): bigint | null {
  if (!format.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(10) ** BigInt(places) + BigInt(fraction.padEnd(places, "0"));
}

function decimal(value: bigint): string {
  const sign = value < BigInt(0) ? "-" : "";
  const positive = value < BigInt(0) ? -value : value;
  return sign + (positive / BigInt(10000)).toString() + "." + (positive % BigInt(10000)).toString().padStart(4, "0");
}

function sameScope(a: Scope | null, b: Scope): boolean {
  return Boolean(a && a.companyId && a.countryId && a.countryBranchId &&
    a.companyId === b.companyId && a.countryId === b.countryId &&
    a.countryBranchId === b.countryBranchId && a.cityBranchId === b.cityBranchId);
}

function validDate(value: string): boolean {
  const date = new Date(value);
  return DATE.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Never grants approval or indicates that an accounting write was performed. */
export function simulateLocalPurchaseCorrection(data: LocalPurchaseCorrectionSnapshot) {
  const { actor, bill, voucher, approval, dependencies } = data;
  const blockers = new Set<string>();
  if (!actor.id || !actor.correctionAuthorized || !sameScope(actor.scope, bill.scope)) blockers.add("UNAUTHORIZED_SCOPE");
  if (!bill.id || !bill.number || !bill.revision || bill.status !== "posted" || bill.paymentMode !== "credit") {
    blockers.add("UNSUPPORTED_BILL_STATE");
  }
  if (!voucher.id || !voucher.revision || bill.voucherId !== voucher.id || voucher.originalForBillId !== bill.id ||
      voucher.status !== "posted" || voucher.sourceType !== "local_purchase_transfer" || voucher.domain !== "business" ||
      voucher.reversed || !sameScope(voucher.scope, bill.scope)) blockers.add("UNSUPPORTED_ORIGINAL_VOUCHER");

  const expiry = Date.parse(approval.expiresAt);
  const observed = Date.parse(data.observedAt);
  const total = scaled(bill.total);
  const quantity = scaled(bill.quantity);
  if (!approval.id || !approval.approved || !approval.approverId || approval.approverId === actor.id ||
      !UTC.test(data.observedAt) || !UTC.test(approval.expiresAt) || !Number.isFinite(observed) || !(expiry > observed) ||
      approval.billId !== bill.id || approval.billRevision !== bill.revision || approval.voucherId !== voucher.id ||
      approval.voucherRevision !== voucher.revision || approval.currency !== bill.currency ||
      scaled(approval.total) !== total || scaled(approval.quantity) !== quantity ||
      !approval.reason?.trim() || approval.correctionDate !== data.plannedDate || !validDate(data.plannedDate)) {
    blockers.add("MISSING_OR_STALE_EXACT_APPROVAL");
  }
  if (!approval.debitAccountId || !approval.creditAccountId || approval.debitAccountId === approval.creditAccountId) {
    blockers.add("INVALID_TARGET_ACCOUNTS");
  }
  if (total === null || total <= BigInt(0) || quantity === null || quantity <= BigInt(0) || !/^[A-Z]{3}$/.test(bill.currency)) {
    blockers.add("INVALID_AMOUNT_QUANTITY_OR_CURRENCY");
  }

  if (dependencies.structuredPayments !== "clear") blockers.add("STRUCTURED_PAYMENTS_REQUIRE_RECONCILIATION");
  if (dependencies.legacyPayments !== "clear" || !dependencies.financeReviewRef?.trim()) {
    blockers.add("LEGACY_PAYMENTS_REQUIRE_FINANCE_REVIEW");
  }
  if (dependencies.legacyMirror !== "clear") blockers.add("LEGACY_GL_MIRROR_REQUIRES_RECONCILIATION");
  if (dependencies.taxOrExternalDocuments !== "clear") blockers.add("TAX_OR_EXTERNAL_DOCUMENTS_REQUIRE_REVIEW");
  if (dependencies.derivedBalances !== "clear") blockers.add("EXISTING_BALANCES_REQUIRE_RECONCILIATION");
  if (dependencies.existingCorrection !== "clear") blockers.add("CORRECTION_EXISTS_OR_UNVERIFIED");
  if (dependencies.openFinancialPeriod !== "clear") blockers.add("FINANCIAL_PERIOD_NOT_VERIFIED_OPEN");

  const inScope = (row: Ledger) => row.id && row.accountId && row.active && row.currency === bill.currency &&
    (row.domain === "business" || row.domain === "both") && sameScope(row.scope, bill.scope);
  const resolveById = (id: string) => {
    const candidates = data.ledgers.filter(row => row.id === id);
    return candidates.length === 1 && inScope(candidates[0]) ? candidates[0] : null;
  };
  const resolveByAccount = (id: string) => {
    const candidates = data.ledgers.filter(row => row.accountId === id && inScope(row));
    return candidates.length === 1 ? candidates[0] : null;
  };
  const original = voucher.lines.flatMap(row => {
    const ledger = resolveById(row.ledgerId);
    const debit = scaled(row.debit);
    const credit = scaled(row.credit);
    const rate = scaled(row.rate, 8, RATE);
    const usdAmount = scaled(row.usdAmount);
    if (!ledger?.accountId || (row.accountId !== null && row.accountId !== ledger.accountId) ||
        debit === null || credit === null || rate === null || rate <= BigInt(0) || usdAmount === null || usdAmount <= BigInt(0) || row.currency !== bill.currency ||
        !((debit === total && credit === BigInt(0)) || (credit === total && debit === BigInt(0)))) return [];
    return [{
      side: (debit > BigInt(0) ? "debit" : "credit") as Side,
      ledgerId: row.ledgerId, accountId: ledger.accountId, currency: row.currency,
      amount: decimal(debit + credit), rate: row.rate, usdAmount: decimal(usdAmount),
    }];
  });
  const originalDebit = original.find(row => row.side === "debit");
  const originalCredit = original.find(row => row.side === "credit");
  if (voucher.lines.length !== 2 || original.length !== 2 || !originalDebit || !originalCredit ||
      originalDebit.accountId === originalCredit.accountId ||
      originalDebit.usdAmount !== originalCredit.usdAmount ||
      scaled(originalDebit.rate, 8, RATE) !== scaled(originalCredit.rate, 8, RATE)) {
    blockers.add("ORIGINAL_LINES_UNSUPPORTED_OR_UNBALANCED");
  }
  const debit = resolveByAccount(approval.debitAccountId);
  const credit = resolveByAccount(approval.creditAccountId);
  if (!debit?.accountId || !credit?.accountId || debit.id === credit.id ||
      resolveById(debit.id)?.accountId !== debit.accountId || resolveById(credit.id)?.accountId !== credit.accountId) {
    blockers.add("TARGET_LEDGER_MISSING_AMBIGUOUS_OR_OUT_OF_SCOPE");
  }
  if (originalDebit?.accountId === debit?.accountId && originalCredit?.accountId === credit?.accountId) {
    blockers.add("ALREADY_CLASSIFIED");
  }
  if (blockers.size || total === null || quantity === null || !originalDebit || !originalCredit || !debit?.accountId || !credit?.accountId) {
    return { status: "blocked" as const, blockers: [...blockers] };
  }

  const contra: PostingLine[] = [
    { ...originalCredit, side: "debit" },
    { ...originalDebit, side: "credit" },
  ];
  const replacement: PostingLine[] = [
    { ...originalDebit, ledgerId: debit.id, accountId: debit.accountId },
    { ...originalCredit, ledgerId: credit.id, accountId: credit.accountId },
  ];
  const delta = new Map<string, bigint>();
  for (const row of [...contra, ...replacement]) {
    delta.set(row.accountId, (delta.get(row.accountId) ?? BigInt(0)) + (row.side === "debit" ? total : -total));
  }
  const plan = {
    billId: bill.id,
    billNumber: bill.number,
    billRevision: bill.revision,
    originalVoucherId: voucher.id,
    originalVoucherRevision: voucher.revision,
    scope: bill.scope,
    approvalId: approval.id,
    approvalExpiresAt: approval.expiresAt,
    operatorId: actor.id,
    approverId: approval.approverId,
    financeReviewRef: dependencies.financeReviewRef,
    reason: approval.reason.trim(),
    correctionDate: data.plannedDate,
    originalQuantityUnchanged: decimal(quantity),
    contra,
    replacement,
    accountDelta: [...delta].map(([accountId, signedDebit]) => ({ accountId, signedDebit: decimal(signedDebit) })),
  };
  return {
    status: "simulation_only" as const,
    snapshotHash: createHash("sha256").update(JSON.stringify(plan)).digest("hex"),
    plan,
  };
}
