import { requireErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { LocalSalesBookingView } from "@/features/sales/components/local-sales-booking-view";
import { SalesBookingGlobalRegisterView } from "@/features/sales/components/sales-booking-global-register-view";

export const metadata = { title: "Sales — Local Sales" };

export const dynamic = "force-dynamic";

// Local Sales opens on its register (all saved local-sale bills — the same register as Sales Booking's Local Sales
// mode) with + New at the top right. + New opens the dedicated Local Sales entry form on this same URL (?mode=new):
// local-currency only — no exchange rate, no loading/receiving, no container/B-L. A saved bill opens on the existing
// local-sale edit route.
export default async function LocalSalesPage() {
  const session = await requireErpSession();
  const lang = await getRequestLanguage();
  return (
    <SalesBookingGlobalRegisterView
      session={session}
      lang={lang}
      initialSource="local"
      localSalesPath="/dashboard/sales/local-sales"
      localSalesForm={<LocalSalesBookingView lang={lang} />}
    />
  );
}
