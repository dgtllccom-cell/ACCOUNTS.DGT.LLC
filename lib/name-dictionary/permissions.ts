import type { ErpSession } from "@/lib/auth/session";

/** Approving / rejecting / importing dictionary entries: Super Admin, or a login granted name_dictionary:approve. */
export function canApproveNames(session: Pick<ErpSession, "isSuperAdmin" | "permissions">): boolean {
  return session.isSuperAdmin || session.permissions.includes("name_dictionary:approve") || session.permissions.includes("*:*");
}
