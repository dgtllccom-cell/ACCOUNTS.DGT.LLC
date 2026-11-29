export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { PurchaseOrderPaymentJournal } from "@/features/journal/components/purchase-order-payment-journal";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Journal — Purchase Order Payment — Advance" };

function parseSource(source?: string): "all" | "purchase_booking" | "local_purchase" {
  if (source === "booking") return "purchase_booking";
  if (source === "local") return "local_purchase";
  return "all";
}

export default async function PurchaseOrderAdvancePaymentPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const lang = await getRequestLanguage();
  const params = await searchParams;
  return (
    <Suspense fallback={<div className="p-6 text-xs font-semibold text-slate-500">{t(lang, "pojp.loading_advance", "Loading Purchase Advance Payment Journal...")}</div>}>
      <PurchaseOrderPaymentJournal mode="advance" paymentPage initialSource={parseSource(params.source)} />
    </Suspense>
  );
}
