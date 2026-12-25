"use client";

import { useState, useRef, useEffect } from "react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { Button } from "@/components/ui/button";
import {
  Send,
  Loader2,
  Sparkles,
  Bot,
  User,
  Volume2,
  Globe2,
  ShieldCheck,
  AlertTriangle,
  Clock,
  ExternalLink,
  RotateCcw,
  ArrowRight
} from "lucide-react";
import { ErpVoiceInputButton, type VoiceTranscriptionResult } from "@/components/erp-voice-input-button";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";

import { DEMO_THEME } from "@/components/design/demo-kit";
type Message = {
  id: string;
  type: "user" | "ai";
  content: string;
  timestamp: Date;
  language: SupportedLanguage;
  audioDuration?: number;
  action?: { label: string; url: string } | null;
  sourceRecord?: any;
};

const SUGGESTED_PROMPTS = [
  "Check today's net cash position across UAE & Pakistan",
  "Show active branch performance summary",
  "List pending purchase order approvals",
  "What is the total credit balance in USD?"
];

export default function AIMessagesPage() {
  const s = useErpScreen("ait");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isInsecureHttp, setIsInsecureHttp] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Check if browsing via insecure HTTP (which blocks microphones in browsers)
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.location.protocol === "http:" &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      setIsInsecureHttp(true);
    }
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleVoiceTranscribed = (result: VoiceTranscriptionResult) => {
    setVoiceError(null);
    if (result.transcript?.trim()) {
      setInput(result.transcript);
      // Automatically send voice query for a true hands-free voice experience
      handleSendMessage(result.transcript);
    }
  };

  const handleSpeak = (text: string, msgId: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap: Record<string, string> = {
      en: "en-US",
      ur: "ur-PK",
      ar: "ar-SA",
      fa: "fa-IR",
      ps: "ps-AF"
    };
    utterance.lang = langMap[s.lang] || "en-US";
    utterance.rate = 1.0;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content: text,
      timestamp: new Date(),
      language: s.lang as SupportedLanguage
    };

    setMessages(prev => [...prev, userMessage]);
    if (!textToSend) setInput("");
    setLoading(true);
    setVoiceError(null);

    try {
      const response = await fetch("/api/erp/ai/voice-text/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: text,
          language: s.lang,
          conversationHistory: messages.slice(-6)
        })
      });

      const data = await response.json();

      if (data.ok) {
        const aiMessage: Message = {
          id: Date.now().toString() + "ai",
          type: "ai",
          content: data.reply,
          timestamp: new Date(),
          language: s.lang as SupportedLanguage,
          action: data.action || null,
          sourceRecord: data.sourceRecord || null
        };
        setMessages(prev => [...prev, aiMessage]);
      } else {
        throw new Error(data.error || "Failed to get reply");
      }
    } catch (error) {
      console.error("Failed to get AI reply:", error);
      const errorMessage: Message = {
        id: Date.now().toString() + "error",
        type: "ai",
        content: s.t(
          "error_getting_reply",
          "Sorry, I couldn't process that query against the ERP database. Please verify your connection or try again."
        ),
        timestamp: new Date(),
        language: s.lang as SupportedLanguage
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] bg-[#070f21] text-slate-100 font-sans" dir={s.dir}>
      {/* 1. Insecure HTTP Warning Banner */}
      {isInsecureHttp && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs shrink-0">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 animate-pulse" />
            <span>
              <strong>Microphone & Voice Note:</strong> Web Speech recognition requires a secure HTTPS connection. You are currently on HTTP IP.
            </span>
          </div>
          <a
            href="https://new.dgt.llc/dashboard/ai-entry/messages"
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition"
          >
            <span>Switch to HTTPS (new.dgt.llc)</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* 2. Cybernetic Hero Header */}
      <div data-testid="demo-top" className="relative shrink-0 px-3.5 py-2 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.15)]" style={{ backgroundImage: `linear-gradient(120deg, ${DEMO_THEME.super.from} 0%, ${DEMO_THEME.super.mid} 45%, ${DEMO_THEME.super.to} 100%)` }}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="m-0 text-base font-extrabold leading-tight tracking-[-0.01em] text-white">
                  {s.t("ai_messages", "AI Voice & Chat Messaging")}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 border border-cyan-400/20 px-2 py-0.5 text-[11px] font-extrabold text-cyan-300 whitespace-nowrap">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  ERP CO-PILOT
                </span>
              </div>
              <p className="m-0 text-xs font-medium text-indigo-100">
                Multilingual Speech-to-Text & Intelligent Operations Assistant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-blue-800/50 bg-blue-950/40 px-3 py-1.5 text-[11px] font-bold text-blue-200">
              <Globe2 className="h-3.5 w-3.5 text-cyan-400" />
              <span>EN • UR • AR • FA • PS</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-800/40 bg-emerald-950/30 px-3 py-1.5 text-[11px] font-extrabold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>LIVE AI SYNC</span>
            </div>
            {messages.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMessages([])}
                className="h-7 px-2 text-[11px] text-slate-400 hover:text-white"
                title="Clear Chat"
              >
                <RotateCcw className="h-3.5 w-3.5 me-1" />
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Quick Suggested Prompts Bar */}
        <div className="mt-3.5 flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 shrink-0">
            <Sparkles className="h-3 w-3 text-amber-400" />
            Quick Prompts:
          </span>
          {SUGGESTED_PROMPTS.map((prompt, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setInput(prompt);
                handleSendMessage(prompt);
              }}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-950/60 hover:bg-blue-900/60 border border-blue-800/40 text-[11px] font-medium text-slate-300 hover:text-white transition"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-radial from-[#0c1b3b]/40 via-[#070f21] to-[#050b18]">
        {voiceError && (
          <div className="max-w-xl mx-auto p-3 rounded-xl border border-rose-900/50 bg-rose-950/40 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-2">
            <span>{voiceError}</span>
            <button onClick={() => setVoiceError(null)} className="text-rose-400 hover:text-white font-bold text-xs">
              ✕
            </button>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center max-w-lg mx-auto p-6 space-y-4">
            <div className="relative">
              <div className="h-16 w-16 rounded-full bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center shadow-lg shadow-cyan-500/10 animate-pulse">
                <Sparkles className="h-8 w-8 text-cyan-400" />
              </div>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-white">
                How can I assist your business today?
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                You can speak naturally in English, Urdu, Pashto, Persian, or Arabic, or type your operational queries regarding accounts, roznamcha, currencies, and branches.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full pt-2">
              <div className="p-3 rounded-xl border border-blue-900/40 bg-blue-950/20 text-start space-y-1">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-400">🎙️ Voice Enabled</span>
                <p className="text-[11px] text-slate-300 font-medium">Click the microphone below and speak your daily financial instructions.</p>
              </div>
              <div className="p-3 rounded-xl border border-blue-900/40 bg-blue-950/20 text-start space-y-1">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">⚡ Live ERP Intelligence</span>
                <p className="text-[11px] text-slate-300 font-medium">Instant queries on branch cash positions, bills, and payment vouchers.</p>
              </div>
            </div>
          </div>
        ) : (
          messages.map(msg => (
            <div
              key={msg.id}
              className={cn("flex gap-3", msg.type === "user" ? "justify-end" : "justify-start")}
            >
              {msg.type === "ai" && (
                <div className="h-8 w-8 rounded-lg bg-blue-950 border border-cyan-500/30 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="h-4 w-4 text-cyan-400" />
                </div>
              )}

              <div
                className={cn(
                  "max-w-xl rounded-2xl px-4 py-3 shadow-md text-xs leading-relaxed group relative",
                  msg.type === "user"
                    ? "bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-br-none shadow-blue-600/20 font-medium"
                    : "bg-[#0c1a38] border border-blue-900/50 text-slate-200 rounded-bl-none shadow-black/40"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-4 mb-1.5 opacity-60 text-[11px] font-bold">
                  <span>{msg.type === "user" ? "You" : "ERP Assistant"}</span>
                  <div className="flex items-center gap-2">
                    {msg.type === "ai" && (
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg.content, msg.id)}
                        className="opacity-70 hover:opacity-100 transition p-0.5 rounded text-cyan-400"
                        title="Listen to this reply"
                      >
                        <Volume2 className={cn("h-3 w-3", speakingId === msg.id && "text-emerald-400 animate-pulse")} />
                      </button>
                    )}
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="h-2.5 w-2.5" />
                      {msg.timestamp.toLocaleTimeString(s.lang, { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                </div>
                <p className="whitespace-pre-wrap font-sans">{msg.content}</p>

                {msg.action && (
                  <div className="mt-2.5 pt-2 border-t border-blue-900/60">
                    <a
                      href={msg.action.url}
                      className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition text-xs shadow-md"
                    >
                      <span>{msg.action.label}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>

              {msg.type === "user" && (
                <div className="h-8 w-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="h-4 w-4 text-blue-400" />
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-3 justify-start">
            <div className="h-8 w-8 rounded-lg bg-blue-950 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="rounded-2xl rounded-bl-none bg-[#0c1a38] border border-blue-900/50 px-4 py-3 shadow-md flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              <span className="text-xs font-semibold text-slate-400">AI is analyzing operations...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 4. Floating Bottom Command Deck */}
      <div className="p-4 sm:p-5 border-t border-blue-900/40 bg-[#071228] shrink-0">
        <div className="max-w-4xl mx-auto flex items-center gap-3 rounded-2xl border border-blue-800/40 bg-[#091733] p-2 shadow-xl focus-within:border-cyan-500/60 transition">
          {/* Voice Input Button */}
          <div className="shrink-0 ps-1">
            <ErpVoiceInputButton
              context="search"
              onTranscribed={handleVoiceTranscribed}
              onError={(err) => setVoiceError(err)}
              lang={s.lang as SupportedLanguage}
            />
          </div>

          {/* Text Input */}
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={s.t("message_placeholder", "Speak via microphone or type your message... (Enter to send)")}
            className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 outline-none resize-none py-2 px-1 max-h-24 font-medium"
            rows={1}
          />

          {/* Send Button */}
          <Button
            type="button"
            onClick={() => handleSendMessage()}
            disabled={loading || !input.trim()}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-black shadow-md shadow-blue-600/20 disabled:opacity-30 transition shrink-0 gap-1.5"
          >
            <span className="hidden sm:inline text-xs">Send</span>
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
