"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

const tt = (lang: string, key: string, fallback: string) => t(lang, key as never, fallback);

/** Lets an admin copy the phone-app link to give to a user. */
export function MobileAppLinkCard() {
  const lang = useActiveLanguage();
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/m/messages` : "/m/messages";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(link, link);
    }
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card p-3">
      <div className="flex min-w-0 items-center gap-2">
        <Smartphone className="h-5 w-5 shrink-0 text-emerald-600" />
        <div className="min-w-0">
          <p className="text-sm font-medium">{tt(lang, "mm.title", "Messages")}</p>
          <p className="truncate text-xs text-muted-foreground" dir="ltr">{link}</p>
        </div>
      </div>
      <button type="button" onClick={copy} className="shrink-0 rounded-md border px-3 py-1.5 text-sm">
        {copied ? tt(lang, "mm.copied", "Link copied") : tt(lang, "mm.copy_link", "Copy mobile app link")}
      </button>
    </div>
  );
}
