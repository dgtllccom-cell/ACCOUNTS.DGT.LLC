"use client";
import { DemoTopBar } from "@/components/design/demo-kit";

import { Globe } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { SupportedLanguage } from "@/lib/i18n/languages";

const COUNTRY_KEY: Record<string, string> = {
  pakistan: "country_pakistan",
  india: "country_india",
  afghanistan: "country_afghanistan",
  iran: "country_iran",
  other: "country_other",
};

export function UaeTaxComingSoonView({
  lang: langProp,
  country,
}: {
  lang?: SupportedLanguage;
  country?: string;
}) {
  const s = useErpScreen("tax_einv", langProp);
  const key = COUNTRY_KEY[(country ?? "").toLowerCase()] ?? "group_countries";

  return (
    <section dir={s.dir} className="min-h-screen bg-slate-50/50 dark:bg-slate-950/50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-screen-2xl space-y-4">
        <DemoTopBar
          testId="tax-coming-soon-top"
          icon={<Globe />}
          title={<>{s.t(key, "")} — {s.t("coming_soon_title", "Coming Soon")}</>}
        />
        <p className="mx-auto max-w-xl pt-6 text-center text-sm leading-6 text-slate-500">
          {s.t("coming_soon_body", "")}
        </p>
      </div>
    </section>
  );
}
