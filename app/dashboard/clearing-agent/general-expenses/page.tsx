"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OrderBillsRegister } from "@/features/clearing-agent/components/order-bills-register";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

function GeneralExpenses() {
  const lang = useActiveLanguage(), bill = useSearchParams().get("bill");
  return <OrderBillsRegister lang={lang} openBill={bill} />;
}

// General Expenses: every customer order with all the expense bills it made (?bill=<order>|<bill> opens one, from the Transfer & Handover Center)
export default function GeneralExpensesPage() {
  return <Suspense><GeneralExpenses /></Suspense>;
}
