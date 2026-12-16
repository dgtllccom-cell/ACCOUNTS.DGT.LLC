/**
 * Which system users a signed-in user may see in the email "To" directory.
 * Super Admin: everyone. Country Admin: own countries. Main Branch Admin: own main branches.
 * City Branch Admin and ordinary users: own city branch (or own main branch when they have no city branch).
 */
export type MailRole = "super_admin" | "country_admin" | "branch_admin" | "user";

export type RecipientAssignment = {
  role?: string | null;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
};

type RecipientSession = { isSuperAdmin: boolean; assignments: RecipientAssignment[] };

export function mailRoleOf(session: { isSuperAdmin?: boolean; roles?: string[] } | null | undefined): MailRole {
  if (session?.isSuperAdmin) return "super_admin";
  const roles = session?.roles ?? [];
  if (roles.includes("country_admin")) return "country_admin";
  if (roles.includes("main_branch_admin") || roles.includes("city_branch_admin")) return "branch_admin";
  return "user";
}

export function canEmailRecipient(session: RecipientSession, target: RecipientAssignment[]): boolean {
  if (session.isSuperAdmin) return true;
  return session.assignments.some((own) =>
    target.some((other) => {
      if (!own.countryId || own.countryId !== other.countryId) return false;
      if (own.role === "country_admin") return true;
      if (own.role === "main_branch_admin") return Boolean(own.countryBranchId) && own.countryBranchId === other.countryBranchId;
      if (own.cityBranchId) return own.cityBranchId === other.cityBranchId;
      return Boolean(own.countryBranchId) && own.countryBranchId === other.countryBranchId && !other.cityBranchId;
    })
  );
}
