"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { WhatsAppMessage, ConversationDetail } from "../types";
import { fetchMessages, fetchConversationDetail, sendMessage, sendFile } from "../api";
import type { SendMessagePayload } from "../types";
import { sendProblem } from "../utils/send-problem";
import { mergeLatest } from "../utils/merge-latest";

/** A refusal the screen can explain is kept as its code; anything else in the server's words. */
function problemOf(err: unknown, otherwise: string) {
  const code = (err as { code?: string } | null)?.code;
  if (code && sendProblem(null, code)) return code;
  return err instanceof Error ? err.message : otherwise;
}

export function useMessages(conversationId: string | null) {
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [pagination, setPagination] = useState({ page: 1, total: 0, pages: 1 });
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useRef(conversationId);
  open.current = conversationId;

  const loadDetail = useCallback(async (id: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchConversationDetail(id);
      setDetail(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (id: string, page = 1) => {
    try {
      const result = await fetchMessages(id, page);
      if (page === 1) {
        setMessages(result.messages);
      } else {
        setMessages((prev) => [...result.messages, ...prev]);
      }
      setPagination(result.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load messages");
    }
  }, []);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setDetail(null);
      return;
    }
    loadDetail(conversationId);
    loadMessages(conversationId, 1);
  }, [conversationId, loadDetail, loadMessages]);

  const send = useCallback(async (payload: SendMessagePayload) => {
    if (!conversationId) return;
    setIsSending(true);
    setError(null);
    try {
      await sendMessage(conversationId, payload);
      // Reload messages after sending
      await loadMessages(conversationId, 1);
    } catch (err) {
      setError(problemOf(err, "Failed to send message"));
      void fetchConversationDetail(conversationId).then((d) => { if (open.current === conversationId) setDetail(d); }).catch(() => null);
      throw err;
    } finally {
      setIsSending(false);
    }
  }, [conversationId, loadMessages]);

  const sendAttachment = useCallback(async (file: File, caption: string) => {
    if (!conversationId) return;
    setIsSending(true);
    setError(null);
    try {
      await sendFile(conversationId, file, caption);
      await loadMessages(conversationId, 1);
    } catch (err) {
      setError(problemOf(err, String(err)));
      void fetchConversationDetail(conversationId).then((d) => { if (open.current === conversationId) setDetail(d); }).catch(() => null);
      throw err;
    } finally {
      setIsSending(false);
    }
  }, [conversationId, loadMessages]);

  const loadMore = useCallback(() => {
    if (!conversationId || pagination.page >= pagination.pages) return;
    loadMessages(conversationId, pagination.page + 1);
  }, [conversationId, pagination, loadMessages]);

  /** Looks for new messages and new ticks in the background. Opening the chat's details also marks them as read and says whether an answer is free. */
  const known = useRef(messages);
  known.current = messages;
  const refresh = useCallback(async () => {
    const id = open.current;
    if (!id) return;
    const result = await fetchMessages(id, 1).catch(() => null);
    if (!result || open.current !== id) return;
    const before = new Set(known.current.map((m) => m.id));
    setMessages((prev) => mergeLatest(prev, result.messages));
    if (result.messages.some((m) => m.direction === "inbound" && !before.has(m.id))) void fetchConversationDetail(id).then((d) => { if (open.current === id) setDetail(d); }).catch(() => null);
  }, []);

  const addOptimisticMessage = useCallback((msg: WhatsAppMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  return { messages, detail, pagination, isLoading, isSending, error, send, sendAttachment, loadMore, addOptimisticMessage, refresh };
}
