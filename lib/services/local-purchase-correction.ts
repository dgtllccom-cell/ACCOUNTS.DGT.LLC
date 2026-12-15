/**
 * Corrects a POSTED Local Purchase in place: the same bill, the same Roznamcha entry and the same stock lots
 * are updated in one transaction, ledger balances move by the difference, and the previous values are kept
 * in the audit log. Nothing is posted a second time.
 */
import type { z } from "zod";
import { ApiClientError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import type { ErpSession } from "@/lib/auth/session";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";
import type { localPurchaseUpdateSchema } from "@/lib/purchases/local-purchase-update-schema";
import { conflict, correctLotsForPurchase } from "@/lib/services/goods-transfer-service";
import { assertLedgerMatchesPurchase, resolveLedger } from "@/lib/services/local-purchase-ledgers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;
export type LocalPurchaseCorrectionInput = z.infer<typeof localPurchaseUpdateSchema>;

const money = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
};

export function canCorrectPostedLocalPurchase(session: ErpSession): boolean {
  const s = session as ErpSession & { scopes?: { isSuperAdmin?: boolean }; role?: string };
  return Boolean(
    s.isSuperAdmin || s.scopes?.isSuperAdmin || s.roles?.includes("super_admin") || s.role === "super_admin" ||
    s.roles?.some((r: string) => isCountryLevelRole(r)) || isCountryLevelRole(String(s.role || "")) ||
    ((s.countryIds?.length ?? 0) > 0 && (s.cityBranchIds?.length ?? 0) === 0 && (s.countryBranchIds?.length ?? 0) === 0),
  );
}

