"use client";

import { Building2, GitBranch } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { DEMO_CARD_COLORS, DemoCard, DemoCards } from "@/components/design/demo-kit";

export function OrganizationFoundation() {
  const lang = useActiveLanguage();

  const items = [
    {
      title: t(lang, "creg.companies_word", "Companies"),
      detail: t(lang, "creg.orgf_companies_detail", "Legal entities own roles, accounts, ledgers, documents, and audit logs."),
      icon: Building2
    },
    {
      title: t(lang, "ledger.orlv_branches_word", "Branches"),
      detail: t(lang, "creg.orgf_branches_detail", "Optional branch scope controls membership access and financial document ownership."),
      icon: GitBranch
    }
  ];

  return (
    <DemoCards cols={2}>
      {items.map((item, i) => (
        <DemoCard key={item.title} title={item.title} icon={<item.icon aria-hidden />} color={DEMO_CARD_COLORS[i]}>
          <p className="m-0 break-words text-xs text-slate-600 dark:text-slate-300">{item.detail}</p>
        </DemoCard>
      ))}
    </DemoCards>
  );
}
