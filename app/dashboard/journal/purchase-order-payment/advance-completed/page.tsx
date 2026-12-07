import { paymentSourceParam } from "@/lib/journal/payment-options";
import { Suspense } from "react";
import { PurchaseOrderPaymentJournal } from "@/features/journal/components/purchase-order-payment-journal";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Journal — Purchase Order Payment — Advance Completed" };


export default async function PurchaseOrderAdvanceCompletedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getRequestLanguage();
  return (
    <Suspense fallback={<div className="p-6 text-xs font-semibold text-slate-500">{t(lang, "pojp.loading_advance_completed", "Loading Advance Completed Journal...")}</div>}>
      <PurchaseOrderPaymentJournal mode="advance_completed" source={paymentSourceParam((await searchParams).source)} />
    </Suspense>
  );
}
