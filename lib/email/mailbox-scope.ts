import type { ErpSession } from "@/lib/auth/session";

type MailboxOrganization = {
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  scope?: string | null;
};

type MailboxSession = Pick<ErpSession, "isSuperAdmin" | "assignments">;

export function canViewMailboxDirectory(session: MailboxSession): boolean {
  return session.isSuperAdmin || session.assignments.some((a) =>
    (a.role === "country_admin" && Boolean(a.countryId)) ||
    (a.role === "main_branch_admin" && Boolean(a.countryBranchId)) ||
    (a.role === "city_branch_admin" && Boolean(a.cityBranchId))
  );
}

export function canAccessScopedMailbox(session: MailboxSession, mailbox: MailboxOrganization): boolean {
  if (session.isSuperAdmin) return true;
  if (!mailbox.countryId || mailbox.scope === "super_admin") return false;
  return session.assignments.some((a) => {
    if (a.countryId !== mailbox.countryId) return false;
    if (a.role === "country_admin") return true;
    if (a.cityBranchId) {
      return a.cityBranchId === mailbox.cityBranchId &&
        (!a.countryBranchId || a.countryBranchId === mailbox.countryBranchId);
    }
    if (a.role === "main_branch_admin" || a.role === "city_branch_admin") {
      return Boolean(a.countryBranchId) && a.role === "main_branch_admin" &&
        a.countryBranchId === mailbox.countryBranchId && !mailbox.cityBranchId;
    }
    return false;
  });
}

export function mailboxOrganization(row: {
  country_id?: string | null;
  country_branch_id?: string | null;
  city_branch_id?: string | null;
  scope?: string | null;
}): MailboxOrganization {
  return { countryId: row.country_id, countryBranchId: row.country_branch_id,
    cityBranchId: row.city_branch_id, scope: row.scope };
}
