"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IncomingPopup } from "@/features/dgt-connect/incoming-popup";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { isRtlLanguage } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import { contactName } from "../utils/contact-name";
import { fetchConversations } from "../api";
import type { WhatsAppConversation } from "../types";

const INBOX = "/dashboard/messages/whatsapp";

/** On every ERP screen: a card with a sound when a customer writes on WhatsApp. The inbox itself already shows the message. */
export function WhatsAppAlert() {
  const lang = useActiveLanguage();
  const router = useRouter();
  const inInbox = usePathname() === INBOX;
  const [waiting, setWaiting] = useState<WhatsAppConversation[]>([]);

  useEffect(() => {
    if (inInbox) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      try {
        const { conversations } = await fetchConversations({ status: "all", unread: true, limit: 25 });
        if (!stopped) setWaiting(conversations);
      } catch (error) {
        if (/FORBIDDEN|UNAUTHORIZED|SCOPE/.test((error as { code?: string })?.code ?? "")) return; // this person may not read WhatsApp: do not ask again
      }
      if (!stopped) timer = setTimeout(look, 20_000);
    };
    void look();
    return () => { stopped = true; clearTimeout(timer); };
  }, [inInbox]);

  const unreadByConv = useMemo(() => Object.fromEntries(waiting.map((c) => [c.id, c.unreadCount])), [waiting]);
  const conversations = useMemo(() => waiting.map((c) => ({
    id: c.id,
    displayName: (({ name, account }) => [name, account].filter(Boolean).join(" · "))(contactName(c, "")),
    lastMessagePreview: c.lastMessageText,
    lastMessageAt: c.lastMessageAt,
  })), [waiting]);
  const onArrive = useCallback(() => {}, []);

  return (
    <div data-whatsapp-alert dir={isRtlLanguage(lang) ? "rtl" : "ltr"} className="no-print fixed end-4 top-20 z-[9997]">
      <IncomingPopup
        tone="whatsapp"
        unreadByConv={unreadByConv}
        conversations={conversations}
        hidden={inInbox}
        onArrive={onArrive}
        onOpen={(id) => router.push(`${INBOX}?conversation=${id}`)}
        labels={{ newMessage: `WhatsApp · ${t(lang, "dgtc.new_message", "New message")}`, open: t(lang, "dgtc.open", "Open chat"), close: t(lang, "dgtc.close", "Close") }}
      />
    </div>
  );
}
