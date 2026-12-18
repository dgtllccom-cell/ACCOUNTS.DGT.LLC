import { PurchaseStatusJournalView } from "@/features/purchases/components/purchase-status-journal-view";
import { requireErpSession } from "@/lib/auth/session";

export const metadata = { title: "Purchase — Purchase Status Journal" };

export const dynamic = "force-dynamic";

/** Live post-loading status of every Purchase Booking and Local Purchase bill (read-only view over the P/S lane). */
export default async function PurchaseStatusJournalPage() {
  const session = await requireErpSession();
  return <PurchaseStatusJournalView lang={session.preferredLanguage ?? "en"} />;
}
