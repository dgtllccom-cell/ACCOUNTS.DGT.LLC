import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ShippingLineDashboardView } from "@/features/dashboard/components/shipping-line-dashboard-view";
import { loadShippingLineDashboard } from "@/lib/dashboard/shipping-line-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";
import { Card, CardContent } from "@/components/ui/card";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "sldash.title", "Shipping Line Dashboard") };
}
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Shipping Line dashboard for one branch (owner design 28 Dec 2026) — same view as the all-countries page, scoped to the branch. */

export default async function BranchShippingLineDashboardPage(props: {
  searchParams?: Promise<{ branchId?: string; type?: string }>;
}) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const lang = await getRequestLanguage();
  const session = await getCurrentErpSession();

  if (!session) {
    redirect("/auth/login" as Route);
  }

  const isSuperAdmin = Boolean(session.isSuperAdmin || session.roles.includes("super_admin"));
  let cityBranchId = session.cityBranchIds?.[0] || null;
  let countryBranchId = session.countryBranchIds?.[0] || null;

  if (isSuperAdmin && searchParams.branchId) {
    if (searchParams.type === "country") {
      countryBranchId = searchParams.branchId;
      cityBranchId = null;
    } else {
      cityBranchId = searchParams.branchId;
      countryBranchId = null;
    }
  }

  // Super Admin has no branch of their own: open the first active city branch instead of a
  // dead-end "Branch Access Required" page (the branch can still be switched with ?branchId=).
  if (isSuperAdmin && !cityBranchId && !countryBranchId) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped table select
      const admin = createSupabaseAdminClient() as any;
      const { data: firstCity } = await admin.from("city_branches").select("id").order("name", { ascending: true }).limit(1).maybeSingle();
      if (firstCity?.id) cityBranchId = firstCity.id;
    } catch {
      /* fall through to the access message below */
    }
  }

  if (!cityBranchId && !countryBranchId) {
    return (
      <div className="p-2 sm:p-4 lg:p-6">
        <Card className="border-amber-200 bg-amber-50 text-amber-900">
          <CardContent className="p-4">
            <h2 className="text-lg font-bold">
              {t(lang, "cpage.branch_access_required", "Branch Access Required")}
            </h2>
            <p className="mt-1 text-sm">
              {t(
                lang,
                "cpage.branch_access_desc",
                "Your user role does not have an assigned City Branch or Country Branch. Please contact administration to assign your branch location."
              )}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const canSwitchToBusiness = Boolean(
    isSuperAdmin ||
    session.operationalDomains?.includes("business") ||
    session.operationalDomains?.includes("both") ||
    session.roles.includes("city_branch_admin") ||
    session.roles.includes("country_admin")
  );

  const [data, layout] = await Promise.all([
    loadShippingLineDashboard({ level: "branch", countryId: null, cityBranchId, countryBranchId: cityBranchId ? null : countryBranchId }),
    readDashboardLayout("shipping_line")
  ]);

  return (
    <div className="w-full text-foreground">
      <ShippingLineDashboardView data={data} layout={layout} isSuperAdmin={isSuperAdmin} showBusinessLink={canSwitchToBusiness} />
    </div>
  );
}
