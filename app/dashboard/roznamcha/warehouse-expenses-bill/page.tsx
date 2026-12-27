import { Suspense } from "react";
import { requireErpSession } from "@/lib/auth/session";
import { WarehouseExpensesBillView } from "@/features/roznamcha/components/warehouse-expenses-bill-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Roznamcha — Warehouse Expenses Bill" };

/**
 * Daily Cash Roznamcha → Warehouse Expenses Bill: the bill is made AND paid here (owner 27-Dec-2026).
 * Make bill → one Business Roznamcha entry (DR chosen account / CR warehouse own ledger); Pay → DR warehouse ledger / CR cash-bank.
 * The stock side only shows the bills read-only. Scope is enforced by the API.
 */
function topRole(roles: readonly string[]): string | null {
  return ["super_admin", "country_admin", "branch_admin"].find((r) => roles.includes(r)) ?? roles[0] ?? null;
}

export default async function Page() {
  const session = await requireErpSession();
  return (
    <Suspense fallback={null}>
      <WarehouseExpensesBillView lang={session.preferredLanguage ?? "en"} role={topRole(session.roles)} />
    </Suspense>
  );
}
