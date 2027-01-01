/** Use the same country key in the report card, register and filters.
 * A destination is not a substitute for the branch country on this report. */
export const MISSING_BOOKING_COUNTRY = "-";

export function bookingCountryKey(raw: unknown): string {
  const value = String(raw ?? "").trim();
  return !value || /^(?:-|—|n\/?a)$/i.test(value) ? MISSING_BOOKING_COUNTRY : value;
}

interface BookingReportRow {
  countryName?: unknown;
  finalCurrency?: unknown;
  finalAmount?: unknown;
  purchaseAmount?: unknown;
  totalPurchaseAmount?: unknown;
  advance_paid?: unknown;
  remaining_paid?: unknown;
  credit_amount?: unknown;
  exchange_rate?: unknown;
  form_data?: { form?: { secondaryCurrency?: unknown; exchangeRate?: unknown } };
}

interface BookingCountryTotal {
  key: string;
  country: string;
  currency: string | null;
  bills: number;
  purchaseAmount: number | null;
  paidAmount: number | null;
}

function numberOrZero(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function bookingCountryTotals(rows: readonly BookingReportRow[]): BookingCountryTotal[] {
  const groups = new Map<string, BookingCountryTotal>();
  const countryCounts = new Map<string, number>();
  const currencyCode = (value: unknown) => {
    const code = String(value ?? "").trim().toUpperCase().split(/\s+/)[0];
    return /^[A-Z]{3}$/.test(code) ? code : null;
  };
  for (const row of rows) {
    const country = bookingCountryKey(row.countryName);
    const form = row.form_data?.form;
    const currency = currencyCode(row.finalCurrency) ?? currencyCode(form?.secondaryCurrency);
    const key = JSON.stringify([country, currency]);
    const total = groups.get(key) ?? {
      key, country, currency, bills: 0, purchaseAmount: currency ? 0 : null, paidAmount: currency ? 0 : null,
    };
    total.bills++;
    countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1);
    if (total.purchaseAmount !== null && total.paidAmount !== null) {
      const rate = numberOrZero(row.exchange_rate || form?.exchangeRate || 1) || 1;
      const savedFinal = row.finalAmount;
      const purchase = numberOrZero(row.purchaseAmount ?? row.totalPurchaseAmount);
      const final = savedFinal != null && String(savedFinal).trim() !== "" ? numberOrZero(savedFinal) : purchase * rate;
      total.purchaseAmount += final;
      // paid = advance + remaining + credit payments, converted the way the bill itself was (× or ÷)
      const paid = numberOrZero(row.advance_paid) + numberOrZero(row.remaining_paid) + numberOrZero(row.credit_amount);
      total.paidAmount += purchase > 0 && final > 0 ? paid * (final / purchase) : paid * rate;
    }
    groups.set(key, total);
  }
  return Array.from(groups.values()).sort((a, b) =>
    (countryCounts.get(b.country) ?? 0) - (countryCounts.get(a.country) ?? 0) ||
    a.country.localeCompare(b.country) || (a.currency ?? "").localeCompare(b.currency ?? "")
  );
}
