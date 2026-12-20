import { Suspense } from "react";
import { requireErpSession } from "@/lib/auth/session";
import { ReceivablePayableBoard } from "@/features/crm/components/receivable-payable-board";

export const metadata = { title: "Receivable & Payable" };
export const dynamic = "force-dynamic";

// Receivable & Payable board — read-only view over the existing payables/receivables engine
// (lib/crm/crm-payables-receivables-service.ts via /api/erp/crm/payables-receivables). No new tables, no postings.
export default async function ReceivablePayablePage() {
  const session = await requireErpSession();
  const scope: "global" | "country" | "branch" = session.isSuperAdmin || session.isGlobalScope
    ? "global"
    : session.cityBranchIds.length > 0 && session.countryBranchIds.length === 0
      ? "branch"
      : "country";
  return (
    <Suspense fallback={null}>
      <ReceivablePayableBoard scope={scope} userName={session.fullName ?? session.email ?? ""} />
    </Suspense>
  );
}
