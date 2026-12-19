import { redirect } from "next/navigation";
import { searchParamsToQuery } from "@/lib/journal/payment-options";


export const metadata = { title: "Final Payments — Advance Nil" };

// Same screen as Purchase → Advance Completed (same component, same mode). One screen, one route (owner request 2026-12-06).
export default async function AdvancePaymentNilReceiptRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(`/dashboard/journal/purchase-order-payment/advance-completed${searchParamsToQuery(await searchParams)}`);
}
