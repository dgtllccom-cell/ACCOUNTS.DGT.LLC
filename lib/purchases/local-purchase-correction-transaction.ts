import type { TransactionSql } from "postgres";
import { getDbUrl, withLocalPg } from "@/lib/db/local-postgres";
import { simulateLocalPurchaseCorrection, type LocalPurchaseCorrectionSnapshot } from "@/lib/purchases/local-purchase-correction-simulation";

type Ready = Extract<ReturnType<typeof simulateLocalPurchaseCorrection>, { status: "simulation_only" }>;
type Line = Ready["plan"]["replacement"][number];
type Delta = Ready["plan"]["accountDelta"][number];

export type CorrectionRequest = {
  billId: string;
  approvalId: string;
  expectedSnapshotHash: string;
};

export type CorrectionReceipt = {
  billId: string;
  approvalId: string;
  snapshotHash: string;
  operatorId: string;
  originalVoucherId: string;
  contraVoucherId: string;
  replacementVoucherId: string;
  paymentAutoDebitLedgerId: string;
  paymentAutoDebitAccountId: string;
};

type IntegrityProof = {
  immutableBillHash: string;
  immutableOriginalVoucherHash: string;
  stockHash: string;
  paymentsHash: string;
};

type ResultProof = IntegrityProof & {
  currentVoucherId: string;
  originalRetainedAndReversed: boolean;
  replacementLinkedToBill: boolean;
  currentDebitAccountId: string;
  currentCreditAccountId: string;
  // Read via the same supplier-to-ledger resolution used for credit payments.
  // Do not copy these values from the replacement journal line.
  paymentAutoDebitLedgerId: string | null;
  paymentAutoDebitAccountId: string | null;
  contraLines: readonly Line[];
  replacementLines: readonly Line[];
  ledgerBalanceDelta: readonly Delta[];
  detailedLedgerVoucherIds: readonly string[];
  activeBusinessVoucherIds: readonly string[];
};

export interface LocalPurchaseCorrectionTransaction {
  // The adapter must bind every operation to the same transaction connection.
  // Acquires the bill, current original voucher/lines, all affected canonical
  // ledgers and the immutable evidence/approval rows in a stable order.
  // Payment writers must acquire the same bill lock BEFORE reading its terms.
  lockFinanceScope(billId: string): Promise<boolean>;
  authorizeOperator(actorId: string, billId: string): Promise<boolean>;
  findReceiptForBill(billId: string): Promise<CorrectionReceipt | null>;
  // Recheck the active posting and payment target against the retained receipt.
  verifyPersistedReceipt(receipt: CorrectionReceipt): Promise<boolean>;
  loadAuthorizedSnapshot(request: CorrectionRequest, actorId: string): Promise<LocalPurchaseCorrectionSnapshot>;
  captureIntegrityBefore(plan: Ready["plan"]): Promise<IntegrityProof>;
  // Post using the ERP's canonical, scope-checked balanced voucher primitive.
  // An adapter must independently verify the writer's returned amounts,
  // identities, dates, source metadata, retained FX and canonical balances.
  postContra(plan: Ready["plan"]): Promise<string>;
  retainAndMarkOriginalReversed(plan: Ready["plan"], contraVoucherId: string): Promise<void>;
  postReplacement(plan: Ready["plan"]): Promise<string>;
  updateEffectiveBillPosting(plan: Ready["plan"], replacementVoucherId: string): Promise<void>;
  inspectResult(receipt: CorrectionReceipt): Promise<ResultProof>;
  // Stores the linked correction audit atomically with all work, with a DB
  // uniqueness constraint on the source bill and the original voucher.
  appendUniqueAuditReceipt(receipt: CorrectionReceipt, plan: Ready["plan"]): Promise<void>;
}

type Serializable = <T>(billId: string, fn: (tx: LocalPurchaseCorrectionTransaction) => Promise<T>) => Promise<T>;

