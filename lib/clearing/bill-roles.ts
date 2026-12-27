const COUNTRY_ROLES = ["super_admin", "business_super_admin", "shipping_super_admin", "country_admin"], BRANCH_ROLES = ["main_branch_admin", "city_branch_admin"];
type Who = { isSuperAdmin?: boolean | null; roles?: string[] | null } | null | undefined;
/** Who posts or returns an order bill: the Super Admin, the admin of the country and the admin of the branch, each inside his own scope. Everyone else writes it and transfers it to the Roznamcha. */
export const mayPostOrderBills = (who: Who): boolean => Boolean(who && (who.isSuperAdmin || (who.roles ?? []).some((r) => COUNTRY_ROLES.includes(r) || BRANCH_ROLES.includes(r))));
export type BillLevel = "super" | "country" | "branch";
/** How a login looks at the bills: the whole company by country, one country by branch, or one branch bill by bill. */
export const billLevelOf = (who: Who): BillLevel => (!who ? "branch" : who.isSuperAdmin || (who.roles ?? []).some((r) => r.endsWith("super_admin")) ? "super" : (who.roles ?? []).some((r) => r === "country_admin" || r === "country_user" || r === "main_branch_admin") ? "country" : "branch");
