import { requireErpSession } from "@/lib/auth/session";
import { StockLotWarehouseView } from "@/features/stock/components/stock-lot-warehouse-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock — Lot × Warehouse balance" };

/** READ-ONLY report on the canonical Stock Journal rows (no writes, no new stock path). Scope is enforced by the API. */
function topRole(roles: readonly string[]): string | null {
  return ["super_admin", "country_admin", "branch_admin"].find((r) => roles.includes(r)) ?? roles[0] ?? null;
}

export default async function Page() {
  const session = await requireErpSession();
  return <StockLotWarehouseView lang={session.preferredLanguage ?? "en"} role={topRole(session.roles)} />;
}
