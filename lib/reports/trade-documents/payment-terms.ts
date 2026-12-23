/**
 * Human-readable payment terms for a Sales invoice, built only from what the booking form stored:
 * condition (+ credit days / dates), method, bank, cheque and reference. Nothing is invented.
 */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

type AnyRec = Record<string, any>;
const txt = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-23" → "23 Dec 2026"; anything else is returned as typed. */
export function formatPaymentDate(v: unknown): string {
  const s = txt(v).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : txt(v);
}

export function buildSalesPaymentTerms(form: AnyRec, lang: SupportedLanguage): string | undefined {
  const cond = txt(form.paymentCondition || form.paymentType).toLowerCase();
  if (!cond || !["cash", "credit", "advance", "invoice"].includes(cond)) return undefined;
  const label = (k: string, fb: string) => t(lang, k, fb);
  const parts: string[] = [label(`ls.pc_${cond}`, cond)];

  if (cond === "credit") {
    const days = txt(form.creditDays);
    if (days) parts.push(`${label("ls.credit_days", "Credit days")}: ${days}`);
    if (txt(form.creditFrom)) parts.push(`${label("ls.from_date", "From date")}: ${formatPaymentDate(form.creditFrom)}`);
    if (txt(form.creditToDate)) parts.push(`${label("ls.to_date", "To date (pay by)")}: ${formatPaymentDate(form.creditToDate)}`);
  } else if (cond === "cash" && txt(form.cashPayDate)) {
    parts.push(`${label("ls.pay_by_date", "Pay by date")}: ${formatPaymentDate(form.cashPayDate)}`);
  } else if (cond === "advance") {
    if (txt(form.advancePercent)) parts.push(`${label("ls.advance_pct", "Advance %")}: ${txt(form.advancePercent)}`);
  }

  const by = txt(form.payBy).toLowerCase();
  if (by) {
    const method: string[] = [label(`ls.pb_${by}`, by)];
    if (by === "bank") {
      if (txt(form.payBankName)) method.push(`${label("ls.pay_bank_name", "Bank name")}: ${txt(form.payBankName)}`);
      if (txt(form.payRef)) method.push(`${label("ls.pay_ref", "Reference no.")}: ${txt(form.payRef)}`);
    } else if (by === "cheque") {
      if (txt(form.chequeNo)) method.push(`${label("ls.pay_cheque_no", "Cheque no.")}: ${txt(form.chequeNo)}`);
      if (txt(form.chequeDate)) method.push(`${label("ls.pay_cheque_date", "Cheque date")}: ${formatPaymentDate(form.chequeDate)}`);
      if (txt(form.chequeBank)) method.push(`${label("ls.pay_cheque_bank", "Cheque bank")}: ${txt(form.chequeBank)}`);
      if (txt(form.payRef)) method.push(`${label("ls.pay_ref", "Reference no.")}: ${txt(form.payRef)}`);
    }
    parts.push(method.join(" — "));
  }
  return parts.join(" | ");
}
