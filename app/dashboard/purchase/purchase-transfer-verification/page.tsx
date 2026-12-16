import { Suspense } from "react";
import { PurchaseTransferPage } from "@/features/purchases/components/purchase-transfer-page";

export const metadata = { title: "Purchase — Purchase Transfer Verification" };


export const dynamic = "force-dynamic";

export default function PurchaseTransferVerificationPage() {
  return <Suspense fallback={null}><PurchaseTransferPage /></Suspense>;
}
