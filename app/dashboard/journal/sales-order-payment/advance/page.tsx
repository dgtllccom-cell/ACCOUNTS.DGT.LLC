import { salesReceiptQueue } from "@/lib/sales/payment-workflow";
import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Advance" };

function parseSource(source?: string): "all" | "sales_booking" | "local_sales" {
  if (source === "booking") return "sales_booking";
  if (source === "local") return "local_sales";
  return "all";
}

export default async function SalesOrderAdvancePaymentPage({ searchParams }: { searchParams: Promise<{ payment?: string; source?: string }> }) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="advance" receiptQueue={salesReceiptQueue(params.payment)} initialSource={parseSource(params.source)} />;
}
