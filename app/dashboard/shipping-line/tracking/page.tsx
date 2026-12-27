import { requireErpSession } from "@/lib/auth/session";
import { ShippingTrackingView } from "@/features/shipping/components/shipping-tracking-view";
import { trackingFilters, type TrackingParams } from "@/lib/shipping/tracking-lines";

export const metadata = { title: "Shipping Line: Shipment Tracking" };

/** Shipping & Clearing only: customer orders and the BL, truck, air and train entries. Purchase loadings are tracked on Purchase > Shipment Tracking. */
export default async function ShippingLineTrackingPage({ searchParams }: { searchParams?: Promise<TrackingParams> }) {
  const params = searchParams ? await searchParams : {};
  await requireErpSession();
  return <div className="p-3"><ShippingTrackingView {...trackingFilters(params)} withBills /></div>;
}
