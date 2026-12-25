import { SalesModuleWorkspace } from "@/features/sales/components/sales-module-workspace";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Sales — Finalized Sales Orders" };

export const dynamic = "force-dynamic";

// Sales counterpart of /dashboard/purchase/finalized-purchase-orders (owner 25-Dec-2026: Sales Booking has the same pages as
// Purchase Booking). Read-only list over the existing /api/erp/sales/orders endpoint; the "finalized" stage filter already lives in
// SalesModuleWorkspace.stageMatches — no new data, posting or formula.
/** Internal English stage key for SalesModuleWorkspace.stageMatches (never shown; the screen shows displayTitle). */
const STAGE_KEY = "Finalized Sales Orders";

export default async function FinalizedSalesOrdersPage() {
  const lang = await getRequestLanguage();
  return (
    <SalesModuleWorkspace
      title={STAGE_KEY}
      displayTitle={t(lang, "smw.finalized_so_title", "Finalized Sales Orders")}
      description={t(lang, "smw.finalized_so_desc", "Closed sales orders with final receipt, shipping documents and delivery status.")}
    />
  );
}
