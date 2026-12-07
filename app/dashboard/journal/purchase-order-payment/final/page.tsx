import { paymentSourceParam } from "@/lib/journal/payment-options";
import { Suspense } from "react";
import { PurchaseOrderPaymentJournal } from "@/features/journal/components/purchase-order-payment-journal";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Journal — Purchase Order Payment — Final / Remaining Balance" };

export default async function PurchaseOrderFinalPaymentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getRequestLanguage();
  return (
    <Suspense fallback={<div className="p-6 text-xs font-semibold text-slate-500">{t(lang, "pojp.loading_final", "Loading Final Payment Report...")}</div>}>
      <PurchaseOrderPaymentJournal mode="final" paymentPage source={paymentSourceParam((await searchParams).source)} />
    </Suspense>
  );
}
