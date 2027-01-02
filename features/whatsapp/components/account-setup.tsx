"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Edit2, Wifi, WifiOff, Shield } from "lucide-react";
import type { WhatsAppAccount } from "../types";
import { bringBackWhatsAppAccount, deleteWhatsAppAccount, fetchRemovedWhatsAppAccounts } from "../api";
import { RemoveChannelDialog, RemovedChannels } from "@/components/ui/channel-guard";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type Props = {
  accounts: WhatsAppAccount[];
  onRefresh: () => void;
  onAdd: () => void;
  onEdit: (account: WhatsAppAccount) => void;
  /** only the Super Admin removes a number or brings it back */
  isSuperAdmin: boolean;
};

const SCOPE_KEY: Record<string, string> = {
  super_admin: "wa.scope_super_admin",
  country: "wa.scope_country",
  country_branch: "wa.scope_country_branch",
  city_branch: "wa.scope_city_branch"
};
const SCOPE_FALLBACK: Record<string, string> = {
  super_admin: "Global (Super Admin)",
  country: "Country Level",
  country_branch: "Country Branch",
  city_branch: "City Branch"
};

function ScopeTag({ scope, tt }: { scope: string; tt: (k: string, f: string) => string }) {
  const colors: Record<string, string> = {
    super_admin: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    country: "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400",
    country_branch: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400",
    city_branch: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${colors[scope] ?? ""}`}>
      {tt(SCOPE_KEY[scope] ?? scope, SCOPE_FALLBACK[scope] ?? scope)}
    </span>
  );
}

export function AccountSetup({ accounts, onRefresh, onAdd, onEdit, isSuperAdmin }: Props) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [removing, setRemoving] = useState<WhatsAppAccount | null>(null);
  const [removed, setRemoved] = useState<{ id: string; displayName: string; phoneNumber: string }[]>([]);
  const [failed, setFailed] = useState(false);

  const loadRemoved = useCallback(() => {
    if (isSuperAdmin) fetchRemovedWhatsAppAccounts().then(setRemoved).catch(() => setRemoved([]));
  }, [isSuperAdmin]);
  useEffect(loadRemoved, [loadRemoved]);

  async function run(work: () => Promise<unknown>) {
    setFailed(false);
    try { await work(); } catch { setFailed(true); }
    onRefresh();
    loadRemoved();
  }

  return (
    <div className="space-y-4">
      {failed && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{tt("meta.failed", "That did not work. Please try again.")}</p>}
      {removing && (
        <RemoveChannelDialog value={removing.phoneNumber} onCancel={() => setRemoving(null)} onRemove={async (typed) => { await run(() => deleteWhatsAppAccount(removing.id, typed)); setRemoving(null); }} />
      )}
      <RemovedChannels rows={removed.map((r) => ({ id: r.id, value: r.phoneNumber, name: r.displayName }))} onBringBack={(id) => run(() => bringBackWhatsAppAccount(id))} />
      {/* Add button */}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{tt("wa.acct_title", "Connected WhatsApp Accounts")}</h2>
          <p className="text-xs text-muted-foreground">{tt("wa.acct_subtitle", "Manage WhatsApp Business numbers linked to this ERP")}</p>
        </div>
        {accounts.length > 0 && (
          <button
            onClick={onAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[#20ba59] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            {tt("wa.connect_account", "Connect Account")}
          </button>
        )}
      </div>

      {/* Official API notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-800/40 dark:bg-blue-900/20">
        <Shield className="h-4 w-4 flex-shrink-0 text-blue-600 mt-0.5 dark:text-blue-400" />
        <div className="text-xs">
          <p className="font-semibold text-blue-800 dark:text-blue-300">{tt("wa.biz_platform", "Official WhatsApp Business Platform")}</p>
          <p className="mt-0.5 text-blue-700 dark:text-blue-400">
            {tt("wa.biz_platform_desc", "This ERP uses the official Meta WhatsApp Cloud API. Numbers are verified through Meta's Business Manager and will never be blocked.")}
          </p>
        </div>
      </div>

      {/* Account list */}
      {accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Wifi className="h-6 w-6 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{tt("wa.no_accounts", "No WhatsApp accounts connected")}</p>
            <p className="mt-1 text-xs text-muted-foreground">{tt("wa.no_accounts_desc", "Connect your first WhatsApp Business number to start messaging")}</p>
          </div>
          <button
            onClick={onAdd}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#20ba59] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            {tt("wa.connect_account", "Connect Account")}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((account) => (
            <div
              key={account.id}
              className="flex flex-wrap items-start justify-between rounded-xl border border-border bg-card p-4 shadow-sm gap-x-2"
            >
              <div className="flex items-start gap-3">
                {/* Status indicator */}
                <div className={`mt-1 flex h-8 w-8 items-center justify-center rounded-full ${account.isActive ? "bg-[#25D366]/15" : "bg-muted"}`}>
                  {account.isActive
                    ? <Wifi className="h-4 w-4 text-[#25D366]" />
                    : <WifiOff className="h-4 w-4 text-muted-foreground" />
                  }
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{account.displayName}</p>
                    {account.isDefault && (
                      <span className="rounded-full bg-[#25D366]/10 px-1.5 py-px text-[11px] font-medium text-[#25D366]">{tt("wa.default_badge", "Default")}</span>
                    )}
                    {!account.isActive && (
                      <span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-medium text-muted-foreground">{tt("common.inactive", "Inactive")}</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{account.phoneNumber}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <ScopeTag scope={account.scope} tt={tt} />
                    {account.country && (
                      <span className="text-[11px] text-muted-foreground">{account.country.name}</span>
                    )}
                    {account.cityBranch && (
                      <span className="text-[11px] text-muted-foreground">{account.cityBranch.cityName} — {account.cityBranch.name}</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground/60">
                    Phone ID: {account.phoneNumberId}
                    {account.webhookRegistered && " · Webhook ✓"}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onEdit(account)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  title={tt("common.edit", "Edit")}
                >
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
                {isSuperAdmin && (
                  <button
                    onClick={() => setRemoving(account)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                    title={tt("wa.disconnect", "Disconnect")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
