"use client";

import { useState, useCallback, useEffect } from "react";
import { outsideWhatsAppLink, takeHandover, type WhatsAppHandover } from "@/lib/whatsapp/in-app-chat";
import { MessageSquare, RefreshCw, Settings, Plus, Users, BookUser } from "lucide-react";
import type { DirectoryRow } from "@/lib/whatsapp/directory";
import { BroadcastDialog } from "./broadcast-dialog";
import { AccountCardsDialog } from "./account-cards-dialog";
import Link from "next/link";
import { ConversationList } from "./conversation-list";
import { ChatPanel } from "./chat-panel";
import { ContactPanel } from "./contact-panel";
import { useConversations } from "../hooks/use-conversations";
import { useMessages } from "../hooks/use-messages";
import { useWhatsAppRealtime } from "../hooks/use-realtime";
import { sendProblem } from "../utils/send-problem";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import { fetchWhatsAppAccounts, startNewConversation } from "../api";
import type { WhatsAppAccount, WhatsAppConversation } from "../types";
import type { ErpSession } from "@/lib/auth/session";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { DemoTopBar } from "@/components/design/demo-kit";

type Props = {
  session: ErpSession;
  /** Fill the parent's height (used by the phone app) instead of the dashboard's viewport-based height. */
  fill?: boolean;
};

