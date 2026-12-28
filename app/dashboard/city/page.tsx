import { redirect } from "next/navigation";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentErpSession } from "@/lib/auth/session";
import { BranchDashboardView } from "@/features/dashboard/components/branch-dashboard-view";
import { allowedBranches, hideBranchFinancials, loadBranchDashboard, loadBranchOptions } from "@/lib/dashboard/branch-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "brdash.title", "Branch Dashboard") };
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Branch (city / main branch admin) dashboard (owner design 28 Dec 2026): live figures of ONE branch from
 * lib/dashboard/branch-data.ts, blocks / order / width from Settings → Dashboard Branch Setting (lib/dashboard/layout.ts).
 * ?branchId=<city or main branch id> opens another branch: Super Admin any branch, Country Admin a branch of their country,
 * a branch login only its own branch(es).
 */
export default async function CityDashboardPage(props: { searchParams?: Promise<{ branchId?: string; type?: string }> }) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  const lang = await getRequestLanguage();
  const isSuperAdmin = Boolean(session.isSuperAdmin || session.roles.includes("super_admin"));

  const [all, layout] = await Promise.all([loadBranchOptions(), readDashboardLayout("branch")]);
  const allowed = isSuperAdmin ? all : allowedBranches(session, all);
  const own = [...session.cityBranchIds, ...session.countryBranchIds];
  const branch =
    (searchParams.branchId ? allowed.find((b) => b.id === searchParams.branchId) : undefined) ??
    own.map((id) => allowed.find((b) => b.id === id)).find(Boolean) ??
    allowed[0];

  if (!branch) {
    return (
      <div className="p-2 sm:p-4 lg:p-6">
        <Card className="border-amber-200 bg-amber-50 text-amber-900">
          <CardContent className="p-4">
            <h2 className="text-lg font-bold">{t(lang, "cpage.branch_access_required", "Branch Access Required")}</h2>
            <p className="mt-1 text-sm">{t(lang, "cpage.branch_access_desc", "Your user role does not have an assigned City Branch or Country Branch. Please contact administration to assign your branch location.")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const loaded = await loadBranchDashboard(session, branch);
  // Field-level financial permission: a login that may not see amounts never RECEIVES them (the RSC payload carries zeros).
  const financialsHidden = !isSuperAdmin && session.canViewFinancials === false;
  const data = financialsHidden ? hideBranchFinancials(loaded) : loaded;

  return (
    <div className="w-full text-foreground">
      <BranchDashboardView data={data} layout={layout} branches={allowed} isSuperAdmin={isSuperAdmin} financialsHidden={financialsHidden} />
    </div>
  );
}
