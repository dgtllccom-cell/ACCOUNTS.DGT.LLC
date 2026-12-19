import { redirect } from "next/navigation";


export const metadata = { title: "Journal — Sales Order Payment" };

export default function SalesOrderPaymentIndexPage() {
  redirect("/dashboard/journal/sales-order-payment/advance");
}
