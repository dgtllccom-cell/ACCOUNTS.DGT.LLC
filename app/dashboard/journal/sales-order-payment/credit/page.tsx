export const dynamic = "force-dynamic";

import { paymentSourceParam } from "@/lib/journal/payment-options";
import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Credit" };

export default async function SalesOrderCreditPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="credit" source={paymentSourceParam(params.source)} />;
}
