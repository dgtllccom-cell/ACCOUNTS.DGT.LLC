"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Mail,
  Users,
  Server,
  ShieldCheck,
  HardDrive,
  RefreshCw,
  Plus,
  ArrowRight,
  Inbox,
  AlertTriangle,
  KeyRound,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { MailPageHeader } from "@/components/mail-management/mail-page-header";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t, type UiKey } from "@/lib/i18n/ui";
import { MailStatusBadge } from "@/components/mail-management/mail-status-badge";

import { demoGhostBtn, demoNewBtn, DemoCard, DemoBigFigure, DemoBar, DemoRows, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsBox } from "@/features/reports/components/demo-page-parts";
interface MailStats {
  overview: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalUsedBytes: number;
    totalQuotaBytes: number;
    quotaWarningsCount: number;
    totalMessages: number;
  };
  server: {
    online: boolean;
    version: string;
    hostname: string;
    ip: string;
    totalMailboxes: number;
    storageUsedBytes: number;
    inboundQueueCount: number;
    outboundQueueCount: number;
    blockedSpamCount: number;
    ports: {
      smtp: number;
      smtps: number;
      submission: number;
      imaps: number;
    };
  };
}

export default function DgtMailManagementOverviewPage() {
  const mailLang = useActiveLanguage();
  const tm = (key: UiKey, fallback: string) => t(mailLang, key, fallback);
  const [stats, setStats] = useState<MailStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("Just now");

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/erp/mail-management/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } finally {
      setLastUpdated(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const usedGB = stats ? (stats.overview.totalUsedBytes / (1024 * 1024 * 1024)).toFixed(2) : "0.00";
  const quotaGB = stats ? (stats.overview.totalQuotaBytes / (1024 * 1024 * 1024)).toFixed(2) : "0.00";
  const storagePercent =
    stats && stats.overview.totalQuotaBytes > 0
      ? Math.round((stats.overview.totalUsedBytes / stats.overview.totalQuotaBytes) * 100)
      : 2;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* 1. Standard Page Header */}
      <MailPageHeader
        title="DGT Mail Management & Control Hub"
        description="Centralized administration for enterprise mailboxes, server health, storage quotas, and communication infrastructure."
        lastUpdated={lastUpdated}
        icon={Mail}
        secondaryAction={
          <button
            onClick={fetchStats}
            disabled={loading}
            className={demoGhostBtn}
            title="Refresh statistics"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
        mainAction={
          <Link
            href="/mail/register"
            target="_blank"
            className={demoNewBtn}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Mailbox</span>
          </Link>
        }
      />

      <DemoCardsBox four>
        <DemoCard title={tm("mailm.kpi_mailbox_accounts", "Mailbox Accounts")} icon={<Users />} color={DEMO_CARD_COLORS[0]}>
          <DemoBigFigure
            value={<>{stats?.overview?.activeUsers ?? 0}<small className="ms-1 font-sans text-xs font-normal text-slate-400">/ {stats?.overview?.totalUsers ?? 0} active</small></>}
          />
          <div className="flex items-center gap-2">
            <MailStatusBadge
              status={(stats?.overview?.totalUsers ?? 0) > 0 && stats?.overview?.activeUsers === stats?.overview?.totalUsers ? "active" : "pending"}
              label={`${stats?.overview?.totalUsers ? Math.round(((stats?.overview?.activeUsers ?? 0) / stats.overview.totalUsers) * 100) : 0}% Active`}
              size="sm"
            />
            <span className="text-[11px] text-slate-400">@dgt.llc</span>
          </div>
        </DemoCard>
        <DemoCard title={tm("mailm.kpi_storage_used", "Storage Used")} icon={<HardDrive />} color={DEMO_CARD_COLORS[1]}>
          <DemoBigFigure value={<>{usedGB} <small className="font-sans text-xs font-normal text-slate-400">/ {quotaGB} GB</small></>} />
          <DemoBar pct={Math.max(storagePercent, 3)} a="#2563eb" b="#e2e8f0" />
        </DemoCard>
        <DemoCard title={tm("mailm.kpi_server_health", "Server Health")} icon={<Server />} color={DEMO_CARD_COLORS[2]}>
          <MailStatusBadge status="healthy" label={tm("mailm.online_healthy", "Online & Healthy")} size="sm" />
          <DemoRows rows={[
            ["Stalwart v0.8.0", "4/4 Ports"],
            ["Hostinger VPS", <span key="ip" className="font-mono">72.60.209.121</span>],
          ]} />
        </DemoCard>
        <DemoCard title={tm("mailm.kpi_deliverability", "Deliverability")} icon={<ShieldCheck />} color={DEMO_CARD_COLORS[3]}>
          <DemoRows rows={[
            ["SPF", <span key="spf" className="text-emerald-700">PASS</span>],
            ["DKIM", <span key="dkim" className="text-blue-700">READY</span>],
            ["DMARC", "Quarantine"],
            ["PTR", <span key="ptr" className="text-amber-600">Pending</span>],
          ]} />
        </DemoCard>
      </DemoCardsBox>

      {/* 3. Operational Hub Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Section 1: Mailboxes & Users */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Mailbox Users & Quotas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                View all registered @dgt.llc accounts, customize per-user storage allocation, and toggle account suspension.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/mail-management/users"
            className="mt-6 inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
          >
            <span>Open User Directory</span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>

        {/* Section 2: Server Health & Deliverability */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Server Health & DNS Verification
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Check port daemon listen states (25, 587, 465, 993), verify SPF/DKIM/DMARC/PTR records, and diagnose delivery.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/mail-management/monitoring"
            className="mt-6 inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
          >
            <span>View Server Diagnostics</span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>

        {/* Section 3: Mailbox Credentials */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-3">
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-300 flex items-center justify-center">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Connection Credentials & Passwords
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Directly manage IMAP/SMTP passwords for each account, test live connections, and assign mailboxes to branch staff.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/dgt-mail-management"
            className="mt-6 inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
          >
            <span>Manage Credentials</span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>
      </div>
    </div>
  );
}
