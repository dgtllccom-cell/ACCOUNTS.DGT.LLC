"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, X } from "lucide-react";

/** Conversations whose unread count went up since the last look. */
export function newlyUnread(before: Record<string, number>, now: Record<string, number>): string[] {
  return Object.keys(now).filter((id) => now[id] > (before[id] ?? 0));
}

function chime() {
  try {
    const audio = new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.4);
    osc.onended = () => void audio.close();
  } catch {
    // browsers may block sound before the first click; the card still shows
  }
}

/** A card that jumps up when a chat message arrives, and when the ERP opens with unread messages. */
export function IncomingPopup({ unreadByConv, conversations, hidden, onArrive, onOpen, labels }: {
  unreadByConv: Record<string, number>;
  conversations: Array<{ id: string; displayName: string; lastMessagePreview: string | null; lastMessageAt: string | null }>;
  /** true while the person is already looking at the chat panel */
  hidden: boolean;
  onArrive: () => void;
  onOpen: (conversationId: string) => void;
  labels: { newMessage: string; open: string; close: string };
}) {
  const seen = useRef<Record<string, number>>({});
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const fresh = newlyUnread(seen.current, unreadByConv);
    seen.current = unreadByConv;
    setIds((list) => [...new Set([...fresh, ...list])].filter((id) => unreadByConv[id] > 0));
    if (fresh.length) {
      onArrive();
      chime();
    }
  }, [unreadByConv, onArrive]);

  if (hidden || !ids.length) return null;
  const conversation = conversations.find((c) => c.id === ids[0]);
  if (!conversation) return null;
  const count = unreadByConv[conversation.id] ?? 0;

  return (
    <div role="alert" data-testid="chat-popup" className="mb-3 w-[88vw] max-w-[340px] animate-in slide-in-from-bottom-8 zoom-in-95 duration-300 rounded-2xl border border-blue-200 bg-white p-3 shadow-2xl shadow-blue-600/20 dark:border-blue-900 dark:bg-slate-950">
      <div className="flex items-start gap-2.5">
        <span className="flex h-10 w-10 shrink-0 animate-bounce items-center justify-center rounded-full bg-blue-600 text-white"><MessageCircle className="h-5 w-5" /></span>
        <button type="button" onClick={() => { setIds((list) => list.slice(1)); onOpen(conversation.id); }} className="min-w-0 flex-1 text-start">
          <span className="block text-[11px] font-bold text-blue-600">{labels.newMessage}{count > 1 ? ` (${count})` : ""}</span>
          <span className="block truncate text-sm font-black text-slate-900 dark:text-slate-100">{conversation.displayName}</span>
          <span dir="auto" className="mt-0.5 block line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{conversation.lastMessagePreview}</span>
          <span className="mt-2 inline-block rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-bold text-white">{labels.open}</span>
        </button>
        <button type="button" onClick={() => setIds((list) => list.slice(1))} aria-label={labels.close} className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
