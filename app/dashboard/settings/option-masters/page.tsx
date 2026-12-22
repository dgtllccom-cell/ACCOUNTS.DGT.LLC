import { Metadata } from "next";
import { requireErpSession } from "@/lib/auth/session";
import { OptionMastersManagementView } from "@/features/settings/components/option-masters-management";
import type { SupportedLanguage } from "@/lib/i18n/languages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Option Masters — Quantity Names, Divide Types, Price Types",
  description: "One list of quantity names, divide types and price types for every booking screen.",
};

export default async function OptionMastersSettingsPage() {
  const session = await requireErpSession();
  const lang = (session.preferredLanguage ?? "en") as SupportedLanguage;
  return (
    <div className="min-h-screen bg-slate-50/50 p-4 dark:bg-slate-950/50 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-screen-xl">
        <OptionMastersManagementView lang={lang} />
      </div>
    </div>
  );
}
