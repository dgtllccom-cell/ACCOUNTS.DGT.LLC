"use client";

import Link from "next/link";
import type { Route } from "next";
import { BookOpen, FileBarChart2, Filter } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { DemoCard, DemoCards, DemoTopBar, DEMO_CARD_COLORS } from "@/components/design/demo-kit";

export default function LedgerPage() {
  const lang = useActiveLanguage();
  return (
    <div className="space-y-3">
      <DemoTopBar
        icon={<BookOpen />}
        title={t(lang, "ledger.hub_title", "Ledger")}
        chips={[t(lang, "ledger.hub_subtitle", "Ledger views will read only posted entries from the normalized ledger table.")]}
      />

      <DemoCards cols={2}>
        <Link href={"/dashboard/ledger/general-report" as Route} className="block min-w-0 rounded-2xl transition hover:shadow-md">
          <DemoCard
            color={DEMO_CARD_COLORS[0]}
            icon={<FileBarChart2 />}
            title={t(lang, "ledger.hub_general_report_title", "Ledger General Report")}
            sub={t(lang, "ledger.hub_general_report_desc", "Inspect all ledger and roznamcha postings with filters, totals, and export actions.")}
            className="h-full"
          />
        </Link>
        <DemoCard
          color={DEMO_CARD_COLORS[1]}
          icon={<Filter />}
          title={t(lang, "ledger.hub_filters_planned", "Filters planned: company, branch, account, date range, currency, source document, and export status.")}
        />
      </DemoCards>
    </div>
  );
}
