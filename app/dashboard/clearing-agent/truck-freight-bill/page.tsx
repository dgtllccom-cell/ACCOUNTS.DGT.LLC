"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OrderBillsRegister } from "@/features/clearing-agent/components/order-bills-register";
import { EntryMethodSelector } from "@/features/document-intelligence/components/entry-method-selector";
import { ExpensesBillEntryForm } from "@/features/roznamcha/components/expenses-bill-entry-form";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Truck Freight / Rent Bills: the bills of hired trucks; ?list=entries is the entry form of a bill without an order
function TruckFreight() {
  const lang = useActiveLanguage();
  if (useSearchParams().get("list") !== "entries") return <OrderBillsRegister lang={lang} book="freight" entriesHref="?list=entries" />;
  return <EntryMethodSelector targetModule="expenses" domain="business" lang={lang} skipGate><ExpensesBillEntryForm lang={lang} initialBillCategory="truck_freight_rent" /></EntryMethodSelector>;
}

export default function TruckFreightRentBillPage() {
  return <Suspense><TruckFreight /></Suspense>;
}
