export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";


export const metadata = { title: "Purchases — Advance Payment" };

export default function AdvancePaymentAliasPage() {
  redirect("/dashboard/journal/purchase-order-payment/advance?source=booking");
}
