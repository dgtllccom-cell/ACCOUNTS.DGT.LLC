import type { Route } from "next";
import { redirect } from "next/navigation";
import { SalesBookingGlobalRegisterView } from "@/features/sales/components/sales-booking-global-register-view";
import { requireErpSession } from "@/lib/auth/session";
import { withReadPg } from "@/lib/db/local-postgres";
import { isSavedLocalSale, localSalesRedirect } from "@/lib/sales/local-sales-route";

export const metadata = { title: "Sales — Sales Booking" };

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewSalesBookingOrderPage({
  searchParams,
}: {
  searchParams?: Promise<{
    lotId?: string;
    salesOrderId?: string;
    salesId?: string;
    orderId?: string;
    id?: string;
    salesOrderNo?: string;
    source?: string;
    mode?: string;
  }>;
}) {
  const session = await requireErpSession();
  const sp = searchParams ? await searchParams : {};
  const orderId = sp.salesOrderId || sp.salesId || sp.orderId || sp.id || sp.salesOrderNo || null;

  // Local Sales is its own screen: a new or saved Local Sale never opens in the Sales Booking form.
  let localOrderId: string | null = null;
  if (orderId && !sp.lotId) {
    const row = await withReadPg(async (sql) => {
      const rows = UUID.test(orderId)
        ? await sql`select id, form_data from public.sales_orders where id = ${orderId}::uuid and deleted_at is null limit 1`
        : await sql`select id, form_data from public.sales_orders where sales_order_no = ${orderId} and deleted_at is null limit 1`;
      return (rows as any[])[0] ?? null;
    }).catch(() => null);
    if (row && isSavedLocalSale(row.form_data)) localOrderId = String(row.id);
  }
  const target = sp.lotId ? null : localSalesRedirect({
    source: sp.source,
    mode: sp.mode,
    orderId: localOrderId ?? (String(sp.source || "").toLowerCase() === "local" ? orderId : null),
    orderIsLocal: Boolean(localOrderId),
  });
  if (target) redirect(target as Route);

  return (
    <SalesBookingGlobalRegisterView
      session={session}
      lang={session?.preferredLanguage ?? "en"}
      initialOrderId={orderId}
      initialLotId={sp.lotId || null}
      initialSource={sp.source || null}
    />
  );
}
