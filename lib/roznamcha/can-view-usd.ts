const SUPER_ROLES = ["super_admin", "business_super_admin", "shipping_super_admin", "super_admin_reports"];

/**
 * Exchange rate and USD columns are for Super Admin logins only; country and
 * branch logins see local money. Used by both the screens and their APIs.
 */
export function canViewUsd(
  session: { isSuperAdmin?: boolean; roles?: string[] | null; scopes?: { isSuperAdmin?: boolean } | null } | null | undefined
) {
  return Boolean(session && (session.isSuperAdmin || session.scopes?.isSuperAdmin || session.roles?.some((r) => SUPER_ROLES.includes(r))));
}
