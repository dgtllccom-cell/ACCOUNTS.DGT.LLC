import type { ErpSession } from "@/lib/auth/session";

/**
 * Who may EDIT or DELETE a saved Sales loading (owner decision, 06-Dec-2026): Super Admin, Country Admin and Branch Admin
 * (main or city branch). Their geography is still limited by the normal sales scope (own country / own branch) in SQL.
 * Everyone else with Sales update rights may create a loading and view it, but not change or remove one.
 */
const MANAGER_ROLES = new Set(["super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]);

export function canManageSalesLoading(session: Pick<ErpSession, "isSuperAdmin" | "roles">) {
  return Boolean(session.isSuperAdmin || (session.roles ?? []).some((role) => MANAGER_ROLES.has(String(role))));
}
