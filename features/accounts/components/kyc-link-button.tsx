"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Link2, Loader2, MessageCircle, X } from "lucide-react";
import { apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/** Makes the link a customer opens (without a login) to fill in their company, bank, personal and warehouse details. */
export function KycLinkButton({ accountId, lang, className }: { accountId: string; lang: SupportedLanguage; className?: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const title = t(lang, "kycs.send_link", "Customer form link");

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<{ publicUrl: string }>("/api/erp/general-office/share-links", { formType: "account_kyc", accountId, expiryHours: 720 });
      setLink(res.publicUrl);
      setCopied(false);
    } catch (e: any) {
      setError(e?.message || title);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // a plain http address has no clipboard API
      const area = document.createElement("textarea");
      area.value = link;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        data-testid="kyc-link-button"
        className={className ?? "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
        {title}
      </button>
      {error ? <span role="alert" className="text-xs font-semibold text-rose-700">{error}</span> : null}
      {/* on the body so it sits above the popup the button may live in */}
      {link ? createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) setLink(null); }}>
          <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 text-start text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-base font-bold"><Link2 className="h-5 w-5 text-blue-600" />{title}</h3>
              <button type="button" onClick={() => setLink(null)} aria-label={t(lang, "common.close", "Close")} className="text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{t(lang, "kycs.send_link_hint", "Send this link to the customer. They can fill in their company, bank, personal and warehouse details without a login.")}</p>
            <p dir="ltr" data-testid="kyc-link-url" className="select-all break-all rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800">{link}</p>
            <div className="flex gap-3">
              <button type="button" onClick={() => void copy()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? t(lang, "common.copied", "Copied!") : t(lang, "kycs.copy_link", "Copy Link")}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noopener noreferrer" className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700">
                <MessageCircle className="h-4 w-4" />{t(lang, "kycs.send_whatsapp", "Send via WhatsApp")}
              </a>
            </div>
            <p className="text-center text-xs text-slate-500">{t(lang, "kycs.link_expires", "Link expires")}: 30 {t(lang, "common.days", "days")}</p>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
