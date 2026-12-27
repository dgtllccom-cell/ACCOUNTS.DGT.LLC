import { forbidden, redirect } from "next/navigation";
import { requireErpSession } from "@/lib/auth/session";
import { isBusinessTrackingLogin } from "@/lib/api/tracking-access";
import { evaluateRouteAccess } from "@/lib/navigation/route-policy";
import { ShippingTrackingView } from "@/features/shipping/components/shipping-tracking-view";
import { trackingFilters } from "@/lib/shipping/tracking-lines";

export const metadata = { title: "Shipment & Container Auto-Tracking" };

const BUSINESS_TRACKING_PATH = "/dashboard/purchase/shipment-tracking";

/**
 * Shipping & Clearing → Clearing Agent → Track Shipment: what the shipping line / clearing agent entered, nothing else, for every
 * login including Super Admin. Business loadings (purchase / local purchase / sales) are tracked on Purchase → Shipment Tracking,
 * which never sends anyone back here.
 */
export default async function TrackingPortalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const session = await requireErpSession();

  const businessLogin = isBusinessTrackingLogin(session);
  if (businessLogin || params.purchaseLaneId) {
    const allowed = evaluateRouteAccess({
      pathname: BUSINESS_TRACKING_PATH,
      permissions: session.permissions,
      roles: session.roles,
      operationalDomains: session.operationalDomains,
      canViewFinancials: session.canViewFinancials,
    }).allowed;
    if (allowed) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) for (const v of [value ?? []].flat()) query.append(key, v);
      const qs = query.toString();
      redirect(qs ? `${BUSINESS_TRACKING_PATH}?${qs}` : BUSINESS_TRACKING_PATH);
    }
    if (businessLogin) forbidden();
  }

  return <div className="p-3"><ShippingTrackingView {...trackingFilters(params)} /></div>;
}
