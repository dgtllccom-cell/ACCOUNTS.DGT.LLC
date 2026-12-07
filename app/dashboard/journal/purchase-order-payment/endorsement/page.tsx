export const dynamic = "force-dynamic";

import { paymentSourceParam } from "@/lib/journal/payment-options";
import { PurchaseOrderPaymentJournal } from "@/features/journal/components/purchase-order-payment-journal";

export const metadata = { title: "Journal — Purchase Order Payment — Endorsement" };

export default async function PurchaseOrderEndorsementPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <PurchaseOrderPaymentJournal mode="endorsement" paymentPage source={paymentSourceParam((await searchParams).source)} />;
}

