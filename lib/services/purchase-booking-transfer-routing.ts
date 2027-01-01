import { withPaymentSource } from "@/lib/journal/payment-options";
import { isAdvanceShortfallCleared } from "@/lib/purchases/advance-cleared";

export type PurchaseBookingPaymentFlow = "advance" | "remaining" | "credit";

export type PurchaseBookingPaymentStage =
  | PurchaseBookingPaymentFlow
  | "endorsement"
  | "history";

export type PurchaseBookingTransferDestination = {
  flow: PurchaseBookingPaymentFlow;
  path: string;
  currentStep: string;
  currentStepName: string;
};

export type PurchaseBookingPaymentEntryDestination = {
  flow: PurchaseBookingPaymentStage;
  path: string;
  currentStep: string;
  currentStepName: string;
};

function toFiniteNum(v: unknown): number {
  if (v == null) return 0;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function normalizeToPurchaseCurrency(rawAmount: number, contractPurchaseAmt: number, exRate: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  if (exRate > 1 && contractPurchaseAmt > 0 && rawAmount > contractPurchaseAmt * 1.05) {
    return rawAmount / exRate;
  }
  return rawAmount;
}

/**
 * Keep the stored payment option authoritative while routing into the existing
 * Purchase Payment journals. Unknown/legacy ordinary values fail safely into
 * the remaining-payment journal rather than being misclassified as Advance.
 */
export function resolvePurchaseBookingTransferDestination(
  paymentType: unknown
): PurchaseBookingTransferDestination {
  const normalized = String(paymentType ?? "").trim().toLowerCase();

  if (normalized.includes("endorsement")) {
    return {
      flow: "advance",
      path: "/dashboard/journal/purchase-order-payment/advance",
      currentStep: "purchase_endorsement_payment",
      currentStepName: "Purchase Endorsement Payment"
    };
  }

  if (normalized.includes("invoice")) {
    return {
      flow: "remaining",
      path: "/dashboard/journal/purchase-order-payment/remaining",
      currentStep: "purchase_invoice_payment",
      currentStepName: "Purchase Invoice Payment"
    };
  }

  if (normalized === "advance" || normalized === "advance payment" || normalized.includes("advance")) {
    return {
      flow: "advance",
      path: "/dashboard/journal/purchase-order-payment/advance",
      currentStep: "purchase_advance_payment",
      currentStepName: "Purchase Advance Payment"
    };
  }

  if (normalized === "credit" || normalized === "credit payment" || normalized.includes("credit")) {
    return {
      flow: "credit",
      path: "/dashboard/journal/purchase-order-payment/credit",
      currentStep: "purchase_credit_payment",
      currentStepName: "Purchase Credit Payment"
    };
  }

  // Cash is paid in full at booking: it needs NO advance, so it never routes to the Advance journal.
  if (normalized.includes("cash")) {
    return {
      flow: "remaining",
      path: "/dashboard/journal/purchase-order-payment/remaining",
      currentStep: "purchase_cash_payment",
      currentStepName: "Purchase Cash Payment"
    };
  }

  return {
    flow: "remaining",
    path: "/dashboard/journal/purchase-order-payment/remaining",
    currentStep: "purchase_remaining_payment",
    currentStepName: "Purchase Final Payment"
  };
}

/**
 * Resolves the exact Payment Entry destination for a Purchase Booking row based on BOTH
 * its configured payment condition (Credit / Advance / Endorsement / Cash / Invoice / Final)
 * AND its current payment progress (e.g. once Advance is paid, it routes to Remaining;
 * once fully settled, it routes to Payment History).
 */
export function resolvePurchaseBookingPaymentEntryDestination(
  orderOrPaymentType: unknown
): PurchaseBookingPaymentEntryDestination {
  if (!orderOrPaymentType || typeof orderOrPaymentType !== "object") {
    return resolvePurchaseBookingTransferDestination(orderOrPaymentType);
  }

  const order = orderOrPaymentType as Record<string, any>;
  const rawFormData = typeof order.form_data === "string"
    ? (() => {
        try {
          return JSON.parse(order.form_data);
        } catch {
          return {};
        }
      })()
    : (order.form_data ?? {});
  const form = (rawFormData?.form ?? {}) as Record<string, any>;
  const workflow = (rawFormData?.workflow ?? order.workflow ?? {}) as Record<string, any>;
  const goods = Array.isArray(rawFormData?.goodsEntries) ? rawFormData.goodsEntries : [];

  // Authoritative payment condition precedence: paymentType / paymentCondition BEFORE paymentMode (Cash/Bank settlement method).
  // Use || to skip empty strings (not just null/undefined), matching the display logic in formatPaymentAction.
  const rawCondition = String(
    form.paymentType ||
    form.paymentCondition ||
    form.payment_condition ||
    form.paymentTerms ||
    form.payment_type ||
    order.payment_condition ||
    order.payment_type ||
    order.paymentType ||
    form.paymentMode ||
    form.payment_mode ||
    order.payment_mode ||
    ""
  ).trim().toLowerCase();

  const advPct =
    toFiniteNum(form.endorsementPercent ?? form.endorsement_percent) ||
    toFiniteNum(form.advancePercent ?? form.advancePercentage ?? form.advance_percent);

  const exRate = toFiniteNum(order.exchange_rate ?? form.exchangeRate) || 1;
  const goodsSum = goods.reduce((s: number, g: any) => s + toFiniteNum(g?.totalAmount ?? g?.amount), 0);
  const purchAmt =
    toFiniteNum(order.purchaseAmount ?? order.totalPurchaseAmount ?? order.total_goods_original ?? order.total_goods_usd) ||
    goodsSum ||
    toFiniteNum(rawFormData?.totals?.grandPrimaryFinal ?? form.totalAmount);

  const advPaid = normalizeToPurchaseCurrency(toFiniteNum(order.advance_paid ?? form.advancePaid), purchAmt, exRate);
  const remPaid = normalizeToPurchaseCurrency(toFiniteNum(order.remaining_paid ?? form.remainingPaid), purchAmt, exRate);
  const creditPaid = normalizeToPurchaseCurrency(toFiniteNum(order.credit_amount), purchAmt, exRate);
  const totalPaid = advPaid + remPaid + creditPaid;

  const rawRemDue = toFiniteNum(order.remaining_due);
  const hasExplicitRemDue = order.remaining_due !== null && order.remaining_due !== undefined && String(order.remaining_due).trim() !== "";
  const normRemDue = hasExplicitRemDue
    ? normalizeToPurchaseCurrency(rawRemDue, purchAmt, exRate)
    : Math.max(0, purchAmt - totalPaid);
  const effectiveRemDue = totalPaid > 0.01 ? Math.max(0, purchAmt - totalPaid) : normRemDue;

  const payStatus = String(order.payment_status ?? order.paymentStatus ?? workflow.paymentStatus ?? "").trim().toLowerCase();
  const isFullySettled =
    payStatus === "paid" ||
    payStatus === "fully_paid" ||
    (purchAmt > 0 && totalPaid >= purchAmt - 0.01 && effectiveRemDue <= 0.01);

  if (isFullySettled) {
    return {
      flow: "history",
      path: "/dashboard/journal/purchase-order-payment/history",
      currentStep: "purchase_payment_history",
      currentStepName: "Purchase Payment History"
    };
  }

  if (rawCondition.includes("credit")) {
    return {
      flow: "credit",
      path: "/dashboard/journal/purchase-order-payment/credit",
      currentStep: "purchase_credit_payment",
      currentStepName: "Purchase Credit Payment"
    };
  }

  if (rawCondition.includes("endorsement")) {
    const reqEndorsement = advPct > 0 && purchAmt > 0 ? (purchAmt * advPct) / 100 : purchAmt;
    const endorsementCleared = advPaid > 0.005 && (reqEndorsement <= 0 || isAdvanceShortfallCleared(reqEndorsement - advPaid, reqEndorsement));
    if (endorsementCleared) {
      return {
        flow: "remaining",
        path: "/dashboard/journal/purchase-order-payment/remaining",
        currentStep: "purchase_remaining_payment",
        currentStepName: "Purchase Remaining Payment"
      };
    }
    return {
      flow: "endorsement",
      path: "/dashboard/journal/purchase-order-payment/endorsement",
      currentStep: "purchase_endorsement_payment",
      currentStepName: "Purchase Endorsement Payment"
    };
  }

  const isCash = rawCondition.includes("cash") && !rawCondition.includes("advance") && advPct <= 0;
  const isInvoice = rawCondition.includes("invoice");
  const isFinal = rawCondition.includes("final");
  const isAdvance = rawCondition.includes("advance") || (!isCash && !isInvoice && !isFinal && advPct > 0);

  if (isAdvance) {
    const reqAdvance = advPct > 0 && purchAmt > 0 ? (purchAmt * advPct) / 100 : 0;
    const advanceCleared = advPaid > 0.005 && (reqAdvance <= 0 || isAdvanceShortfallCleared(reqAdvance - advPaid, reqAdvance));
    const movedToRemaining = Boolean(
      workflow.transferredToRemaining ||
      String(workflow.currentStep ?? "").toLowerCase().includes("remaining")
    );
    if (advanceCleared || movedToRemaining) {
      return {
        flow: "remaining",
        path: "/dashboard/journal/purchase-order-payment/remaining",
        currentStep: "purchase_remaining_payment",
        currentStepName: "Purchase Remaining Payment"
      };
    }
    return {
      flow: "advance",
      path: "/dashboard/journal/purchase-order-payment/advance",
      currentStep: "purchase_advance_payment",
      currentStepName: "Purchase Advance Payment"
    };
  }

  return resolvePurchaseBookingTransferDestination(rawCondition);
}

export function buildPurchaseBookingTransferUrl(
  paymentType: unknown,
  purchaseOrderNo?: string | null
): string {
  const { path } = resolvePurchaseBookingTransferDestination(paymentType);
  const orderNo = String(purchaseOrderNo ?? "").trim();
  return withPaymentSource(orderNo ? `${path}?purchaseOrderNo=${encodeURIComponent(orderNo)}` : path, "booking");
}

export function buildPurchaseBookingPaymentEntryUrl(
  orderOrPaymentType: unknown,
  purchaseOrderNo?: string | null
): string {
  const { path } = resolvePurchaseBookingPaymentEntryDestination(orderOrPaymentType);
  const fallbackNo =
    orderOrPaymentType && typeof orderOrPaymentType === "object"
      ? String(
          (orderOrPaymentType as any).purchaseBookingOrderNumber ??
          (orderOrPaymentType as any).purchase_order_no ??
          (orderOrPaymentType as any).purchaseOrderNo ??
          ""
        ).trim()
      : "";
  const orderNo = String(purchaseOrderNo ?? fallbackNo).trim();
  return withPaymentSource(orderNo && orderNo !== "-" && orderNo !== "—"
    ? `${path}?purchaseOrderNo=${encodeURIComponent(orderNo)}`
    : path, "booking");
}

export function canEditTransferredPurchaseBooking(session: {
  isSuperAdmin?: boolean | null;
  roles?: string[] | null;
}): boolean {
  const roles = session.roles || [];
  return Boolean(
    session.isSuperAdmin
    || roles.includes("super_admin")
    || roles.includes("admin")
    || roles.includes("country_admin")
  );
}

export function isPurchaseBookingTransferLocked(order: {
  ledger_posting_status?: string | null;
  is_edited_since_transfer?: boolean | null;
}): boolean {
  return order.ledger_posting_status === "posted" && !order.is_edited_since_transfer;
}
