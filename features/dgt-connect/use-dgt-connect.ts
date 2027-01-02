"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClientSupabaseClient } from "@/lib/supabase/client";
import type {
  DgtConversation, DgtDirectory, DgtMessage,
} from "@/lib/dgt-connect/types";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { mergeLatest, nextLook } from "./messages";

const PAGE = 40;
export type DgtProblem = "send_failed" | "load_failed" | "not_allowed";
const problemOf = (e: unknown, fallback: DgtProblem): DgtProblem => ((e as { status?: number })?.status === 403 ? "not_allowed" : fallback);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw Object.assign(new Error(json?.error?.message || `Request failed (${res.status})`), { status: res.status });
  }
  return (json.data ?? json) as T;
}

export type DgtConnectState = ReturnType<typeof useDgtConnect>;

export function useDgtConnect(lang: SupportedLanguage, enabled: boolean, currentUserId: string, panelOpen: boolean) {
  const [conversations, setConversations] = useState<DgtConversation[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [unreadByConv, setUnreadByConv] = useState<Record<string, number>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, string[]>>({});
  const [directory, setDirectory] = useState<DgtDirectory | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DgtMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<DgtProblem | null>(null);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [setupPending, setSetupPending] = useState(false);
  const [translateView, setTranslateView] = useState(true);

  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const messagesRef = useRef<DgtMessage[]>([]);
  messagesRef.current = messages;
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const lastTyping = useRef(0);

  const refreshConversations = useCallback(async () => {
    try {
      const d = await api<{ conversations: DgtConversation[]; setupPending?: boolean }>("/api/erp/dgt-connect/conversations");
      setConversations(d.conversations || []);
      setSetupPending(Boolean(d.setupPending));
    } catch { /* the next look tries again */ }
  }, []);

  const refreshUnread = useCallback(async () => {
    try {
      const d = await api<{ total: number; byConversation: Record<string, number>; typing: Record<string, string[]> }>(
        "/api/erp/dgt-connect/unread"
      );
      setUnreadTotal(d.total);
      setUnreadByConv(d.byConversation);
      setTypingByConv(d.typing);
    } catch { /* silent */ }
  }, []);

  const markRead = useCallback(async (conversationId: string) => {
    // a thread in a background tab has not been seen yet
    if (document.hidden) return;
    await api(`/api/erp/dgt-connect/conversations/${conversationId}/read`, { method: "POST" }).catch(() => {});
    void refreshUnread();
  }, [refreshUnread]);

  const fetchPage = useCallback(async (conversationId: string, before?: string) => {
    const qs = new URLSearchParams({ lang, translate: translateView ? "1" : "0", limit: String(PAGE) });
    if (before) qs.set("before", before);
    return (await api<{ messages: DgtMessage[] }>(`/api/erp/dgt-connect/conversations/${conversationId}/messages?${qs}`)).messages;
  }, [lang, translateView]);

  const loadMessages = useCallback(async (conversationId: string, opts: { before?: string } = {}) => {
    setLoadingMessages(true);
    try {
      const page = await fetchPage(conversationId, opts.before);
      // the person may have opened another chat meanwhile
      if (activeIdRef.current !== conversationId) return;
      setHasEarlier(page.length === PAGE);
      setMessages((prev) => (opts.before ? [...page.filter((m) => !prev.some((p) => p.id === m.id)), ...prev] : page));
      if (!opts.before) await markRead(conversationId);
    } catch (e) { if (activeIdRef.current === conversationId) setError(problemOf(e, "load_failed")); }
    finally { setLoadingMessages(false); }
  }, [fetchPage, markRead]);

  /** Brings new messages and read ticks into the open thread without moving it. */
  const lookAtThread = useCallback(async () => {
    const conversationId = activeIdRef.current;
    if (!conversationId) return;
    try {
      const latest = await fetchPage(conversationId);
      if (activeIdRef.current !== conversationId) return;
      const known = new Set(messagesRef.current.map((m) => m.id));
      const incoming = latest.some((m) => m.senderId !== currentUserId && !known.has(m.id));
      setMessages((prev) => mergeLatest(prev, latest));
      if (incoming) await markRead(conversationId);
    } catch { /* the next look tries again */ }
  }, [fetchPage, markRead, currentUserId]);

  // another language or the translate button: show the open thread again
  const loadRef = useRef(loadMessages);
  loadRef.current = loadMessages;
  useEffect(() => { if (activeIdRef.current) void loadRef.current(activeIdRef.current); }, [lang, translateView]);

  const openConversation = useCallback((conversationId: string) => {
    setActiveId(conversationId);
    activeIdRef.current = conversationId;
    setMessages([]);
    setHasEarlier(false);
    setError(null);
    void loadMessages(conversationId);
  }, [loadMessages]);

  const openDirect = useCallback(async (userId: string) => {
    try {
      const d = await api<{ conversationId: string }>("/api/erp/dgt-connect/conversations", {
        method: "POST", body: JSON.stringify({ kind: "direct", userId }),
      });
      await refreshConversations();
      openConversation(d.conversationId);
      return d.conversationId;
    } catch (e) { setError(problemOf(e, "load_failed")); return null; }
  }, [refreshConversations, openConversation]);

  const createGroup = useCallback(async (title: string, memberIds: string[]) => {
    try {
      const d = await api<{ conversationId: string }>("/api/erp/dgt-connect/conversations", {
        method: "POST", body: JSON.stringify({ kind: "group", title, memberIds }),
      });
      await refreshConversations();
      openConversation(d.conversationId);
      return d.conversationId;
    } catch (e) { setError(problemOf(e, "load_failed")); return null; }
  }, [refreshConversations, openConversation]);

  const send = useCallback(async (body: string, extra?: Partial<Pick<DgtMessage, "attachment" | "sharedRecord" | "replyToId">> & { conversationId?: string }) => {
    const conversationId = extra?.conversationId ?? activeIdRef.current;
    if (!conversationId) return false;
    setError(null);
    // Tag the message with the language it is actually written in, not just the
    // UI language — a user typing English while the ERP is in Urdu must still be
    // tagged 'en' so the translated view for others is correct.
    const arabicScript = (body.match(/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g) || []).length;
    const latin = (body.match(/[A-Za-z]/g) || []).length;
    const rtl = ["ur", "ar", "fa", "ps"];
    let bodyLang = lang;
    if (arabicScript > latin && !rtl.includes(lang)) bodyLang = "ur";
    else if (latin > arabicScript * 2 && rtl.includes(lang)) bodyLang = "en";
    try {
      const d = await api<{ message: DgtMessage }>(`/api/erp/dgt-connect/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body, bodyLang, attachment: extra?.attachment ?? null, sharedRecord: extra?.sharedRecord ?? null, replyToId: extra?.replyToId ?? null }),
      });
      if (conversationId === activeIdRef.current) setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]));
      void refreshConversations();
      return true;
    } catch (e) { setError(problemOf(e, "send_failed")); return false; }
  }, [lang, refreshConversations]);

  const notifyTyping = useCallback(async () => {
    const conversationId = activeIdRef.current;
    if (!conversationId || Date.now() - lastTyping.current < 3_000) return;
    lastTyping.current = Date.now();
    try { await api("/api/erp/dgt-connect/typing", { method: "POST", body: JSON.stringify({ conversationId }) }); } catch { /* */ }
  }, []);

  const loadDirectory = useCallback(async () => {
    try { setDirectory(await api<DgtDirectory>("/api/erp/dgt-connect/directory")); }
    catch (e) { setError(problemOf(e, "load_failed")); }
  }, []);

  const look = useCallback(async () => {
    await Promise.all([refreshUnread(), document.hidden ? null : lookAtThread(), panelOpenRef.current && !document.hidden ? refreshConversations() : null]);
  }, [refreshUnread, lookAtThread, refreshConversations]);
  const lookRef = useRef(look);
  lookRef.current = look;

  // "I am here" every 30 s, and a look for new messages: often while the chat is open, rarely in a background tab
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const beat = () => void api("/api/erp/dgt-connect/presence", { method: "POST", body: JSON.stringify({ status: document.hidden ? "away" : "online" }) }).catch(() => {});
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => { await lookRef.current(); if (alive) again(); }, nextLook({ hidden: document.hidden, open: panelOpen }));
    };
    const back = () => {
      beat();
      if (!document.hidden) {
        void lookRef.current();
        if (activeIdRef.current) void markRead(activeIdRef.current);
      }
      again();
    };
    beat();
    void refreshConversations();
    void refreshUnread();
    again();
    const hb = setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { alive = false; clearTimeout(timer); clearInterval(hb); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [enabled, panelOpen, refreshConversations, refreshUnread, markRead]);

  // live: a message or a read tick in one of my chats arrives at once
  useEffect(() => {
    if (!enabled) return;
    let supabase: ReturnType<typeof createClientSupabaseClient>;
    try { supabase = createClientSupabaseClient(); } catch { return; }
    const channel = supabase
      .channel("dgt-connect")
      .on("postgres_changes" as any, { event: "INSERT", schema: "public", table: "dgt_messages" }, () => { void lookRef.current(); })
      .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "dgt_message_receipts" }, () => { if (activeIdRef.current) void lookRef.current(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [enabled]);

  return {
    conversations, unreadTotal, unreadByConv, typingByConv, directory,
    activeId, messages, loadingMessages, hasEarlier, error, setupPending, translateView,
    setTranslateView, setActiveId,
    refreshConversations, refreshUnread, loadDirectory,
    openConversation, openDirect, createGroup, send, notifyTyping, loadMessages,
    clearError: () => setError(null),
  };
}
