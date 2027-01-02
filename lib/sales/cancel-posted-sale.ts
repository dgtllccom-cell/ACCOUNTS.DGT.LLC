import { ApiClientError } from "@/lib/api/response";
import { reversePaymentJournal } from "@/lib/payments/entry-store";
import { returnPlainLotSale, releaseSaleReservations } from "@/lib/services/goods-transfer-service";

type Tx = any;

export type CancelSaleResult = {
  salesOrderId: string;
  salesOrderNo: string | null;
  reversedJournals: string[];
  cancelledPayments: string[];
  returnedStock: { lotId: string; lotRef: string; qty: number }[];
  releasedReservations: number;
};

/** Why a sale cannot be cancelled here (checked before anything is written). */
export function cancelBlockers(order: { form_data?: any; sales_status?: string | null; deleted_at?: string | null }): string[] {
  const out: string[] = [];
  if (order.deleted_at) out.push("already_deleted");
  if (String(order.sales_status || "").toLowerCase() === "cancelled") out.push("already_cancelled");
  const fd = order.form_data || {};
  const audit = fd.stockDeductionAudit || {};
  // Stock that left through the Stock Journal (Goods Issue) or the old warehouse path needs a goods return, not this button.
  if (audit.stockJournal) out.push("stock_journal_issue");
  if (audit.deducted && !audit.plainLots) out.push("legacy_stock_deduction");
  return out;
}

/**
 * Cancel a posted Local Sale with a full reversal, in ONE database transaction (owner rule 2-Jan-2027):
 *   1. every posted receipt and the transfer posting of the bill get a reversing Roznamcha entry (reverse_roznamcha_entry),
 *      and their sales_order_payments rows are marked cancelled and deleted;
 *   2. goods sold from a lot at Transfer go back to "available" where they were;
 *   3. open reservations are released;
 *   4. the bill is marked cancelled and removed from the lists (deleted_at), so it keeps its history but no longer counts.
 * Nothing is deleted from the ledger: the original entries stay and their reversals stand next to them.
 */
export async function cancelPostedSale(tx: Tx, o: { salesOrderId: string; userId: string; reason: string }): Promise<CancelSaleResult> {
  const reason = o.reason.trim();
  if (reason.length < 3) throw new ApiClientError("Enter the reason for cancelling this bill.", { status: 400, code: "REASON_REQUIRED" });
  const [order] = await tx`select id, sales_order_no, sales_status, form_data, deleted_at from public.sales_orders where id = ${o.salesOrderId}::uuid for update`;
  if (!order) throw new ApiClientError("Sales bill not found.", { status: 404, code: "NOT_FOUND" });
  const blockers = cancelBlockers(order);
  if (blockers.length) {
    throw new ApiClientError("This bill cannot be cancelled with this button.", { status: 409, code: "SALE_CANCEL_BLOCKED", details: { blockers } });
  }

  // 1. journals: every live receipt of the bill, plus any posting that names the bill as its source
  const payments = await tx`
    select id, roznamcha_entry_id from public.sales_order_payments
    where sales_order_id = ${o.salesOrderId}::uuid and deleted_at is null order by created_at for update`;
  const sourced = await tx`
    select id from public.roznamcha_entries
    where source_transaction_id = ${o.salesOrderId}::uuid and deleted_at is null and status::text is distinct from 'cancelled'`;
  const journalIds = Array.from(new Set([
    ...payments.map((p: any) => p.roznamcha_entry_id).filter(Boolean).map(String),
    ...sourced.map((r: any) => String(r.id)),
  ]));
  const reversedJournals: string[] = [];
  for (const id of journalIds) {
    const [done] = await tx`select 1 from public.roznamcha_reversals where original_roznamcha_entry_id = ${id}::uuid limit 1`;
    if (done) continue; // already reversed earlier: never twice
    await reversePaymentJournal(tx, { journalId: id, userId: o.userId, reason: `Sale ${order.sales_order_no ?? ""} cancelled: ${reason}` });
    reversedJournals.push(id);
  }
  const cancelledPayments = payments.map((p: any) => String(p.id));
  if (cancelledPayments.length) {
    await tx`update public.sales_order_payments set status = 'cancelled', deleted_at = now() where id = any(${cancelledPayments}::uuid[])`;
  }

  // 2. + 3. stock back, reservations released
  const returnedStock = await returnPlainLotSale(tx, { salesOrderId: o.salesOrderId, salesOrderNo: order.sales_order_no, userId: o.userId, reason });
  const releasedReservations = await releaseSaleReservations(tx, o.salesOrderId, `Sale cancelled: ${reason}`, o.userId);

  // 4. the bill itself
  const cancelInfo = { cancelledAt: new Date().toISOString(), cancelledBy: o.userId, reason, reversedJournals, cancelledPayments, returnedStock };
  await tx`
    update public.sales_orders set
      sales_status = 'cancelled', payment_status = 'cancelled', ledger_posting_status = 'reversed',
      paid_amount = 0, remaining_amount = 0, deleted_at = now(), updated_at = now(),
      form_data = coalesce(form_data, '{}'::jsonb) || jsonb_build_object('cancellation', ${JSON.stringify(cancelInfo)}::jsonb, 'stockDeducted', false)
    where id = ${o.salesOrderId}::uuid`;

  return { salesOrderId: o.salesOrderId, salesOrderNo: order.sales_order_no ?? null, reversedJournals, cancelledPayments, returnedStock, releasedReservations };
}
