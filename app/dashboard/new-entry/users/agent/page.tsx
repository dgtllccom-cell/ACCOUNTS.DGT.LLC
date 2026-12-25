import { UserEntryForm } from "@/features/users/components/user-entry-form";
import { NewEntryUserHeader } from "@/features/users/components/new-entry-user-header";
import { NewEntryRecordCards } from "@/features/users/components/new-entry-record-cards";
import { getCurrentErpSession } from "@/lib/auth/session";

export const metadata = { title: "New Entry — Users — Agent" };


export default async function AgentUserEntryPage() {
  const session = await getCurrentErpSession();
  return (
    <div className="space-y-6">
      <NewEntryUserHeader
        titleKey="neu.title_agent"
        titleFallback="Agent User"
        descKey="neu.desc_agent"
        descFallback="Create agent users for shipping, clearing, trading, and customer workflows."
      />

      <NewEntryRecordCards
        formTitleKey="neu.title_agent"
        formTitleFallback="Agent User"
        userName={session?.fullName ?? null}
        userEmail={session?.email ?? null}
        roles={session?.roles ?? []}
        isSuperAdmin={Boolean(session?.isSuperAdmin)}
      />

      <UserEntryForm kind="agent" />
    </div>
  );
}
