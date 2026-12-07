import { ApiClientError } from "@/lib/api/response";

/**
 * Local Sales (owner PDF, Package 4): "Post stays disabled until the Bill report is written (also validate on the server)".
 * The 3-step Local Sales screen marks its orders with `form.billReportRequired = true`; the server then refuses to post one
 * whose Bill report is empty. Orders made by the older wizard carry no marker and keep their existing behaviour.
 */
export function assertLocalBillReportWritten(form: Record<string, any> | null | undefined): void {
  if (!form || form.billReportRequired !== true) return;
  if (!String(form.billReport ?? "").trim()) {
    throw new ApiClientError("The Bill report is mandatory before posting this local sale.", { status: 422, code: "BILL_REPORT_REQUIRED" });
  }
}
