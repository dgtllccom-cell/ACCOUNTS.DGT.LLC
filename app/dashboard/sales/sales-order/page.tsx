import Link from "next/link";
import { getRequestLanguage } from "@/lib/i18n/server";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { TransferPaymentBoard } from "@/components/transfer-board/transfer-payment-board";
import { BoardSwitchLink } from "@/components/transfer-board/board-switch-link";
import { SalesOrderManagementDashboard } from "@/features/sales/components/sales-order-management-dashboard";


export const metadata = { title: "Sales — Sales Order" };

export default async function SalesOrdersConsolePage({ searchParams }: { searchParams: Promise<{ transfer?: string; source?: string; templates?: string; view?: string }> }) {
  const [{ transfer, source, templates, view }, lang] = await Promise.all([searchParams, getRequestLanguage()]);
  const localTransfer = transfer === "1" && source === "local";
  const templateSource = templates === "1" && transfer !== "1" ? source === "local" ? "local" : "booking" : undefined;
  const boardHref = localTransfer ? "/dashboard/sales/sales-order?transfer=1&source=local" : "/dashboard/sales/sales-order?transfer=1";
  // Sales / Local Sales Transfer Payment open in the board design; ?view=classic keeps the classic register.
  if (transfer === "1" && view !== "classic") {
    return (
      <div className="w-full px-3 sm:px-6 lg:px-8 py-4">
        <TransferPaymentBoard transfer kind={localTransfer ? "local_sales" : "sales_booking"} classicHref={`${boardHref}&view=classic`} />
      </div>
    );
  }
  return (
    <div className="w-full px-3 sm:px-6 lg:px-8 py-4">
      {transfer === "1" && <BoardSwitchLink href={boardHref} />}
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
