/**
 * Local Sales and Sales Booking are separate screens (owner rule). A Local Sale — new or saved — always opens in the
 * Local Sales form at /dashboard/sales/local-sales, never in the Sales Booking form.
 */
export const LOCAL_SALES_PATH = "/dashboard/sales/local-sales";

/** A sale saved by the Local Sales form (form.saleSource = "local"); form_data may be stored string-encoded. */
export function isSavedLocalSale(formData: unknown): boolean {
  let fd: any = formData;
  if (typeof fd === "string") {
    try { fd = JSON.parse(fd); } catch { return false; }
  }
  if (!fd || typeof fd !== "object") return false;
  const source = fd.form?.saleSource ?? fd.saleSource;
  return String(source || "").toLowerCase() === "local";
}

/** Where a Sales Booking URL should go instead when it is about a Local Sale (null = stay on Sales Booking). */
export function localSalesRedirect(opts: { source?: string | null; mode?: string | null; orderId?: string | null; orderIsLocal?: boolean }): string | null {
  const wantsLocal = String(opts.source || "").toLowerCase() === "local" || opts.orderIsLocal === true;
  if (!wantsLocal) return null;
  // returnTo: the page's Back / ✕ go back to the Local Sales register, not the dashboard
  const back = `returnTo=${encodeURIComponent(LOCAL_SALES_PATH)}`;
  if (opts.orderId) return `${LOCAL_SALES_PATH}?salesOrderId=${encodeURIComponent(opts.orderId)}&${back}`;
  if (opts.mode === "new") return `${LOCAL_SALES_PATH}?mode=new&${back}`;
  return LOCAL_SALES_PATH;
}
