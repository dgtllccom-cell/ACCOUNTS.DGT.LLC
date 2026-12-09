import { BillExpensesView } from "@/features/expenses/components/bill-expenses-view";
import { getRequestLanguage } from "@/lib/i18n/server";

export const metadata = { title: "Bill Cost — Expenses" };
export const dynamic = "force-dynamic";

export default async function BillCostProfitExpensesPage() {
  const lang = await getRequestLanguage();
  return (
    <div className="w-full max-w-none p-1 sm:p-2 lg:p-3">
      <BillExpensesView lang={lang} section="expenses" costProfit />
    </div>
  );
}
