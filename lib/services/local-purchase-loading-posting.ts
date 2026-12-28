/**
 * Transfer & Post of a loading-first Local Purchase that is only PARTLY loaded (see lib/purchases/local-purchase-loading-first.ts).
 * Each loaded batch (= one loading entry not yet posted) becomes one SUB-BILL of the parent bill: serial <parent>-n, posted to
 * Roznamcha as its own two-line DR purchase / CR supplier-payable entry for just that batch's value. Loading itself never posts.
 *
 * Runs inside the caller's transaction with the parent row already locked (`for update`). Retry-safe: only entries without a
 * posting are processed, and a Roznamcha entry already created for a sub-bill serial is reused, never duplicated.
 * No table is added: sub-bills live in local_purchases.loading_details.subBills and on the entry (`posting`).
 * When the last batch completes the bill, the parent becomes "posted" with the same traceability columns Transfer & Post sets,
 * and its lots are created once. Callers check isLoadingFirstBill() first, so legacy posted bills are never reached.
 */
import { ApiClientError } from "@/lib/api/response";
import { assertLedgerMatchesPurchase, resolveLedger } from "@/lib/services/local-purchase-ledgers";
import { ensureLotsForPurchase } from "@/lib/services/goods-transfer-service";
import {
  computeLoadingShare,
  LoadingShareError,
  loadedByLineOfEntries,
  parseDetails,
  subBillSerial,
  type LoadingEntryPosting,
} from "@/lib/purchases/local-purchase-loading-first";

type Tx = any;

const SOURCE_TYPE = "local_purchase_sub_bill";

function resolveRoznamchaType(row: any) {
  if (row.city_branch_id) return "branch";
  if (row.country_branch_id) return "branch";
  if (row.country_id) return "country";
  return "super_admin";
}

export type PostSubBillInput = {
  purchase: any;
  entry: any;
  subBillNo: number;
  /** quantity loaded by all batches BEFORE this one (posted earlier or earlier in this same transfer) */
  previouslyLoadedQty: number;
  previouslyPostedAmount: number;
  /** all other stored entries, for the per-line overload guard */
  otherEntries: any[];
  bookedQty: number;
};

export type PostSubBillResult = { posting: LoadingEntryPosting; serial: string; isFinal: boolean; serials: Record<string, any> };

export async function postSubBill(tx: Tx, input: PostSubBillInput): Promise<PostSubBillResult> {
  const { purchase } = input;
  if (!purchase.purchase_account_no) {
    throw new ApiClientError("This bill has no Purchase (DR) account set. Edit the bill and select a Purchase account before transferring.", { status: 409, code: "NO_DR_ACCOUNT" });
  }
  const creditCode = purchase.sales_account_no || purchase.broker_account_no;
  if (!creditCode) {
    throw new ApiClientError("This bill has no Sales/Payable (CR) account set. Edit the bill and select a Sales or Broker account before transferring.", { status: 409, code: "NO_CR_ACCOUNT" });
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
      entryQty: Number(input.entry.loadedQuantity ?? 0),
      previouslyLoadedQty: input.previouslyLoadedQty,
      previouslyPostedAmount: input.previouslyPostedAmount,
      billLines: Array.isArray(purchase.line_items) ? purchase.line_items : [],
      entryLines: Array.isArray(input.entry.lines) && input.entry.lines.length ? input.entry.lines : undefined,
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
  const referenceNo = subBillSerial(journalSerialNo, input.subBillNo);
  const entryDate = new Date().toISOString().slice(0, 10);
  const label = `Local Purchase sub-bill ${referenceNo}: ${purchase.goods_name} - ${purchase.supplier_name || "Local Vendor"}`;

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
    throw new ApiClientError("The sub-bill posting is not fully posted in Roznamcha.", { status: 500, code: "ROZNAMCHA_NOT_POSTED" });
  }

  return {
    posting: { amount: share.amount, roznamchaEntryId: rozId, referenceNo, postedAt: new Date().toISOString() },
    serial: referenceNo,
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

/**
 * Posts every not-yet-posted loading entry of the parent as its own sub-bill, in loading order, and stores the result on the
 * parent. Returns the updated parent and the sub-bills created by THIS call.
 */
export async function transferLoadedBatches(tx: Tx, o: { purchase: any; bookedQty: number; userId: string }) {
  const { purchase } = o;
  const details = parseDetails(purchase.loading_details);
  const entries: any[] = Array.isArray(details.entries) ? details.entries.map((e: any) => ({ ...e })) : [];
  const subBills: any[] = Array.isArray(details.subBills) ? [...details.subBills] : [];
  let loadedBefore = 0;
  let postedBefore = entries.reduce((s, e) => s + (Number(e?.posting?.amount ?? 0) || 0), 0);
  const created: any[] = [];
  let lastSerials: Record<string, any> = {};
  let complete = false;
  let firstRozId: string | null = subBills[0]?.roznamchaEntryId ?? null;

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const qty = Number(entry?.loadedQuantity ?? 0) || 0;
    if (!(qty > 0)) continue;
    if (entry.posting?.roznamchaEntryId) { loadedBefore += qty; continue; }
    const res = await postSubBill(tx, {
      purchase, entry, subBillNo: subBills.length + 1, previouslyLoadedQty: loadedBefore, previouslyPostedAmount: postedBefore,
      otherEntries: entries.slice(0, idx), bookedQty: o.bookedQty,
    });
    entry.posting = res.posting;
    const sub = { serial: res.serial, entryId: entry.id, loadingNumber: entry.loadingNumber ?? null, quantity: qty, amount: res.posting.amount, roznamchaEntryId: res.posting.roznamchaEntryId, postedAt: res.posting.postedAt, lines: entry.lines ?? null };
    subBills.push(sub); created.push(sub);
    firstRozId = firstRozId ?? res.posting.roznamchaEntryId;
    loadedBefore += qty; postedBefore += res.posting.amount; lastSerials = res.serials;
    if (res.isFinal) complete = true;
  }
  if (created.length === 0) throw new ApiClientError("There is no loaded batch waiting to be transferred.", { status: 409, code: "NOT_LOADED" });

  details.entries = entries;
  details.subBills = subBills;
  await tx`update public.local_purchases set loading_details = ${tx.json(details)}, updated_at = now() where id = ${purchase.id}::uuid`;
  let updated;
  if (complete) {
    updated = await finalizeLoadingFirstBill(tx, { purchase, firstRoznamchaEntryId: String(firstRozId), serials: lastSerials, userId: o.userId });
  } else {
    [updated] = await tx`select * from public.local_purchases where id = ${purchase.id}::uuid`;
  }
  return { purchase: updated, subBills: created, complete, firstRoznamchaEntryId: firstRozId };
}

/** Full-bill path (loaded == booked, nothing posted before): record on the entries that the single DR/CR covers them. */
export async function lockEntriesAfterFullPost(tx: Tx, o: { purchaseId: string; loadingDetails: unknown; roznamchaEntryId: string; amount: number; referenceNo: string }) {
  const details = parseDetails(o.loadingDetails);
  const entries: any[] = Array.isArray(details.entries) ? details.entries : [];
  const postedAt = new Date().toISOString();
  details.entries = entries.map((e) => (e?.posting?.roznamchaEntryId ? e : { ...e, posting: { amount: null, roznamchaEntryId: o.roznamchaEntryId, referenceNo: null, postedAt } }));
  await tx`update public.local_purchases set loading_details = ${tx.json(details)} where id = ${o.purchaseId}::uuid`;
}
