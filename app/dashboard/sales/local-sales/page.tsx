import { getRequestLanguage } from "@/lib/i18n/server";
import { LocalSalesBookingView } from "@/features/sales/components/local-sales-booking-view";

export const metadata = { title: "Sales — Local Sales" };

// Dedicated Local Sales · Sales Booking Order screen (owner package "Local Sales").
// A local sale is local-currency only — no exchange rate, no loading/receiving,
// no container/B-L. Country/Branch Admins never see USD. Posting (Dr customer /
// Cr sales, stock deducted on transfer) is wired server-side in a follow-up.
export default async function LocalSalesPage() {
  const lang = await getRequestLanguage();
  return <LocalSalesBookingView lang={lang} />;
}