export class LocalPurchaseCorrectionError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
function requireProof(condition: unknown, code: string): asserts condition {
  if (!condition) throw new LocalPurchaseCorrectionError(code);
}

const normalized = (s: string) => s.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
const asLines = (lines: readonly Line[]) => lines.map(line => [
  line.side, line.ledgerId, line.accountId, line.currency, normalized(line.amount), normalized(line.rate), normalized(line.usdAmount)
].join("|")).sort().join("\n");
const asDeltas = (deltas: readonly Delta[]) => deltas.map(row => row.accountId + "|" + normalized(row.signedDebit)).sort().join("\n");

/**
 * Transactional apply core; only for a trusted server caller and concrete tested
 * adapter. No public route, standalone SQL runner or service-role bypass.
 * Returns after the transaction commits; errors must roll back every step.
 */
export async function applyLocalPurchaseCorrection(deps: { transaction: Serializable; actorId: string }, req: CorrectionRequest) {
  requireProof(deps.actorId && req.billId && req.approvalId && /^[a-f0-9]{64}$/.test(req.expectedSnapshotHash), "MISSING_EXACT_REQUEST");
  return deps.transaction(req.billId, async tx => {
    requireProof(await tx.lockFinanceScope(req.billId), "BILL_NOT_AVAILABLE");
    requireProof(await tx.authorizeOperator(deps.actorId, req.billId), "CORRECTION_FORBIDDEN");

    const prior = await tx.findReceiptForBill(req.billId);
    if (prior) {
      requireProof(prior.billId === req.billId && prior.approvalId === req.approvalId &&
        prior.snapshotHash === req.expectedSnapshotHash && prior.operatorId === deps.actorId,
      "BILL_ALREADY_CORRECTED_DIFFERENT_REQUEST");
      requireProof(prior.paymentAutoDebitAccountId && prior.paymentAutoDebitLedgerId &&
        await tx.verifyPersistedReceipt(prior), "PREVIOUS_CORRECTION_REQUIRES_RECONCILIATION");
      return { status: "replayed" as const, receipt: prior };
    }

    const snapshot = await tx.loadAuthorizedSnapshot(req, deps.actorId);
    requireProof(snapshot.bill.id === req.billId && snapshot.approval.id === req.approvalId &&
      snapshot.actor.id === deps.actorId, "APPROVAL_BINDING_MISMATCH");
    const simulation = simulateLocalPurchaseCorrection(snapshot);
    requireProof(simulation.status === "simulation_only", "PREFLIGHT_BLOCKED");
    requireProof(simulation.snapshotHash === req.expectedSnapshotHash, "APPROVED_SNAPSHOT_CHANGED");

    const plan = simulation.plan;
    const before = await tx.captureIntegrityBefore(plan);
    requireProof(Boolean(before.immutableBillHash && before.immutableOriginalVoucherHash && before.stockHash && before.paymentsHash),
      "BASELINE_PROOF_MISSING");
    const contraVoucherId = await tx.postContra(plan);
    requireProof(contraVoucherId && contraVoucherId !== plan.originalVoucherId, "INVALID_CONTRA_VOUCHER");
    await tx.retainAndMarkOriginalReversed(plan, contraVoucherId);
    const replacementVoucherId = await tx.postReplacement(plan);
    requireProof(replacementVoucherId && replacementVoucherId !== plan.originalVoucherId && replacementVoucherId !== contraVoucherId,
      "INVALID_REPLACEMENT_VOUCHER");
    await tx.updateEffectiveBillPosting(plan, replacementVoucherId);

    const receipt = {
      billId: req.billId, approvalId: req.approvalId, snapshotHash: req.expectedSnapshotHash, operatorId: deps.actorId,
      originalVoucherId: plan.originalVoucherId, contraVoucherId, replacementVoucherId,
      paymentAutoDebitLedgerId: plan.replacement[1].ledgerId,
      paymentAutoDebitAccountId: plan.replacement[1].accountId,
    };
    const after = await tx.inspectResult(receipt);
    requireProof(after.immutableBillHash === before.immutableBillHash &&
      after.immutableOriginalVoucherHash === before.immutableOriginalVoucherHash && after.stockHash === before.stockHash &&
      after.paymentsHash === before.paymentsHash, "IMMUTABLE_EVIDENCE_CHANGED");
    requireProof(after.currentVoucherId === replacementVoucherId && after.replacementLinkedToBill && after.originalRetainedAndReversed &&
      after.currentDebitAccountId === plan.replacement[0].accountId && after.currentCreditAccountId === plan.replacement[1].accountId,
      "VOUCHER_LINK_NOT_VERIFIED");
    requireProof(after.paymentAutoDebitLedgerId === receipt.paymentAutoDebitLedgerId &&
      after.paymentAutoDebitAccountId === receipt.paymentAutoDebitAccountId, "CREDIT_PAYMENT_TARGET_NOT_VERIFIED");
    requireProof(asLines(after.contraLines) === asLines(plan.contra) && asLines(after.replacementLines) === asLines(plan.replacement) &&
      asDeltas(after.ledgerBalanceDelta) === asDeltas(plan.accountDelta), "POSTED_AMOUNTS_OR_ACCOUNTS_DO_NOT_MATCH");

    requireProof([...after.detailedLedgerVoucherIds].sort().join("|") ===
      [plan.originalVoucherId, contraVoucherId, replacementVoucherId].sort().join("|") &&
      after.activeBusinessVoucherIds.length === 1 && after.activeBusinessVoucherIds[0] === replacementVoucherId,
    "ACCOUNTING_REPORT_VISIBILITY_NOT_VERIFIED");

    await tx.appendUniqueAuditReceipt(receipt, plan);
    return { status: "applied" as const, receipt };
  });
}

