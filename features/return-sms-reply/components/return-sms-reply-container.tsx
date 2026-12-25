"use client";

import { useState } from "react";
import { MessageSquare, Bell, FileText, BarChart3, Bot, Globe } from "lucide-react";
import { t, type UiKey } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";
import { UnifiedInboxView } from "./unified-inbox-view";
import { ReminderSettingsView } from "./reminder-settings-view";
import { TemplateManagerView } from "./template-manager-view";
import { CommunicationReportsView } from "./communication-reports-view";

import { DemoTopBar, demoTabClass } from "@/components/design/demo-kit";
type Props = {
  lang: SupportedLanguage;
  scopeLevel: "global" | "country" | "branch";
};

export function ReturnSmsReplyContainer({ lang, scopeLevel }: Props) {
  const _ = (key: UiKey, fallback?: string) => t(lang, key, fallback);
  const isRTL = ["ar", "ur", "fa", "ps"].includes(lang);

  const [activeTab, setActiveTab] = useState<"inbox" | "reminders" | "templates" | "reports">("inbox");

  return (
    <div className="space-y-6" dir={isRTL ? "rtl" : "ltr"}>

      <DemoTopBar
        icon={<Bot />}
        title={_("sms_reply.title", "Return SMS Reply — AI Communication Centre")}
        chips={[
          <><Globe className="h-3 w-3" />{scopeLevel === "country"
            ? _("sms_reply.scope_country", "Country Scope")
            : scopeLevel === "branch"
              ? _("sms_reply.scope_branch", "Branch Scope")
              : _("sms_reply.scope_global", "Global Scope")}</>,
        ]}
        below={
          <>
            <p className="m-0 w-full text-xs font-medium text-indigo-100">{_("sms_reply.subtitle", "Centralized WhatsApp & Email AI communication center for multi-country, automated business replies and payment reminders")}</p>
          <button
            onClick={() => setActiveTab("inbox")}
            className={demoTabClass(activeTab === "inbox")}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {_("sms_reply.inbox", "Unified Inbox")}
          </button>

          <button
            onClick={() => setActiveTab("reminders")}
            className={demoTabClass(activeTab === "reminders")}
          >
            <Bell className="h-3.5 w-3.5" />
            {_("sms_reply.reminders", "Payment Reminders")}
          </button>

          <button
            onClick={() => setActiveTab("templates")}
            className={demoTabClass(activeTab === "templates")}
          >
            <FileText className="h-3.5 w-3.5" />
            {_("sms_reply.templates", "Reply Templates")}
          </button>

          <button
            onClick={() => setActiveTab("reports")}
            className={demoTabClass(activeTab === "reports")}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            {_("sms_reply.reports", "Audit Reports")}
          </button>
          </>
        }
      />

      {/* Render Active View */}
      {activeTab === "inbox" && <UnifiedInboxView lang={lang} />}
      {activeTab === "reminders" && <ReminderSettingsView lang={lang} />}
      {activeTab === "templates" && <TemplateManagerView lang={lang} />}
      {activeTab === "reports" && <CommunicationReportsView lang={lang} />}

    </div>
  );
}
