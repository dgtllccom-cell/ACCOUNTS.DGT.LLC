import { notFound } from "next/navigation";
import { requireErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { LedgerReportView } from "@/features/reports/ledger-report/components/ledger-general-report-view";

export const metadata = { title: "Ledger — Super Admin" };


export default async function SuperAdminLedgerPage() {
  const session = await requireErpSession();
  if (!session.isSuperAdmin) notFound();
  const lang = await getRequestLanguage();
  return (
    <LedgerReportView
      lang={lang}
      reportScope="super_admin"
      pageTitle={t(lang, "nav.super_admin_ledger")}
    />
  );
}
