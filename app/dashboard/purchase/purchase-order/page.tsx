import { PurchaseOrderManagementDashboard } from "@/features/purchases/components/purchase-order-management-dashboard";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Purchase — Purchase Order" };


export const dynamic = "force-dynamic";

export default async function PurchaseOrderPage({ searchParams }: { searchParams?: Promise<{ templates?: string }> }) {
  const [{ templates } = {}, lang] = await Promise.all([searchParams ?? Promise.resolve({} as { templates?: string }), getRequestLanguage()]);
  return (
    <>
      {/* Menu "Invoice Templates" (?templates=1): same register at normal size, with the same hint as Sales → Invoice Templates. */}
      {templates === "1" ? (
        <p className="mx-2 mb-2 mt-2 rounded-lg border bg-card px-4 py-2 text-sm sm:mx-4" data-testid="po-templates-hint">
          {t(lang, "invtpl.open_existing_entry", "Open an existing entry and choose Invoice Templates.")}
        </p>
      ) : null}
      <PurchaseOrderManagementDashboard />
    </>
  );
}
