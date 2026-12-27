"use client";

import { OrderBillsRegister } from "@/features/clearing-agent/components/order-bills-register";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Warehouse Expenses Bills: one bill per warehouse of an order
export default function WarehouseExpensesPage() {
  return <OrderBillsRegister lang={useActiveLanguage()} book="warehouse" />;
}
