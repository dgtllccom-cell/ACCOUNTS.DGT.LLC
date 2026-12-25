import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { requireErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { DemoServerTopBar } from "@/features/settings/components/demo-list-helpers";
import { PasswordChangeForm } from "@/features/settings/components/password-change-form";

export const metadata = { title: "Settings — Super Admin Security" };

export const dynamic = "force-dynamic";

export default async function SuperAdminSecurityPage() {
  const session = await requireErpSession();
  const lang = await getRequestLanguage();

  if (!session.isSuperAdmin) {
    return (
      <div className="p-8 text-center">
        <ShieldAlert className="w-12 h-12 text-red-600 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-red-600 mb-2">
          {t(lang, "admin_sec.forbidden", "Access Denied")}
        </h1>
        <p className="text-slate-600 dark:text-slate-400">
          {t(lang, "admin_sec.super_admin_only", "This section is only available to Super Admin users")}
        </p>
      </div>
    );
  }

  return (
    <main className="space-y-4">
      <DemoServerTopBar
        testId="admin-sec-top"
        icon={<ShieldAlert />}
        title={t(lang, "admin_sec.title", "Super Admin Security")}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{t(lang, "admin_sec.subtitle", "Manage your Super Admin account security settings")}</p>}
      />

      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
        <PasswordChangeForm />
      </div>
    </main>
  );
}
