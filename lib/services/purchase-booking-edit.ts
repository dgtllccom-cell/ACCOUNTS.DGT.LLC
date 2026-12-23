import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { TransactionSql } from "postgres";
import type { z } from "zod";
import { ApiClientError } from "@/lib/api/response";
import { authorizeApiScope, recordInHierarchyScope } from "@/lib/api/scope-middleware";
import type { purchaseOrderUpdateSchema } from "@/lib/api/erp-validation";
import type { ErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";
import { purchaseOrderTranslationFields } from "@/lib/i18n/purchase-order-translations";
import { calculateBookingEditTotals, bookingAdjustmentLines, roundBookingAmount } from "@/lib/purchases/booking-edit-totals";
import { BOOKING_REPORT_REMARK_FIELDS } from "@/lib/purchases/booking-report";
import { accountCorrectionBlockers, accountCorrectionLines, paymentMoveLines } from "@/lib/purchases/account-correction";
import { postedBookingLedgerSelection, resolvePostedBookingLedger, type BookingLedgerSelection, type BookingLedgerCandidate } from "@/lib/purchases/posted-booking-ledger";
import { billFxOperator, effectiveFxRate } from "@/lib/purchases/fx-operator";
import { isLedgerPosted, paymentInPurchaseCurrency, verifiedPaid } from "@/lib/purchases/loaded-payable";
import { canEditTransferredPurchaseBooking } from "./purchase-booking-transfer-routing";
import { savePurchaseOrderTranslations } from "./purchase-order-local-pg";

type Row = Record<string, any>;
type EditBody = z.infer<typeof purchaseOrderUpdateSchema>;

function conflict(message: string, code = "BOOKING_CORRECTION_REQUIRED"): never {
  throw new ApiClientError(message, { status: 409, code });
}

function object(value: any): Row {
  if (typeof value === "string") {
    try { return object(JSON.parse(value)); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

const sameMoney = (a: unknown, b: unknown) =>
  Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.00011;

const scopeColumns = {
  countryId: "country_id", countryBranchId: "country_branch_id", cityBranchId: "city_branch_id",
  destCountryId: "dest_country_id", destCountryBranchId: "dest_country_branch_id", destCityBranchId: "dest_city_branch_id",
} as const;
/** Form keys that follow the Purchase (DR) / Payable (CR) ledger: a posted edit may change them only through the account correction. */
const ledgerBoundFields = ["purchaseAccountId", "purchaseAccountNo", "purchaseAccountName", "purchaseAccountLedgerId",
  "salesAccountId", "salesAccountNo", "salesAccountName", "salesAccountLedgerId",
  "supplierId", "supplierName", "supplierAccountId", "supplierAccountNo", "customerId", "customerName"];
const postedAccountFields = ["purchaseAccountId", "purchaseAccountNo", "purchaseAccountLedgerId",
  "salesAccountId", "salesAccountNo", "salesAccountLedgerId", "supplierId", "supplierAccountId",
  "supplierAccountNo", "customerId", "paymentType"];

async function postAdjustment(tx: TransactionSql, order: Row, payments: Row[], oldBase: number,
  newBase: number, baseCurrency: string, reason: string) {
  const booking = payments.filter((row) => row.kind === "booking" && row.status === "posted");
  const original = booking[0];
  if (booking.length !== 1 || !isLedgerPosted(original) || original.debit_ledger_id === original.credit_ledger_id) {
    conflict("The original booking posting could not be identified. Reconcile its journal before changing the amount.");
  }
  const journals = await tx`
    select id, type, country_id, country_branch_id, city_branch_id, status
    from public.roznamcha_entries
    where deleted_at is null and (id = ${original.roznamcha_entry_id}::uuid
      or (source_module = 'purchase' and source_transaction_type = 'purchase_booking_adjustment'
        and source_reference_no = ${order.purchase_order_no}))
  `;
  const entry = journals.find((journal) => journal.id === original.roznamcha_entry_id);
  if (!entry || journals.some((journal) => journal.status !== "posted")) {
    conflict("The booking journal contains an inactive posting. Reconcile it before changing the amount.");
  }
  const lines = await tx`
    select roznamcha_entry_id, ledger_id, debit, credit, currency, usd_rate
    from public.roznamcha_lines where roznamcha_entry_id = any(${journals.map((journal) => journal.id)}::uuid[])
  `;
  const net = (ledger: string) => roundBookingAmount(lines.filter((line) => line.ledger_id === ledger)
    .reduce((total, line) => total + Number(line.debit) - Number(line.credit), 0));
  // After an account correction the booking lives on its corrected ledgers; the abandoned ones must net to zero.
  const ledgers = currentBookingLedgers(original, order.form_data);
  if (!lines.length || lines.some((line) => String(line.currency).toUpperCase() !== baseCurrency ||
    !ledgers.everUsed.has(String(line.ledger_id))) ||
    !sameMoney(net(ledgers.debit), oldBase) ||
    !sameMoney(net(ledgers.credit), -oldBase) ||
    [...ledgers.everUsed].some((id) => id !== ledgers.debit && id !== ledgers.credit && !sameMoney(net(id), 0))) {
    conflict("The original journal and its adjustments do not reconcile to the saved booking total.");
  }

  const plan = bookingAdjustmentLines(oldBase, newBase, ledgers.debit, ledgers.credit);
  if (!plan) return null;
  const { delta, amount, debitLedger, creditLedger } = plan;
  const ref = `PB-ADJ-${randomUUID()}`;
  const description = `Purchase Booking ${order.purchase_order_no} adjustment: ${reason}`;
  const sourceRate = Number(lines.find((line) => line.roznamcha_entry_id === entry.id)?.usd_rate || 1);
  const postingLines = [
    { ledgerId: debitLedger, paymentEntryType: "debit", description, debit: amount, credit: 0, currency: baseCurrency, usdRate: sourceRate },
    { ledgerId: creditLedger, paymentEntryType: "credit", description, debit: 0, credit: amount, currency: baseCurrency, usdRate: sourceRate },
  ];
  // Use the journal's posting engine so period, serial and ledger rules apply to the adjustment.
  const [posted] = await tx`
    select public.post_roznamcha_entry(${entry.type}::roznamcha_type, ${entry.country_id}::uuid,
      ${entry.country_branch_id}::uuid, ${entry.city_branch_id}::uuid,
      ${ref}, ${ref}, current_date, null, ${order.purchase_order_no}, ${description},
      ${tx.json(postingLines)}, false) as id
  `;
  const adjustmentId = posted?.id;
  if (!adjustmentId) throw new Error("Booking adjustment was not posted.");
  const [adjustmentEntry] = await tx`
    update public.roznamcha_entries
    set source_module = 'purchase', source_transaction_type = 'purchase_booking_adjustment',
        source_transaction_id = ${adjustmentId}::uuid, source_reference_no = ${order.purchase_order_no},
        original_currency_code = ${baseCurrency}, currency_name = ${baseCurrency}, base_currency_amount = ${amount},
        entry_category = 'business', operational_domain = 'business'
    where id = ${adjustmentId}::uuid
    returning super_admin_serial_number
  `;
  const adjustmentLines = await tx`
    select ledger_id, debit, credit, currency from public.roznamcha_lines where roznamcha_entry_id = ${adjustmentId}::uuid
  `;
  if (adjustmentLines.length !== 2 || adjustmentLines.some((line) => line.currency !== baseCurrency) ||
    !adjustmentLines.some((line) => line.ledger_id === debitLedger && sameMoney(line.debit, amount) && sameMoney(line.credit, 0)) ||
    !adjustmentLines.some((line) => line.ledger_id === creditLedger && sameMoney(line.credit, amount) && sameMoney(line.debit, 0))) {
    throw new Error("Booking adjustment failed debit and credit verification.");
  }
  return { adjustmentId, originalEntryId: entry.id, serial: adjustmentEntry.super_admin_serial_number ?? ref, delta, currency: baseCurrency };
}

/** The fields the Edit & Version History page needs from a Purchase Booking snapshot (bill number, scope, amount). */
function baseline(order: Row) {
  return { id: order.id, purchase_order_no: order.purchase_order_no, country_id: order.country_id, country_branch_id: order.country_branch_id,
    city_branch_id: order.city_branch_id, order_total: order.order_total, currency_code: order.currency_code };
}

async function recordPurchaseHistory(actorId: string | null | undefined, before: Row, after: Row) {
  await writeRecordChangeHistory({ recordTable: "purchase_orders", recordId: String(after.id ?? before.id), action: "update", actorId,
    countryId: after.country_id ?? before.country_id ?? null, cityBranchId: after.city_branch_id ?? before.city_branch_id ?? null,
    beforeData: before, afterData: after });
}

export async function editPurchaseBooking({ session, orderId, body, ipAddress }: {
  session: ErpSession; orderId: string; body: EditBody; ipAddress: string | null;
}) {
  if (!session.userId) throw new ApiClientError("An authenticated editor is required.", { status: 403, code: "EDITOR_REQUIRED" });
  const result = await withLocalPg((sql) => sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;
    let [order] = await tx`
      select po.*, po.updated_at::text as edit_version,
        (select upper(currency_code) from public.countries where id = po.country_id) as base_currency
      from public.purchase_orders po where po.id = ${orderId}::uuid and po.deleted_at is null for update
    `;
    if (!order) throw new ApiClientError("Purchase Booking not found.", { status: 404, code: "BOOKING_NOT_FOUND" });
    authorizeApiScope(session, { resource: "purchases", action: "update", countryId: order.country_id,
      countryBranchId: order.country_branch_id, cityBranchId: order.city_branch_id });
    const [version] = await tx`select ${order.edit_version}::timestamptz = ${body.expectedUpdatedAt}::timestamptz as matches`;
    if (!version.matches) conflict("This booking changed after it was opened. Reload it before saving.", "BOOKING_CHANGED");
    if (order.ledger_posting_status === "cancelled" || order.payment_status === "cancelled") {
      conflict("A cancelled booking cannot be edited.");
    }
    if (body.purchaseOrderNo && body.purchaseOrderNo !== order.purchase_order_no) {
      conflict("The original booking number cannot be changed.", "BOOKING_NUMBER_IMMUTABLE");
    }

    let previousData = object(order.form_data);
    const inputData = object(body.formData);
    let previousForm = object(previousData.form);
    const hasGoodsEdit = body.items !== undefined;
    const formPatch = object(inputData.form);
    // Report remarks and the print currency choice are display-only: editable even on a posted booking.
    const editableRemarks = Object.fromEntries([...Object.values(BOOKING_REPORT_REMARK_FIELDS), "printCurrencyMode"]
      .filter((field) => typeof formPatch[field] === "string")
      .map((field) => [field, formPatch[field]]));
    const posted = ["posted", "transferred"].includes(order.ledger_posting_status) ||
      String(previousData.workflow?.transferStatus).toLowerCase() === "transferred";
    // Step-by-step drafting: an unposted booking that has no goods yet (Step 1 / Step 3 saved before
    // Step 2) may save its header fields and currency on their own. Nothing is posted, so nothing
    // downstream can depend on the totals (they stay 0 until goods are saved).
    const savedGoods = Array.isArray(previousData.goodsEntries) ? previousData.goodsEntries : [];
    const incomingDraftGoods = inputData.goodsEntries;
    const headerOnlyDraft = !hasGoodsEdit && !posted && savedGoods.length === 0 &&
      Number(order.order_total || 0) === 0 && body.formData !== undefined &&
      (incomingDraftGoods === undefined || (Array.isArray(incomingDraftGoods) && incomingDraftGoods.length === 0));
    const nextForm: Row = { ...previousForm, ...(hasGoodsEdit || headerOnlyDraft ? formPatch : editableRemarks),
      purchaseOrderNo: order.purchase_order_no };
    if (posted && !canEditTransferredPurchaseBooking(session)) {
      throw new ApiClientError("Only an administrator can edit a posted booking.", { status: 403, code: "BOOKING_EDIT_FORBIDDEN" });
    }
    // Booking identity and scope are also used as source keys by loading and stock reports.
    for (const [key, column] of Object.entries(scopeColumns) as [keyof typeof scopeColumns, string][]) {
      const requested = body[key] ?? nextForm[key];
      const saved = order[column] ?? previousForm[key] ?? null;
      if (requested && requested !== saved) conflict("The origin and destination of a saved booking require a separate correction.");
    }
    let accountCorrection: Awaited<ReturnType<typeof applyAccountCorrection>> | null = null;
    if (posted && postedAccountFields.some((key) => String(nextForm[key] || "") !== String(previousForm[key] || ""))) {
      // Only a Purchase (DR) / Payable (CR) ledger change can be done here: it runs the account correction (booking and its
      // payments, dated on their original dates) in this same transaction. Any other account or term still needs its own correction.
      const debitSelection = postedBookingLedgerSelection(previousForm, nextForm, "purchase");
      const creditSelection = postedBookingLedgerSelection(previousForm, nextForm, "sales");
      const changed = (key: string) => String(nextForm[key] || "") !== String(previousForm[key] || "");
      const otherChanged = postedAccountFields.filter((key) => !ledgerBoundFields.includes(key)).some(changed);
      // Party IDs in this form are derived from their respective account pickers, not
      // independent instructions to change a posted bill's party or payment terms.
      if (otherChanged || (!debitSelection && !creditSelection) ||
        (changed("supplierId") && !debitSelection) || (changed("customerId") && !creditSelection)) {
        conflict("Changing the accounts or terms of a posted booking requires a separate accounting correction.");
      }
      const debitLedgerId = debitSelection ? await resolveEditLedger(tx, debitSelection, "Purchase (DR)") : null;
      const creditLedgerId = creditSelection ? await resolveEditLedger(tx, creditSelection, "Payable (CR)") : null;
      accountCorrection = await applyAccountCorrection(tx, { session, orderId, ipAddress, allowNoChange: true,
        body: {
          expectedUpdatedAt: body.expectedUpdatedAt,
          reason: (body.editReason && body.editReason.trim().length >= 3) ? body.editReason.trim() : "Purchase and Sales account updated on Purchase Booking",
          debitLedgerId,
          creditLedgerId,
        } });
      // Continue the edit on top of the corrected booking (new version, corrected account fields).
      [order] = await tx`
        select po.*, po.updated_at::text as edit_version,
          (select upper(currency_code) from public.countries where id = po.country_id) as base_currency
        from public.purchase_orders po where po.id = ${orderId}::uuid and po.deleted_at is null for update
      `;
      previousData = object(order.form_data);
      previousForm = object(previousData.form);
      for (const key of ledgerBoundFields) nextForm[key] = previousForm[key];
    }
    if (posted && body.supplierCompanyId && body.supplierCompanyId !== order.supplier_company_id) {
      conflict("Changing the supplier of a posted booking requires a separate accounting correction.");
    }

    const payments = await tx`select * from public.purchase_order_payments where purchase_order_id = ${orderId}::uuid and deleted_at is null`;
    const settled = payments.some((payment) => payment.kind !== "booking" && payment.status === "posted");
    const loading = await tx`
      select id, loaded_quantity, loading_status, report_payload, total_quantity, loading_percentage
      from public.purchase_loading_records where deleted_at is null and loading_status <> 'cancelled'
        and (purchase_order_id = ${orderId}::uuid or purchase_order_no = ${order.purchase_order_no})
    `;
    const [dependencies] = await tx`
      select exists (select 1 from public.stock_movements where purchase_order_id = ${orderId}::uuid)
        or exists (select 1 from public.sales_orders where purchase_order_id = ${orderId}::uuid)
        or exists (select 1 from public.journal_stock_transfers where purchase_order_id = ${orderId}::uuid) as downstream
    `;
    const loadedQuantity = (row: Row) => {
      const report = object(row.report_payload);
      return Number(row.loaded_quantity || report.loadedQuantity || report.loadingQuantity || 0);
    };
    const loaded = roundBookingAmount(loading.reduce((total, row) => total + loadedQuantity(row), 0));
    const oldGoods = Array.isArray(previousData.goodsEntries) ? previousData.goodsEntries : [];
    const incomingGoods = inputData.goodsEntries;
    if (hasGoodsEdit && (!Array.isArray(incomingGoods) || incomingGoods.length !== body.items?.length)) {
      conflict("Save the complete list of booking goods and prices together.");
    }
    const currency = body.currencyCode ?? order.currency_code;
    const payCurrency = body.paymentCurrencyCode ?? order.payment_currency;
    const rate = body.exchangeRate ?? Number(order.exchange_rate || 1);
    const operator = billFxOperator({ ...previousData, ...inputData, form: nextForm });
    const fxChanged = rate !== Number(order.exchange_rate) || operator !== billFxOperator(previousData) ||
      currency !== order.currency_code || payCurrency !== order.payment_currency;
    if (!hasGoodsEdit && !headerOnlyDraft && (fxChanged || (body.orderTotal !== undefined && !sameMoney(body.orderTotal, order.order_total)) ||
      (incomingGoods !== undefined && !isDeepStrictEqual(incomingGoods, oldGoods)))) {
      conflict("Changes to the currency, goods or total require a complete booking save.");
    }
    if ((posted || settled) && (currency !== order.currency_code || payCurrency !== order.payment_currency)) {
      conflict("Changing currencies on a posted or paid booking requires a separate accounting correction.");
    }
    if (body.expenses !== undefined) conflict("Use the booking expenses workflow to correct expenses.");

    const patch: Row = { updated_at: tx`clock_timestamp()` };
    if (body.purchaseContractNo !== undefined) patch.purchase_contract_no = body.purchaseContractNo || null;
    if (body.supplierCompanyId !== undefined && !posted) patch.supplier_company_id = body.supplierCompanyId ?? null;
    const formData: Row = { ...previousData, form: nextForm,
      ...(hasGoodsEdit && inputData.reports !== undefined ? { reports: inputData.reports } : {}) };
    const beforeItems = await tx`select * from public.purchase_order_items where purchase_order_id = ${orderId}::uuid order by created_at, id`;
    let adjustment: Awaited<ReturnType<typeof postAdjustment>> = null;
    let changedItems = false;
    let revisedQuantity: number | undefined;
    if (hasGoodsEdit) {
      let calculation: ReturnType<typeof calculateBookingEditTotals>;
      try { calculation = calculateBookingEditTotals(incomingGoods, rate, operator); }
      catch (error) { throw new ApiClientError((error as Error).message, { status: 400, code: "INVALID_BOOKING_GOODS" }); }
      const { lines, totals, multiplier } = calculation;
      Object.assign(nextForm, { exchangeRate: rate, operator, currencyType: currency, purchaseCurrency: currency });
      if (payCurrency) nextForm.secondaryCurrency = payCurrency;
      const goodsValues = (goods: Row[]) => goods.map((line) => ({
        identity: ["goodsName", "goodsId", "productId", "qtyName", "hsCode", "size", "brand", "origin", "priceType", "divideType"]
          .map((field) => String(line[field] || "").trim()),
        values: ["qtyNo", "qtyKgs", "emptyKgs", "divideWeight", "coursePrice", "grossWeight", "netWeight", "totalAmount", "finalAmount"]
          .map((field) => roundBookingAmount(Number(line[field] || 0))),
      }));
      changedItems = !isDeepStrictEqual(goodsValues(lines), goodsValues(oldGoods)) || fxChanged;
      if (changedItems && (dependencies.downstream || loading.length)) {
        const [beforeLine] = goodsValues(oldGoods);
        const [afterLine] = goodsValues(lines);
        const [beforeGoods] = oldGoods;
        const [afterGoods] = lines;
        const sameBasis = oldGoods.length === 1 && lines.length === 1 && beforeGoods && afterGoods &&
          isDeepStrictEqual(beforeLine.identity, afterLine.identity) &&
          isDeepStrictEqual(beforeLine.values.slice(1, 5), afterLine.values.slice(1, 5)) &&
          sameMoney(Number(beforeGoods.netWeight) / Number(beforeGoods.qtyNo), afterGoods.netWeight / afterGoods.qtyNo) &&
          sameMoney(Number(beforeGoods.totalAmount) / Number(beforeGoods.qtyNo), afterGoods.totalAmount / afterGoods.qtyNo);
        if (dependencies.downstream || fxChanged || settled || !sameBasis || !Number.isFinite(loaded) ||
          totals.totalQty < loaded || loading.some((row) => !loadedQuantity(row) &&
            !["draft", "pending"].includes(row.loading_status))) {
          conflict("The change conflicts with recorded loading, payment, inventory, or sales. Use the linked correction workflow.");
        }
        // Only the outstanding single-goods quantity can change here. Existing
        // loaded weights, costs, actual quantities and operational records are retained.
        revisedQuantity = totals.totalQty;
      }
      const baseCurrency = order.base_currency || payCurrency;
      if (baseCurrency && payCurrency !== baseCurrency) conflict("The converted booking currency must match the booking country's currency.");
      const paymentRate = currency === baseCurrency ? 1 : multiplier;
      const paid = verifiedPaid(payments, currency, paymentRate);
      if (paid.ledgerGaps) conflict("A linked payment is missing its ledger posting. Reconcile it before changing the booking.");
      if (paid.settledFC > totals.grandPrimaryFinal + 0.0001) {
        conflict("The corrected amount is below what has already been paid. Use the settlement correction workflow.");
      }
      if (posted && (changedItems || !sameMoney(totals.grandFinal, order.order_total))) {
        if (!baseCurrency || totals.grandFinal <= 0) conflict("A posted booking requires a positive amount in its ledger currency.");
        adjustment = await postAdjustment(tx, order, payments, Number(order.order_total), totals.grandFinal, baseCurrency, body.editReason);
      }
      const sumPaid = (kind: string) => roundBookingAmount(payments
        .filter((payment) => payment.kind === kind && isLedgerPosted(payment))
        .reduce((sum, payment) => sum + paymentInPurchaseCurrency(payment, currency, paymentRate), 0));
      const due = Math.max(0, roundBookingAmount(totals.grandPrimaryFinal - paid.settledFC));
      Object.assign(patch, { currency_code: currency, purchase_currency: currency, payment_currency: payCurrency,
        exchange_rate: rate, order_total: totals.grandFinal, total_goods_original: totals.grandPrimaryFinal,
        total_goods_local: totals.grandFinal, total_goods_usd: totals.grandPrimaryFinal,
        advance_paid: paid.advanceFC, remaining_paid: sumPaid("remaining"), credit_amount: sumPaid("credit"),
        remaining_due: due, payment_status: due === 0 && totals.grandPrimaryFinal > 0 ? "completed" : paid.settledFC > 0 ? "partial" : "pending" });
      if (posted) patch.is_edited_since_transfer = false;
      formData.goodsEntries = lines.map((line) => ({ ...line, purchaseCurrency: currency, currencyType: currency,
        ...(payCurrency ? { secondaryCurrency: payCurrency } : {}) }));
      formData.totals = { ...previousData.totals, ...totals, totalQuantity: totals.totalQty };
      const workflow = object(previousData.workflow);
      formData.workflow = { ...workflow, totalQuantity: totals.totalQty,
        remainingQuantity: Math.max(0, roundBookingAmount(totals.totalQty - loaded)) };
      if (revisedQuantity !== undefined) {
        formData.workflow.containerStatus = totals.totalQty === loaded ? "Fully Loaded" : "Partially Loaded";
      }
      if (adjustment) {
        formData.workflow.lastBookingAdjustment = adjustment;
        const posting = previousData.workflow?.posting;
        if (posting?.debit && posting?.credit) {
          const side = { amount: totals.grandFinal, originalAmount: totals.grandPrimaryFinal };
          formData.workflow.posting = { ...posting, rate, op: operator, adjustment,
            debit: { ...posting.debit, ...side }, credit: { ...posting.credit, ...side } };
        }
      }
    }

    if (headerOnlyDraft) {
      Object.assign(patch, { currency_code: currency, purchase_currency: currency, payment_currency: payCurrency, exchange_rate: rate });
      Object.assign(nextForm, { exchangeRate: rate, operator, currencyType: currency, purchaseCurrency: currency });
      if (payCurrency) nextForm.secondaryCurrency = payCurrency;
    }

    // Keep the immutable booking keys and workflow supplied by the server.
    if (body.formData !== undefined || hasGoodsEdit) patch.form_data = tx.json(formData as never);
    await tx`update public.purchase_orders set ${tx(patch)} where id = ${orderId}::uuid`;
    const loadingAfter = revisedQuantity === undefined ? loading : await tx`update public.purchase_loading_records set total_quantity = ${revisedQuantity},
        loading_percentage = round(loaded_quantity / ${revisedQuantity}::numeric * 100, 4)
        where id = any(${loading.map((row) => row.id)}::uuid[])
        returning id, loaded_quantity, loading_status, report_payload, total_quantity, loading_percentage`;

    if (changedItems) {
      const lines: Row[] = formData.goodsEntries;
      for (const [index, line] of lines.entries()) {
        const candidate = body.items?.[index];
        const old = beforeItems[index];
        const isTaxable = candidate?.isTaxable ?? old?.is_taxable ?? true;
        const vatRate = Number(candidate?.vatRate ?? old?.vat_rate ?? 5);
        const taxable = isTaxable ? line.finalAmount : 0;
        const productId = candidate?.productId;
        const [product] = productId ? await tx`select id from public.products where id::text = ${String(productId)}` : [];
        const row = { product_id: product?.id ?? old?.product_id ?? null, goods_name: String(line.goodsName), hs_code: line.hsCode ?? null, size: line.size ?? null,
          brand: line.brand ?? null, origin: line.origin ?? null, quantity: line.qtyNo, unit_name: String(line.qtyName || "pcs"),
          unit_weight: line.divideWeight, gross_weight: line.grossWeight, net_weight: line.netWeight,
          rate_original: line.coursePrice, rate_local: roundBookingAmount(line.coursePrice * effectiveFxRate(rate, operator)), rate_usd: line.coursePrice,
          total_original: line.totalAmount, total_local: line.finalAmount, total_usd: line.totalAmount,
          is_taxable: isTaxable, vat_rate: vatRate, taxable_amount: taxable, vat_amount: Math.round(taxable * vatRate) / 100 };
        if (old) {
          await tx`update public.purchase_order_items set ${tx(row)}, updated_at = now() where id = ${old.id}::uuid`;
        } else {
          await tx`insert into public.purchase_order_items ${tx({ ...row, purchase_order_id: orderId })}`;
        }
      }
      const removed = beforeItems.slice(lines.length).map((item) => item.id);
      if (removed.length) await tx`delete from public.purchase_order_items where id = any(${removed}::uuid[])`;
    }

    if (body.formData !== undefined || changedItems) {
      const previousFields = new Map(purchaseOrderTranslationFields(previousData, oldGoods)
        .map((field) => [field.fieldName, field.value]));
      await savePurchaseOrderTranslations(tx, {
        recordId: orderId, actorId: session.userId, originalLanguage: body.originalLanguage ??
          previousData.translationOriginalLanguage ?? session.preferredLanguage ?? "en",
        fields: purchaseOrderTranslationFields(formData, formData.goodsEntries ?? [])
          .filter((field) => field.value !== previousFields.get(field.fieldName) || body.translations?.[field.fieldName])
          .map((field) => ({
            ...field, translations: body.translations?.[field.fieldName],
          })),
      });
    }
    const [saved] = await tx`select *, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version
      from public.purchase_orders where id = ${orderId}::uuid`;
    const afterItems = changedItems
      ? await tx`select * from public.purchase_order_items where purchase_order_id = ${orderId}::uuid order by created_at, id`
      : beforeItems;
    await tx`
      insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after, ip_address)
      values (${session.userId}::uuid, 'purchase_booking.edit', 'purchase_orders', ${orderId}::uuid,
        ${tx.json({ order, items: beforeItems, loading } as never)},
        ${tx.json({ order: saved, items: afterItems, loading: loadingAfter, reason: body.editReason, adjustment } as never)}, ${ipAddress})
    `;
    return { purchaseOrderId: saved.id, purchaseOrderNo: saved.purchase_order_no,
      updatedAt: saved.version, ledgerPostingStatus: saved.ledger_posting_status, adjustment,
      accountCorrection: accountCorrection?.correction ?? null,
      history: { before: order, after: saved }, correctionHistory: accountCorrection?.history ?? null };
  }));
  if (!result) throw new ApiClientError("Transactional booking edits are unavailable.", { status: 503, code: "BOOKING_WRITE_UNAVAILABLE" });
  // Every saved correction also goes to the central Edit & Version History (Entry Edit & Delete Control).
  const { history, correctionHistory, ...publicResult } = result;
  if (correctionHistory) await recordPurchaseHistory(session.userId, correctionHistory.before, correctionHistory.after);
  await recordPurchaseHistory(session.userId, history.before, history.after);
  return publicResult;
}

/** The booking's current Purchase (DR) / Payable (CR) ledgers: the original posting, moved by any earlier account correction. */
export function currentBookingLedgers(original: Row, formData: unknown) {
  const corrections = Array.isArray(object(object(formData).workflow).accountCorrections) ? object(object(formData).workflow).accountCorrections : [];
  const last = corrections[corrections.length - 1];
  return {
    debit: String(last?.to?.debit ?? original.debit_ledger_id),
    credit: String(last?.to?.credit ?? original.credit_ledger_id),
    everUsed: new Set<string>([original.debit_ledger_id, original.credit_ledger_id,
      ...corrections.flatMap((c: Row) => [c?.from?.debit, c?.from?.credit, c?.to?.debit, c?.to?.credit]).filter(Boolean)].map(String)),
  };
}

/**
 * Correct the Purchase (DR) and/or Payable (CR) account of a POSTED Purchase Booking.
 * The original journal is never edited: one correcting entry moves the booking amount from the old ledger(s) to the new one(s),
 * in the same transaction that repoints the booking and its booking payment. A Payable (CR) change also moves the debit leg of
 * every posted advance/remaining payment with one more correcting entry per payment (all or nothing). Allowed only while no
 * loading, stock movement, sale or stock transfer depends on the old accounts. Administrators only.
 */
/** Posts a correcting journal on a past date through the journal's posting engine; a closed period gets a clear message. */
async function postDatedCorrection(tx: TransactionSql, entry: Row, entryDate: string, ref: string, billNo: string, description: string, lines: Row[]) {
  try {
    return await tx`
      select public.post_roznamcha_entry(${entry.type}::roznamcha_type, ${entry.country_id}::uuid,
        ${entry.country_branch_id}::uuid, ${entry.city_branch_id}::uuid,
        ${ref}, ${ref}, ${entryDate}::date, null, ${billNo}, ${description},
        ${tx.json(lines)}, false) as id`;
  } catch (error) {
    if (/financial period/i.test(String((error as Error)?.message))) {
      conflict(`The accounting period of ${entryDate} is closed, so the correction cannot be dated on the original date. Reopen the period first.`, "BOOKING_ACCOUNT_CORRECTION_PERIOD_CLOSED");
    }
    throw error;
  }
}

type CorrectionBody = { expectedUpdatedAt: string; reason: string; debitLedgerId?: string | null; creditLedgerId?: string | null };

/** Resolve a normal Edit/Update selector against the existing live ledger link, never by name or code. */
async function resolveEditLedger(tx: TransactionSql, selection: BookingLedgerSelection, label: string): Promise<string> {
  const ids = [...new Set([selection.accountId, selection.ledgerReference].filter(Boolean))];
  const candidates = ids.length ? await tx<BookingLedgerCandidate[]>`
    select id::text as id, account_id::text as account_id, enterprise_account_id::text as enterprise_account_id, is_active
    from public.ledgers
    where deleted_at is null and (id = any(${ids}::uuid[]) or account_id = any(${ids}::uuid[])
      or enterprise_account_id = any(${ids}::uuid[]))` : [];
  const resolved = resolvePostedBookingLedger(selection, candidates);
  if (!resolved.ok) {
    const explanation = {
      MISSING: "has no linked ledger. Check Account Setup and select the account again.",
      AMBIGUOUS: "has multiple active ledgers. Select its exact ledger using Correct accounts.",
      MISMATCH: "does not match the selected ledger. Select the account again.",
      INACTIVE: "has an inactive ledger. Select an active account.",
    }[resolved.reason];
    conflict(`The selected ${label} account ${explanation}`, `BOOKING_EDIT_LEDGER_${resolved.reason}`);
  }
  return resolved.ledgerId;
}

/** The correction itself, inside the caller's transaction (also used by a posted-booking edit that changes the accounts). */
async function applyAccountCorrection(tx: TransactionSql, { session, orderId, body, ipAddress, allowNoChange = false }: {
  session: ErpSession; orderId: string; ipAddress: string | null; body: CorrectionBody; allowNoChange?: boolean;
}) {
  {
    const [order] = await tx`
      select po.*, po.updated_at::text as edit_version,
        (select upper(currency_code) from public.countries where id = po.country_id) as base_currency
      from public.purchase_orders po where po.id = ${orderId}::uuid and po.deleted_at is null for update`;
    if (!order) throw new ApiClientError("Purchase Booking not found.", { status: 404, code: "BOOKING_NOT_FOUND" });
    authorizeApiScope(session, { resource: "purchases", action: "update", countryId: order.country_id,
      countryBranchId: order.country_branch_id, cityBranchId: order.city_branch_id });
    const [version] = await tx`select ${order.edit_version}::timestamptz = ${body.expectedUpdatedAt}::timestamptz as matches`;
    if (!version.matches) conflict("This booking changed after it was opened. Reload it before saving.", "BOOKING_CHANGED");
    const data = object(order.form_data);
    const posted = ["posted", "transferred"].includes(order.ledger_posting_status);
    if (!posted || order.ledger_posting_status === "cancelled") conflict("Only a posted booking needs an account correction; edit a draft directly.");
    if (!order.base_currency) conflict("The booking country has no ledger currency.");

    const payments = await tx`select * from public.purchase_order_payments where purchase_order_id = ${orderId}::uuid and deleted_at is null`;
    const booking = payments.filter((row) => row.kind === "booking" && row.status === "posted");
    const original = booking[0];
    if (booking.length !== 1 || !isLedgerPosted(original) || original.debit_ledger_id === original.credit_ledger_id) {
      conflict("The original booking posting could not be identified. Reconcile its journal before correcting accounts.");
    }
    const current = currentBookingLedgers(original, data);
    const next = { debit: body.debitLedgerId || current.debit, credit: body.creditLedgerId || current.credit };
    // A legacy selector may be normalized back to the already posted ledger. Normal edits
    // must continue without writing an empty correction journal; the dedicated action still rejects no-op corrections.
    if (allowNoChange && next.debit === current.debit && next.credit === current.credit) return null;

    const [dependencies] = await tx`
      select exists (select 1 from public.stock_movements where purchase_order_id = ${orderId}::uuid)
        or exists (select 1 from public.sales_orders where purchase_order_id = ${orderId}::uuid)
        or exists (select 1 from public.journal_stock_transfers where purchase_order_id = ${orderId}::uuid) as downstream`;
    const [loading] = await tx`
      select count(*)::int as n from public.purchase_loading_records where deleted_at is null and loading_status <> 'cancelled'
        and (purchase_order_id = ${orderId}::uuid or purchase_order_no = ${order.purchase_order_no})`;
    const blockers = accountCorrectionBlockers({
      unverifiedPayments: payments.filter((p) => p.kind !== "booking" && p.status === "posted" && !isLedgerPosted(p)).length,
      creditChanges: next.credit !== current.credit,
      downstream: Boolean(dependencies.downstream), loadingRecords: Number(loading.n),
      sameAccounts: next.debit === current.debit && next.credit === current.credit, sameLedgers: next.debit === next.credit,
    });
    if (blockers.length) conflict(`The accounts of this booking cannot be corrected here (${blockers.join(", ")}).`, `BOOKING_ACCOUNT_CORRECTION_${blockers[0]}`);

    const targets = await tx`
      select l.id, l.code, l.name, l.country_id, l.country_branch_id, l.city_branch_id,
        l.enterprise_account_id, l.account_id, l.is_active, ea.customer_id
      from public.ledgers l
      left join public.enterprise_accounts ea on ea.id = l.enterprise_account_id and ea.deleted_at is null
      where l.id = any(${[next.debit, next.credit]}::uuid[]) and l.deleted_at is null`;
    for (const side of ["debit", "credit"] as const) {
      const id = next[side];
      const ledger = targets.find((row) => row.id === id);
      const label = side === "debit" ? "Purchase (DR)" : "Payable (CR)";
      if (!ledger) conflict(`The ${label} ledger was not found. Check the selected account and original booking journal.`, "LEDGER_NOT_FOUND");
      if (id !== current.debit && id !== current.credit) {
        if (ledger.country_id !== order.country_id) conflict("The selected ledger belongs to another country.", "LEDGER_COUNTRY_MISMATCH");
        if (ledger.is_active === false) conflict(`The selected ${label} ledger is inactive.`, "LEDGER_INACTIVE");
        if (!recordInHierarchyScope(session, ledger)) conflict("The selected ledger is outside your authorized branch scope.", "LEDGER_SCOPE_MISMATCH");
      }
    }

    // The ledger must really carry the booking amount today: original journal + earlier adjustments/corrections reconcile.
    const journals = await tx`
      select id, type, country_id, country_branch_id, city_branch_id, status, entry_date::text as entry_date from public.roznamcha_entries
      where deleted_at is null and (id = ${original.roznamcha_entry_id}::uuid
        or (source_module = 'purchase' and source_transaction_type = 'purchase_booking_adjustment' and source_reference_no = ${order.purchase_order_no}))`;
    const entry = journals.find((journal) => journal.id === original.roznamcha_entry_id);
    if (!entry || journals.some((journal) => journal.status !== "posted")) {
      conflict("The booking journal contains an inactive posting. Reconcile it before correcting accounts.");
    }
    const lines = await tx`
      select ledger_id, debit, credit, currency, usd_rate from public.roznamcha_lines
      where roznamcha_entry_id = any(${journals.map((journal) => journal.id)}::uuid[])`;
    const net = (ledger: string) => roundBookingAmount(lines.filter((line) => line.ledger_id === ledger)
      .reduce((total, line) => total + Number(line.debit) - Number(line.credit), 0));
    const amount = Number(order.order_total);
    if (!(amount > 0) || !sameMoney(net(current.debit), amount) || !sameMoney(net(current.credit), -amount) ||
      lines.some((line) => String(line.currency).toUpperCase() !== order.base_currency || !current.everUsed.has(String(line.ledger_id)))) {
      conflict("The original journal and its adjustments do not reconcile to the saved booking total.");
    }

    const plan = accountCorrectionLines(current, next, amount);
    const ref = `PB-ACC-${randomUUID()}`;
    const description = `Purchase Booking ${order.purchase_order_no} account correction: ${body.reason}`;
    const sourceRate = Number(lines[0]?.usd_rate || 1);
    const postingLines = plan.map((line) => ({ ledgerId: line.ledgerId, paymentEntryType: line.side, description,
      debit: line.side === "debit" ? line.amount : 0, credit: line.side === "credit" ? line.amount : 0,
      currency: order.base_currency, usdRate: sourceRate }));
    // Dated on the booking journal's own date, so the old ledger is netted and the new one shows the amount on the original day.
    const [posted2] = await postDatedCorrection(tx, entry, entry.entry_date, ref, order.purchase_order_no, description, postingLines);
    const correctionId = posted2?.id;
    if (!correctionId) throw new Error("Account correction was not posted.");
    const [correctionEntry] = await tx`
      update public.roznamcha_entries
      set source_module = 'purchase', source_transaction_type = 'purchase_booking_adjustment',
          source_transaction_id = ${correctionId}::uuid, source_reference_no = ${order.purchase_order_no},
          original_currency_code = ${order.base_currency}, currency_name = ${order.base_currency}, base_currency_amount = ${amount},
          entry_category = 'business', operational_domain = 'business'
      where id = ${correctionId}::uuid returning super_admin_serial_number`;

    // A Payable change: every posted payment debits the old payable ledger, so each one is moved to the new ledger too.
    const movedPayments: { paymentId: string; entryId: string; serial: string }[] = [];
    const extraEntryIds: string[] = [];
    if (next.credit !== current.credit) {
      const livePayments = payments.filter((p) => p.kind !== "booking" && p.status === "posted");
      const entryIds = livePayments.map((p) => String(p.roznamcha_entry_id));
      if (new Set(entryIds).size !== entryIds.length || livePayments.some((p) => p.debit_ledger_id !== current.credit)) {
        conflict("A payment of this booking is not posted on the booking's payable account. Reconcile it before correcting accounts.", "BOOKING_ACCOUNT_CORRECTION_PAYMENT_MISMATCH");
      }
      const payEntries = entryIds.length ? await tx`select id, status, entry_date::text as entry_date from public.roznamcha_entries where deleted_at is null and id = any(${entryIds}::uuid[])` : [];
      if (payEntries.length !== entryIds.length || payEntries.some((row) => row.status !== "posted")) {
        conflict("A payment journal of this booking is inactive. Reconcile it before correcting accounts.", "BOOKING_ACCOUNT_CORRECTION_PAYMENT_MISMATCH");
      }
      const payLines = entryIds.length ? await tx`select roznamcha_entry_id, ledger_id, debit, credit, currency, usd_rate from public.roznamcha_lines
        where roznamcha_entry_id = any(${entryIds}::uuid[])` : [];
      for (const payment of livePayments) {
        const moves = paymentMoveLines(current.credit, next.credit, payLines.filter((line) => line.roznamcha_entry_id === payment.roznamcha_entry_id));
        if (!moves) conflict("A payment of this booking does not debit the booking's payable account, so it cannot be moved. Reconcile it before correcting accounts.", "BOOKING_ACCOUNT_CORRECTION_PAYMENT_MISMATCH");
        const payRef = `PB-PAYACC-${randomUUID()}`;
        const payDescription = `Purchase Booking ${order.purchase_order_no} payment ${payment.reference_no ?? payment.id} account correction: ${body.reason}`;
        const payPosting = moves.map((line) => ({ ledgerId: line.ledgerId, paymentEntryType: line.side, description: payDescription,
          debit: line.side === "debit" ? line.amount : 0, credit: line.side === "credit" ? line.amount : 0, currency: line.currency, usdRate: line.usdRate }));
        const payDate = payEntries.find((row) => row.id === payment.roznamcha_entry_id)?.entry_date ?? entry.entry_date;
        const [payPosted] = await postDatedCorrection(tx, entry, payDate, payRef, order.purchase_order_no, payDescription, payPosting);
        if (!payPosted?.id) throw new Error("Payment account correction was not posted.");
        const [payEntry] = await tx`
          update public.roznamcha_entries
          set source_module = 'purchase', source_transaction_type = 'purchase_payment_account_correction',
              source_transaction_id = ${payment.id}::uuid, source_reference_no = ${order.purchase_order_no},
              entry_category = 'business', operational_domain = 'business'
          where id = ${payPosted.id}::uuid returning super_admin_serial_number`;
        movedPayments.push({ paymentId: payment.id, entryId: payPosted.id, serial: payEntry?.super_admin_serial_number ?? payRef });
        extraEntryIds.push(String(payPosted.id), String(payment.roznamcha_entry_id));
      }
    }

    // Verify the result before anything is committed: the booking now sits on the new ledgers and the old ones net to zero.
    const after = await tx`select ledger_id, debit, credit from public.roznamcha_lines
      where roznamcha_entry_id = any(${[...journals.map((journal) => journal.id), correctionId]}::uuid[])`;
    const netAfter = (ledger: string) => roundBookingAmount(after.filter((line) => line.ledger_id === ledger)
      .reduce((total, line) => total + Number(line.debit) - Number(line.credit), 0));
    if (!sameMoney(netAfter(next.debit), amount) || !sameMoney(netAfter(next.credit), -amount) ||
      [current.debit, current.credit].filter((id) => id !== next.debit && id !== next.credit).some((id) => !sameMoney(netAfter(id), 0))) {
      throw new Error("Account correction failed debit and credit verification.");
    }
    if (movedPayments.length) {
      // The abandoned payable ledger must net to zero, per currency, across the booking, its payments and every correction.
      const whole = await tx`select ledger_id, debit, credit, currency from public.roznamcha_lines
        where roznamcha_entry_id = any(${[...journals.map((journal) => journal.id), correctionId, ...extraEntryIds]}::uuid[])`;
      const perCurrency = new Map<string, number>();
      for (const line of whole.filter((row) => String(row.ledger_id) === current.credit)) {
        const key = String(line.currency).toUpperCase();
        perCurrency.set(key, (perCurrency.get(key) ?? 0) + Number(line.debit) - Number(line.credit));
      }
      if ([...perCurrency.values()].some((value) => !sameMoney(value, 0))) {
        throw new Error("Account correction failed: the old payable account does not net to zero for this bill.");
      }
    }

    const names = new Map(targets.map((row) => [row.id, row]));
    const form = object(data.form);
    const debitLedger = names.get(next.debit)!;
    const creditLedger = names.get(next.credit)!;
    const correction = { at: new Date().toISOString(), by: session.userId, reason: body.reason, entryId: correctionId, serial: correctionEntry?.super_admin_serial_number ?? ref,
      amount, currency: order.base_currency, from: { debit: current.debit, credit: current.credit }, to: next, payments: movedPayments };
    const workflow = object(data.workflow);
    const formData = { ...data,
      form: { ...form,
        ...(next.debit !== current.debit ? { purchaseAccountLedgerId: next.debit, purchaseAccountId: debitLedger.enterprise_account_id ?? debitLedger.account_id ?? null,
          purchaseAccountNo: debitLedger.code, purchaseAccountName: debitLedger.name,
          supplierId: debitLedger.customer_id ?? debitLedger.enterprise_account_id ?? debitLedger.account_id ?? debitLedger.id,
          supplierName: debitLedger.name } : {}),
        ...(next.credit !== current.credit ? { salesAccountLedgerId: next.credit, salesAccountId: creditLedger.enterprise_account_id ?? creditLedger.account_id ?? null,
          salesAccountNo: creditLedger.code, salesAccountName: creditLedger.name,
          customerId: creditLedger.customer_id ?? creditLedger.enterprise_account_id ?? creditLedger.account_id ?? creditLedger.id,
          customerName: creditLedger.name } : {}) },
      workflow: { ...workflow, accountCorrections: [...(Array.isArray(workflow.accountCorrections) ? workflow.accountCorrections : []), correction] } };
    await tx`update public.purchase_order_payments set debit_ledger_id = ${next.debit}::uuid, credit_ledger_id = ${next.credit}::uuid
      where id = ${original.id}::uuid`;
    if (next.credit !== current.credit) {
      // Posted payments are repointed with the booking; unposted drafts that still point at the old payable follow too.
      const follow = payments.filter((p) => p.kind !== "booking" && p.debit_ledger_id === current.credit).map((p) => String(p.id));
      if (follow.length) await tx`update public.purchase_order_payments set debit_ledger_id = ${next.credit}::uuid where id = any(${follow}::uuid[])`;
    }
    await tx`update public.purchase_orders set form_data = ${tx.json(formData as never)}, updated_at = clock_timestamp() where id = ${orderId}::uuid`;
    const [saved] = await tx`select id, purchase_order_no, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version from public.purchase_orders where id = ${orderId}::uuid`;
    await tx`
      insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after, ip_address)
      values (${session.userId}::uuid, 'purchase_booking.account_correction', 'purchase_orders', ${orderId}::uuid,
        ${tx.json({ debit: current.debit, credit: current.credit } as never)}, ${tx.json({ ...correction } as never)}, ${ipAddress})`;
    return { purchaseOrderId: saved.id, purchaseOrderNo: saved.purchase_order_no, updatedAt: saved.version, correction,
      history: {
        before: { ...baseline(order), purchaseAccountLedgerId: current.debit, salesAccountLedgerId: current.credit },
        after: { ...baseline(order), purchaseAccountLedgerId: next.debit, salesAccountLedgerId: next.credit, correctionReason: body.reason, correctionAmount: amount, correctionPayments: movedPayments.length },
      } };
  }
}

export async function correctPurchaseBookingAccounts({ session, orderId, body, ipAddress }: {
  session: ErpSession; orderId: string; ipAddress: string | null; body: CorrectionBody;
}) {
  if (!session.userId) throw new ApiClientError("An authenticated editor is required.", { status: 403, code: "EDITOR_REQUIRED" });
  if (!canEditTransferredPurchaseBooking(session)) {
    throw new ApiClientError("Only an administrator can correct the accounts of a posted booking.", { status: 403, code: "BOOKING_EDIT_FORBIDDEN" });
  }
  const result = await withLocalPg((sql) => sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;
    return applyAccountCorrection(tx, { session, orderId, body, ipAddress });
  }));
  if (!result) throw new ApiClientError("Transactional booking edits are unavailable.", { status: 503, code: "BOOKING_WRITE_UNAVAILABLE" });
  const { history, ...publicResult } = result;
  await recordPurchaseHistory(session.userId, history.before, history.after);
  return publicResult;
}
