import { UserEntryForm } from "@/features/users/components/user-entry-form";
import { NewEntryUserHeader } from "@/features/users/components/new-entry-user-header";
import { NewEntryRecordCards } from "@/features/users/components/new-entry-record-cards";
import { getCurrentErpSession } from "@/lib/auth/session";

export const metadata = { title: "New Entry — Users — Staff" };


export default async function StaffUserEntryPage() {
  const session = await getCurrentErpSession();
  return (
    <div className="space-y-6">
      <NewEntryUserHeader
        titleKey="neu.title_staff"
        titleFallback="Staff User"
        descKey="neu.desc_staff"
        descFallback="Create staff users with limited access, aligned to branch scope and assigned tasks."
      />

      <NewEntryRecordCards
        formTitleKey="neu.title_staff"
        formTitleFallback="Staff User"
        userName={session?.fullName ?? null}
        userEmail={session?.email ?? null}
        roles={session?.roles ?? []}
        isSuperAdmin={Boolean(session?.isSuperAdmin)}
      />

      <UserEntryForm kind="staff" />
    </div>
  );
}
