"use client";

import { useRef, useEffect } from "react";
import {
  UserCircle, Info, ChevronLeft, CheckCheck, Check,
  Clock, AlertCircle, FileText, Mic, Image, Video
} from "lucide-react";
import type { WhatsAppConversation, WhatsAppMessage, ConversationDetail, SendMessagePayload } from "../types";
import { SendMessageForm } from "./send-message-form";
import { MessageBubble } from "./message-bubble";
import { StatusBadge } from "./status-badge";
import { updateConversation } from "../api";
import { contactName } from "../utils/contact-name";
import { sendProblem } from "../utils/send-problem";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type Props = {
  conversation: WhatsAppConversation | null;
  detail: ConversationDetail;
  messages: WhatsAppMessage[];
  isLoading: boolean;
  isSending: boolean;
  error: string | null;
  onSend: (payload: SendMessagePayload) => Promise<void>;
  onSendFile: (file: File, caption: string) => Promise<void>;
  onLoadMore: () => void;
  onToggleContact: () => void;
  showContact: boolean;
  /** Phones show one panel at a time: this returns from the chat to the conversation list. */
  onBack?: () => void;
  initialText?: string;
  /** The message was taken to the person's own WhatsApp */
  onOwnWhatsApp?: () => void;
};

async function handleStatusChange(conversationId: string, status: string) {
  await updateConversation(conversationId, { status });
}

export function ChatPanel({
  initialText,
  onOwnWhatsApp,
  conversation,
  detail,
  messages,
  isLoading,
  isSending,
  error,
  onSend,
  onSendFile,
  onLoadMore,
  onToggleContact,
  onBack,
  showContact
}: Props) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { name: contactLabel, account, more } = contactName(detail.conversation, tt("wa.unknown_contact", "Unknown Contact"));
  const conv = detail.conversation;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Chat header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-card/80 px-3 py-3 sm:px-4 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
              title={tt("wa.back_inbox", "Back to Inbox")}
              aria-label={tt("wa.back_inbox", "Back to Inbox")}
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
          )}
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366] font-bold text-sm">
            {contactLabel[0]?.toUpperCase() ?? "?"}
          </div>
          <div>
            <button type="button" onClick={onToggleContact} title={tt("wai.toggle_contact_panel", "Toggle contact panel")} className="text-start text-sm font-semibold text-foreground hover:underline">{contactLabel}</button>
            <div className="flex items-center gap-2">
              <p className="text-[11px] text-muted-foreground">
                <bdi dir="ltr">{account}</bdi>{more > 0 ? <bdi dir="ltr"> +{more}</bdi> : null}
              </p>
              <StatusBadge status={conv.status} tiny />
              {conv.assignedUser && (
                <span className="text-[11px] text-muted-foreground">
                  → {conv.assignedUser.fullName}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick status actions */}
          {conv.status !== "resolved" && (
            <button
              onClick={() => handleStatusChange(conv.id, "resolved")}
              className="rounded-md border border-emerald-300 px-2.5 py-1 text-[11px] font-medium text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
            >
              ✓ {tt("wa.resolve_btn", "Resolve")}
            </button>
          )}
          {conv.status === "resolved" && (
            <button
              onClick={() => handleStatusChange(conv.id, "open")}
              className="rounded-md border border-sky-300 px-2.5 py-1 text-[11px] font-medium text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20 transition-colors"
            >
              {tt("wa.reopen_btn", "Reopen")}
            </button>
          )}
          <button
            onClick={onToggleContact}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
              showContact ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            title={tt("wai.toggle_contact_panel","Toggle contact panel")}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1 bg-[url('/whatsapp-bg.svg')] bg-repeat bg-[length:400px]">
        {/* Load more */}
        {messages.length > 0 && (
          <div className="flex justify-center pb-2">
            <button
              onClick={onLoadMore}
              className="text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2"
            >
              {tt("wa.load_older", "Load older messages")}
            </button>
          </div>
        )}

        {isLoading && messages.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#25D366] border-t-transparent" />
          </div>
        ) : (
          messages.map((msg, idx) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              prevMessage={messages[idx - 1] ?? null}
            />
          ))
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
            {(() => { const known = sendProblem(error); return known ? tt(...known) : error; })()}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-border/50 bg-card/80 backdrop-blur-sm">
        {/* A chat of its own: what was written for one person never stands in the box of the next */}
        <SendMessageForm
          key={conv.id}
          onSend={onSend}
          onSendFile={onSendFile}
          isSending={isSending}
          conversationStatus={conv.status}
          free={detail.free}
          phone={conv.contact?.phoneNumber ?? ""}
          initialText={initialText}
          onOwnWhatsApp={onOwnWhatsApp}
        />
      </div>
    </div>
  );
}
