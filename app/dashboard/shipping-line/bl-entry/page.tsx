import { TransportEntryPage } from "@/features/shipping/components/transport-entry-page";

export const metadata = { title: "Shipping Line — Bl Entry" };

export default function ShippingBlEntryPage({ searchParams }: { searchParams?: Promise<{ status?: string; q?: string; entry?: string }> }) {
  return <TransportEntryPage mode="sea" searchParams={searchParams} />;
}
