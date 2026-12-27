import { Suspense } from "react";
import { requireErpSession } from "@/lib/auth/session";
import { WarehouseBillView } from "@/features/stock/components/warehouse-bill-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock — Warehouse Bill" };

/** Warehouse Bill: monthly / 10-day rent by piece or CBM → one Business Roznamcha entry (DR chosen account / CR warehouse). Scope is enforced by the API. */
export default async function Page() {
  const session = await requireErpSession();
  return (
    <Suspense fallback={null}>
      <WarehouseBillView lang={session.preferredLanguage ?? "en"} />
    </Suspense>
  );
}
