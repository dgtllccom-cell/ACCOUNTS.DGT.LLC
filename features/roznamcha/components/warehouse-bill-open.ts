"use client";

/**
 * Open a saved Warehouse Expenses Bill full-size (A4) in the universal print preview (Print / Save PDF), using the editable
 * document template of its kind (document_html_templates: warehouse_expenses_bill_cold / _dry). Shared by the bill page and
 * the warehouse window's bills panel, so both show the very same bill.
 */
import { apiGet } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { t as tUi } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { renderWarehouseBillHtml, type WarehouseBillPrintData } from "@/lib/reports/warehouse-bill-print";
import type { WarehouseBillKind } from "@/lib/stock/warehouse-bill";

const RTL = new Set(["ur", "ar", "fa", "ps"]);
const cache = new Map<WarehouseBillKind, string>();

export async function loadWarehouseBillTemplate(kind: WarehouseBillKind, fresh = false): Promise<string | null> {
  if (!fresh && cache.has(kind)) return cache.get(kind) ?? null;
  try {
    const r = await apiGet<{ htmlTemplate: string }>(`/api/erp/stock/warehouse-bill/template?kind=${kind}`);
    if (r?.htmlTemplate) cache.set(kind, r.htmlTemplate);
    return r?.htmlTemplate ?? null;
  } catch {
    return null;
  }
}

export function forgetWarehouseBillTemplate(kind: WarehouseBillKind, html?: string) {
  if (html) cache.set(kind, html);
  else cache.delete(kind);
}

export function warehouseBillHtml(d: WarehouseBillPrintData, lang: string, template?: string | null): string {
  return renderWarehouseBillHtml(d, (k, fb) => tUi(lang as SupportedLanguage, `whb.${k}` as never, fb), lang, RTL.has(lang) ? "rtl" : "ltr", template);
}

export async function openWarehouseBillPrint(d: WarehouseBillPrintData, lang: string) {
  const template = await loadWarehouseBillTemplate(d.kind);
  const key = d.kind === "cold" ? "warehouse-bill-cold" : "warehouse-bill-dry";
  const title = d.kind === "cold" ? tUi(lang as SupportedLanguage, "whb.print_title_cold" as never, "COLD STORAGE BILL") : tUi(lang as SupportedLanguage, "whb.print_title_dry" as never, "WAREHOUSE STORAGE BILL");
  printStore.openPrint(warehouseBillHtml(d, lang, template), `${title} ${d.billNo}`, {
    lang, templateKey: key, formKey: key, rebuild: ({ lang: l }) => warehouseBillHtml(d, l, template),
  });
}

/* eslint-disable @typescript-eslint/no-explicit-any -- saved bill row from postgres.js is untyped */
/** Load one saved bill (snapshot lines as made) and open it full-size. */
export async function openSavedWarehouseBill(input: { warehouseId: string; billId: string; paid: number; lang: string }) {
  const r = await apiGet<any>(`/api/erp/stock/warehouse-bill?warehouseId=${encodeURIComponent(input.warehouseId)}&billId=${encodeURIComponent(input.billId)}`);
  const sv = r?.saved;
  if (!sv) return false;
  let lines: any = sv.lines_json ?? {};
  if (typeof lines === "string") { try { lines = JSON.parse(lines); } catch { lines = {}; } }
  const w = r.warehouse;
  const crLabel = r.ownLedger ? `${r.ownLedger.name}${w.accountNo ? ` · ${w.accountNo}` : ""}` : "";
  await openWarehouseBillPrint({
    kind: sv.warehouse_kind, companyName: w.companyName, companyLogo: w.companyLogo, branchLine: [w.branch, w.country].filter(Boolean).join(" · "),
    billNo: sv.bill_no, billDate: sv.d_bill, warehouseName: w.name, warehouseAccountNo: w.accountNo, dateFrom: sv.d_from, dateTo: sv.d_to,
    periodType: sv.period_type, basis: sv.charge_basis, rate: Number(sv.rent_rate), currency: sv.currency,
    debitAccount: String(sv.debit_label || sv.debit_ledger_id || ""), creditAccount: crLabel,
    chamber: sv.chamber ?? "", temperature: sv.temperature ?? "", humidity: sv.humidity ?? "", storeBay: sv.store_bay ?? "", insuranceNote: sv.insurance_note ?? "",
    includeHandling: Boolean(sv.include_handling), includeStock: Boolean(sv.include_stock), rentLines: lines.rentLines ?? [], handlingLines: lines.handlingLines ?? [],
    stockLines: lines.stockLines ?? [], rentAmount: Number(sv.rent_amount), handlingAmount: Number(sv.handling_amount), paidAmount: input.paid, totalAmount: Number(sv.total_amount),
  }, input.lang);
  return true;
}
