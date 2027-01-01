/**
 * Daily Payment Entry — the ONE place the four Payment Options are defined (owner request 2026-12-06).
 *
 *   Sales Booking Payment           → sales journal,    source "booking" (sales_booking)
 *   Local Sales Payment             → sales journal,    source "local"   (local_sales)
 *   Purchase Booking Payment        → purchase journal, source "booking" (purchase_booking)
 *   Local Purchase Payment          → purchase journal, source "local"   (local_purchase)
 *
 * No new module, page, table or API: the existing journal pages under /dashboard/journal/{sales,purchase}-order-payment/<type>
 * render every option. The option is the `source` query parameter, which fixes the journal's existing source filter.
 * A link without `source` opens the booking list and keeps the page's All / Booking / Local switch; the mixed list is never the first view
 * (owner, 1-Jan-2027). Every link that knows its bill kind must carry it: withPaymentSource().
 */
export type PaymentArea = "sales" | "purchase";
export type PaymentSource = "booking" | "local";
export type PaymentType = "advance" | "endorsement" | "credit" | "remaining" | "history" | "final";

export const PAYMENT_AREA_BASE: Record<PaymentArea, string> = {
  sales: "/dashboard/journal/sales-order-payment",
  purchase: "/dashboard/journal/purchase-order-payment",
};

export const PAYMENT_OPTIONS: ReadonlyArray<{ key: string; area: PaymentArea; source: PaymentSource; label: string }> = [
  { key: "sales-booking", area: "sales", source: "booking", label: "Sales Booking Payment" },
  { key: "sales-local", area: "sales", source: "local", label: "Local Sales Payment" },
  { key: "purchase-booking", area: "purchase", source: "booking", label: "Purchase Booking Payment" },
  { key: "purchase-local", area: "purchase", source: "local", label: "Local Purchase Payment" },
];

export const PAYMENT_TYPES: Record<PaymentArea, ReadonlyArray<{ type: PaymentType; title: string }>> = {
  sales: [
    { type: "advance", title: "Advance Payment / Receipt" },
    { type: "credit", title: "Credit Payment / Receipt" },
    { type: "remaining", title: "Remaining Payment / Recovery" },
    { type: "history", title: "Sales Payment History" },
    { type: "final", title: "Final Payment" },
  ],
  purchase: [
    { type: "advance", title: "Advance Payment" },
    { type: "endorsement", title: "Endorsement Payment" },
    { type: "credit", title: "Credit Payment" },
    { type: "remaining", title: "Remaining Payment" },
    { type: "history", title: "Purchase Payment History" },
    { type: "final", title: "Final Payment" },
  ],
};

/** `?source=` value → option source; anything else (missing, "all", junk) → undefined: the page starts on booking, with its switch. */
export function paymentSourceParam(value: unknown): PaymentSource | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "booking" || v === "local" ? v : undefined;
}

/** The journal component's existing source-filter value for an option. */
export function salesSourceFilter(source: PaymentSource | undefined): "sales_booking" | "local_sales" | undefined {
  return source === "local" ? "local_sales" : source === "booking" ? "sales_booking" : undefined;
}
export function purchaseSourceFilter(source: PaymentSource | undefined): "purchase_booking" | "local_purchase" | undefined {
  return source === "local" ? "local_purchase" : source === "booking" ? "purchase_booking" : undefined;
}

/** Link to one page of one option, e.g. paymentOptionHref("purchase", "local", "credit"). */
export function paymentOptionHref(area: PaymentArea, source: PaymentSource, type: PaymentType): string {
  return `${PAYMENT_AREA_BASE[area]}/${type}?source=${source}`;
}

export function paymentOptionLabel(area: PaymentArea, source: PaymentSource | undefined): string | undefined {
  return source ? PAYMENT_OPTIONS.find(o => o.area === area && o.source === source)?.label : undefined;
}

/**
 * Add the option's `source` to a journal link (keeps every other query parameter). A link outside the payment journals, or no
 * source, is returned unchanged. `charges` is the old name of the Credit page and is rewritten to `credit`.
 */
export function withPaymentSource(href: string, source: PaymentSource | undefined): string {
  const isJournal = href.startsWith(PAYMENT_AREA_BASE.sales + "/") || href.startsWith(PAYMENT_AREA_BASE.purchase + "/");
  if (!isJournal) return href;
  const [path0, query = ""] = href.split("?");
  const path = path0.replace(/\/charges$/, "/credit");
  const params = new URLSearchParams(query);
  if (source) params.set("source", source);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Query string of a server page's searchParams (for redirects that must keep every parameter). */
export function searchParamsToQuery(searchParams: Record<string, string | string[] | undefined> | undefined): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (Array.isArray(value)) value.forEach(v => params.append(key, v));
    else if (value !== undefined) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}
