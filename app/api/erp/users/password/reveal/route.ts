export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { auditApiAction } from "@/lib/api/audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { readVaultedPassword } from "@/lib/auth/password-vault";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";
import { SUPER_ADMIN_ONLY_ROLES, userInManagerScope } from "@/lib/permissions/user-management-scope";

const bodySchema = z.object({
  userId: z.string().uuid(),
});

/**
 * Reveals the AES-256-GCM vaulted password strictly to Super Admin or scoped Country Admin.
 * Every reveal is recorded in the audit log (never logging the password itself).
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const { userId } = bodySchema.parse(await request.json());

    const isSuperAdmin = Boolean(session.isSuperAdmin || (session.roles ?? []).includes("super_admin"));
    const isCountryAdmin = Boolean((session.roles ?? []).some((r: string) => isCountryLevelRole(r)));
    if (!isSuperAdmin && !isCountryAdmin) {
      throw new ApiClientError("Only Super Admin or Country Admin can view user passwords.", { status: 403 });
    }

    if (!isSuperAdmin) {
      const admin = createSupabaseAdminClient() as any;
      const { data: targetAssignment } = await admin
        .from("user_role_assignments")
        .select("*")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!targetAssignment || !userInManagerScope(session, targetAssignment) || SUPER_ADMIN_ONLY_ROLES.has(targetAssignment.role)) {
        throw new ApiClientError("Not authorized to view password for users outside your country scope.", { status: 403 });
      }
    }

    const password = await readVaultedPassword(userId);

    await auditApiAction(request, {
      action: "user.password_revealed",
      entityTable: "profiles",
      entityId: userId,
      before: { viewedBy: session.userId },
      after: { targetUserId: userId, foundInVault: Boolean(password), viewedAt: new Date().toISOString() },
    });

    return apiOk({
      hasVaultedPassword: Boolean(password),
      password: password ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
