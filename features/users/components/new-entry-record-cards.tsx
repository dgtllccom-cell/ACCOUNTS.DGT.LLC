"use client";

import { Clock3, Globe2, UserRound } from "lucide-react";
import { DemoCard, DemoCards, DemoRows } from "@/components/design/demo-kit";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

/**
 * The 3 record cards above a "New Entry — Users" form (approved demo: Created by /
 * Last update / Record & language). Display only — shows the signed-in user and the
 * draft state of the new entry; nothing here is saved or posted.
 */
export function NewEntryRecordCards({ formTitleKey, formTitleFallback, userName, userEmail, roles, isSuperAdmin }: {
  formTitleKey: string; formTitleFallback: string; userName: string | null; userEmail: string | null; roles: string[]; isSuperAdmin: boolean;
}) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const who = userName || userEmail || "—";
  const role = roles[0] ? roles[0].replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "—";
  const now = new Date().toLocaleString(lang === "en" ? "en-GB" : lang, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const draft = tt("branch.status_draft", "Draft");
  return (
    <div data-testid="new-entry-record-cards">
      <DemoCards>
        <DemoCard color="#2563eb" icon={<UserRound />} title={tt("ds.created_by", "Created by")}>
          <DemoRows rows={[
            [tt("urw3.username", "Username"), <bdi key="u">{who}</bdi>],
            [tt("ds.role", "Role"), role],
            ...(isSuperAdmin ? [[tt("lu2.scope", "Scope"), tt("common.global", "Global")] as [string, string]] : []),
            [tt("ds.created_on", "Created On"), now],
          ]} />
        </DemoCard>
        <DemoCard color="#d97706" icon={<Clock3 />} title={tt("ds.last_update", "Last update")}>
          <DemoRows rows={[
            [tt("lu2.generated_on", "Generated on"), now],
            [tt("ds.updated_by", "Updated by"), <bdi key="u">{who}</bdi>],
            [tt("common.status", "Status"), tt("ds.draft_not_saved", "New entry — not saved yet")],
          ]} />
        </DemoCard>
        <DemoCard color="#059669" icon={<Globe2 />} title={tt("ds.record_language", "Record & language")}
          right={<span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">{draft}</span>}>
          <DemoRows rows={[
            [tt("urw3.role", "Role"), tt(formTitleKey, formTitleFallback)],
            [tt("common.status", "Status"), draft],
            [tt("ds.language", "Language"), String(lang).toUpperCase()],
          ]} />
        </DemoCard>
      </DemoCards>
    </div>
  );
}
