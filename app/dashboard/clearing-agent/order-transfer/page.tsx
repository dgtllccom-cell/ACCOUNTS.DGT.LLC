"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClearingJournal } from "@/features/clearing-agent/components/clearing-journal";
import { CustomerOrderTransferView } from "@/features/clearing-agent/components/customer-order-transfer-view";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Customer Order Transfer: all orders with the step they are at; ?orderId= opens the transfer of one order
function OrderTransfer() {
  const lang = useActiveLanguage(), router = useRouter(), orderId = useSearchParams().get("orderId");
  return orderId ? <CustomerOrderTransferView key={orderId} /> : <ClearingJournal lang={lang} view="transfer" onTransfer={(id) => router.push(`/dashboard/clearing-agent/order-transfer?orderId=${id}`)} />;
}

export default function CustomerOrderTransferPage() {
  return <Suspense><OrderTransfer /></Suspense>;
}
