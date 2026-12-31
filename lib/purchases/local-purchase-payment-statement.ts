/**
 * Local Purchase payment statement: the ONE reader behind the bill's View page, Payment Entry page and A4 Payment Statement.
 *
 * Accounting rules (same as the register, the payment API and the loading gate):
 *  - The bill itself is the opening CREDIT row (we owe the supplier the bill total).
 *  - Each ledger-verified POSTED payment in the bill's currency is a DEBIT row that reduces the balance.
 *  - A payment that is not verified (not posted to a Roznamcha with both ledgers) or is in another currency is listed but never
 *    reduces the balance — exactly what the payment API counts when it checks the outstanding amount.
 *  - The bill is SETTLED only when the balance is zero.
 */
import type { LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";
import { effectiveFxRate } from "@/lib/purchases/fx-operator";
import { allowedPaymentKindsForCondition, classifyLocalPurchaseCondition, requiredAdvanceForBill } from "@/lib/purchases/local-purchase-payment-routing";

export type StatementPaymentInput = {
  id: string;
  kind: string;
  status: string | null;
  entryDate: string | null;
  createdAt: string | null;
  amount: number;
  currency: string | null;
  referenceNo?: string | null;
  method?: string | null;
  roznamchaSerial?: string | null;
  debitAccount?: string | null;
  creditAccount?: string | null;
  createdBy?: string | null;
  /** posted + posted_to_journal + roznamcha + both ledgers (the register's verified-payment rule) */
  verified: boolean;
};

export type StatementLedgerRow = {
  key: string;
  kind: "bill" | "payment";
  date: string | null;
  reference: string;
  detail: string;
  debit: number;
  credit: number;
  balance: number | null;
  /** false = shown for the record only; it did not change the balance */
  counted: boolean;
  paymentKind?: string;
  currency?: string | null;
  method?: string | null;
  createdBy?: string | null;
};

export type PaymentStatementSummary = {
  total: number | null;
  paid: number;
  balance: number | null;
  settled: boolean;
  /** 0..100, whole percent paid */
  progress: number;
  rows: StatementLedgerRow[];
  verifiedCount: number;
  uncountedCount: number;
};

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const pos = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const nonnegative = (v: unknown): number | null => {
  if (!(typeof v === "number" || (typeof v === "string" && v.trim()))) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const ccy = (v: unknown) => {
  const code = typeof v === "string" ? v.toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : "";
};

type BillMoney = {
  purchase_currency?: unknown; local_currency?: unknown; purchase_cost?: unknown;
  final_cost?: unknown; exchange_rate?: unknown; remaining_balance?: unknown;
  advance_amount?: unknown; payment_mode?: unknown;
};

/** Posted-payment SQL compares currency_code exactly; absent/other currencies do not count. */
export const countsForCurrency = (p: StatementPaymentInput, currency: string) =>
  Boolean(currency && p.verified && p.kind !== "booking" && p.currency === currency);

export function localPaymentStatementMoney(bill: BillMoney) {
  const purchase = ccy(bill.purchase_currency);
  const local = ccy(bill.local_currency);
  const purchaseCost = nonnegative(bill.purchase_cost);
  const finalCost = nonnegative(bill.final_cost);
  const rate = pos(bill.exchange_rate) || null;
  // final_cost may include tax. The wizard often saves it in the same currency
  // as purchase_cost even if a rate to AED is retained as metadata.
  const total = !purchase || !local ? null : (purchase === local
    ? (finalCost ?? purchaseCost)
    : finalCost !== null && rate !== null ? r2(finalCost / rate) : null);
  return { purchase, local, purchaseCost, finalCost, rate, total };
}

/** Advisory limit only. Mirrors the current read of the existing POST cap; POST remains authoritative. */
export function localPaymentEntryLimit(bill: BillMoney, payments: StatementPaymentInput[], hasPaymentRows: boolean, statement: PaymentStatementSummary) {
  const purchase = ccy(bill.purchase_currency);
  const raw = nonnegative(bill.final_cost ?? bill.purchase_cost);
  if (!purchase || raw === null || statement.balance === null) return null;
  const stored = nonnegative(bill.remaining_balance) ?? 0;
  const credit = String(bill.payment_mode ?? "").toLowerCase().includes("credit");
  const remainingDue = stored > 0 ? stored : credit
    ? (hasPaymentRows ? 0 : raw)
    : Math.max(0, raw - (nonnegative(bill.advance_amount) ?? 0));
  // The Local Purchase POST projection has no booking operator/form_data.
  const postTotal = raw / effectiveFxRate(Number(bill.exchange_rate) || 1, "*");
  const paid = payments.filter((p) => countsForCurrency(p, purchase)).reduce((acc, p) => acc + p.amount, 0);
  const cap = Math.min(remainingDue, Math.max(0, postTotal - paid), statement.balance);
  // This dialog accepts cents. Never round the offered cap up beyond the server's four-decimal comparison.
  const units = Math.round(cap * 10_000);
  return Number.isSafeInteger(units) ? Math.floor(units / 100) / 100 : null;
}

const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

export function buildPaymentStatement(input: {
  billNo: string;
  billDate: string | null;
  total: unknown;
  currency: string;
  payments: StatementPaymentInput[];
}): PaymentStatementSummary {
  const cur = ccy(input.currency);
  const rawTotal = cur ? nonnegative(input.total) : null;
  const total = rawTotal === null ? null : r2(rawTotal);
  const rows: StatementLedgerRow[] = [
    { key: "bill", kind: "bill", date: day(input.billDate), reference: input.billNo, detail: "Purchase bill", debit: 0, credit: total ?? 0, balance: total, counted: true },
  ];
  let balance = total;
  let paid = 0;
  let verifiedCount = 0;
  let uncountedCount = 0;
  // oldest first so the running balance reads top to bottom
  const ordered = [...input.payments].sort((a, b) =>
    String(a.entryDate || a.createdAt || "").localeCompare(String(b.entryDate || b.createdAt || "")) ||
    String(a.createdAt || "").localeCompare(String(b.createdAt || "")),
  );
  for (const p of ordered) {
    const amount = r2(pos(p.amount));
    const counted = countsForCurrency(p, cur) && amount > 0;
    if (counted) {
      paid = r2(paid + amount);
      if (balance !== null) balance = r2(Math.max(0, balance - amount));
      verifiedCount++;
    } else {
      uncountedCount++;
    }
    rows.push({
      key: p.id,
      kind: "payment",
      date: day(p.entryDate || p.createdAt),
      reference: p.roznamchaSerial || p.referenceNo || p.id.slice(0, 8),
      detail: [p.method, p.creditAccount].filter(Boolean).join(" · ") || p.kind,
      debit: amount,
      credit: 0,
      balance,
      counted,
      paymentKind: p.kind,
      currency: p.currency,
      method: p.method ?? null,
      createdBy: p.createdBy ?? null,
    });
  }
  const settled = total !== null && total > 0 && balance !== null && balance <= 0.01;
  const progress = total !== null && total > 0 ? Math.min(100, Math.round((Math.min(paid, total) / total) * 100)) : 0;
  return { total, paid, balance: settled ? 0 : balance, settled, progress, rows, verifiedCount, uncountedCount };
}

/**
 * The payment kind a NEW payment on this bill must use. The payment API refuses any other kind for the bill's condition:
 * Credit → credit; Advance / Endorsement → advance until the booked advance is covered, then remaining; anything else → remaining.
 */
export function nextPaymentKind(bill: {
  payment_mode?: unknown;
  final_cost?: unknown;
  purchase_cost?: unknown;
  advance_percentage?: unknown;
  advance_amount?: unknown;
}, verifiedAdvancePaid: number): "advance" | "remaining" | "credit" {
  const allowed = allowedPaymentKindsForCondition(bill.payment_mode);
  if (allowed.length === 1) return allowed[0];
  const category = classifyLocalPurchaseCondition(bill.payment_mode);
  if (category === "advance" || category === "endorsement") {
    const required = requiredAdvanceForBill(bill);
    return required > 0 && verifiedAdvancePaid + 0.01 < required ? "advance" : "remaining";
  }
  return "remaining";
}

/** Shape returned by GET /api/erp/purchases/local-purchase/[id]/payment-statement (View, Payment Entry and A4 print share it). */
export type LocalPurchasePaymentStatementData = {
  id: string;
  billNo: string;
  contractNo: string | null;
  status: string | null;
  posted: boolean;
  createdAt: string | null;
  createdBy: string | null;
  billDate: string | null;
  location: { countryId: string | null; countryBranchId: string | null; cityBranchId: string | null; country: string | null; branch: string | null; city: string | null };
  supplierName: string | null;
  purchaseAccount: { code: string | null; name: string | null; accountId: string | null };
  supplierAccount: { code: string | null; name: string | null; accountId: string | null; ledgerId?: string | null };
  bookingSerials: Record<string, string | null>;
  bookingPosting: { amount: number; currency: string } | null;
  goods: Array<{ name: string | null; brand: string | null; size: string | null; qty: number; unit: string | null; grossKg: number; netKg: number; rate: number; rateType: string | null; amount: number }>;
  charges: Array<{ name: string | null; amount: number }>;
  tax: { apply: boolean; type: string | null; percent: number; amount: number };
  transport: { shippingMode: string | null; truckNo: string | null; driverName: string | null; driverPhone: string | null; route: string | null; loadingDate: string | null; warehouse: string | null; loadingStatus: string | null; totalGrossKg: number; totalNetKg: number };
  currency: { purchase: string; local: string; rate: number | null; purchaseCost: number | null; finalCost: number | null };
  terms: { condition: string; paymentMode: string | null; dueDate: string | null; advancePercent: number };
  remarks: string | null;
  paymentReport: string | null;
  /** The four bill reports in the requested language (translation when saved, else the written text). */
  loadingReport?: string | null;
  goodsReport?: string | null;
  finalReport?: string | null;
  statement: PaymentStatementSummary;
  paymentEntryLimit: number | null;
  payments: StatementPaymentInput[];
  nextKind: "advance" | "remaining" | "credit";
  /** every loading of the bill, the unfinished ones included (they carry `draft`) */
  loadings?: LocalLoadingLine[];
  booked?: number;
  transferredAt?: string | null;
};
