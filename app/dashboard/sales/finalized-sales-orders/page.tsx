import { SalesBookingJournalReportView } from "@/features/sales/components/sales-booking-journal-report-view";

export const metadata = { title: "Sales — Finalized Sales Orders" };
export const dynamic = "force-dynamic";

// Owner, 27 Dec 2026: every bill is on this page from the first day with the step it is at; it turns green (Final) when its money is fully received.
export default function FinalizedSalesOrdersPage() {
  return <SalesBookingJournalReportView view="final" />;
}
