import { redirect } from "next/navigation";
import { filterInvestmentRows } from "@/lib/investment/access";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { getCurrentErpSession } from "@/lib/auth/session";
import { domainSuperAdminDomain } from "@/lib/permissions/enterprise-roles";
import { CountryProductsDashboard } from "@/features/dashboard/components/country-products-dashboard";
import { CountryAdminDashboardView } from "@/features/dashboard/components/country-admin-dashboard-view";
import { emptyCountryAdminData, loadCountryAdminDashboard, loadDashboardCountries } from "@/lib/dashboard/country-admin-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "codash.title", "Country Dashboard") };
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Country Admin dashboard (owner design 28 Dec 2026): live figures of ONE country in its own currency
 * (lib/dashboard/country-admin-data.ts), blocks / order / width from Settings → Dashboard Country Admin Setting (lib/dashboard/layout.ts).
 *   - Country Admin: own country (first assigned; ?countryId= may pick another assigned country).
 *   - Business Super Admin: assigned countries; branch table limited to main branches + own city branches.
 *   - Super Admin: any country with branches via ?countryId= (the Super Admin country table links here); default UAE / first.
 *   - ?tab=products keeps the Products & Inventory screen.
 */
export default async function CountryDashboardPage(props: { searchParams?: Promise<{ tab?: string; countryId?: string }> }) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const tab = searchParams.tab === "products" ? "products" : "overview";
  const lang = await getRequestLanguage();

  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  const isSuperAdmin = Boolean(session.isSuperAdmin || session.roles.includes("super_admin"));
  const domainSuper = !isSuperAdmin ? domainSuperAdminDomain(session.roles) : null;

  const allCountries = await loadDashboardCountries();
  const countries = isSuperAdmin ? allCountries : allCountries.filter((c) => session.countryIds.includes(c.id));

  let countryId: string | undefined = session.countryIds?.[0];
  if (isSuperAdmin) {
    if (searchParams.countryId && allCountries.some((c) => c.id === searchParams.countryId)) countryId = searchParams.countryId;
    else {
      const uae = allCountries.find((c) => (c.name || "").toLowerCase().includes("emirates") || c.currency_code === "AED");
      countryId = uae?.id ?? allCountries[0]?.id;
    }
  } else if (searchParams.countryId && session.countryIds.includes(searchParams.countryId)) {
    countryId = searchParams.countryId;
  }

  if (!countryId) {
    return (
      <div className="p-2 sm:p-4 lg:p-6">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <h2 className="text-lg font-bold">{t(lang, "cpage.access_scoping_required", "Access Scoping Required")}</h2>
          <p className="mt-1 text-sm">{t(lang, "cpage.access_scoping_desc", "Your user role does not have an assigned country. Please contact the administrator to assign your role to a country scope.")}</p>
        </div>
      </div>
    );
  }

  const [loaded, layout] = await Promise.all([
    loadCountryAdminDashboard(session, countryId, domainSuper ? session.cityBranchIds ?? [] : null),
    readDashboardLayout("country_admin")
  ]);
  // Investment entries: the loader already filters in SQL; this is the shared reader rule on the rows shown.
  const rozItems = await filterInvestmentRows(session, "entry", loaded.roz.items, (r) => r.id).catch(() => [] as typeof loaded.roz.items);

  const financialsHidden = !isSuperAdmin && session.canViewFinancials === false;
  const data = financialsHidden
    ? {
        ...loaded,
        fin: { ...emptyCountryAdminData().fin },
        monthly: loaded.monthly.map((m) => ({ ...m, sales: 0, purchases: 0 })),
        branches: loaded.branches.map((b) => ({ ...b, sales: 0, purchase: 0, receivable: 0, cashBank: 0 })),
        roz: { total: 0, items: [] }
      }
    : { ...loaded, roz: { ...loaded.roz, items: rozItems } };

  const roleKind = isSuperAdmin ? "super_admin" : domainSuper ? "business_super_admin" : "country_admin";

  return (
    <div className="w-full text-foreground">
      <CountryAdminDashboardView
        data={data}
        layout={layout}
        countries={countries}
        isSuperAdmin={isSuperAdmin}
        roleKind={roleKind}
        financialsHidden={financialsHidden}
        tab={tab}
        products={tab === "products" ? <CountryProductsDashboard /> : null}
      />
    </div>
  );
}
