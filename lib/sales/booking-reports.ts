/** The written reports of a sales booking (Step 4): plain text only. Nothing here can touch goods, amounts, accounts or postings. */
export const SALES_REPORT_FIELDS = ["loadingReport", "paymentReport", "orderReportRemarks", "finalBookingReport", "salesReportRemarks", "notifyPartyReport"] as const;
export type SalesReportField = (typeof SALES_REPORT_FIELDS)[number];
export const SALES_REPORT_LIMIT = 5000;

/** The report texts in a request or form; every other key is dropped. */
export function pickSalesReports(source: unknown): Partial<Record<SalesReportField, string>> {
  const row = source && typeof source === "object" ? source as Record<string, unknown> : {};
  return Object.fromEntries(SALES_REPORT_FIELDS.filter((k) => typeof row[k] === "string").map((k) => [k, String(row[k]).slice(0, SALES_REPORT_LIMIT)]));
}

/** form_data with only the report texts replaced. */
export function withSalesReports(formData: Record<string, unknown>, reports: Partial<Record<SalesReportField, string>>): Record<string, unknown> {
  const form = formData.form && typeof formData.form === "object" ? formData.form as Record<string, unknown> : {};
  return { ...formData, form: { ...form, ...reports } };
}
