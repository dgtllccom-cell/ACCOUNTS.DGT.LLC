"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { ExternalLink, Send, StickyNote, Paperclip, X, FileText, Image as ImageIcon } from "lucide-react";
import { ACCEPT, checkFile } from "@/lib/whatsapp/files";
import { ownWhatsAppLink } from "@/lib/whatsapp/in-app-chat";
import type { SendMessagePayload, ConversationDetail, ConversationStatus } from "../types";
import { cn } from "@/lib/utils";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type Props = {
  onSend: (payload: SendMessagePayload) => Promise<void>;
  onSendFile: (file: File, caption: string) => Promise<void>;
  isSending: boolean;
  conversationStatus: ConversationStatus;
  free: ConversationDetail["free"];
  phone: string;
  /** Message prepared elsewhere in the ERP: it stands ready in the box, the user presses Send */
  initialText?: string;
  onOwnWhatsApp?: () => void;
};

type Mode = "text" | "note";

export function SendMessageForm({ onSend, onSendFile, isSending, conversationStatus, free, phone, initialText, onOwnWhatsApp }: Props) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState(initialText ?? "");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileProblem, setFileProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(chosen: File | undefined) {
    setMenuOpen(false);
    if (!chosen) return;
    const checked = checkFile(chosen.name, chosen.size);
    if (!checked.ok) {
      setFile(null);
      setFileProblem(
        checked.code === "FILE_SIZE"
          ? tt("wa.file_big", "This file is too large. Pictures up to 5 MB, documents up to 16 MB.")
          : tt("wa.file_type", "This file type is not supported. Use a picture (JPG, PNG), PDF, Word, Excel, PowerPoint, TXT or CSV.")
      );
      return;
    }
    setFileProblem(null);
    setFile(chosen);
    textareaRef.current?.focus();
  }

  const isResolved = conversationStatus === "resolved";
  // Only free answers leave from here. Anything else is sent from the person's own WhatsApp, which is free.
  const paid = free?.reason ?? (free?.freeUntil && new Date(free.freeUntil) < new Date() ? "WINDOW_CLOSED" : null);
  const fromOwn = mode === "text" && Boolean(paid);
  const ownLink = ownWhatsAppLink(phone, text.trim());
  const ownRef = useRef<HTMLAnchorElement>(null);

  const handleSend = useCallback(async () => {
    const trimmed = text.trim();
    if ((!trimmed && !file) || isSending) return;

    if (file && mode === "text") {
      try {
        await onSendFile(file, trimmed);
        setFile(null);
        setText("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
      } catch {
        // Error displayed by parent
      }
      return;
    }

    const payload: SendMessagePayload =
      mode === "note"
        ? { type: "internal_note", body: trimmed }
        : { type: "text", body: trimmed };

    try {
      await onSend(payload);
      setText("");
      textareaRef.current?.focus();
    } catch {
      // Error displayed by parent
    }
  }, [text, mode, isSending, onSend, onSendFile, file]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (fromOwn) ownRef.current?.click();
      else handleSend();
    }
  }

  function autoResize(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setText(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }

  return (
    <div className="px-3 py-2.5">
      {/* Mode toggle */}
      <div className="mb-2 flex items-center gap-2">
        <button
          onClick={() => setMode("text")}
          className={cn(
            "flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
            mode === "text"
              ? "bg-[#25D366]/15 text-[#25D366]"
              : "text-muted-foreground hover:bg-accent hover:text-foreground"
          )}
        >
          <Send className="h-2.5 w-2.5" />
          {tt("wa.reply", "Reply")}
        </button>
        <button
          onClick={() => setMode("note")}
          className={cn(
            "flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
            mode === "note"
              ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
              : "text-muted-foreground hover:bg-accent hover:text-foreground"
          )}
        >
          <StickyNote className="h-2.5 w-2.5" />
          {tt("wa.note", "Internal Note")}
        </button>
      </div>

      {fromOwn && (
        <div data-testid="wa-paid-stop" className="mb-2 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-900/20 dark:border-amber-800/40 dark:text-amber-300">
          {paid === "FREE_LIMIT"
            ? tt("wa.free_limit_hint", "This month's free messages from the ERP are used up. Write here and press the green button: your own WhatsApp opens with the message, press Send there. It is free.")
            : tt("wa.free_window_hint", "This person has not written in the last 24 hours, so sending from the ERP would cost money. Write here and press the green button: your own WhatsApp opens with the message, press Send there. It is free.")}
          {file ? <b className="mt-1 block">{tt("wa.free_file", "Attach the file yourself in WhatsApp.")}</b> : null}
        </div>
      )}

      {/* Chosen file */}
      {file && mode === "text" && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-2.5 py-2">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="h-10 w-10 rounded object-cover" />
          ) : (
            <FileText className="h-6 w-6 flex-shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{file.name}</p>
            <p className="text-[11px] text-muted-foreground">{Math.max(1, Math.round(file.size / 1024))} KB</p>
          </div>
          <button type="button" onClick={() => setFile(null)} className="rounded p-1 hover:bg-accent" title={tt("wa.remove_file", "Remove file")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {fileProblem && <p className="mb-2 text-[11px] text-destructive">{fileProblem}</p>}

      {/* Compose area */}
      <div
        className={cn(
          "flex items-end gap-2 rounded-xl border transition-colors",
          mode === "note"
            ? "border-amber-200 bg-amber-50/60 dark:border-amber-800/40 dark:bg-amber-900/10"
            : "border-border bg-background"
        )}
      >
        {mode === "text" && (
          <div className="relative mb-2 ms-2">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              disabled={isSending}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
              title={tt("wa.attach", "Attach")}
            >
              <Paperclip className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute bottom-10 start-0 z-20 w-40 overflow-hidden rounded-lg border border-border bg-card text-xs shadow-lg">
                <button type="button" onClick={() => photoInput.current?.click()} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-accent">
                  <ImageIcon className="h-4 w-4" /> {tt("wa.photo", "Photo")}
                </button>
                <button type="button" onClick={() => documentInput.current?.click()} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-accent">
                  <FileText className="h-4 w-4" /> {tt("wa.document", "Document")}
                </button>
              </div>
            )}
            <input ref={photoInput} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={documentInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={autoResize}
          onKeyDown={handleKeyDown}
          placeholder={
            mode === "note"
              ? tt("wa.note_placeholder", "Add an internal note (not visible to customer)…")
              : isResolved
              ? tt("wa.resolved_placeholder", "Conversation resolved — type to reopen…")
              : tt("wa.msg_placeholder", "Type a message… (Enter to send, Shift+Enter for newline)")
          }
          rows={1}
          className="flex-1 resize-none bg-transparent px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:outline-none min-h-[40px]"
          style={{ maxHeight: "120px" }}
          disabled={isSending}
        />

        {/* Send button: from here while it is free, otherwise from the person's own WhatsApp */}
        {fromOwn ? null : (
          <button
            onClick={handleSend}
            disabled={(!text.trim() && !(file && mode === "text")) || isSending}
            className={cn(
              "me-2 mb-2 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full transition-all",
              (text.trim() || (file && mode === "text")) && !isSending
                ? mode === "note"
                  ? "bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                  : "bg-[#25D366] text-white shadow-sm hover:bg-[#20ba59]"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            )}
            title={tt("wai.send_enter","Send (Enter)")}
          >
            {isSending ? (
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {mode === "text" && phone ? (
        <a
          ref={ownRef}
          data-whatsapp-outside
          href={ownLink}
          target="erp-own-whatsapp"
          onClick={onOwnWhatsApp}
          className={cn(
            "mt-2 flex items-center justify-center gap-2 rounded-lg",
            fromOwn ? "bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#20ba59]" : "px-2 py-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          )}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {tt("wa.free_own", "Send free from my WhatsApp")}
        </a>
      ) : null}

      <p className="mt-1 text-[11px] text-muted-foreground/50 text-end">
        {mode === "note" ? tt("wa.note_visibility", "Only visible to your team") : tt("wa.sent_via_wa", "Sent via WhatsApp")}
        {mode === "text" && free ? <> · {tt("wa.free_used", "Free answers this month")} <bdi dir="ltr">{free.used} / {free.limit}</bdi></> : null}
      </p>
    </div>
  );
}
