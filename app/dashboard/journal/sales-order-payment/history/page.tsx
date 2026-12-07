export const dynamic = "force-dynamic";

import { paymentSourceParam } from "@/lib/journal/payment-options";
import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — History" };

export default async function SalesOrderPaymentHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="history" source={paymentSourceParam(params.source)} />;
}
