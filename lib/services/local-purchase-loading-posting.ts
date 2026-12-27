/**
 * Posts ONE confirmed Local Purchase loading entry to Roznamcha / ledger (the "loading first" rule, see
 * lib/purchases/local-purchase-loading-first.ts). Runs inside the caller's transaction, with the bill row already locked
 * (`for update`), so two simultaneous confirmations can never post the same share twice.
 *
 * It posts exactly the same two-line DR purchase / CR supplier-payable entry as Transfer & Post, only for the entry's share, and
 * uses the Roznamcha entry only (the deprecated journal_entries tables are not written). When the entry completes the bill it also
 * flips the bill to "posted" with the same traceability columns Transfer & Post sets, and creates the lots exactly once.
 * It never touches an already-posted bill: callers check isLoadingFirstBill() first.
 */
import { ApiClientError } from "@/lib/api/response";
import { assertLedgerMatchesPurchase, resolveLedger } from "@/lib/services/local-purchase-ledgers";
import { ensureLotsForPurchase } from "@/lib/services/goods-transfer-service";
import {
  computeLoadingShare,
  LoadingShareError,
  loadedByLineOfEntries,
  postedTotalOfEntries,
  type LoadingEntryPosting,
} from "@/lib/purchases/local-purchase-loading-first";

type Tx = any;

const SOURCE_TYPE = "local_purchase_loading";

function resolveRoznamchaType(row: any) {
  if (row.city_branch_id) return "branch";
  if (row.country_branch_id) return "branch";
  if (row.country_id) return "country";
  return "super_admin";
}

export type PostLoadingEntryInput = {
  purchase: any;
  entryId: string;
  entryNo: number;
  entryQty: number;
  entryLines?: Array<{ lineId: string; quantity: number }>;
  /** the OTHER stored entries (this one excluded) */
  otherEntries: any[];
  bookedQty: number;
  userId: string;
};

export type PostLoadingEntryResult = {
  posting: LoadingEntryPosting;
  isFinal: boolean;
  serials: Record<string, any>;
};

export async function postLoadedShare(tx: Tx, input: PostLoadingEntryInput): Promise<PostLoadingEntryResult> {
  const { purchase } = input;
  if (!purchase.purchase_account_no) {
    throw new ApiClientError("This bill has no Purchase (DR) account set. Edit the bill and select a Purchase account before confirming loading.", { status: 409, code: "NO_DR_ACCOUNT" });
  }
  const creditCode = purchase.sales_account_no || purchase.broker_account_no;
  if (!creditCode) {
    throw new ApiClientError("This bill has no Sales/Payable (CR) account set. Edit the bill and select a Sales or Broker account before confirming loading.", { status: 409, code: "NO_CR_ACCOUNT" });
  }
  const purchaseLedger = await resolveLedger(tx, purchase.purchase_account_no);
  const creditLedger = await resolveLedger(tx, creditCode);
  if (!purchaseLedger || !creditLedger) {
    throw new ApiClientError("The Purchase (DR) or Sales/Payable (CR) account could not be resolved to a ledger. Verify it on the Account Setup screen.", { status: 409, code: "LEDGER_NOT_RESOLVED" });
  }
  assertLedgerMatchesPurchase(purchaseLedger, purchase);
  assertLedgerMatchesPurchase(creditLedger, purchase);
  if ((!purchaseLedger.account_id && !purchaseLedger.enterprise_account_id) || (!creditLedger.account_id && !creditLedger.enterprise_account_id)) {
    throw new ApiClientError("The selected Purchase (DR) and Sales/Payable (CR) ledgers must each be linked to a canonical account.", { status: 409, code: "LEDGER_NOT_CANONICAL" });
  }
  if (purchaseLedger.id === creditLedger.id) {
    throw new ApiClientError("Purchase (DR) and Sales/Payable (CR) must be different ledgers.", { status: 409, code: "SAME_LEDGER" });
  }

  let share;
  try {
    share = computeLoadingShare({
      finalCost: Number(purchase.final_cost ?? 0),
      bookedQty: input.bookedQty,
      entryQty: input.entryQty,
      previouslyLoadedQty: input.otherEntries.reduce((s, e) => s + (Number(e?.loadedQuantity ?? 0) || 0), 0),
      previouslyPostedAmount: postedTotalOfEntries(input.otherEntries),
      billLines: Array.isArray(purchase.line_items) ? purchase.line_items : [],
      entryLines: input.entryLines,
      previouslyLoadedByLine: loadedByLineOfEntries(input.otherEntries),
    });
  } catch (e) {
    if (e instanceof LoadingShareError) throw new ApiClientError(e.message, { status: 422, code: `LOADING_POST_${e.code}` });
    throw e;
  }

  const currency = String(purchase.local_currency || purchase.purchase_currency || "PKR").toUpperCase();
  const journalSerialNo = String(
    purchase.journal_serial_no || purchase.debit_journal_serial || purchase.credit_journal_serial || `LP-JRN-${String(purchase.id).slice(0, 8).toUpperCase()}`,
  );
  const referenceNo = `${journalSerialNo}-L${String(input.entryNo).padStart(2, "0")}`;
  const entryDate = new Date().toISOString().slice(0, 10);
  const label = `Local Purchase loading ${referenceNo}: ${purchase.goods_name} - ${purchase.supplier_name || "Local Vendor"}`;

  // Idempotent: a retry of the same loading entry reuses the Roznamcha entry already posted for it.
  const [existing] = await tx`
    select id from public.roznamcha_entries
    where source_module = 'local_purchase' and source_transaction_type = ${SOURCE_TYPE}
      and source_transaction_id = ${purchase.id}::uuid and source_reference_no = ${referenceNo}
      and deleted_at is null and status <> 'cancelled'
    limit 1 for update`;
  let rozId: string | null = existing?.id ?? null;

  if (!rozId) {
    const lines = [
      { ledgerId: purchaseLedger.id, paymentEntryType: "debit", description: `DR: ${label}`, debit: share.amount, credit: 0, currency, exchangeRate: 1 },
      { ledgerId: creditLedger.id, paymentEntryType: "credit", description: `CR: Payable - ${purchase.supplier_name || "Local Vendor"} (${referenceNo})`, debit: 0, credit: share.amount, currency, exchangeRate: 1 },
    ];
    const created = await tx`
      select post_roznamcha_entry(
        ${resolveRoznamchaType(purchase)}::roznamcha_type,
        ${purchase.country_id}::uuid,
        ${purchase.country_branch_id}::uuid,
        ${purchase.city_branch_id}::uuid,
        ${`JV-${referenceNo}`},
        ${`LP-ROZ-${referenceNo}`},
        ${entryDate}::date,
        ${null},
        ${referenceNo},
        ${`${label} | ${currency} ${share.amount.toFixed(2)} [${purchase.payment_mode || "Cash"}]`},
        ${tx.json(lines)},
        true
      ) as id`;
    rozId = String(created[0]?.id ?? "") || null;
    if (!rozId) throw new ApiClientError("Roznamcha posting did not return an entry id.", { status: 500, code: "ROZNAMCHA_NO_ID" });
  }

  await tx`
    update public.roznamcha_entries
    set source_module = 'local_purchase', source_transaction_type = ${SOURCE_TYPE}, source_transaction_id = ${purchase.id}::uuid,
        source_reference_no = ${referenceNo}, original_currency_code = ${currency}, currency_name = ${currency},
        base_currency_amount = ${share.amount * (Number(purchase.exchange_rate || 1) || 1)},
        entry_category = 'business', updated_at = now()
    where id = ${rozId}::uuid`;

  const [serials] = await tx`
    select id, status, posted_at, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number,
           main_branch_transaction_serial, city_branch_transaction_serial, entry_serial_number
    from public.roznamcha_entries where id = ${rozId}::uuid`;
  if (!serials || String(serials.status) !== "posted" || !serials.posted_at) {
    throw new ApiClientError("The loading posting is not fully posted in Roznamcha.", { status: 500, code: "ROZNAMCHA_NOT_POSTED" });
  }

  return {
    posting: { amount: share.amount, roznamchaEntryId: rozId, referenceNo, postedAt: new Date().toISOString() },
    isFinal: share.isFinal,
    serials,
  };
}

