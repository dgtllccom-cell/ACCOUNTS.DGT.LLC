"use client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Mail,
  Users,
  ShieldCheck,
  KeyRound,
  Inbox,
  Clock,
  LucideIcon,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { MailNavTabs } from "./mail-nav-tabs";

import { DemoTopBar } from "@/components/design/demo-kit";
export interface MailPageHeaderProps {
  title: string;
  description: string;
  lastUpdated?: string;
  lastHealthCheck?: string;
  icon?: LucideIcon;
  mainAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export function MailPageHeader({
  title,
  description,
  lastUpdated,
  lastHealthCheck,
  icon: Icon = Mail,
  mainAction,
  secondaryAction,
  className,
}: MailPageHeaderProps) {
  const pathname = usePathname();
  const lang = useActiveLanguage();

  // the pages start with the English placeholder "Just now" until their first refresh: show it in the selected language
  const rawTimestamp = lastHealthCheck || lastUpdated || "Just now";
  const timestampDisplay = rawTimestamp === "Just now" ? translateHeader(lang, "Just now") : rawTimestamp;

  return (
    <DemoTopBar
      className={className}
      icon={<Icon />}
      title={title}
      chips={["DGT Mail Enterprise"]}
      below={
        <>
          <p className="m-0 w-full max-w-3xl text-xs font-medium text-indigo-100">
            {description}
            <span className="ms-2 inline-flex items-center gap-1 text-[11px] text-indigo-200">
              <Clock className="h-3 w-3" />
              <span>Last Updated / Health Check:</span>
              <strong className="font-semibold text-white">{timestampDisplay}</strong>
            </span>
          </p>
          <MailNavTabs onBar className="py-0" />
        </>
      }
    >
      {secondaryAction}
      {mainAction}
    </DemoTopBar>
  );
}