const TESTING_REF = "csesvyxxjivnkkozgopt";
const PRODUCTION_REF = "inmayhrxucimxqhgseqi";

/** Refuse everything except the known hosted TESTING project, before connecting. */
export function isLocalPurchaseCorrectionTestingConnection(value: string): boolean {
  if (!value || value.toLowerCase().includes(PRODUCTION_REF)) return false;
  try {
    const url = new URL(value);
    const username = decodeURIComponent(url.username);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return false;
    if (url.hostname === "db." + TESTING_REF + ".supabase.co") return username === "postgres";
    return /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) && username === "postgres." + TESTING_REF;
  } catch {
    return false;
  }
}

type PostingKind = "contra" | "replacement";
type PostCanonicalVoucher = (plan: Ready["plan"], kind: PostingKind) => Promise<string>;

async function postTestingCanonicalVoucher(tx: TransactionSql, billId: string, plan: Ready["plan"], kind: PostingKind) {
  requireProof(plan.billId === billId && (kind === "contra" || kind === "replacement"), "WRONG_POSTING_BILL_OR_KIND");
  const [actor] = await tx`select auth.uid()::text as id`;
  requireProof(actor?.id === plan.operatorId, "CANONICAL_POSTING_ACTOR_MISMATCH");
  const scope = plan.scope;
  const ledgerScope = scope.cityBranchId ? "city_branch" : "main_branch";
  const periods = await tx`
    select id, status from public.financial_periods
    where scope = ${ledgerScope}::ledger_scope
      and country_id = ${scope.countryId}::uuid
      and country_branch_id = ${scope.countryBranchId}::uuid
      and city_branch_id is not distinct from ${scope.cityBranchId}::uuid
      and ${plan.correctionDate}::date between start_date and end_date
      and deleted_at is null
    order by start_date desc, id
    limit 2
    for share
  `;
  requireProof(periods.length === 1 && periods[0].status === "open", "EXPLICIT_OPEN_FINANCIAL_PERIOD_REQUIRED");

  const planned = kind === "contra" ? plan.contra : plan.replacement;
  const lines = planned.map(line => ({
    ledgerId: line.ledgerId,
    paymentEntryType: line.side,
    description: "Local Purchase accounting correction: " + plan.billNumber,
    debit: line.side === "debit" ? line.amount : "0",
    credit: line.side === "credit" ? line.amount : "0",
    currency: line.currency,
    exchangeRate: line.rate,
  }));
  const billToken = billId.replace(/-/g, "");
  const prefix = kind === "contra" ? "REV-LP-FIX-" : "LP-FIX-POST-";
  const voucherNo = prefix + billToken;
  const [posted] = await tx`
    select public.post_roznamcha_entry(
      'branch'::roznamcha_type, ${scope.countryId}::uuid, ${scope.countryBranchId}::uuid, ${scope.cityBranchId}::uuid,
      ${voucherNo}, ${voucherNo}, ${plan.correctionDate}::date, null, ${plan.billNumber},
      ${plan.reason}, ${tx.json(lines)}, false
    )::text as id
  `;
  requireProof(posted?.id, "CANONICAL_POSTING_DID_NOT_RETURN_VOUCHER");
  // Check real persisted ledger identities, amounts and FX; on mismatch
  // the surrounding transaction rolls this posting back.
  const written = await tx<Line[]>`
    select r.payment_entry_type::text as side, r.ledger_id::text as "ledgerId",
           l.enterprise_account_id::text as "accountId", r.currency,
           (r.debit+r.credit)::text as amount, r.usd_rate::text as rate, r.usd_amount::text as "usdAmount"
    from public.roznamcha_lines r
    join public.ledgers l on l.id=r.ledger_id
    where r.roznamcha_entry_id=${posted.id}::uuid
  `;
  requireProof(written.every(line => line.usdAmount && line.rate && line.amount) &&
    asLines(written) === asLines(planned), "CANONICAL_POSTING_LINE_OR_FX_MISMATCH");
  const sourceType = kind === "contra" ? "local_purchase_accounting_contra" : "local_purchase_transfer";
  const header = await tx`
    update public.roznamcha_entries
    set source_module='local_purchase', source_transaction_type=${sourceType},
        source_transaction_id=${plan.billId}::uuid, source_reference_no=${plan.billNumber},
        original_currency_code=${planned[0].currency}, currency_name=${planned[0].currency},
        entry_category='business', operational_domain='business', updated_at=now()
    where id=${posted.id}::uuid and status='posted' and created_by=${plan.operatorId}::uuid
    returning id
  `;
  requireProof(header.length === 1, "CANONICAL_VOUCHER_LINK_NOT_VERIFIED");
  return String(posted.id);
}

/**
 * PostgreSQL transaction boundary for TESTING integration only. A future
 * concrete application adapter must coordinate existing payment writers,
 * load durable finance evidence, use canonical posting and prove balances.
 * This helper deliberately cannot target Production or open any API route.
 */
export function testingLocalPurchaseCorrectionTransaction(
  makeAdapter: (tx: TransactionSql, postCanonicalVoucher: PostCanonicalVoucher) => LocalPurchaseCorrectionTransaction
): Serializable {
  return async (billId, work) => {
    requireProof(isLocalPurchaseCorrectionTestingConnection(getDbUrl()), "TESTING_DATABASE_REQUIRED");
    const result = await withLocalPg(pg => pg.begin("isolation level serializable", async tx => {
      const [row] = await tx`
        select id from public.local_purchases
        where id = ${billId}::uuid and deleted_at is null
        for update
      `;
      requireProof(row, "BILL_NOT_AVAILABLE");
      return { value: await work(makeAdapter(tx, (plan, kind) => postTestingCanonicalVoucher(tx, billId, plan, kind))) };
    }));
    requireProof(result !== null, "TESTING_DATABASE_REQUIRED");
    return result.value;
  };
}
