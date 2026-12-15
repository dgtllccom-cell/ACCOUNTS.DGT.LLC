import { canViewMailboxDirectory } from "@/lib/email/mailbox-scope";
import { redirect } from 'next/navigation';
import { getCurrentErpSession } from '@/lib/auth/session';
import { DgtMailManagementView } from '@/features/mail-management/components/dgt-mail-management-view';

export const metadata = {
  title: 'DGT Mail Management | Damaan Business Group',
  description: 'Secure mailbox administration and credential management'
};

export default async function DgtMailManagementPage() {
  const session = await getCurrentErpSession();

  if (!session || !canViewMailboxDirectory(session)) {
    redirect('/auth/login');
  }

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-slate-950">
      <DgtMailManagementView canManage={session.isSuperAdmin} />
    </div>
  );
}
