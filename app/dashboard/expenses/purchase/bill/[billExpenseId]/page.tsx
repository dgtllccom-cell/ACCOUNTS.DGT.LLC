import { PurchaseExpenseBillPage } from "@/features/expenses/components/purchase-expense-bill-page";
import { getRequestLanguage } from "@/lib/i18n/server";

export const metadata = { title: "Expenses — Purchase Expense Bill" };
export const dynamic = "force-dynamic";

export default async function PurchaseExpenseBillRoute({ params }: { params: Promise<{ billExpenseId: string }> }) {
  const { billExpenseId } = await params;
  const lang = await getRequestLanguage();
  return (
    <div className="w-full min-w-0">
      <PurchaseExpenseBillPage billExpenseId={billExpenseId} lang={lang} />
    </div>
  );
}
