import { TransportEntryPage } from "@/features/shipping/components/transport-entry-page";

export const metadata = { title: "Shipping Line — Truck Entry" };

export default function ShippingTruckEntryPage({ searchParams }: { searchParams?: Promise<{ status?: string; q?: string; entry?: string }> }) {
  return <TransportEntryPage mode="road" searchParams={searchParams} />;
}
