export const dynamic = "force-dynamic";

import { paymentSourceParam } from "@/lib/journal/payment-options";
import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Journal — Sales Order Payment — Advance Completed" };

export default async function SalesOrderAdvanceCompletedPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <SalesOrderPaymentJournal mode="advance_completed" source={paymentSourceParam(params.source)} />;
}
