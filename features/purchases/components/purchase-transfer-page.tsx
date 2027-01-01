"use client";

/**
 * /dashboard/purchase/purchase-transfer-verification?id= : one bill, its transfer button, payments and loadings, on the same screen the
 * register opens. Without ?id= it is the list of the Purchase Booking transfers (menu: Purchase Booking Transfer). Without a bill that can be read it falls back to the earlier verification view, which explains what is missing.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api/client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { TransferPaymentBoard } from "@/components/transfer-board/transfer-payment-board";
import { BookingLedgerTransferDialog } from "./booking-ledger-transfer-dialog";
import { PurchaseTransferErpReportView } from "./purchase-transfer-erp-report-view-v2";
import { resolvePurchaseBookingPaymentEntryDestination } from "@/lib/services/purchase-booking-transfer-routing";

export function PurchaseTransferPage() {
  const id = useSearchParams()?.get("id") ?? "";
  const router = useRouter();
  const lang = useActiveLanguage();
  const [bill, setBill] = useState<Record<string, any> | null | undefined>(undefined);
  const load = useCallback(async () => {
    if (!id) { setBill(null); return; }
    try {
      const r = await apiFetch<{ reports?: any[] }>(`/api/erp/purchases/booking-journal-report?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      setBill((r?.reports ?? []).find((x) => String(x?.id) === id) ?? null);
    } catch { setBill(null); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const back = useCallback(() => { if (window.history.length > 1) router.back(); else router.push("/dashboard/purchase/purchase-booking-journal-report"); }, [router]);

  if (!id) return <div className="w-full px-3 py-4 sm:px-6"><TransferPaymentBoard transfer kind="purchase_booking" /></div>;
  if (bill === undefined) return <div className="grid min-h-[60vh] place-items-center" aria-busy="true"><span className="h-8 w-8 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>;
  if (!bill) return <PurchaseTransferErpReportView />;
  return (
    <BookingLedgerTransferDialog open orderId={id} order={bill} lang={lang} onClose={back} onPosted={() => void load()}
      finalCurrency={String(bill.finalCurrency || bill.form_data?.form?.secondaryCurrency?.split(" ")?.[0] || "").toUpperCase()}
      onOpenPayment={(o) => router.push(`${resolvePurchaseBookingPaymentEntryDestination(o).path}?source=booking&markBill=${encodeURIComponent(String(o.purchaseBookingOrderNumber || o.purchase_order_no || ""))}`)} />
  );
}
