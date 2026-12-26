const POSTING_ROLES = ["super_admin", "business_super_admin", "shipping_super_admin", "country_admin"];
/** Who posts or returns an order bill: the Super Admin and the admin of the country. Branch users write and transfer it. */
export const mayPostOrderBills = (who: { isSuperAdmin?: boolean | null; roles?: string[] | null } | null | undefined): boolean =>
  Boolean(who && (who.isSuperAdmin || (who.roles ?? []).some((r) => POSTING_ROLES.includes(r))));
