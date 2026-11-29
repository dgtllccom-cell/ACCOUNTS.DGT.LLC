import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Charges" };

function parseSource(source?: string): "all" | "sales_booking" | "local_sales" {
  if (source === "booking") return "sales_booking";
  if (source === "local") return "local_sales";
  return "all";
}

export default async function SalesOrderChargesPaymentPage({ searchParams = Promise.resolve({}) }: { searchParams?: Promise<{ source?: string }> } = {}) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="charges" initialSource={parseSource(params.source)} />;
}
