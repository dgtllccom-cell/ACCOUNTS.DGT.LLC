import { PurchaseLoadTracking } from "@/features/purchases/components/purchase-load-tracking";
import { requireErpSession } from "@/lib/auth/session";
import { hasRolePermission } from "@/lib/permissions/middleware";
import { isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";
import { CanonicalShipmentTrackingView } from "@/features/shipping/components/canonical-shipment-tracking-view";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Business Tracking" };

/** Business tracking: all loads of the business. `?id=` opens one shipment that the business handed over to the shipping side. */
export default async function BusinessShipmentTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; purchaseLaneId?: string }>;
}) {
  const { id, purchaseLaneId } = await searchParams;
  const session = await requireErpSession();
  const canReadLoads = !isShippingDomainOnly(session) && (["purchases", "purchase_logistics", "sales"] as const).some((r) => hasRolePermission(session, r, "read"));
  if (canReadLoads && !id) return <PurchaseLoadTracking laneId={purchaseLaneId} />;
  const lang = await getRequestLanguage();
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <CanonicalShipmentTrackingView
        domain="business"
        initialShipmentId={id || null}
        title={t(lang, "cst.business_title", "Business Cargo & Container Tracking")}
        description={t(lang, "cst.business_desc", "Track physical movement of purchased goods, containers, and vessel routes across domestic and international transit.")}
      />
    </div>
  );
}
