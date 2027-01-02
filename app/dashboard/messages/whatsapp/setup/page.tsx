"use client";

import { useState, useCallback, useEffect } from "react";
import { ArrowLeft, Loader2, MessageSquare } from "lucide-react";
import Link from "next/link";
import { MobileAppLinkCard } from "@/features/mobile-messages/components/mobile-app-link-card";
import { AccountSetup } from "@/features/whatsapp/components/account-setup";
import { fetchWhatsAppAccounts, createWhatsAppAccount } from "@/features/whatsapp/api";
import type { WhatsAppAccount } from "@/features/whatsapp/types";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
const tw = (lang: string, key: string, fallback: string) => t(lang, key as never, fallback);

type BranchOption = { id: string; name: string };

type ConnectFormData = {
  scope: string;
  cityBranchId: string;
  displayName: string;
  phoneNumber: string;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
};

function ConnectAccountModal({ branches, isSuperAdmin, onClose, onSave }: { branches: BranchOption[]; isSuperAdmin: boolean; onClose: () => void; onSave: (data: ConnectFormData) => Promise<void> }) {
  const lang = useActiveLanguage();
  const [form, setForm] = useState<ConnectFormData>({
    scope: "city_branch",
    cityBranchId: branches.length === 1 ? branches[0].id : "",
    displayName: "",
    phoneNumber: "",
    phoneNumberId: "",
    wabaId: "",
    accessToken: ""
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(field: keyof ConnectFormData, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tw(lang, "wa.err_connect", "Failed to connect account"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-card shadow-2xl border border-border">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">{tw(lang, "wa.connect_title", "Connect WhatsApp Business Account")}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tw(lang, "wa.connect_hint", "You'll need your Meta WhatsApp Cloud API credentials")}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 p-5">
          {/* Scope */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-foreground">{tw(lang, "wa.account_scope", "Account Scope")}</label>
            <select
              value={form.scope}
              onChange={(e) => update("scope", e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
            >
              <option value="city_branch">{tw(lang, "wa.scope_city_branch", "City Branch")}</option>
              {isSuperAdmin && <option value="super_admin">{tw(lang, "wa.scope_global", "Global (Super Admin)")}</option>}
            </select>
          </div>

          {form.scope === "city_branch" && (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-foreground">{tw(lang, "wa.scope_city_branch", "City Branch")}</label>
              <select
                value={form.cityBranchId}
                onChange={(e) => update("cityBranchId", e.target.value)}
                required
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {[
            { field: "displayName", label: tw(lang, "wa.f_display_name", "Display Name"), placeholder: tw(lang, "wa.f_display_name_ph", "e.g. Branch WhatsApp") },
            { field: "phoneNumber", label: tw(lang, "wa.f_phone", "Phone Number (E.164)"), placeholder: "+000000000000" },
            { field: "phoneNumberId", label: tw(lang, "wa.f_phone_id", "Phone Number ID (from Meta)"), placeholder: "1234567890" },
            { field: "wabaId", label: tw(lang, "wa.f_waba_id", "WhatsApp Business Account ID"), placeholder: "1234567890" },
            { field: "accessToken", label: tw(lang, "wa.f_token", "Permanent System User Access Token"), placeholder: "EAA..." }
          ].map(({ field, label, placeholder }) => (
            <div key={field}>
              <label className="mb-1 block text-[11px] font-medium text-foreground">{label}</label>
              <input
                type={field === "accessToken" ? "password" : "text"}
                value={form[field as keyof ConnectFormData]}
                onChange={(e) => update(field as keyof ConnectFormData, e.target.value)}
                placeholder={placeholder}
                required
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#25D366]/40"
              />
            </div>
          ))}

          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-accent transition-colors"
            >
              {tw(lang, "common.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-xs font-medium text-white hover:bg-[#20ba59] transition-colors disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-3 w-3 animate-spin" />}
              {tw(lang, "wa.connect_account", "Connect Account")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function WhatsAppSetupPage() {
  const lang = useActiveLanguage();
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [canConnect, setCanConnect] = useState<boolean | null>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/erp/auth/session");
        const json = await res.json();
        const data = json.data || json;
        const isSup = Boolean(
          data?.isSuperAdmin ||
          data?.scopes?.isSuperAdmin ||
          data?.roles?.includes("super_admin") ||
          data?.role === "super_admin"
        );
        const allowed = isSup || Boolean(data?.permissions?.includes("whatsapp:delete"));
        setIsSuperAdmin(isSup);
        setCanConnect(allowed);
        if (!allowed) return;
        const list = await fetch("/api/branch-management/city-branches").then((r) => r.json()).catch(() => null);
        const rows: any[] = list?.cityBranches ?? [];
        const own: string[] = data?.scopes?.cityBranchIds ?? [];
        // a branch admin is offered only their own branch; the server enforces the same
        const countryWide = isSup || Boolean(data?.roles?.includes("country_admin"));
        const options = rows.filter((b) => countryWide || own.includes(b.id)).map((b) => ({ id: b.id, name: b.name || b.city_name || b.code }));
        const summary = data?.scopes?.summary;
        setBranches(options.length || !summary?.cityBranchId ? options : [{ id: summary.cityBranchId, name: summary.cityBranchName || summary.cityBranchId }]);
      } catch (e) {
        setCanConnect(false);
      }
    }
    checkAuth();
  }, []);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchWhatsAppAccounts();
      setAccounts(data);
    } catch (err) {
      console.error("Failed to load accounts:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canConnect) {
      loadAccounts();
    }
  }, [canConnect, loadAccounts]);

  if (canConnect === false) {
    return (
      <div className="mx-auto max-w-xl py-12 text-center space-y-4">
        <div className="p-4 rounded-2xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-900 font-bold text-sm">
          ⛔ {tw(lang, "wa.admins_only", "Only an administrator can connect a WhatsApp number.")}
        </div>
        <Link href="/dashboard/return-sms-reply" className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">
          {tw(lang, "wa.return_inbox", "Return to Inbox")}
        </Link>
      </div>
    );
  }

  async function handleConnect(data: ConnectFormData) {
    await createWhatsAppAccount(data);
    await loadAccounts();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <DemoTopBar
        icon={<MessageSquare />}
        title={tw(lang, "wa.setup_title", "WhatsApp Account Setup")}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{tw(lang, "wa.setup_desc", "Connect and manage WhatsApp Business numbers for each country and branch. Uses the official Meta WhatsApp Cloud API — numbers are safe from being blocked.")}</p>}
      >
        <Link href="/dashboard/messages/whatsapp" className={demoGhostBtn}>
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          {tw(lang, "wa.back_inbox", "Back to Inbox")}
        </Link>
      </DemoTopBar>

      <MobileAppLinkCard />

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <AccountSetup
          accounts={accounts}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadAccounts}
          onAdd={() => setShowModal(true)}
          onEdit={(account) => {
            /* TODO: open edit modal */
            console.log("Edit:", account.id);
          }}
        />
      )}

      {showModal && (
        <ConnectAccountModal
          branches={branches}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setShowModal(false)}
          onSave={handleConnect}
        />
      )}
    </div>
  );
}