export async function correctPostedLocalPurchase(tx: Tx, { session, purchaseId, input, reason, expectedUpdatedAt }: {
  session: ErpSession; purchaseId: string; input: LocalPurchaseCorrectionInput; reason: string; expectedUpdatedAt: string;
}) {
  if (!session.userId || !canCorrectPostedLocalPurchase(session)) {
    throw new ApiClientError("Only a Super Admin or the Country Admin can change a posted bill.", { status: 403, code: "FORBIDDEN" });
  }
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;

  const [before] = await tx`select * from public.local_purchases where id = ${purchaseId}::uuid and deleted_at is null for update`;
  if (!before) throw new ApiClientError("Local purchase record not found", { status: 404, code: "NOT_FOUND" });
  authorizeApiScope(session, {
    resource: "purchases", action: "update", countryId: before.country_id,
    countryBranchId: before.country_branch_id, cityBranchId: before.city_branch_id ?? null,
  });
  if (before.status !== "posted" || !before.roznamcha_entry_id) throw conflict("This bill is not posted.", "LP_NOT_POSTED");

  // A second click, or a change made by someone else meanwhile, must not be applied on top.
  const [version] = await tx`
    select date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', ${expectedUpdatedAt}::timestamptz) as same
    from public.local_purchases where id = ${purchaseId}::uuid`;
  if (!version?.same) throw conflict("This bill changed after it was opened. Reload it and try again.", "LP_CHANGED");

  if ((input.countryBranchId && input.countryBranchId !== before.country_branch_id) ||
      (input.cityBranchId !== undefined && (input.cityBranchId || null) !== (before.city_branch_id || null))) {
    throw conflict("The branch of a posted bill cannot be changed.", "LP_SCOPE");
  }
  const oldCurrency = String(before.local_currency || before.purchase_currency || "PKR").toUpperCase();
  const currency = String(input.localCurrency || input.purchaseCurrency || "PKR").toUpperCase();
  if (currency !== oldCurrency) throw conflict("The currency of a posted bill cannot be changed.", "LP_CURRENCY");
  const amount = money(input.finalCost);
  if (amount <= 0) throw conflict("The bill amount must be above zero.", "LP_AMOUNT");
  if (before.inter_country_trade_id || before.journal_entry_id) {
    throw conflict("This bill is linked to another posting and needs a reversal instead.", "LP_LINKED");
  }

  const [entry] = await tx`select * from public.roznamcha_entries where id = ${before.roznamcha_entry_id}::uuid and deleted_at is null for update`;
  const reversed = await tx`select 1 from public.roznamcha_reversals where original_roznamcha_entry_id = ${before.roznamcha_entry_id}::uuid limit 1`;
  if (!entry || entry.status !== "posted" || reversed.length) throw conflict("The Roznamcha entry of this bill is not active.", "LP_LINKED");
  await tx`
    select public.assert_financial_period_open(
      (case when ${entry.type}::text = 'super_admin' then 'super_admin' when ${entry.type}::text = 'country' then 'country'
            when ${entry.city_branch_id}::uuid is null and ${entry.country_branch_id}::uuid is not null then 'main_branch' else 'city_branch' end)::public.ledger_scope,
      ${entry.country_id}::uuid, ${entry.country_branch_id}::uuid, ${entry.city_branch_id}::uuid, ${entry.entry_date}::date)`;

  const lines = await tx`select * from public.roznamcha_lines where roznamcha_entry_id = ${entry.id}::uuid for update`;
  const debit = lines.find((l: any) => money(l.debit) > 0);
  const credit = lines.find((l: any) => money(l.credit) > 0);
  if (lines.length !== 2 || !debit || !credit || money(debit.debit) !== money(before.final_cost) || money(credit.credit) !== money(before.final_cost)) {
    throw conflict("The Roznamcha entry does not match the saved bill. Reconcile it first.", "LP_UNRECONCILED");
  }

  const creditTerm = input.salesAccountNo || input.brokerAccountNo;
  const purchaseLedger = await resolveLedger(tx, input.purchaseAccountNo);
  const creditLedger = await resolveLedger(tx, creditTerm);
  if (!purchaseLedger || !creditLedger) throw conflict("The selected account has no ledger. Set it up on Account Setup first.", "LP_LEDGER");
  // a ledger from another country / branch is refused with a clear 409 (not a 500), so the screen can show why
  for (const ledger of [purchaseLedger, creditLedger]) {
    try { assertLedgerMatchesPurchase(ledger, before); } catch (e) {
      throw conflict(e instanceof Error ? e.message : "The selected account belongs to another branch.", "LP_LEDGER_SCOPE");
    }
  }
  const inactive = await tx`
    select ea.account_number, ea.code, ea.status from public.enterprise_accounts ea
    where ea.id = any(${[purchaseLedger.enterprise_account_id, creditLedger.enterprise_account_id].filter(Boolean)}::uuid[])
      and ea.status is distinct from 'active'`;
  if (inactive.length) {
    throw conflict(`The account ${inactive[0].account_number || inactive[0].code || ""} is not active (${inactive[0].status}). Activate it first.`, "LP_ACCOUNT_INACTIVE");
  }
  if (purchaseLedger.id === creditLedger.id) throw conflict("Purchase and Sales accounts must be different.", "LP_LEDGER");

  const [paid] = await tx`
    select count(*)::int as count, coalesce(sum(amount), 0) as total from public.purchase_order_payments
    where local_purchase_id = ${purchaseId}::uuid and deleted_at is null`;
  if (paid.count > 0 && (purchaseLedger.id !== debit.ledger_id || creditLedger.id !== credit.ledger_id || amount < money(paid.total))) {
    throw conflict("Payments are recorded on this bill: the accounts cannot change and the amount cannot go below what was paid.", "LP_PAID");
  }

  const rows = await tx`
    update public.local_purchases set
      goods_id = ${input.goodsId || null}, purchase_account_no = ${input.purchaseAccountNo},
      sales_account_no = ${input.salesAccountNo || null}, broker_account_no = ${input.brokerAccountNo || null},
      contract_no = ${input.contractNo || null}, brand = ${input.brand || null}, size = ${input.size || null},
      chassis_code = ${input.chassisCode || null}, lot_no = ${input.lotNo || null},
      goods_name = ${input.goodsName}, supplier_name = ${input.supplierName || null}, supplier_person_id = ${input.supplierPersonId || null},
      payment_mode = ${input.paymentMode || "Cash"}, shipping_mode = ${input.shippingMode || "Local Market"},
      origin_country_id = ${input.originCountryId || null}, origin_country_name = ${input.originCountryName || "Local"},
      advance_percentage = ${input.advancePercentage || 0}, advance_amount = ${input.advanceAmount || 0},
      remaining_balance = ${input.remainingBalance || 0}, transfer_date = ${input.transferDate || null},
      truck_no = ${input.truckNo || null}, driver_name = ${input.driverName || null},
      quantity_name = ${input.quantityName}, quantity_kgs = ${input.quantityKgs},
      total_gross_weight = ${input.totalGrossWeight}, empty_kgs = ${input.emptyKgs},
      net_weight = ${input.netWeight}, divide_kgs = ${input.divideKgs}, numbers = ${input.numbers},
      rate_type = ${input.rateType}, purchase_rate = ${input.purchaseRate},
      purchase_currency = ${input.purchaseCurrency}, exchange_rate = ${input.exchangeRate},
      local_currency = ${input.localCurrency}, purchase_cost = ${input.purchaseCost},
      apply_tax = ${input.applyTax || "No"}, tax_type = ${input.taxType || "VAT"},
      tax_percentage = ${input.taxPercentage || 0}, tax_amount = ${input.taxAmount || 0}, final_cost = ${amount},
      line_items = ${tx.json(input.lineItems)}, extra_charges = ${tx.json(input.extraCharges)},
      loading_details = ${tx.json(input.loadingDetails)}, loading_date = ${input.loadingDate || null},
      remarks = ${input.remarks || null}, updated_at = clock_timestamp()
    where id = ${purchaseId}::uuid
    returning *`;
  const after = rows[0];

  // Same Roznamcha entry and lines; ledger balances move from the old values to the new ones.
  const sides = [
    { line: debit, ledger: purchaseLedger, debit: amount, credit: 0, text: `DR: Local Purchase - ${after.goods_name}` },
    { line: credit, ledger: creditLedger, debit: 0, credit: amount, text: `CR: Payable - ${after.supplier_name || "Local Vendor"}` },
  ];
  for (const side of sides) {
    const rate = Number(side.line.usd_rate || 1) || 1;
    const usd = currency === "USD" || rate === 1 ? amount : rate > 1 ? money(amount / rate) : money(amount * rate);
    const move = async (ledgerId: string, accountId: string | null, dr: number, cr: number) => {
      await tx`
        update public.ledgers set debit_total = debit_total + ${dr}, credit_total = credit_total + ${cr},
          current_balance = current_balance + ${money(dr - cr)}, updated_at = now() where id = ${ledgerId}::uuid`;
      if (accountId) await tx`update public.enterprise_accounts set current_balance = current_balance + ${money(dr - cr)}, updated_at = now() where id = ${accountId}::uuid`;
    };
    await move(side.line.ledger_id, side.line.account_id ?? null, -money(side.line.debit), -money(side.line.credit));
    await move(side.ledger.id, side.ledger.account_id ?? null, side.debit, side.credit);
    await tx`
      update public.roznamcha_lines set ledger_id = ${side.ledger.id}::uuid, account_id = ${side.ledger.account_id ?? null}::uuid,
        enterprise_account_id = ${side.ledger.enterprise_account_id ?? null}::uuid, description = ${side.text},
        debit = ${side.debit}, credit = ${side.credit}, usd_amount = ${usd}
      where id = ${side.line.id}::uuid`;
  }
  const narration = `Local Purchase: ${after.goods_name} - ${after.supplier_name || "Local Vendor"} | ${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} [${after.payment_mode || "Cash"}]`;
  await tx`
    update public.roznamcha_entries set narration = ${narration},
      base_currency_amount = ${money(amount * (Number(after.exchange_rate || 1) || 1))}, updated_at = now()
    where id = ${entry.id}::uuid`;

  const { quantityChanged } = await correctLotsForPurchase(
    tx, after, { purchaseLedgerId: purchaseLedger.id, payableLedgerId: creditLedger.id }, session.userId,
  );
  if (quantityChanged) {
    const [used] = await tx`
      select exists (select 1 from public.journal_stock_transfers where local_purchase_id = ${purchaseId}::uuid and deleted_at is null)
          or exists (select 1 from public.stock_treatments where local_purchase_id = ${purchaseId}::uuid and deleted_at is null) as used`;
    if (used.used) throw conflict("Stock entries depend on this quantity. Reverse them before changing it.", "LP_MOVED_QTY");
  }

  await tx`
    insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
    values (${session.userId}::uuid, 'local_purchase.correct_posted', 'local_purchases', ${purchaseId}::uuid,
      ${tx.json({ purchase: before, roznamcha: entry, lines })},
      ${tx.json({ purchase: after, narration, reason })})`;
  return after;
}
