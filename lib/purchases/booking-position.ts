/**
 * Where is this purchase booking now, and how much of it is paid? Pure: it only reads what the bill and its posted records already say,
 * for the Transfer screen. The payment page it names is the SAME one the Payment Entry button opens
 * (resolvePurchaseBookingPaymentEntryDestination), so the screen and the button can never disagree.
 */
import { resolvePurchaseBookingPaymentEntryDestination } from "@/lib/services/purchase-booking-transfer-routing";

const n = (v: unknown) => { const x = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(x) ? x : 0; };

/** Read-only facts the transfer preview API adds for this screen. */
export type BookingTransferHistory = {
  evidence: "verified" | "none" | "unverified";
  createdAt: string | null;
  createdBy: string | null;
  editedAfterTransfer: boolean;
  posting: { postedAt: string | null; postedBy: string | null; superAdminSerial: string | null; countrySerial: string | null; branchSerial: string | null } | null;
  /** date of the last posted payment of each kind, YYYY-MM-DD */
  lastAdvanceOn: string | null;
  lastPaymentOn: string | null;
  loadings: BookingLoading[];
  payments: BookingPaymentLine[];
  billSerials: { superAdmin: string | null; country: string | null; branch: string | null };
  /** full account cards; null when the account is outside what this user may see (the bill still shows its name and code) */
  accounts: { debit: AccountCard | null; credit: AccountCard | null };
  expenseBills: number;
};

export type BookingLoading = { no: string; container: string | null; on: string | null; quantity: number; received: boolean; receivedOn: string | null; goods?: string | null; gross?: number | null; net?: number | null; reference?: string | null };
/** `applied` is the part of the bill it settled, in the bill's purchase currency; `base` is the posted final-currency amount. */
export type BookingPaymentLine = { id: string; on: string | null; kind: string; serial: string | null; amount: number; currency: string; applied: number | null; base: number | null; debit?: string | null; debitCode?: string | null; credit?: string | null; creditCode?: string | null };
export type AccountCard = { number: string | null; reference: string | null; category: string | null; company: string | null; phone: string | null; email: string | null; address: string | null; city: string | null; branch: string | null; country: string | null; currency: string | null };

/** Where the GOODS of the bill are, from its loading records only. */
export type GoodsPlace = "process" | "part_loaded" | "loaded" | "part_received" | "received" | "final";
export function goodsPlace(input: { ordered: number; loaded: number; loadings: number; received: number; settled: boolean }): GoodsPlace {
  const { ordered, loaded, loadings, received, settled } = input;
  if (loadings === 0) return "process";
  const all = ordered <= 0 || loaded >= ordered - 0.001;
  if (all && received >= loadings) return settled ? "final" : "received";
  if (received > 0) return "part_received";
  return all ? "loaded" : "part_loaded";
}

/** The bill's lines: the saved goods entries, or the one line kept on the form of an older bill. */
export function bookingGoods(order: Record<string, any>): Array<{ name: string; brand: string; size: string; origin: string; quantity: number; unit: string; gross: number; net: number; amount: number; lot: string }> {
  const form = order?.form_data?.form ?? {};
  const lines: any[] = Array.isArray(order?.form_data?.goodsEntries) && order.form_data.goodsEntries.length ? order.form_data.goodsEntries : [form];
  return lines.map((g) => ({ name: String(g.goodsName || order?.productName || order?.goods_name || ""), brand: String(g.brand || ""), size: String(g.size || ""), origin: String(g.origin || form.originCountry || ""), quantity: n(g.qtyNo ?? g.quantity ?? g.totalQuantity), unit: String(g.qtyName || g.unit || g.quantityUnit || ""), gross: n(g.grossWeight ?? g.qtyKgs), net: n(g.netWeight ?? g.netKgs), amount: n(g.totalAmount ?? g.amount), lot: String(g.allotName || g.lotName || g.lotNo || "") }));
}
/** The bill's total in its own purchase currency (order_total is the FINAL currency and must never be shown as this). */
export const purchaseTotal = (order: Record<string, any>) => n(order?.total_goods_original) || bookingGoods(order).reduce((s, g) => s + g.amount, 0) || n(order?.purchaseAmount);

export type StageKey = "transfer" | "advance" | "remaining" | "loading" | "final" | "expenses";
export type StageState = "here" | "done" | "not_needed" | "in_progress" | "recorded" | "waiting";
export type BookingStage = { key: StageKey; state: StageState; count?: number };

const cents = (v: number) => Math.round(v * 100) / 100;

export type BookingMoney = {
  condition: "advance" | "endorsement" | "credit" | "other";
  advancePercent: number;
  total: number;
  /** the advance agreed on the bill (not what was paid) */
  advanceAgreed: number;
  paid: number;
  remaining: number;
};

/** The bill's money in its PURCHASE currency. `total` comes from the transfer preview, the figure the posting itself uses. */
export function bookingMoney(order: Record<string, any>, total: number): BookingMoney {
  const form = order?.form_data?.form ?? {};
  const type = String(form.paymentType || form.paymentCondition || order?.payment_type || "").toLowerCase();
  const credit = type.includes("credit");
  const advancePercent = credit ? 0 : n(form.endorsementPercent) || n(form.advancePercent ?? form.advancePercentage);
  const condition = credit ? "credit" : type.includes("endorsement") ? "endorsement" : type.includes("advance") || advancePercent > 0 ? "advance" : "other";
  const paid = cents(n(order?.advance_paid) + n(order?.remaining_paid) + n(order?.credit_amount));
  return { condition, advancePercent, total: cents(total), advanceAgreed: cents((total * advancePercent) / 100), paid, remaining: Math.max(0, cents(total - paid)) };
}

export function bookingStages(input: { order: Record<string, any>; transferred: boolean; money: BookingMoney; history: BookingTransferHistory | null }): BookingStage[] {
  const { order, transferred, money, history } = input;
  const flow = transferred ? resolvePurchaseBookingPaymentEntryDestination(order).flow : null;
  const needsAdvance = money.condition === "advance" || money.condition === "endorsement";
  const atAdvance = flow === "advance" || flow === "endorsement";
  const settled = flow === "history";
  const load = { total: history?.loadings.length ?? 0, received: history?.loadings.filter((l) => l.received).length ?? 0 };
  const stages: BookingStage[] = [
    { key: "advance", state: !needsAdvance ? "not_needed" : atAdvance ? "here" : transferred ? "done" : "waiting" },
    { key: "remaining", state: settled ? "done" : transferred && !atAdvance ? "here" : "waiting" },
    { key: "loading", state: load.total === 0 ? "waiting" : load.received >= load.total ? "done" : "in_progress", count: load.total },
    { key: "final", state: settled ? "done" : "waiting" },
    { key: "expenses", state: history?.expenseBills ? "recorded" : "waiting", count: history?.expenseBills ?? 0 },
  ];
  return transferred ? stages : [{ key: "transfer", state: "here" }, ...stages];
}