export function WhatsAppInbox({ session, fill }: Props) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showContact, setShowContact] = useState(false);
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [noNumber, setNoNumber] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastRecipients, setBroadcastRecipients] = useState<DirectoryRow[] | undefined>();
  const [accountsOpen, setAccountsOpen] = useState(false);

  useEffect(() => {
    fetchWhatsAppAccounts()
      .then((list) => { setAccounts(list); setNoNumber(!list.some((a) => a.isActive)); })
      .catch((err) => console.error("Error loading accounts:", err));
  }, []);

  const [chatError, setChatError] = useState<string | null>(null);
  /** What a WhatsApp link elsewhere in the ERP handed over: the message waits here until a chat takes it */
  const [handover, setHandover] = useState<WhatsAppHandover | null>(null);

  // New Chat opens the account list (name + account number); a chat started from an account carries its name.
  async function handleNewChat(phone: string, name?: string) {
    if (!phone) return;
    setChatError(null);
    try {
      const res = await startNewConversation(phone, name);
      setActiveConversationId(res.conversationId);
      refreshConversations();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const known = sendProblem(null, code);
      if (known) { setChatError(tt(...known)); return; }
      setChatError(code === "NO_WHATSAPP_NUMBER"
        ? tt("wai.no_number", "No WhatsApp Business number is connected yet, so messages cannot be sent. Open WhatsApp Setup → Connect Account.")
        : err instanceof Error ? err.message : tt("wai.start_failed", "Could not start the chat."));
    }
  }

  const {
    conversations,
    filters,
    isLoading: convLoading,
    applyFilters,
    refresh: refreshConversations,
    refreshQuietly,
    setConversations
  } = useConversations({ status: "all", limit: 25 });

  // Opened from an account's WhatsApp icon (?phone=...): start/open that chat inside the ERP, once.
  const [phoneParamHandled, setPhoneParamHandled] = useState(false);
  useEffect(() => {
    if (phoneParamHandled || typeof window === "undefined") return;
    setPhoneParamHandled(true);
    const params = new URLSearchParams(window.location.search);
    const phone = params.get("phone")?.trim();
    const name = params.get("name")?.trim().slice(0, 200) || undefined;
    const conversation = params.get("conversation");
    if (conversation) setActiveConversationId(conversation);
    const given = takeHandover();
    if (given && (given.phone || given.text)) setHandover(given);
    if (phone || given?.phone) void handleNewChat(phone || given!.phone, name);
    else if (given?.text) setAccountsOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneParamHandled]);

  const {
    messages,
    detail,
    isLoading: msgLoading,
    isSending,
    error: msgError,
    send,
    sendAttachment,
    loadMore,
    refresh: refreshMessages
  } = useMessages(activeConversationId);

  // The list and the open chat look for news by themselves, so nobody has to press Refresh.
  useLiveRefresh(() => { void refreshQuietly(); void refreshMessages(); });

  // Live updates via Supabase Realtime
  const handleNewMessage = useCallback(
    (conversationId: string) => {
      // Update unread count in conversation list optimistically
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? { ...c, unreadCount: c.id === activeConversationId ? 0 : c.unreadCount + 1 }
            : c
        )
      );
      // If active conversation, reload messages
      if (conversationId === activeConversationId) {
        // Trigger refresh via key change is handled by useMessages's useEffect
        refreshConversations();
      } else {
        refreshConversations();
      }
    },
    [activeConversationId, setConversations, refreshConversations]
  );

  useWhatsAppRealtime({
    onNewMessage: handleNewMessage,
    onConversationUpdate: () => refreshConversations(),
    cityBranchIds: session.cityBranchIds
  });

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const openCount = conversations.filter((c) => c.status === "open").length;

  const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366]/20 transition-colors";
  const plainBtn = "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors";
  const barBtn = "inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-white/30 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer";
  const renderActions = (onBar: boolean) => (
    <>
      <button onClick={() => setAccountsOpen(true)} title={tt("wai.new_chat", "New Chat")} aria-label={tt("wai.new_chat", "New Chat")} className={onBar ? barBtn : iconBtn}>
        <Plus className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => setAccountsOpen(true)} title={tt("wa.acc_title", "Accounts")} aria-label={tt("wa.acc_title", "Accounts")} className={onBar ? barBtn : iconBtn}>
        <BookUser className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => { setBroadcastRecipients(undefined); setBroadcastOpen(true); }} title={tt("wa.bc_title", "Send to many")} aria-label={tt("wa.bc_title", "Send to many")} className={onBar ? barBtn : iconBtn}>
        <Users className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => refreshConversations()} title={tt("common.refresh", "Refresh")} aria-label={tt("common.refresh", "Refresh")} className={onBar ? barBtn : plainBtn}>
        <RefreshCw className={`h-3.5 w-3.5 ${convLoading ? "animate-spin" : ""}`} />
      </button>
      <Link href="/dashboard/messages/whatsapp/setup" title={tt("wai.manage_accounts", "Manage WhatsApp Accounts")} aria-label={tt("wai.manage_accounts", "Manage WhatsApp Accounts")} className={onBar ? barBtn : plainBtn}>
        <Settings className="h-3.5 w-3.5" />
      </Link>
    </>
  );

  return (
    <div className={fill ? "h-full" : "space-y-3"}>
    {!fill ? (
      <DemoTopBar
        icon={<MessageSquare />}
        title={tt("wa.inbox_title", "WhatsApp Inbox")}
        chips={[`${openCount} ${tt("wa.open", "open")}`]}
      >
        {renderActions(true)}
      </DemoTopBar>
    ) : null}
    <div className={`relative flex ${fill ? "h-full" : "h-[calc(100vh-11rem)] min-h-[520px]"} overflow-hidden rounded-lg border border-border/50 bg-[hsl(var(--background))]`}>
      {/* ── Left Panel: Conversation List (phones: the whole width until a conversation is opened) ── */}
      <div className={`${activeConversationId ? "hidden md:flex" : "flex"} w-full md:w-[320px] flex-shrink-0 flex-col border-e border-border/50 bg-card/80 backdrop-blur-sm`}>
        {/* Header (phone app only — the dashboard shows the kit's top bar above the panels) */}
        {fill ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#25D366]/15">
              <MessageSquare className="h-4 w-4 text-[#25D366]" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-foreground">{tt("wa.inbox_title", "WhatsApp Inbox")}</h1>
              <p className="text-[11px] text-muted-foreground">
                {openCount} {tt("wa.open", "open")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">{renderActions(false)}</div>
        </div>
        ) : null}

        {noNumber && !chatError ? (
          <div role="alert" data-testid="wa-no-number" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {tt("wai.no_number", "No WhatsApp Business number is connected yet, so messages cannot be sent. Open WhatsApp Setup → Connect Account.")}{" "}
            <Link href="/dashboard/messages/whatsapp/setup" className="underline">{tt("wai.open_setup", "Open setup")}</Link>
          </div>
        ) : null}
        {chatError ? (
          <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {chatError}{" "}
            <Link href="/dashboard/messages/whatsapp/setup" className="font-semibold underline">{tt("wai.open_setup", "Open setup")}</Link>
            {handover ? <>{" · "}<a data-whatsapp-outside href={outsideWhatsAppLink(handover)} target="_blank" rel="noreferrer" className="font-semibold underline">{tt("wai.open_outside", "Open in WhatsApp website")}</a></> : null}
          </div>
        ) : null}
        {handover?.text && !activeConversationId ? (
          <div data-testid="wa-message-ready" className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <b>{tt("wai.message_ready", "Your message is ready. Choose a chat to send it.")}</b>
            <p className="m-0 mt-1 line-clamp-3 whitespace-pre-line">{handover.text}</p>
          </div>
        ) : null}
        <ConversationList
          conversations={conversations}
          activeId={activeConversationId}
          filters={filters}
          isLoading={convLoading}
          onSelect={(id) => setActiveConversationId(id)}
          onFilterChange={applyFilters}
          session={session}
          accounts={accounts}
        />
      </div>

      {/* ── Center Panel: Chat ── */}
      <div className={`${activeConversationId ? "flex" : "hidden md:flex"} flex-1 flex-col min-w-0`}>
        {activeConversationId && detail ? (
          <ChatPanel
            conversation={activeConversation}
            detail={detail}
            messages={messages}
            isLoading={msgLoading}
            isSending={isSending}
            error={msgError}
            initialText={handover?.text}
            onSend={async (payload) => { await send(payload); setHandover(null); }}
            onOwnWhatsApp={() => setHandover(null)}
            onSendFile={sendAttachment}
            onLoadMore={loadMore}
            onToggleContact={() => setShowContact((v) => !v)}
            showContact={showContact}
            onBack={() => setActiveConversationId(null)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-muted-foreground">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#25D366]/10">
              <MessageSquare className="h-10 w-10 text-[#25D366]/60" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-foreground">{tt("wa.select_conv", "Select a conversation")}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {tt("wa.select_conv_desc", "Choose a conversation from the left panel to start messaging")}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── Right Panel: Contact / ERP Info ── */}
      {activeConversationId && detail && showContact && (
        <div className="absolute inset-y-0 end-0 z-10 w-full max-w-[280px] border-s border-border/50 bg-card/95 backdrop-blur-sm overflow-y-auto shadow-xl lg:static lg:w-[280px] lg:flex-shrink-0 lg:bg-card/80 lg:shadow-none">
          <ContactPanel detail={detail} />
        </div>
      )}

      <AccountCardsDialog open={accountsOpen} onClose={() => setAccountsOpen(false)} onChat={(phone, name) => handleNewChat(phone, name)} onBulk={(recipients) => { setBroadcastRecipients(recipients); setBroadcastOpen(true); }} />
      <BroadcastDialog open={broadcastOpen} recipientRows={broadcastRecipients} onClose={() => { setBroadcastOpen(false); setBroadcastRecipients(undefined); }} onSent={() => refreshConversations()} />
    </div>
    </div>
  );
}
