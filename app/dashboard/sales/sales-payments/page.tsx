export const dynamic = "force-dynamic";

import { SalesOrderPaymentJournal } from "@/features/journal/components/sales-order-payment-journal";

export const metadata = { title: "Sales — Sales Payments" };

// Sales counterpart of /dashboard/purchase/purchase-payments (Purchase Booking → Reports → Payment Report). Shows the existing,
// read-only Sales Booking payment history (same screen as /dashboard/journal/sales-order-payment/history?source=booking):
// no new posting path.
export default function SalesPaymentsPage() {
  return <SalesOrderPaymentJournal mode="history" source="booking" />;
}
