import { BillDrilldownView } from "@/features/expenses/components/bill-drilldown-view";
import { getRequestLanguage } from "@/lib/i18n/server";

export const metadata = { title: "Bill Cost — Drill-down" };
export const dynamic = "force-dynamic";

export default async function BillCostProfitDrilldownPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lang = await getRequestLanguage();
  return (
    <div className="w-full max-w-none p-1 sm:p-2 lg:p-3">
      <BillDrilldownView id={id} lang={lang} />
    </div>
  );
}
