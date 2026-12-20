"use client";

import { ErpDatePicker } from "@/components/ui/erp-date-picker";

/**
 * The ERP's one From → To control (quick ranges, two-month calendar, Apply / Cancel) for places that keep the
 * two dates in separate fields. It replaces a pair of plain date inputs: `onChange(from, to)` gets ISO
 * `YYYY-MM-DD` strings, or "" when a side is cleared.
 */
export function ErpDateRangeField({
  from, to, onChange, lang, label, size = "sm", className, disabled, min, max,
}: {
  from?: string | null;
  to?: string | null;
  onChange: (from: string, to: string) => void;
  lang?: string;
  label?: string;
  size?: "sm" | "md";
  className?: string;
  disabled?: boolean;
  min?: string | null;
  max?: string | null;
}) {
  return (
    <ErpDatePicker
      mode="range"
      lang={lang}
      size={size}
      label={label}
      className={className}
      disabled={disabled}
      min={min}
      max={max}
      value={{ from: from || null, to: to || null }}
      onApply={(v) => onChange(v.from ?? "", v.to ?? "")}
    />
  );
}
