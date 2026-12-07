import Link from "next/link";
import { getRequestLanguage } from "@/lib/i18n/server";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { SalesOrderManagementDashboard } from "@/features/sales/components/sales-order-management-dashboard";

export default async function SalesOrdersConsolePage({ searchParams }: { searchParams: Promise<{ transfer?: string; source?: string; templates?: string }> }) {
  const [{ transfer, source, templates }, lang] = await Promise.all([searchParams, getRequestLanguage()]);
  const localTransfer = transfer === "1" && source === "local";
  const templateSource = templates === "1" && transfer !== "1" ? source === "local" ? "local" : "booking" : undefined;
  return (
    <div className="w-full px-3 sm:px-6 lg:px-8 py-4">
      <div className="mb-2 flex justify-end">
        <Link href={localTransfer ? "/dashboard/sales/local-sales" : transfer === "1" ? "/dashboard/sales/sales-order" : "/dashboard/sales/sales-order?transfer=1"}
          className="rounded border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300">
          {localTransfer ? translateHeader(lang, "Local Sales") : transfer === "1" ? t(lang, "nav.sales_order_management", "Sales Order Management")
            : t(lang, "nav.sales_transfer_payment", "Sales Transfer Payment")}
        </Link>
      </div>
      {templateSource && <p className="mb-3 rounded-lg border bg-card px-4 py-2 text-sm">
        {t(lang, "invtpl.open_existing_entry", "Open an existing entry and choose Invoice Templates.")}
      </p>}
      <SalesOrderManagementDashboard key={templateSource ?? (localTransfer ? "local" : (transfer || "standard"))} transferOnly={transfer === "1"} localTransfer={localTransfer} templateSource={templateSource} />
    </div>
  );
}
