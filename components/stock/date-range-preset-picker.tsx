"use client";

import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";

export function defaultAugToToday(): { from: string; to: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const augFirst = `${now.getUTCMonth() + 1 < 8 ? y - 1 : y}-08-01`;
  const today = now.toISOString().slice(0, 10);
  return { from: augFirst, to: today };
}

/**
 * Kept under its old name for the stock screens that import it, but it is now the ERP's one date-range control
 * (quick ranges, two-month calendar, Apply / Cancel) instead of a second, different design.
 */
export function DateRangePresetPicker({
  dateFrom,
  dateTo,
  onChange,
  lang,
}: {
  dateFrom: string;
  dateTo: string;
  onChange: (from: string, to: string) => void;
  tr?: (key: string, fallback: string) => string;
  lang?: string;
  inlinePanel?: boolean;
}) {
  return <span data-testid="date-range-trigger" className="inline-block"><ErpDateRangeField from={dateFrom} to={dateTo} lang={lang} size="md" onChange={onChange} /></span>;
}
