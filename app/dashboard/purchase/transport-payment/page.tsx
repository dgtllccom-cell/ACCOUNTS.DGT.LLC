import { TransportPaymentBookingWorkspace } from "@/features/purchases/components/transport-payment-booking-workspace";
import { requireErpSession } from "@/lib/auth/session";
import { TransferPaymentBoard } from "@/components/transfer-board/transfer-payment-board";
import { BoardSwitchLink } from "@/components/transfer-board/board-switch-link";

export const metadata = {
  title: "Purchase — Transport Payment Booking",
  description: "Track transport and freight payments, balances, and transporter details for purchase bookings."
};

export const dynamic = "force-dynamic";

export default async function TransportPaymentBookingPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireErpSession();
  const { view } = await searchParams;
  const path = "/dashboard/purchase/transport-payment";

  return (
    <div className="w-full">
      {view === "classic" ? <>
        <BoardSwitchLink href={path} />
        <TransportPaymentBookingWorkspace />
      </> : <TransferPaymentBoard kind="purchase_booking" classicHref={`${path}?view=classic`} />}
    </div>
  );
}
