import { getRequestLanguage } from "@/lib/i18n/server";
import { InternationalSalesBookingView } from "@/features/sales/components/international-sales-booking-view";

export const metadata = { title: "Sales — International Sales Booking" };

// Dedicated International Sales · Sales Booking Order screen (owner brief, 04 Dec 2026).
// 6 steps: Booking · Goods · Shipping · Reports · Verify · View. DESIGN-only round;
// posting reuses the existing sales-order endpoints. Step 6 (View + contract) opens
// after the transfer is posted.
export default async function InternationalSalesPage() {
  const lang = await getRequestLanguage();
  return <InternationalSalesBookingView lang={lang} />;
}
