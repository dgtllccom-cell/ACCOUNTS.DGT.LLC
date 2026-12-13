/**
 * The account register shows a city-branch login its own branch only.
 * The report's normal scope also includes the parent main branch's and the country's accounts (account pickers need them),
 * so the register asks for this narrower view. It only ever removes access: super admins, country admins and
 * main-branch admins are returned unchanged.
 */
type Viewer = {
  isSuperAdmin?: boolean;
  roles?: string[];
  countryIds: string[];
  countryBranchIds: string[];
  cityBranchIds: string[];
};

const WIDER_ROLES = ["business_super_admin", "shipping_super_admin", "country_admin", "country_operations_admin", "main_branch_admin"];

export function ownBranchOnly<T extends Viewer>(viewer: T): T {
  if (viewer.isSuperAdmin || !viewer.cityBranchIds?.length || viewer.roles?.some((r) => WIDER_ROLES.includes(r))) return viewer;
  return { ...viewer, countryIds: [], countryBranchIds: [] };
}