/**
 * Called once, by the entry that completes the bill: the bill becomes "posted" (it is now fully on the ledger) with the same
 * columns Transfer & Post sets, and its lots are created. The lot problem never rolls back the financial posting (savepoint).
 */
export async function finalizeLoadingFirstBill(tx: Tx, o: { purchase: any; firstRoznamchaEntryId: string; serials: Record<string, any>; userId: string }) {
  const { purchase, serials } = o;
  const nowIso = new Date().toISOString();
  const journalSerialNo = String(purchase.journal_serial_no || `LP-JRN-${String(purchase.id).slice(0, 8).toUpperCase()}`);
  const rows = await tx`
    update public.local_purchases
    set status = 'posted', transferred_at = ${nowIso}, roznamcha_entry_id = ${o.firstRoznamchaEntryId}::uuid,
        journal_serial_no = coalesce(journal_serial_no, ${journalSerialNo}),
        super_admin_serial = coalesce(super_admin_serial, ${serials.super_admin_serial_number || null}),
        country_serial = coalesce(country_serial, ${serials.country_transaction_serial_number || null}),
        country_serial_no = coalesce(country_serial_no, ${serials.country_transaction_serial_number || null}),
        branch_serial = coalesce(branch_serial, ${serials.branch_transaction_serial_number || null}),
        branch_serial_no = coalesce(branch_serial_no, ${serials.branch_transaction_serial_number || null}),
        entry_serial = coalesce(entry_serial, ${serials.entry_serial_number || null}),
        updated_at = ${nowIso}
    where id = ${purchase.id}::uuid and status = 'accepted' and roznamcha_entry_id is null
    returning *`;
  if (!rows[0]) throw new ApiClientError("The bill changed while loading was being confirmed. Reload and try again.", { status: 409, code: "BILL_CHANGED" });
  try {
    await tx.savepoint(async (sp: any) => {
      await ensureLotsForPurchase(sp, purchase.id, o.userId);
    });
  } catch (lotError) {
    console.error("LOCAL_PURCHASE_LOTS_CREATE_FAILED:", lotError);
  }
  return rows[0];
}
