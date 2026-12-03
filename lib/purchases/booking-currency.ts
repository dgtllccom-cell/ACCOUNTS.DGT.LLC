/**
 * Purchase Booking currency truth (one place for every save, print and screen).
 *
 * The booking form is the source: `form.currencyType` is the PURCHASE currency the goods are priced in,
 * `form.secondaryCurrency` (e.g. "AED - UAE Dirham") is the FINAL currency the bill is settled in.
 * The `payment_currency` column and the per-line / form `purchaseCurrency` copies have been saved stale
 * (country default), so they are only fallbacks when the form says nothing.
 */
type Rec = Record<string, unknown>;

export type BookingCurrencyMode = "full" | "final";

const code = (v: unknown): string => String(v ?? "").trim().split(/[\s-]+/)[0].toUpperCase();
const firstCode = (...values: unknown[]): string => {
  for (const v of values) {
    const c = code(v);
    if (/^[A-Z]{3}$/.test(c)) return c;
  }
  return "";
};

/** Returns the form object of a purchase_orders row or of a form_data value (tolerates JSON strings). */
export function bookingFormOf(source: unknown): Rec {
  let fd: unknown = source;
  if (fd && typeof fd === "object" && "form_data" in (fd as Rec)) fd = (fd as Rec).form_data;
  if (typeof fd === "string") {
    try { fd = JSON.parse(fd); } catch { fd = {}; }
  }
  const form = fd && typeof fd === "object" ? (fd as Rec).form : undefined;
  return form && typeof form === "object" ? (form as Rec) : {};
}

/** Purchase and final currency of a booking, form first, stale columns last. */
export function bookingCurrencies(order: Rec | null | undefined, formArg?: Rec): { purchase: string; final: string } {
  const r = order || {};
  const form = formArg || bookingFormOf(r);
  const goods = Array.isArray((r.form_data as Rec | undefined)?.goodsEntries) ? ((r.form_data as Rec).goodsEntries as Rec[]) : [];
  const purchase = firstCode(form.currencyType, r.currency_code, r.purchase_currency, goods[0]?.currencyType, form.purchaseCurrency, goods[0]?.purchaseCurrency);
  // empty when nothing names a final currency — callers keep their own default (e.g. the branch currency)
  const final = firstCode(form.secondaryCurrency, r.payment_currency, form.paymentCurrency, form.baseCurrency, goods[0]?.secondaryCurrency);
  return { purchase, final };
}

/** The print currency mode saved on the booking (form.printCurrencyMode); "full" when none was chosen. */
export function bookingCurrencyMode(order: Rec | null | undefined, formArg?: Rec): BookingCurrencyMode {
  const form = formArg || bookingFormOf(order || {});
  return String(form.printCurrencyMode || "").toLowerCase() === "final" ? "final" : "full";
}
