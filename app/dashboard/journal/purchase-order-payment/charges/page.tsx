import { redirect } from "next/navigation";
import { searchParamsToQuery } from "@/lib/journal/payment-options";


export const metadata = { title: "Purchase Order Payment — Charges" };

// "Charges" was a second route to the same Credit Payment screen. One screen, one route: /credit (owner request 2026-12-06).
export default async function PurchaseOrderChargesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(`/dashboard/journal/purchase-order-payment/credit${searchParamsToQuery(await searchParams)}`);
}
