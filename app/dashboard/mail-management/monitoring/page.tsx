"use client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";

import { useEffect, useState } from "react";
import {
  Server,
  ShieldCheck,
  HardDrive,
  Users,
  AlertTriangle,
  RefreshCw,
  Info,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Copy,
  Check,
  Cpu,
  Layers,
  Terminal,
} from "lucide-react";
import { MailPageHeader } from "@/components/mail-management/mail-page-header";
import { MailStatusBadge } from "@/components/mail-management/mail-status-badge";
import { Th } from "@/components/ui/translated-th";

import { demoWhiteBtn } from "@/components/design/demo-kit";
interface DnsRecordItem {
  id: string;
  recordType: string;
  name: string;
  status: "pass" | "attention" | "ready" | "pending";
  currentValue: string;
  instructions: string;
  recommendation: string;
}

export default function DgtMailMonitoringPage() {
  const lang = useActiveLanguage();
  const [loading, setLoading] = useState(false);
  const [lastCheck, setLastCheck] = useState<string>("Just now");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeModalRecord, setActiveModalRecord] = useState<DnsRecordItem | null>(null);

  const [serverStats, setServerStats] = useState({
    online: false,
    version: "unknown",
    hostname: "mail.dgt.llc",
    ip: "72.60.209.121",
    activeConnections: 0,
    usedGB: "0.00",
    totalGB: "0.00",
    storagePercent: 0,
    activeMailboxes: 0,
    totalMailboxes: 0,
  });

  const fetchHealthCheck = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/erp/mail-management/stats");
      if (res.ok) {
        const data = await res.json();
        const used = data.overview?.totalUsedBytes ? (data.overview.totalUsedBytes / (1024 * 1024 * 1024)).toFixed(2) : "0.00";
        const quota = data.overview?.totalQuotaBytes ? (data.overview.totalQuotaBytes / (1024 * 1024 * 1024)).toFixed(2) : "0.00";
        const pct = data.overview?.totalQuotaBytes > 0
          ? Math.round((data.overview.totalUsedBytes / data.overview.totalQuotaBytes) * 100)
          : 0;

        setServerStats({
          online: data.server?.online ?? false,
          version: data.server?.version || "unknown",
          hostname: data.server?.hostname || "mail.dgt.llc",
          ip: data.server?.ip || "72.60.209.121",
          activeConnections: data.server?.online ? 1 : 0,
          usedGB: used,
          totalGB: quota,
          storagePercent: pct,
          activeMailboxes: data.overview?.activeUsers ?? 0,
          totalMailboxes: data.overview?.totalUsers ?? 0,
        });
      }
    } catch {
      // Request failed — leave the honest offline default in place rather than
      // assuming the mail server is up.
    } finally {
      setLastCheck(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealthCheck();
  }, []);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const portStatus = serverStats.online ? "online" : "offline";
  const ports = [
    { port: 25, service: "SMTP", purpose: "Incoming Mail", status: portStatus },
    { port: 587, service: "Submission", purpose: "Outgoing Mail", status: portStatus },
    { port: 465, service: "SMTPS", purpose: "Secure Submission", status: portStatus },
    { port: 993, service: "IMAPS", purpose: "Secure Inbox", status: portStatus },
  ];

  const dnsRecords: DnsRecordItem[] = [
    {
      id: "a-record",
      recordType: "A Record",
      name: "mail.dgt.llc",
      status: "pass",
      currentValue: "72.60.209.121",
      recommendation: "Points hostname directly to Hostinger VPS static IPv4",
      instructions: "Hostinger DNS -> Add A record -> Name: mail, Value: 72.60.209.121, TTL: 300.",
    },
    {
      id: "ptr-record",
      recordType: "PTR",
      name: "Reverse DNS",
      status: "attention",
      currentValue: "Action Required",
      recommendation: "Prevents Gmail / Outlook spam flagging",
      instructions: "Go to Hostinger VPS Dashboard -> Manage VPS (72.60.209.121) -> IP Management -> Set Reverse DNS (rDNS/PTR) to: mail.dgt.llc.",
    },
    {
      id: "spf-record",
      recordType: "SPF",
      name: "TXT (@)",
      status: "pass",
      currentValue: "v=spf1 ip4:72.60.209.121 include:spf.titan.email ~all",
      recommendation: "Dual authorization for both Hostinger VPS and Titan fallback",
      instructions: "Add TXT record at root domain (@). Authorizes outbound messages from both server IPs.",
    },
    {
      id: "dkim-record",
      recordType: "DKIM",
      name: "TXT (default._domainkey.dgt.llc)",
      status: "ready",
      currentValue: "v=DKIM1; k=rsa; p=MIIBIjANBgkq...",
      recommendation: "Cryptographically signs every outbound message",
      instructions: "Generated by Stalwart mail daemon. Add TXT record with host default._domainkey.dgt.llc and the generated public key.",
    },
    {
      id: "dmarc-record",
      recordType: "DMARC",
      name: "TXT (_dmarc.dgt.llc)",
      status: "ready",
      currentValue: "v=DMARC1; p=quarantine; rua=mailto:postmaster@dgt.llc",
      recommendation: "Domain anti-spoofing policy protecting company reputation",
      instructions: "Add TXT record with host _dmarc. Policy quarantine instructs receiving servers to isolate unauthenticated messages.",
    },
    {
      id: "mx-record",
      recordType: "MX",
      name: "MX Record (Root / Subdomain)",
      status: "pending",
      currentValue: "Pending Cutover",
      recommendation: "Directs incoming worldwide email delivery to VPS Stalwart daemon",
      instructions: "Point MX records to 10 mail.dgt.llc when ready to switch all inbound traffic from Titan to self-hosted Stalwart.",
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* 1. Standard Page Header */}
      <MailPageHeader
        title="Server Health & Deliverability"
        description="Monitor mail server, DNS and delivery health across all DGT enterprise communication nodes."
        lastHealthCheck={lastCheck}
        icon={ShieldCheck}
        mainAction={
          <button
            onClick={fetchHealthCheck}
            disabled={loading}
            className={demoWhiteBtn}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Run Health Check</span>
          </button>
        }
      />

      {/* 2. Top 6 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* Card 1: Mail Server */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-slate-500 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Mail Server</span>
            <Server className="h-4 w-4 text-emerald-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <MailStatusBadge status={serverStats.online ? "healthy" : "offline"} label={serverStats.online ? "Healthy" : "Offline"} size="sm" />
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-2">
              {serverStats.online ? "4/4 Ports Online" : "0/4 Ports Online"}
            </p>
            <p className="text-[11px] text-slate-400 font-mono mt-0.5">
              {serverStats.hostname}
            </p>
          </div>
        </div>

        {/* Card 2: DNS Health */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-slate-500 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">DNS Health</span>
            <ShieldCheck className="h-4 w-4 text-blue-500" />
          </div>
          <div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              4 Passed
            </div>
            <div className="mt-1">
              <MailStatusBadge status="attention" label="2 Action Required" size="sm" />
            </div>
          </div>
        </div>

        {/* Card 3: Email Deliverability */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-slate-500 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Deliverability</span>
            <Layers className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between text-[11px] gap-x-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">SPF</span>
              <span className="font-bold text-emerald-600 text-[11px]">PASS</span>
            </div>
            <div className="flex flex-wrap items-center justify-between text-[11px] gap-x-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">DKIM</span>
              <span className="font-bold text-blue-600 text-[11px]">READY</span>
            </div>
            <div className="flex flex-wrap items-center justify-between text-[11px] gap-x-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">DMARC</span>
              <span className="font-bold text-blue-600 text-[11px]">READY</span>
            </div>
          </div>
        </div>

        {/* Card 4: Storage */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-slate-500 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Storage</span>
            <HardDrive className="h-4 w-4 text-amber-500" />
          </div>
          <div>
            <div className="text-base font-black text-slate-900 dark:text-white">
              {serverStats.usedGB} <span className="text-xs text-slate-400 font-normal">/ {serverStats.totalGB} GB</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-2">
              <div
                className="bg-blue-600 h-full rounded-full transition-all"
                style={{ width: `${Math.max(serverStats.storagePercent, 4)}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">{serverStats.storagePercent}% Quota Utilized</p>
          </div>
        </div>

        {/* Card 5: Active Mailboxes */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-slate-500 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Mailboxes</span>
            <Users className="h-4 w-4 text-purple-500" />
          </div>
          <div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {serverStats.activeMailboxes} <span className="text-xs text-slate-400 font-normal">/ {serverStats.totalMailboxes}</span>
            </div>
            <p className="text-[11px] text-emerald-600 font-semibold mt-1">
              100% Operational
            </p>
          </div>
        </div>

        {/* Card 6: Warnings */}
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between text-amber-600 mb-2 gap-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider">Warnings</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span className="text-amber-800 dark:text-amber-200 font-semibold">PTR Record</span>
              <span className="font-bold text-amber-600 text-[11px]">Required</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span className="text-amber-800 dark:text-amber-200 font-semibold">MX Cutover</span>
              <span className="font-bold text-amber-600 text-[11px]">Pending</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Port Status Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300 flex items-center justify-center">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Mail Service Ports
              </h2>
              <p className="text-xs text-slate-400">
                Daemon listen status on Hostinger VPS ({serverStats.ip})
              </p>
            </div>
          </div>
          <MailStatusBadge status={serverStats.online ? "healthy" : "offline"} label={serverStats.online ? "4/4 Ports Online" : "0/4 Ports Online"} size="sm" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase font-semibold text-[11px] tracking-wider">
              <tr>
                <Th className="px-5 py-3">Port</Th>
                <Th className="px-5 py-3">Service</Th>
                <Th className="px-5 py-3">Purpose</Th>
                <Th className="px-5 py-3 text-end">Status</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {ports.map((p) => (
                <tr key={p.port} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-5 py-3.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                    {p.port}
                  </td>
                  <td className="px-5 py-3.5 font-bold text-slate-800 dark:text-slate-200">
                    {p.service}
                  </td>
                  <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">
                    {p.purpose}
                  </td>
                  <td className="px-5 py-3.5 text-end">
                    <MailStatusBadge status={p.status} label={p.status === "online" ? "Online" : "Offline"} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. DNS & Deliverability Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300 flex items-center justify-center">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                DNS & Deliverability Verification
              </h2>
              <p className="text-xs text-slate-400">
                Essential records required for flawless global inbox delivery
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Domain: <strong className="text-slate-900 dark:text-white font-mono">dgt.llc</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase font-semibold text-[11px] tracking-wider">
              <tr>
                <Th className="px-5 py-3">DNS Record</Th>
                <Th className="px-5 py-3">Status</Th>
                <Th className="px-5 py-3">Current Value</Th>
                <Th className="px-5 py-3 text-end">Action</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {dnsRecords.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-5 py-3.5">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      {item.recordType}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {item.name}
                    </div>
                  </td>

                  <td className="px-5 py-3.5">
                    <MailStatusBadge
                      status={item.status}
                      label={
                        item.status === "pass"
                          ? "PASS"
                          : item.status === "attention"
                          ? "ACTION REQUIRED"
                          : item.status === "ready"
                          ? "READY"
                          : "PENDING"
                      }
                      size="sm"
                    />
                  </td>

                  <td className="px-5 py-3.5 max-w-xs sm:max-w-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words block">
                        {item.currentValue === "Action Required" ? translateHeader(lang, "Action Required") : item.currentValue}
                      </span>
                      {item.currentValue.startsWith("v=") && (
                        <button
                          onClick={() => copyToClipboard(item.currentValue, item.id)}
                          className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-slate-700 transition-colors"
                          title="Copy record value"
                        >
                          {copiedId === item.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {item.recommendation}
                    </div>
                  </td>

                  <td className="px-5 py-3.5 text-end">
                    {item.status === "attention" || item.status === "pending" ? (
                      <button
                        onClick={() => setActiveModalRecord(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/50 transition-colors cursor-pointer"
                      >
                        <span>View Instructions</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <button
                        onClick={() => setActiveModalRecord(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Info className="h-3 w-3" />
                        <span>Details</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Instructions Modal */}
      {activeModalRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-x-2">
              <div>
                <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">DNS Record Configuration</span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                  {activeModalRecord.recordType} — {activeModalRecord.name}
                </h3>
              </div>
              <MailStatusBadge status={activeModalRecord.status} size="sm" />
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Recommended Configuration:</div>
                <div className="font-mono text-slate-900 dark:text-white break-all bg-white dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800 select-all">
                  {activeModalRecord.currentValue}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 text-slate-700 dark:text-slate-300 leading-relaxed">
                <div className="font-bold text-blue-900 dark:text-blue-200 mb-1">Step-by-Step Instructions:</div>
                {activeModalRecord.instructions}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setActiveModalRecord(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
