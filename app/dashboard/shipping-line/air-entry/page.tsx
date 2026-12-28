import { TransportEntryPage } from "@/features/shipping/components/transport-entry-page";

export const metadata = { title: "Shipping Line — Air Entry" };

export default function ShippingAirEntryPage({ searchParams }: { searchParams?: Promise<{ status?: string; q?: string; entry?: string }> }) {
  return <TransportEntryPage mode="air" searchParams={searchParams} />;
}
