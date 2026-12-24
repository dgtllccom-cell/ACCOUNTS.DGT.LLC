import { OrderTrackingDesk } from "@/features/shipping/components/order-tracking-desk";
import { requireErpSession } from "@/lib/auth/session";
import { CanonicalShipmentTrackingView } from "@/features/shipping/components/canonical-shipment-tracking-view";

export const metadata = { title: "Shipping Line — Container & Vessel Auto-Tracking" };

export default async function ShippingLineTrackingPage({
  searchParams,
}: {
  searchParams?: Promise<{ id?: string; purchaseLaneId?: string; status?: string; tab?: string; q?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  await requireErpSession();
  // Shipping & Clearing only: customer orders arrive here from Customer Order Transfer and go on to the bills.
  // Purchase loadings are tracked on Purchase → Shipment Tracking (not here — shipping is separate from Purchase / Sales).
  return (
    <div className="p-3 sm:p-5">
      <CanonicalShipmentTrackingView
        domain="shipping"
        initialShipmentId={params.id || null}
        initialStatus={params.status || "all"}
        initialTab={(params.tab as any) || "all"}
        initialQuery={params.q || ""}
        topSlot={<OrderTrackingDesk />}
      />
    </div>
  );
}
