"use client";

import { useState } from "react";
import { Check, Copy, Download, Forward, KeyRound, Paperclip, Reply, ReplyAll, ShieldCheck } from "lucide-react";
import { PillButton, ReadingHeader } from "@/features/email/components/outlook/outlook-ui";
import type { MailMessage } from "@/lib/public-mail/webmail-service";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { rtlLanguages, type SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";

interface MailViewProps {
  message: MailMessage;
  onBack: () => void;
  onReply: (message: MailMessage) => void;
  onReplyAll?: (message: MailMessage) => void;
  onForward?: (message: MailMessage) => void;
}

function localeForLang(lang: SupportedLanguage): string {
  switch (lang) {
    case "ar": return "ar";
    case "ur": return "ur-PK";
    case "fa": return "fa-IR";
    case "ps": return "ps-AF";
    default: return "en-US";
  }
}

export function MailView({
  message,
  onBack,
  onReply,
  onReplyAll,
  onForward,
}: MailViewProps) {
  const [copied, setCopied] = useState(false);
  const lang = useActiveLanguage();
  const isRtl = rtlLanguages.includes(lang);
  const tt = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);


  const handleCopyCode = () => {
    if (message.extracted_code) {
      navigator.clipboard.writeText(message.extracted_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const formattedDate = new Date(message.created_at).toLocaleString(localeForLang(lang), {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="flex flex-col min-h-full bg-white dark:bg-slate-950" data-testid="public-mail-reading-pane">
      <ReadingHeader
        subject={message.subject || tt("mail.no_subject", "(No Subject)")}
        senderName={message.sender_name || message.sender_email}
        senderEmail={message.sender_email}
        to={message.recipient_email}
        time={formattedDate}
        onBack={onBack}
        badge={message.sender_verified ? (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 shrink-0">
            <ShieldCheck className="h-3 w-3" />
            {tt("mail.verified", "Verified")}
          </span>
        ) : undefined}
        actions={(
          <>
            <PillButton icon={<Reply />} label={tt("mail.reply", "Reply")} onClick={() => onReply(message)} />
            {onReplyAll && <PillButton icon={<ReplyAll />} label={tt("mail.reply_all", "Reply All")} onClick={() => onReplyAll(message)} />}
            {onForward && <PillButton icon={<Forward />} label={tt("mail.forward", "Forward")} onClick={() => onForward(message)} />}
          </>
        )}
      />

      {/* Verification Code Box (Auto-Extracted OTP) */}
      {message.is_verification_code && message.extracted_code && (
        <div className="m-4 sm:m-6 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-blue-500/5 border border-blue-500/30 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-500/20">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                {tt("mail.verification_code_detected", "Online Verification Code Detected")}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tt("mail.verification_code_hint", "Use this single-use code to complete verification for your account.")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <span className="font-mono text-2xl font-black tracking-widest text-slate-900 dark:text-white px-4 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-inner tabular-nums">
              {message.extracted_code}
            </span>
            <button
              onClick={handleCopyCode}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow transition-all"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? tt("mail.copied", "Copied") : tt("mail.copy_code", "Copy Code")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Email Body */}
      <div className="p-4 sm:p-6 flex-1 text-slate-800 dark:text-slate-200 text-sm leading-relaxed font-sans">
        {message.body_html ? (
          <div
            className="prose dark:prose-invert max-w-none break-words"
            dangerouslySetInnerHTML={{ __html: message.body_html }}
          />
        ) : (
          <div className="whitespace-pre-wrap break-words">{message.body_text}</div>
        )}
      </div>

      {/* Attachments Section */}
      {(() => {
        let atts = message.attachments_json;
        if (typeof atts === "string") {
          try {
            atts = JSON.parse(atts);
          } catch {
            atts = [];
          }
        }
        const attachmentsList = Array.isArray(atts) ? atts : [];
        if (!message.has_attachments || attachmentsList.length === 0) return null;

        return (
          <div className="m-4 sm:m-6 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 mb-3 text-xs font-bold text-slate-700 dark:text-slate-300">
              <Paperclip className="h-4 w-4 text-blue-500" />
              <span>{tt("mail.attachments", "Attachments")} ({attachmentsList.length})</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attachmentsList.map((att, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs shadow-sm hover:border-blue-300 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-2 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 shrink-0">
                      <Paperclip className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p dir="ltr" className="font-medium text-slate-800 dark:text-slate-200 break-all">
                        {att.name}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">{(att.size / 1024).toFixed(1)} {tt("mail.kb_size", "KB")}</p>
                    </div>
                  </div>

                  <a
                    href={att.url || "#"}
                    download={att.name}
                    onClick={(e) => {
                      if (!att.url) {
                        e.preventDefault();
                        alert(tt("mail.attachment_stored_notice", `Attachment "${att.name}" is stored in mail storage.`));
                      }
                    }}
                    className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                    title={tt("mail.download_attachment", "Download attachment")}
                  >
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
