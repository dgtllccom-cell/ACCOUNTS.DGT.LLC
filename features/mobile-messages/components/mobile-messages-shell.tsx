"use client";

import { useEffect, useState } from "react";
import { Download, LogOut, Mail, MessageCircle, MessagesSquare } from "lucide-react";
import type { ErpSession } from "@/lib/auth/session";
import { WhatsAppInbox } from "@/features/whatsapp/components/whatsapp-inbox";
import { EmailWorkspace } from "@/features/email/components/email-workspace";
import { DGT_CHAT_TOGGLE, DgtConnectWidget } from "@/features/dgt-connect/dgt-connect-widget";
import { t } from "@/lib/i18n/ui";

const tt = (lang: string, key: string, fallback: string) => t(lang, key as never, fallback);

/** What Chrome and Edge give a page that can be installed (phone and computer). */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Tab = "whatsapp" | "email";

/** The small phone app: a top bar, either WhatsApp or Email, and two tabs at the bottom. */
export function MobileMessagesShell({ session, lang, canWhatsApp }: { session: ErpSession; lang: string; canWhatsApp: boolean }) {
  const [tab, setTab] = useState<Tab>(canWhatsApp ? "whatsapp" : "email");
  const [showInstall, setShowInstall] = useState(false);
  // read after the page has loaded: the server does not know the phone, and its guess ("Android") stayed on iPhones
  const [isIos, setIsIos] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const rtl = ["ar", "ur", "fa", "ps"].includes(lang);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    setShowInstall(!standalone && localStorage.getItem("mm-install-hidden") !== "1");
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent)));
    const ready = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    const done = () => { setInstall(null); setShowInstall(false); };
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", ready); window.removeEventListener("appinstalled", done); };
  }, []);

  async function installNow() {
    await install?.prompt();
    await install?.userChoice;
    setInstall(null);
  }

  async function signOut() {
    await fetch("/api/erp/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/m/messages/login";
  }

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="flex h-[100dvh] w-full max-w-[100vw] flex-col overflow-x-hidden">
      <header className="flex items-center justify-between bg-slate-900 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white">
        <span className="text-base font-semibold">{tt(lang, "mm.title", "Messages")}</span>
        {install ? (
          <button type="button" data-testid="install-app" onClick={installNow} className="ms-auto flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold">
            <Download className="h-4 w-4" />
            {tt(lang, "mm.install_now", "Install")}
          </button>
        ) : null}
        <button type="button" onClick={signOut} aria-label={tt(lang, "mm.signout", "Sign out")} className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm">
          <LogOut className="h-4 w-4" />
          {tt(lang, "mm.signout", "Sign out")}
        </button>
      </header>

      {showInstall && !install ? (
        <div className="flex items-start justify-between gap-3 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span>
            <strong>{tt(lang, "mm.install_title", "Add to home screen")}: </strong>
            {isIos ? tt(lang, "mm.install_ios", "iPhone: tap Share, then Add to Home Screen.") : tt(lang, "mm.install_android", "Android: tap the browser menu, then Install app.")}
          </span>
          <button
            type="button"
            aria-label="OK"
            onClick={() => {
              localStorage.setItem("mm-install-hidden", "1");
              setShowInstall(false);
            }}
            className="shrink-0 px-2 text-base"
          >
            ×
          </button>
        </div>
      ) : null}

      <main className="min-h-0 flex-1 overflow-y-auto">
        {tab === "whatsapp" && canWhatsApp ? (
          <WhatsAppInbox session={session} fill />
        ) : tab === "whatsapp" ? (
          <p className="p-6 text-sm">{tt(lang, "mm.no_access", "Your account can't open WhatsApp here.")}</p>
        ) : (
          <div className="p-2">
            <EmailWorkspace session={session} />
          </div>
        )}
      </main>

      <nav className="grid grid-cols-3 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            ["whatsapp", MessageCircle, tt(lang, "mm.whatsapp", "WhatsApp")],
            ["email", Mail, tt(lang, "mm.email", "Email")],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${tab === id ? "text-emerald-600" : "text-slate-500"}`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
        <button type="button" data-testid="team-chat" onClick={() => window.dispatchEvent(new Event(DGT_CHAT_TOGGLE))} className="relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-slate-500">
          <MessagesSquare className="h-5 w-5" />
          {tt(lang, "dgtc.title", "DGT Connect")}
          {chatUnread > 0 && <span className="absolute end-1/4 top-1 min-w-5 rounded-full bg-rose-500 px-1 text-center text-[11px] font-bold text-white">{chatUnread}</span>}
        </button>
      </nav>

      {/* chat between ERP users, same as in the big ERP */}
      <DgtConnectWidget currentUserId={session.userId} ownButton onUnread={setChatUnread} />
    </div>
  );
}
