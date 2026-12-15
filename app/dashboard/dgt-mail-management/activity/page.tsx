import { redirect } from "next/navigation";
import { getCurrentErpSession } from "@/lib/auth/session";
import { MailActivityView } from "@/features/mail-management/components/mail-activity-view";

export const metadata = { title: "Mail Activity | Damaan Business Group", description: "Super Admin view of mail sent and received by all branches" };

export default async function MailActivityPage() {
  const session = await getCurrentErpSession();
  if (!session?.isSuperAdmin) redirect("/auth/login");
  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-slate-950">
      <MailActivityView />
    </div>
  );
}
