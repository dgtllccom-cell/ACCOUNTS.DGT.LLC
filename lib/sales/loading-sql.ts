import { sqlLocalSalesSource } from "@/lib/sales/local-sales-source";
import { ACCOUNT_TRANSFER_LOADING_LABELS, ADVANCE_LOADING_LABELS, IMMEDIATE_LOADING_LABELS, INVOICE_LOADING_LABELS, type SalesLoadingSource } from "@/lib/sales/loading-workflow";

/** SQL fragments shared by the Sales Loading routes (register, create, edit / delete, bill parties). `o` = public.sales_orders. */
export function documentScope(sql: any, source: SalesLoadingSource) {
  const isLocal = sqlLocalSalesSource(sql, sql`o.form_data`);
  return source === "local" ? isLocal : sql`not ${isLocal}`;
}

export function paymentEligibility(sql: any) {
  const recorded = sql`coalesce(nullif(lower(btrim(o.form_data->'transferTrace'->>'paymentKind')), ''),
    nullif(lower(btrim(o.form_data->'workflow'->>'paymentKind')), ''))`;
  const labelAtTransfer = sql`coalesce(nullif(lower(btrim(o.form_data->'transferTrace'->>'paymentType')), ''),
    nullif(lower(btrim(o.form_data->'form'->'transferAudit'->>'paymentType')), ''),
    nullif(lower(btrim(o.form_data->'form'->>'paymentType')), ''),
    nullif(lower(btrim(o.form_data->>'paymentType')), ''),
    nullif(lower(btrim(o.form_data->'form'->>'paymentCondition')), ''),
    lower(btrim(o.form_data->>'paymentCondition')))`;
  const label = sql`(case when ${recorded} = 'advance' and ${labelAtTransfer} = any(${[...ACCOUNT_TRANSFER_LOADING_LABELS]}::text[])
    then ${labelAtTransfer} else coalesce(${recorded}, ${labelAtTransfer}) end)`;
  return sql`(${label} = any(${[...IMMEDIATE_LOADING_LABELS]}::text[]) or
    (${label} = any(${[...ADVANCE_LOADING_LABELS]}::text[]) and coalesce(o.paid_amount, 0) > 0) or
    (${label} = any(${[...INVOICE_LOADING_LABELS]}::text[]) and ${invoiceVerification(sql)}))`;
}

export function invoiceVerification(sql: any) {
  return sql`exists (select 1 from public.business_edit_invoices i
     where i.source_id = o.id and i.source_table = 'sales_orders' and i.txn_kind = 'sales'
      and i.status = 'finalized' and i.deleted_at is null
      and i.doc_type in ('commercial_invoice', 'export_invoice', 'tax_invoice'))`;
}
