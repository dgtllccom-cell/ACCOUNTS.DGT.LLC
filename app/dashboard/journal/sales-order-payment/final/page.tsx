export const dynamic = "force-dynamic";

import { paymentSourceParam } from "@/lib/journal/payment-options";
import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Final / Remaining Balance" };

export default async function SalesOrderFinalPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="final" source={paymentSourceParam(params.source)} />;
}
