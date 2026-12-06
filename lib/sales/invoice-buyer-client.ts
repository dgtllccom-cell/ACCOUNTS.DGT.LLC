import { apiGet } from "@/lib/api/client";
import type { TradeParty } from "@/lib/reports/trade-documents/types";

export async function fetchSalesInvoiceBuyer(orderId?: string): Promise<TradeParty | null> {
  if (!orderId) return null;
  const result = await apiGet<{ buyer: TradeParty | null }>(
    `/api/erp/sales/orders/${encodeURIComponent(orderId)}?invoiceBuyer=1`,
  );
  return result.buyer;
}
