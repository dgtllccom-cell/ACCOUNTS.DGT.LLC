import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canAccessCountry } from "@/lib/permissions/middleware";
import { COUNTRY_SHIPPING_DASHBOARD_ROLES } from "@/lib/permissions/branch-page-scope";
import { ShippingLineDashboardView } from "@/features/dashboard/components/shipping-line-dashboard-view";
import { loadShippingLineDashboard } from "@/lib/dashboard/shipping-line-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";
import { Card, CardContent } from "@/components/ui/card";
import { getRequestLanguage } from "@/lib/i18n/server";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "sldash.title", "Shipping Line Dashboard") };
}
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Shipping Line dashboard for one country (owner design 28 Dec 2026) — same view as the all-countries page, scoped to the country. */

export default async function CountryShippingLinePage({
  searchParams
}: {
  searchParams?: Promise<{ countryId?: string }>;
}) {
  const session = await getCurrentErpSession();
  const lang = await getRequestLanguage();

  if (!session) {
    redirect("/auth/login" as Route);
  }

  const params = searchParams ? await searchParams : undefined;
  const isSuperAdmin = session.isSuperAdmin;

  // Country level only: a branch login, or any login holding just dashboard:read, never opens the whole country's shipments
  if (!isSuperAdmin && !session.roles.some((r) => (COUNTRY_SHIPPING_DASHBOARD_ROLES as readonly string[]).includes(r))) {
    redirect("/dashboard" as Route);
  }
  // …and only a country of its own scope (?countryId= can no longer reach another country)
  if (params?.countryId && !canAccessCountry(session, params.countryId)) {
    redirect("/dashboard" as Route);
  }

  let countryId: string | null = params?.countryId || null;

  if (!countryId) {
    if (session.countryIds && session.countryIds.length > 0) {
      countryId = session.countryIds[0];
    }
  }

  // Super Admin / Country Admin fallback
  if (!countryId && isSuperAdmin) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped table select
    const supabase = createSupabaseAdminClient() as any;
    const { data: firstCountry } = await supabase
      .from("countries")
      .select("id")
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (firstCountry) {
      countryId = firstCountry.id;
    }
  }

  if (!countryId) {
    return (
      <div className="p-2 sm:p-4 lg:p-6">
        <Card className="border-amber-200 bg-amber-50 text-amber-900">
          <CardContent className="p-4">
            <h2 className="text-lg font-bold">{translateHeader(lang, "COUNTRY")}</h2>
            <p className="mt-1 text-sm">{translateHeader(lang, "COUNTRY")} - {translateHeader(lang, "ROLE")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [data, layout] = await Promise.all([
    loadShippingLineDashboard({ level: "country", countryId, cityBranchId: null, countryBranchId: null }),
    readDashboardLayout("shipping_line")
  ]);

  return (
    <div className="w-full text-foreground">
      <ShippingLineDashboardView data={data} layout={layout} isSuperAdmin={Boolean(isSuperAdmin)} />
    </div>
  );
}
