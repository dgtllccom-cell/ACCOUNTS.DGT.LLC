import { requireErpSession } from "@/lib/auth/session";
import { StockPipelineView } from "@/features/stock/components/stock-pipeline-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stock — Booked · On the way · Received" };

/** READ-ONLY report on the canonical Stock Journal rows (no writes, no new stock path). Scope is enforced by the API. */
function topRole(roles: readonly string[]): string | null {
  return ["super_admin", "country_admin", "branch_admin"].find((r) => roles.includes(r)) ?? roles[0] ?? null;
}

export default async function Page() {
  const session = await requireErpSession();
  return <StockPipelineView lang={session.preferredLanguage ?? "en"} role={topRole(session.roles)} />;
}
