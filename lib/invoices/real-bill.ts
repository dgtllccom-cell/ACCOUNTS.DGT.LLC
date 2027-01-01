/** A saved bill as the invoice view takes it: the record, its branch and its company. Read only. */
import { apiGet } from "@/lib/api/client";
import type { InvoiceSource } from "@/components/invoices/invoice-document-view";
import type { BrandingScope } from "@/lib/reports/resolve-document-branding";
import type { BoardKind } from "@/lib/transfer-board/model";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- register rows are the APIs' loose JSON, as in the registers
export type Row = Record<string, any>;
export type Bill = { key: string; no: string; party: string; date: string; amount: string; record: Row; scope: BrandingScope; companyId: string | null };

const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("en-GB") : "—");

/** The same record the Purchase Booking register hands to the invoice view. */
export function purchaseBooking(r: Row): Bill {
  const form = r.form_data?.form || {};
  const record = {
    ...r, id: r.id, created_at: r.created_at || r.createdAt || r.bookingDate || null,
    purchase_order_no: r.purchaseBookingOrderNumber || r.purchase_order_no, purchase_contract_no: r.purchaseContractNo || r.purchase_contract_no,
    currency_code: r.currency || r.finalCurrency || r.currency_code, exchange_rate: r.exchange_rate,
    country_id: form.countryId ?? null, country_branch_id: form.countryBranchId ?? null, city_branch_id: form.cityBranchId ?? null,
    country_name: r.countryName, branch_name: r.branchName, form_data: r.form_data,
  };
  return {
    key: `pb:${r.id}`, no: String(record.purchase_order_no || "—"), party: String(r.supplierName || form.supplierName || "—"), date: day(record.created_at),
    amount: [r.finalCurrency || r.currency, r.finalAmount ?? r.totalAmount].filter((x) => x != null && x !== "").join(" "), record,
    scope: { countryId: form.countryId || null, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null, countryName: r.countryName || null, branchName: r.branchName || null },
    companyId: form.purchaseCompanyId || null,
  };
}

/** The same record the Sales Booking register hands to the invoice view. */
export function salesBooking(r: Row): Bill {
  const form = r.form_data?.form || {};
  const record = r.order_date !== undefined ? r : {
    ...r, id: r.id, created_at: r.createdAt || r.bookingDate || null, sales_order_no: r.salesBookingOrderNumber || r.sales_order_no,
    sales_contract_no: r.sales_contract_no, currency_code: r.currency || r.finalCurrency, exchange_rate: r.exchange_rate,
    country_id: form.countryId ?? null, country_branch_id: r.countryBranchId ?? form.countryBranchId ?? null, city_branch_id: r.cityBranchId ?? form.cityBranchId ?? null,
    country_name: r.countryName, branch_name: r.branchName, customer_name: r.customerName, form_data: r.form_data,
  };
  return {
    key: `sb:${r.id}`, no: String(record.sales_order_no || r.salesBookingOrderNumber || "—"), party: String(r.customerName || "—"), date: day(record.created_at),
    amount: [r.finalCurrency || r.currency, r.finalAmount ?? r.totalAmount].filter((x) => x != null && x !== "").join(" "), record,
    scope: { countryId: form.countryId || null, countryBranchId: r.countryBranchId ?? form.countryBranchId ?? null, cityBranchId: r.cityBranchId ?? form.cityBranchId ?? null, countryName: r.countryName || null, branchName: r.branchName || null },
    companyId: form.salesCompanyId || null,
  };
}

/** A Local Purchase row is already the record the invoice view takes. */
export function localPurchase(r: Row): Bill {
  return {
    key: `lp:${r.id}`, no: String(r.journal_serial_no || r.manual_bill_no || r.bill_no || r.serial_no || "—"), party: String(r.supplier_name || r.supplierName || "—"),
    date: day(r.purchase_date || r.created_at), amount: [r.currency || r.currency_code, r.final_amount ?? r.total_amount].filter((x) => x != null && x !== "").join(" "), record: r,
    scope: { countryId: r.country_id || null, countryBranchId: r.country_branch_id || null, cityBranchId: r.city_branch_id || null, countryName: r.country_name || r.countryName || null, branchName: r.branch_name || r.branchName || null },
    companyId: null,
  };
}

/** One bill of the four kinds, read with the user's own access. Null when it cannot be read. */
export async function readRealBill(kind: BoardKind, id: string): Promise<{ source: InvoiceSource; bill: Bill } | null> {
  const key = encodeURIComponent(id), same = (x: Row) => String(x?.id) === id;
  if (kind === "purchase_booking") {
    const r = await apiGet<{ reports?: Row[] }>(`/api/erp/purchases/booking-journal-report?id=${key}`), row = (r?.reports ?? []).find(same);
    return row ? { source: "purchase_order", bill: purchaseBooking(row) } : null;
  }
  if (kind === "local_purchase") {
    const r = await apiGet<{ purchases?: Row[] }>("/api/erp/purchases/local-purchase"), row = (r?.purchases ?? []).find(same);
    return row ? { source: "local_purchase", bill: localPurchase(row) } : null;
  }
  const r = await apiGet<{ order?: Row }>(`/api/erp/sales/orders/${key}`);
  return r?.order ? { source: "sales_order", bill: salesBooking(r.order) } : null;
}
