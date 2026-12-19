import { redirect } from "next/navigation";


export const metadata = { title: "Purchase — Stock" };

export default function StockRootPage() {
  redirect("/dashboard/purchase/stock/journal");
}
