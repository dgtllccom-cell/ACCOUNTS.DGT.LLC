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
  balance: number;
  /** false = shown for the record only; it did not change the balance */
  counted: boolean;
  paymentKind?: string;
  method?: string | null;
  createdBy?: string | null;
};

export type PaymentStatementSummary = {
  total: number;
  paid: number;
  balance: number;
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
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

export function buildPaymentStatement(input: {
  billNo: string;
  billDate: string | null;
  total: unknown;
  currency: string;
  payments: StatementPaymentInput[];
}): PaymentStatementSummary {
  const total = r2(pos(input.total));
  const cur = String(input.currency || "").toUpperCase();
  const rows: StatementLedgerRow[] = [
    { key: "bill", kind: "bill", date: day(input.billDate), reference: input.billNo, detail: "Purchase bill", debit: 0, credit: total, balance: total, counted: true },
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
    const sameCurrency = !p.currency || String(p.currency).toUpperCase() === cur;
    const counted = p.verified && sameCurrency && amount > 0;
    if (counted) {
      paid = r2(paid + amount);
      balance = r2(Math.max(0, balance - amount));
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
      method: p.method ?? null,
      createdBy: p.createdBy ?? null,
    });
  }
  const settled = total > 0 && balance <= 0.01;
  const progress = total > 0 ? Math.min(100, Math.round((Math.min(paid, total) / total) * 100)) : 0;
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
  goods: Array<{ name: string | null; brand: string | null; size: string | null; qty: number; unit: string | null; grossKg: number; netKg: number; rate: number; rateType: string | null; amount: number }>;
  charges: Array<{ name: string | null; amount: number }>;
  tax: { apply: boolean; type: string | null; percent: number; amount: number };
  transport: { shippingMode: string | null; truckNo: string | null; driverName: string | null; driverPhone: string | null; route: string | null; loadingDate: string | null; warehouse: string | null; loadingStatus: string | null; totalGrossKg: number; totalNetKg: number };
  currency: { purchase: string; local: string; rate: number; purchaseCost: number; finalCost: number };
  terms: { condition: string; paymentMode: string | null; dueDate: string | null; advancePercent: number };
  remarks: string | null;
  paymentReport: string | null;
  statement: PaymentStatementSummary;
  payments: StatementPaymentInput[];
  nextKind: "advance" | "remaining" | "credit";
};
