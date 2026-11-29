import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Remaining" };

const isUuid = (value: unknown): value is string => typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

function parseSource(source?: string): "all" | "sales_booking" | "local_sales" {
  if (source === "booking") return "sales_booking";
  if (source === "local") return "local_sales";
  return "all";
}

export default async function SalesOrderRemainingPaymentPage({ searchParams }: {
  searchParams: Promise<{ orderId?: string; invoiceId?: string; source?: string }>;
}) {
  const { orderId, invoiceId, source } = await searchParams;
  const invoiceReceipt = isUuid(orderId) && isUuid(invoiceId) ? { orderId, invoiceId } : undefined;
  return <SalesOrderPaymentJournal mode="remaining" invoiceReceipt={invoiceReceipt} initialSource={parseSource(source)} />;
}
