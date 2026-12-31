"use client";

/** All edits and all deleted entries on one page (owner, 31 Dec 2026). Both lists keep their own API, filters and actions. */
import { useState } from "react";
import { demoTabClass } from "@/components/design/demo-kit";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { AllDeletedRecordsView } from "./all-deleted-records-view";
import { EditHistoryV21LocalView } from "./edit-history-v21-local-view";

const PATH = { edits: "/dashboard/super-admin/edit-history", deleted: "/dashboard/super-admin/deleted-records" } as const;

export function EditsAndDeletedView({ initial }: { initial: keyof typeof PATH }) {
  const lang = useActiveLanguage();
  const [tab, setTab] = useState(initial);
  const open = (next: keyof typeof PATH) => { setTab(next); window.history.replaceState(null, "", `${PATH[next]}?view=all`); };
  const tabs = (
    <div role="tablist" aria-label={t(lang, "audit.edits_and_deleted", "All Edits & Deleted Entries")} className="flex flex-wrap items-center gap-1">
      {(["edits", "deleted"] as const).map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => open(k)} className={demoTabClass(tab === k)} data-testid={`edits-tab-${k}`}>{k === "edits" ? t(lang, "audit.tab_edits", "All edits") : t(lang, "audit.tab_deleted", "Deleted entries")}</button>)}
    </div>
  );
  return tab === "edits" ? <EditHistoryV21LocalView tabs={tabs} /> : <AllDeletedRecordsView tabs={tabs} />;
}
