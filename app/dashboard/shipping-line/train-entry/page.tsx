import { TransportEntryPage } from "@/features/shipping/components/transport-entry-page";

export const metadata = { title: "Shipping Line — Train Entry" };

export default function ShippingTrainEntryPage({ searchParams }: { searchParams?: Promise<{ status?: string; q?: string; entry?: string }> }) {
  return <TransportEntryPage mode="rail" searchParams={searchParams} />;
}
