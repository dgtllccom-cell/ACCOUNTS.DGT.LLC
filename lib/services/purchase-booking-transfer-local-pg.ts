import type { ErpSession } from "@/lib/auth/session";
import { billFxOperator, checkPostingAgainstSaved, effectiveFxRate } from "@/lib/purchases/fx-operator";
import { buildPostingSummary, describePostingMismatch, postedDebitTotal } from "@/lib/purchases/posting-summary";
import { ApiClientError } from "@/lib/api/response";
import { getSharedPg, retryLostPath, withLocalPg } from "@/lib/db/local-postgres";
import { assertBalancedPostedLines, assertDistinctBookingLedgers } from "@/lib/services/posting-verification";
import { resolvePurchaseBookingTransferDestination } from "@/lib/services/purchase-booking-transfer-routing";
import { buildLedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";

function money(value: unknown) {
  const numeric = Number(String(value ?? 0).replace(/,/g, ""));
  return Number.isFinite(numeric) ? numeric : 0;
}

function normalizeJsonObject(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, any>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, any>;
    } catch {
      return {};
    }
  }
  return {};
}

function buildPurchaseGoodsAuditRemark(orderRow: any, fallbackReference?: string | null) {
  const data = normalizeJsonObject(orderRow.form_data);
  const form = data.form ?? {};
  const totals = data.totals ?? {};
  const billNo = String(form.manualBillNumber || form.manual_bill_number || form.billNo || form.purchaseContractNo || orderRow.purchase_contract_no || orderRow.purchase_order_no || fallbackReference || "Purchase Bill").trim();
  const goodsName = String(form.goodsName || form.productName || "Purchase Goods").trim();
  const totalQty = money(form.qtyNo || form.quantity || 0);
  const unit = String(form.qtyName || form.quantityUnit || "").trim();
  const grossWeight = money(form.grossWeight || totals.totalGross || 0);
  const netWeight = money(form.netWeight || totals.totalNet || 0);
  const canonicalOriginalTotal = money(orderRow.total_goods_original || orderRow.total_goods_usd || 0);
  const purchaseAmount = canonicalOriginalTotal > 0
    ? canonicalOriginalTotal
    : money(form.totalAmount || totals.grandPrimaryFinal || orderRow.order_total || 0);
  const purchaseCurrency = String(form.currencyType || orderRow.currency_code || form.purchaseCurrency || "USD").toUpperCase();
  return `Purchase Bill: ${billNo} | Goods: ${goodsName} | Qty: ${totalQty}${unit ? ` ${unit}` : ""} | Gross WT: ${grossWeight} KG | Net WT: ${netWeight} KG | Purchase Price: ${purchaseAmount} ${purchaseCurrency}`;
}

