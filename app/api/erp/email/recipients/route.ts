/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { canEmailRecipient, type RecipientAssignment } from "@/lib/email/recipient-scope";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";

/** GET — system users with an email address, limited to the caller's own hierarchy. Read only. */
export async function GET() {
  try {
    const session = await requireErpSession();
    const admin = createSupabaseAdminClient() as any;

    const [profilesRes, assignmentsRes] = await Promise.all([
      admin.from("profiles").select("id, full_name").is("deleted_at", null),
      admin.from("user_role_assignments").select("user_id, role, country_id, country_branch_id, city_branch_id").is("deleted_at", null)
    ]);
    if (profilesRes.error) throw new Error(profilesRes.error.message);
    if (assignmentsRes.error) throw new Error(assignmentsRes.error.message);

    const emails = new Map<string, string>();
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error(error.message);
      for (const user of data?.users ?? []) if (user.email) emails.set(user.id, user.email);
      if ((data?.users?.length ?? 0) < 200) break;
    }

    const assignments = new Map<string, RecipientAssignment[]>();
    for (const row of assignmentsRes.data ?? []) {
      const list = assignments.get(row.user_id) ?? [];
      list.push({ role: row.role, countryId: row.country_id, countryBranchId: row.country_branch_id, cityBranchId: row.city_branch_id });
      assignments.set(row.user_id, list);
    }

    // Names follow the viewer's language; email addresses stay as they are.
    const lang = await getRequestLanguage();
    const profiles = await localizeRecordFields<any>(profilesRes.data ?? [], "profiles", ["full_name"], lang);

    const recipients = profiles
      .filter((profile: any) => {
        const email = emails.get(profile.id);
        return Boolean(email) && !email!.endsWith(".local") && canEmailRecipient(session, assignments.get(profile.id) ?? []);
      })
      .map((profile: any) => ({
        id: profile.id,
        name: profile.full_name,
        email: emails.get(profile.id),
        role: assignments.get(profile.id)?.[0]?.role ?? null
      }))
      .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));

    return apiOk({ recipients });
  } catch (error) {
    return handleApiError(error);
  }
}
