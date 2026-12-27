"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CustomerBillRegister } from "@/features/clearing-agent/components/customer-bill-register";
import { OrderBillsRegister } from "@/features/clearing-agent/components/order-bills-register";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Customer Bills: what each customer pays; ?id= / ?orderId= opens one bill, ?list=drafts the scanned and saved drafts
function CustomerBills() {
  const lang = useActiveLanguage(), sp = useSearchParams(), one = sp.get("id") || sp.get("orderId");
  return one || sp.get("list") === "drafts" ? <CustomerBillRegister key={sp.toString()} lang={lang} /> : <OrderBillsRegister lang={lang} book="invoice" entriesHref="?list=drafts" />;
}

export default function CustomerBillsPage() {
  return <Suspense><CustomerBills /></Suspense>;
}