async function resolveLedgerOrAccount(
  tx: any,
  terms: (string | null | undefined)[],
  fallbackName?: string,
  defaultNormalBalance: "debit" | "credit" = "debit"
) {
  const candidateTerms = terms.map(t => String(t ?? "").trim()).filter(Boolean);
  if (candidateTerms.length === 0) return null;

  for (const clean of candidateTerms) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean);

    if (isUuid) {
      const byLedger = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where id = ${clean}::uuid and deleted_at is null limit 1`;
      if (byLedger[0]) return byLedger[0];

      const byLinked = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where deleted_at is null and (enterprise_account_id = ${clean}::uuid or account_id = ${clean}::uuid) limit 1`;
      if (byLinked[0]) return byLinked[0];
    }

    const byCode = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where code = ${clean} and deleted_at is null limit 1`;
    if (byCode[0]) return byCode[0];

    const byName = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where name ilike ${clean} and deleted_at is null limit 1`;
    if (byName[0]) return byName[0];

    // Look up the account by code/name/reference too (an existing, already-authorized
    // enterprise account or legacy account), but never CREATE a ledger/account here — a
    // required account/ledger link that is missing must stop the transfer with a clear
    // message, not be silently invented on the fly during a financial posting. Set up
    // the ledger link on the Account Setup screen first, then retry the transfer.
    const enterpriseAccount = await tx`select id, code, name, country_id from enterprise_accounts where (code = ${clean} or manual_reference_number = ${clean} or account_number = ${clean} or name ilike ${clean}) and deleted_at is null limit 1`;
    if (enterpriseAccount[0]?.id) {
      const byEnterprise = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where enterprise_account_id = ${enterpriseAccount[0].id}::uuid and deleted_at is null limit 1`;
      if (byEnterprise[0]) return byEnterprise[0];
      throw new Error(
        `Account "${enterpriseAccount[0].name || enterpriseAccount[0].code}" (${enterpriseAccount[0].code}) has no ledger set up yet. ` +
        `Set up its ledger on the Account Setup screen before transferring this bill.`
      );
    }

    const legacyAccount = await tx`select id, code, name from accounts where (code = ${clean} or name ilike ${clean}) and deleted_at is null limit 1`;
    if (legacyAccount[0]?.id) {
      const byAccount = await tx`select id, code, name, country_id, country_branch_id, city_branch_id, enterprise_account_id, account_id from ledgers where account_id = ${legacyAccount[0].id}::uuid and deleted_at is null limit 1`;
      if (byAccount[0]) return byAccount[0];
      throw new Error(
        `Account "${legacyAccount[0].name || legacyAccount[0].code}" (${legacyAccount[0].code}) has no ledger set up yet. ` +
        `Set up its ledger on the Account Setup screen before transferring this bill.`
      );
    }
  }

  // No existing ledger or account matched any of the supplied terms — do not invent one.
  return null;
}

export async function transferPurchaseBookingViaLocalPg(input: {
  session: Pick<ErpSession, "userId" | "fullName" | "email">;
  orderId: string;
  body: any;
  /** Preview only: resolve the DR/CR ledgers, amounts and FX, and return the posting plan. Writes NOTHING. */
  dryRun?: boolean;
}) {
  const { session, orderId, body, dryRun = false } = input;
  // The preview writes nothing, so it borrows the shared pool instead of opening a new connection (2-5 s each against the remote
  // pooler; owner 1-Jan-2027: the transfer page took ~15 s to open). The real transfer keeps its own short-lived connection.
  const shared = dryRun ? getSharedPg() : null;
  const run = <T,>(fn: (sql: NonNullable<ReturnType<typeof getSharedPg>>) => Promise<T>) => (shared ? retryLostPath(() => fn(shared)) : withLocalPg(fn));
  return await run(async (sql) => {
    return await sql.begin(async (tx) => {
      await tx`
        select set_config(
          'request.jwt.claims',
          ${JSON.stringify({ sub: session.userId, role: "authenticated" })},
          true
        );
      `;

      const orders = await tx`
        select *
        from purchase_orders
        where id = ${orderId}::uuid
          and deleted_at is null
        limit 1
        for update
      `;
      const orderRow = orders[0];
      if (!orderRow) throw new Error(`Purchase order '${orderId}' was not found.`);

      const formData = normalizeJsonObject(orderRow.form_data);
      const form = formData.form || {};
      const workflow = formData.workflow || {};
      if (!dryRun && workflow.lastBookingAdjustment) {
        throw new ApiClientError("This booking is already posted and has a journal adjustment.", {
          status: 409, code: "BOOKING_ALREADY_POSTED"
        });
      }
      const systemBillNumber = String(orderRow.purchase_order_no || form.purchaseOrderNo || "").trim();
      const manualBillNumber = String(form.manualBillNumber || form.manual_bill_number || form.billNo || form.purchaseContractNo || orderRow.purchase_contract_no || "").trim();
      // post_purchase_booking_transfer / post_purchase_order_payment expects p_amount in
      // the order's OWN currency (currency_code) and applies the exchange rate exactly
      // once. order_total / totals.grandFinal are already converted to the local/base
      // currency by the booking wizard — passing either of those as p_amount here,
      // alongside currency_code (still the ORIGINAL currency), doubles the conversion
      // (e.g. 126,500 USD correctly becomes 464,887.50 AED once via the wizard, then
      // wrongly becomes 1,708,461.56 AED again here). total_goods_original/total_goods_usd
      // hold the true original-currency total the wizard already computed and saved.
      const rawOriginalTotal = String(orderRow.total_goods_original || orderRow.total_goods_usd || "").replace(/,/g, "");
      let totalPurchaseAmount = Number(rawOriginalTotal);
      if (!Number.isFinite(totalPurchaseAmount) || totalPurchaseAmount <= 0) {
        // Legacy order predating total_goods_original: un-convert order_total by the
        // order's own exchange rate (same defensive heuristic already used for display
        // in lib/services/purchase-calculation-service.ts).
        const rawTotal = String(orderRow.order_total || formData.totals?.grandFinal || "0").replace(/,/g, "");
        const legacyTotal = Number(rawTotal);
        const legacyRate = Number(orderRow.exchange_rate || form.exchangeRate || 1) || 1;
        totalPurchaseAmount = billFxOperator(formData) === "/" ? legacyTotal * legacyRate : (legacyRate > 1 ? legacyTotal / legacyRate : legacyTotal);
      }
      if (!Number.isFinite(totalPurchaseAmount) || totalPurchaseAmount <= 0) {
        throw new Error("Purchase order total must be a valid number greater than zero to transfer.");
      }

      const partyName = String(form.purchaseAccountName || form.supplierName || form.salesAccountName || form.customerName || "Purchase Party").trim();
      const referenceNo = [systemBillNumber, manualBillNumber].filter(Boolean).join(" / ") || systemBillNumber || manualBillNumber || null;
      const now = new Date().toISOString();
      const goodsAuditRemark = buildPurchaseGoodsAuditRemark(orderRow, referenceNo);

      const purchaseTerms = [
        form.purchaseAccountId,
        form.purchaseAccountNo,
        form.purchaseAccountName,
        form.purchaseAccountLedgerId,
        form.supplierId,
        form.supplierName
      ];
      const creditTerms = [
        form.salesAccountId,
        form.salesAccountNo,
        form.salesAccountName,
        form.salesAccountLedgerId,
        form.supplierAccountId,
        form.supplierAccountNo,
        form.supplierId,
        form.supplierName,
        form.customerId,
        form.customerName
      ];
      const debitAccountObj = await resolveLedgerOrAccount(tx, purchaseTerms, form.purchaseAccountName || "Purchase Account", "debit");
      const creditAccountObj = await resolveLedgerOrAccount(tx, creditTerms, form.salesAccountName || form.supplierName || "Payable Account", "credit");

      if (!debitAccountObj || !creditAccountObj) {
        throw new Error("Unable to resolve valid Purchase (DR) and Sales/Payable (CR) ledgers for transfer.");
      }

      if (debitAccountObj.id === creditAccountObj.id) {
        // The Purchase (DR) and Sales/Payable (CR) selections resolved to the SAME
        // ledger — a genuine configuration error the user must fix by picking two
        // different existing accounts, not something this transfer should silently
        // work around by fabricating a stand-in "(Vendor)" ledger.
        throw new Error("Purchase (DR) and Sales/Payable (CR) must be different, existing ledgers. Please select two distinct accounts before transferring this bill.");
      }

      const effectiveCountryId = orderRow.country_id || debitAccountObj?.country_id || creditAccountObj?.country_id || null;
      const effectiveCountryBranchId = orderRow.country_branch_id || debitAccountObj?.country_branch_id || creditAccountObj?.country_branch_id || null;
      const effectiveCityBranchId = orderRow.city_branch_id || debitAccountObj?.city_branch_id || creditAccountObj?.city_branch_id || null;

      // A preview must not change the bill: the scope back-fill below is a write, so it runs only for a real transfer.
      if (!dryRun && ((!orderRow.country_branch_id && effectiveCountryBranchId) || (!orderRow.city_branch_id && effectiveCityBranchId))) {
        await tx`
          update purchase_orders
          set country_id = coalesce(country_id, ${effectiveCountryId}::uuid),
              country_branch_id = coalesce(country_branch_id, ${effectiveCountryBranchId}::uuid),
              city_branch_id = coalesce(city_branch_id, ${effectiveCityBranchId}::uuid),
              updated_at = now()
          where id = ${orderId}::uuid
        `;
        orderRow.country_id = effectiveCountryId;
        orderRow.country_branch_id = effectiveCountryBranchId;
        orderRow.city_branch_id = effectiveCityBranchId;
      }

      const existingPaymentRows = await tx`
        select id, roznamcha_entry_id, amount, base_currency_amount, debit_ledger_id, credit_ledger_id
        from purchase_order_payments
        where purchase_order_id = ${orderId}::uuid
          and kind = 'booking'
          and deleted_at is null
        order by created_at desc
        limit 1
      `;
      const existingPayment = existingPaymentRows[0] ?? null;

      // A "/" bill (PKR per AED) posts with the effective rate 1/rate; a "*" bill with its rate (lib/purchases/fx-operator.ts).
      const savedRate = Number(orderRow.exchange_rate || form.exchangeRate || 1) || 1;
      const fxOp = billFxOperator(formData);
      const exRate = effectiveFxRate(savedRate, fxOp);
      const fxCheck = checkPostingAgainstSaved({
        original: totalPurchaseAmount,
        rate: savedRate,
        op: fxOp,
        savedBase: Number(String(orderRow.order_total ?? formData.totals?.grandFinal ?? "").replace(/,/g, "")),
      });
      const billCurrency = String(orderRow.currency_code || form.currencyType || "USD");
      const baseCurrency = String(form.secondaryCurrency || form.localCurrency || form.baseCurrency || "");
      const expectedFinalAmount = Number(orderRow.order_total || 0) > 0 ? Number(orderRow.order_total) : (totalPurchaseAmount * exRate);
      // the posting as planned (Dr / Cr / amounts / user) — returned with any "stopped" error so the screen shows it
      const plannedPosting = (reason: string) =>
        buildPostingSummary({
          status: "not_posted",
          debitAccount: debitAccountObj,
          creditAccount: creditAccountObj,
          plannedBaseAmount: expectedFinalAmount,
          originalAmount: totalPurchaseAmount,
          currency: billCurrency,
          baseCurrency,
          rate: savedRate,
          op: fxOp,
          postedBy: { id: session.userId, name: session.fullName || session.email || null },
          reason,
        });
      if (!fxCheck.ok) {
        const reason =
          `Transfer stopped — nothing was posted: ${totalPurchaseAmount} ${billCurrency} ${fxOp === "/" ? "÷" : "×"} ${savedRate} = ${fxCheck.computedBase.toFixed(2)}, ` +
          `but the bill's saved total is ${Number(fxCheck.savedBase).toFixed(2)}. Correct the bill's rate / amount before transferring.`;
        throw new ApiClientError(reason, { status: 409, code: "POSTING_STOPPED", details: { posting: plannedPosting(reason) } });
      }

      if (dryRun) {
        // Read-only preview: the exact DR/CR and amounts a real transfer would post. Nothing below this line runs.
        return buildLedgerTransferPreview({
          billNo: systemBillNumber,
          paymentType: form.paymentType ?? null,
          currency: billCurrency,
          operator: fxOp,
          rate: savedRate,
          originalAmount: totalPurchaseAmount,
          baseAmount: fxCheck.computedBase,
          savedBase: fxCheck.savedBase,
          debitAccount: debitAccountObj,
          creditAccount: creditAccountObj,
          existingPayment: existingPayment
            ? { id: String(existingPayment.id), roznamchaEntryId: existingPayment.roznamcha_entry_id ?? null }
            : null,
        });
      }

      let paymentId: string | null = null;
      let roznamchaEntryId: string | null = null;
      if (existingPayment) {
        paymentId = String(existingPayment.id);
        roznamchaEntryId = existingPayment.roznamcha_entry_id;
        const recordedAmount = Number(existingPayment.base_currency_amount || existingPayment.amount || 0);
        const amountMatches =
          Math.abs(recordedAmount - expectedFinalAmount) < 0.05 ||
          Math.abs(recordedAmount - totalPurchaseAmount) < 0.05 ||
          Math.abs(Number(existingPayment.amount) - totalPurchaseAmount) < 0.05;
        if (
          !amountMatches ||
          existingPayment.debit_ledger_id !== debitAccountObj.id ||
          existingPayment.credit_ledger_id !== creditAccountObj.id
        ) {
          throw new Error("An existing booking posting does not match this order's amount or selected DR/CR ledgers. Transfer was stopped for reconciliation.");
        }
        if (!roznamchaEntryId) {
          throw new Error("The existing booking payment is missing its Roznamcha entry.");
        }
      } else {
        const rpcRows = await tx`
          select post_purchase_booking_transfer(
            ${session.userId}::uuid,
            ${orderId}::uuid,
            ${"booking"}::purchase_order_payment_kind,
            ${now.slice(0, 10)}::date,
            ${totalPurchaseAmount},
            ${String(orderRow.currency_code || form.currencyType || "USD")},
            ${exRate},
            ${debitAccountObj.id}::uuid,
            ${creditAccountObj.id}::uuid,
            ${referenceNo},
            ${goodsAuditRemark}
          ) as payment_id
        `;
        paymentId = rpcRows[0]?.payment_id ? String(rpcRows[0].payment_id) : null;
        if (!paymentId) throw new Error("Business Roznamcha posting did not return a payment id.");
        const pRows = await tx`
          select roznamcha_entry_id
          from purchase_order_payments
          where id = ${paymentId}::uuid
          limit 1
        `;
        roznamchaEntryId = pRows[0]?.roznamcha_entry_id ?? null;
      }

      if (!paymentId || !roznamchaEntryId) {
        throw new Error("Business Roznamcha transfer did not create a complete booking payment.");
      }

      let rozType = "super_admin";
      if (effectiveCityBranchId) rozType = "branch";
      else if (effectiveCountryBranchId || effectiveCountryId) rozType = "country";

      await tx`
        update roznamcha_entries
        set country_id = ${effectiveCountryId}::uuid,
            country_branch_id = ${effectiveCountryBranchId}::uuid,
            city_branch_id = ${effectiveCityBranchId}::uuid,
            type = ${rozType},
            status = 'posted',
            entry_category = 'business',
            operational_domain = 'business' -- a Business entry must never stay unclassified (Shipping logins would see it)
        where id = ${roznamchaEntryId}::uuid
      `;

      const postedLines = await tx`
        select ledger_id, debit, credit
        from roznamcha_lines
        where roznamcha_entry_id = ${roznamchaEntryId}::uuid
      `;
      assertDistinctBookingLedgers(debitAccountObj.id, creditAccountObj.id, "Business Roznamcha");
      try {
        assertBalancedPostedLines({
          label: "Business Roznamcha",
          lines: postedLines,
          expectedDebitLedgerId: debitAccountObj.id,
          expectedCreditLedgerId: creditAccountObj.id,
          expectedAmount: totalPurchaseAmount,
          expectedExchangeRate: exRate,
          expectedBaseAmount: expectedFinalAmount
        });
      } catch (err: any) {
        // the transaction rolls back: say in figures what the engine produced versus the bill, and show the planned Dr / Cr
        const reason = /posted amount/.test(String(err?.message))
          ? describePostingMismatch({
              postedBase: postedDebitTotal(postedLines),
              expectedBase: expectedFinalAmount,
              originalAmount: totalPurchaseAmount,
              currency: billCurrency,
              baseCurrency,
              rate: savedRate,
              op: fxOp,
            })
          : `Transfer stopped — nothing was posted. ${String(err?.message || err)}`;
        throw new ApiClientError(reason, { status: 409, code: "POSTING_STOPPED", details: { posting: plannedPosting(reason) } });
      }

      const journalRecordRows = await tx`
        select id, source_module, source_transaction_type, source_transaction_id, source_reference_no, status, posted_at, country_id, country_branch_id, city_branch_id, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number
        from roznamcha_entries
        where id = ${roznamchaEntryId}::uuid
        limit 1
      `;
      const journalRecord = journalRecordRows[0];
      if (!journalRecord) {
        throw new Error("Business Roznamcha posting verification failed: linked Roznamcha entry is missing.");
      }
      if (journalRecord.status !== "posted" || !journalRecord.posted_at) {
        throw new Error("Business Roznamcha posting verification failed: linked Roznamcha entry is not posted.");
      }
      if (!journalRecord.super_admin_serial_number && !journalRecord.country_transaction_serial_number && !journalRecord.branch_transaction_serial_number) {
        throw new Error("Business Roznamcha posting verification failed: linked Roznamcha entry is missing authoritative serials.");
      }
      if ((effectiveCountryBranchId || effectiveCityBranchId) && !journalRecord.branch_transaction_serial_number) {
        throw new Error("Business Roznamcha posting verification failed: linked Roznamcha entry is missing branch serial.");
      }

      const posting = buildPostingSummary({
        status: "posted",
        lines: postedLines,
        debitAccount: debitAccountObj,
        creditAccount: creditAccountObj,
        originalAmount: totalPurchaseAmount,
        currency: billCurrency,
        baseCurrency,
        rate: savedRate,
        op: fxOp,
        roznamchaSerialNo: journalRecord.super_admin_serial_number || journalRecord.country_transaction_serial_number || journalRecord.branch_transaction_serial_number || roznamchaEntryId,
        entryDate: now.slice(0, 10),
        postedAt: journalRecord.posted_at ? new Date(journalRecord.posted_at).toISOString() : now,
        postedBy: { id: session.userId, name: session.fullName || session.email || null },
      });

      const selectedPaymentType = form.paymentType || body?.paymentType || "";
      const destination = resolvePurchaseBookingTransferDestination(selectedPaymentType);
      const isCreditBooking = destination.flow === "credit" || String(selectedPaymentType || form.paymentCondition || "").toLowerCase().includes("credit");

      const existingAdvance = isCreditBooking ? 0 : (Number(orderRow.advance_paid) || 0);
      const newRemainingDue = isCreditBooking ? expectedFinalAmount : Math.max(0, expectedFinalAmount - existingAdvance);
      let newPaymentStatus = "pending";
      if (newRemainingDue <= 0.01 && existingAdvance > 0) newPaymentStatus = "completed";
      else if (existingAdvance > 0) newPaymentStatus = "partial";

      const updatedFormData = {
        ...formData,
        form: {
          ...form,
          ...(isCreditBooking ? { advancePercent: 0, advanceAmount: 0 } : {}),
          roznamchaEntryId,
          transferAudit: {
            userId: session.userId,
            userName: session.fullName || session.email || "User",
            transferDate: now,
            transferOnly: true,
            systemBillNumber,
            manualBillNumber,
            referenceNo,
            remarks: typeof body?.remarks === "string" ? body.remarks : null
          }
        },
        workflow: {
          ...workflow,
          transferStatus: "transferred",
          invoiceStatus: workflow.invoiceStatus || "available",
          paymentStatus: newPaymentStatus,
          journalStatus: "posted",
          ledgerStatus: "posted",
          currentStep: destination.currentStep,
          currentStepName: destination.currentStepName,
          transferredAt: now,
          transferredBy: session.userId,
          systemBillNumber,
          manualBillNumber,
          partyName,
          referenceNo,
          sourceModule: "purchase",
          sourceTransactionType: "purchase_transfer_to_payment",
          roznamchaSerialNo: journalRecord.super_admin_serial_number || journalRecord.country_transaction_serial_number || journalRecord.branch_transaction_serial_number || roznamchaEntryId,
          superAdminSerialNo: journalRecord.super_admin_serial_number,
          countrySerialNo: journalRecord.country_transaction_serial_number,
          branchSerialNo: journalRecord.branch_transaction_serial_number,
          payDidSerialNo: paymentId ? `PAY-${paymentId.slice(-6).toUpperCase()}` : "PAY-OK",
          posting
        }
      };

      await tx`
        update purchase_orders
        set ledger_posting_status = 'posted',
            payment_status = ${newPaymentStatus},
            is_edited_since_transfer = false,
            advance_paid = ${existingAdvance},
            remaining_due = ${newRemainingDue},
            updated_at = ${now},
            form_data = ${tx.json(updatedFormData)}
        where id = ${orderId}::uuid
      `;

      return {
        success: true,
        purchaseOrderId: orderId,
        purchaseOrderNo: orderRow.purchase_order_no,
        systemBillNumber,
        manualBillNumber,
        referenceNo,
        transferOnly: true,
        roznamchaEntryId,
        paymentId,
        ledgerPostingStatus: "posted",
        paymentStatus: newPaymentStatus,
        advancePaid: existingAdvance,
        remainingDue: newRemainingDue,
        paymentFlow: destination.flow,
        destinationPath: destination.path,
        transferredAt: now,
        roznamchaSerialNo: journalRecord.super_admin_serial_number || journalRecord.country_transaction_serial_number || journalRecord.branch_transaction_serial_number || roznamchaEntryId,
        superAdminSerialNo: journalRecord.super_admin_serial_number,
        countrySerialNo: journalRecord.country_transaction_serial_number,
        branchSerialNo: journalRecord.branch_transaction_serial_number,
        payDidSerialNo: paymentId ? `PAY-${paymentId.slice(-6).toUpperCase()}` : "PAY-OK",
        posting
      };
    });
  });
}
