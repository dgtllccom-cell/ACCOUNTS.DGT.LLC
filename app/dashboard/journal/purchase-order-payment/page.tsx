import { redirect } from "next/navigation";


export const metadata = { title: "Journal — Purchase Order Payment" };

export default function PurchaseOrderPaymentIndexPage() {
  redirect("/dashboard/journal/purchase-order-payment/advance");
}
