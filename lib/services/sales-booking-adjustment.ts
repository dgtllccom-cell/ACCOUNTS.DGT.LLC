import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { ApiClientError } from "@/lib/api/response";
import { bookingAdjustmentLines, roundBookingAmount } from "@/lib/purchases/booking-edit-totals";

type Row = Record<string, any>;

const sameMoney = (a: unknown, b: unknown) => Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.00011;

function conflict(message: string, code = "SALES_CORRECTION_REQUIRED"): never {
  throw new ApiClientError(message, { status: 409, code });
}

/**
 * Posts ONE adjustment for the difference between what the booking's journal already holds and the new bill total.
 * The difference is read from the ledger itself (original entry + earlier adjustments), so saving the same total twice
 * posts nothing the second time: an edit can never double-post. Returns null when the ledger already matches.
 * Runs inside the caller's transaction, with the booking row already locked.
 */
export async function postSalesBookingAdjustment(tx: TransactionSql, order: Row, newTotal: number, reason: string) {
  const orderCurrency = String(order.currency_code ?? "").toUpperCase();
  const journals = await tx`
    select id, type, country_id, country_branch_id, city_branch_id, status, source_transaction_type
    from public.roznamcha_entries
    where deleted_at is null and status <> 'cancelled' and source_module = 'sales' and (
      (source_transaction_type in ('sales_transfer_to_payment', 'sales_booking_transfer') and source_transaction_id = ${order.id}::uuid)
      or (source_transaction_type = 'sales_booking_adjustment' and source_reference_no = ${order.sales_order_no})
    )
  `;
  const originals = journals.filter((j) => j.source_transaction_type !== "sales_booking_adjustment");
  if (originals.length !== 1 || journals.some((j) => j.status !== "posted")) {
    conflict("The original booking posting could not be identified. Reconcile its journal before changing the amount.");
  }
  const entry = originals[0];
  const lines = await tx`
    select roznamcha_entry_id, ledger_id, debit, credit, currency, usd_rate
    from public.roznamcha_lines where roznamcha_entry_id = any(${journals.map((j) => j.id)}::uuid[])
  `;
  const first = lines.filter((l) => l.roznamcha_entry_id === entry.id);
  const debitLine = first.find((l) => Number(l.debit) > 0);
  const creditLine = first.find((l) => Number(l.credit) > 0);
  if (first.length !== 2 || !debitLine || !creditLine || debitLine.ledger_id === creditLine.ledger_id) {
    conflict("The original booking journal is not a single debit and credit. Reconcile it before changing the amount.");
  }
  const debitLedger = debitLine.ledger_id as string;
  const creditLedger = creditLine.ledger_id as string;
  const net = (ledger: string) => roundBookingAmount(lines.filter((l) => l.ledger_id === ledger).reduce((sum, l) => sum + Number(l.debit) - Number(l.credit), 0));
  const currencyOf = String(debitLine.currency ?? "").toUpperCase();
  const posted = net(debitLedger);
  if (lines.some((l) => String(l.currency).toUpperCase() !== currencyOf || ![debitLedger, creditLedger].includes(l.ledger_id))
    || (orderCurrency && currencyOf !== orderCurrency)
    || !sameMoney(net(creditLedger), -posted)
    || !sameMoney(posted, order.order_total)) {
    conflict("The booking journal does not reconcile to the saved bill total. Reconcile it before changing the amount.");
  }

  const plan = bookingAdjustmentLines(posted, roundBookingAmount(newTotal), debitLedger, creditLedger);
  if (!plan) return null;
  const { delta, amount, debitLedger: dr, creditLedger: cr } = plan;
  const ref = `SB-ADJ-${randomUUID()}`;
  const description = `Sales Booking ${order.sales_order_no} adjustment: ${reason}`;
  const rate = Number(first.find((l) => Number(l.debit) > 0)?.usd_rate || 1);
  const postingLines = [
    { ledgerId: dr, paymentEntryType: "debit", description, debit: amount, credit: 0, currency: currencyOf, usdRate: rate },
    { ledgerId: cr, paymentEntryType: "credit", description, debit: 0, credit: amount, currency: currencyOf, usdRate: rate },
  ];
  // The journal's own posting engine: period, serial and ledger rules apply to the adjustment as to any posting.
  const [made] = await tx`
    select public.post_roznamcha_entry(${entry.type}::roznamcha_type, ${entry.country_id}::uuid,
      ${entry.country_branch_id}::uuid, ${entry.city_branch_id}::uuid,
      ${ref}, ${ref}, current_date, null, ${order.sales_order_no}, ${description},
      ${tx.json(postingLines)}, false) as id
  `;
  const adjustmentId = made?.id as string | undefined;
  if (!adjustmentId) throw new Error("Sales booking adjustment was not posted.");
  const [row] = await tx`
    update public.roznamcha_entries
    set source_module = 'sales', source_transaction_type = 'sales_booking_adjustment',
        source_transaction_id = ${adjustmentId}::uuid, source_reference_no = ${order.sales_order_no},
        original_currency_code = ${currencyOf}, currency_name = ${currencyOf}, base_currency_amount = ${amount},
        entry_category = 'business', operational_domain = 'business'
    where id = ${adjustmentId}::uuid
    returning super_admin_serial_number
  `;
  const check = await tx`select ledger_id, debit, credit, currency from public.roznamcha_lines where roznamcha_entry_id = ${adjustmentId}::uuid`;
  if (check.length !== 2 || check.some((l) => String(l.currency).toUpperCase() !== currencyOf)
    || !check.some((l) => l.ledger_id === dr && sameMoney(l.debit, amount) && sameMoney(l.credit, 0))
    || !check.some((l) => l.ledger_id === cr && sameMoney(l.credit, amount) && sameMoney(l.debit, 0))) {
    throw new Error("Sales booking adjustment failed debit and credit verification.");
  }
  return { adjustmentId, originalEntryId: entry.id as string, serial: (row?.super_admin_serial_number as string | undefined) ?? ref, delta, currency: currencyOf };
}
