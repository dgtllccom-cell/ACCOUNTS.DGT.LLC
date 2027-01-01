export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";


export const metadata = { title: "Purchases — Remaining Payment" };

export default function RemainingPaymentAliasPage() {
  redirect("/dashboard/journal/purchase-order-payment/remaining?source=booking");
}
