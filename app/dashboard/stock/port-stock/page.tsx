import { requireErpSession } from "@/lib/auth/session";
import { PortStockView } from "@/features/stock/components/port-stock-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock — Port Stock (Booking & Import)" };

/** Read-only Port Stock view on the canonical Stock Journal data (no writes, no new stock path). */
/** The highest scope of the signed-in user: Super Admin → Country Admin → Branch Admin (labels only, the API enforces scope). */
function topRole(roles: readonly string[]): string | null {
  return ["super_admin", "country_admin", "branch_admin"].find((r) => roles.includes(r)) ?? roles[0] ?? null;
}

export default async function PortStockPage() {
  const session = await requireErpSession();
  return <PortStockView lang={session.preferredLanguage ?? "en"} role={topRole(session.roles)} />;
}
