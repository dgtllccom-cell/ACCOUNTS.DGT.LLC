"use client";

import { Mail, Smartphone } from "lucide-react";
import type { AccountReach } from "@/lib/accounts/account-contact";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

/** A speech bubble with a handset, for WhatsApp. */
const ChatPhone = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 20.5l1.3-4.4A8.6 8.6 0 1 1 8 19.3z" /><path fill="currentColor" stroke="none" d="M9.2 7.6c.3 0 .5.1.6.4l.6 1.5c.1.2 0 .5-.1.6l-.6.7c.5 1.1 1.4 2 2.5 2.5l.7-.7c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.6 0 1-.8 1.9-1.9 1.9-3.3-.2-6-2.9-6.2-6.2 0-1.1.9-1.9 1.9-1.9z" />
  </svg>
);

/**
 * WhatsApp, call and e-mail for the holder of an account. `message` stands ready in WhatsApp and in the e-mail; the user reads it and presses
 * Send there, nothing is sent from here. A way that is not saved on the account is shown grey and does nothing.
 */
export function ContactCell({ lang, reach, message, subject }: { lang: string; reach: AccountReach | null | undefined; message?: string; subject?: string }) {
  const none = t(lang as never, "ltab.no_contact" as never, "Not saved on the account"), q = message ? `?text=${encodeURIComponent(message)}` : "";
  const ways = [
    { key: "whatsapp", icon: <ChatPhone />, name: t(lang as never, "cbs.whatsapp_word" as never, "WhatsApp"), value: reach?.whatsapp, href: `https://wa.me/${(reach?.whatsapp ?? "").replace(/\D/g, "")}${q}`, tone: "bg-emerald-600 text-white hover:bg-emerald-700" },
    { key: "call", icon: <Smartphone className="h-3.5 w-3.5" />, name: t(lang as never, "ltab.call" as never, "Call"), value: reach?.phone, href: `tel:${(reach?.phone ?? "").replace(/[^\d+]/g, "")}`, tone: "bg-blue-600 text-white hover:bg-blue-700" },
    { key: "email", icon: <Mail className="h-3.5 w-3.5" />, name: t(lang as never, "common.email" as never, "Email"), value: reach?.email, href: `mailto:${reach?.email ?? ""}?subject=${encodeURIComponent(subject ?? "")}&body=${encodeURIComponent(message ?? "")}`, tone: "bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-sky-950 dark:text-sky-300" }
  ];
  const round = "grid h-7 w-7 shrink-0 place-items-center rounded-full";
  return (
    <span className="flex items-center justify-center gap-1.5 print:hidden" data-testid="contact-cell" onClick={(e) => e.stopPropagation()}>
      {ways.map((w) => w.value
        ? <a key={w.key} data-testid={`contact-${w.key}`} href={w.href} target={w.key === "whatsapp" ? "_blank" : undefined} rel="noreferrer" title={`${w.name}: ${w.value}`} aria-label={`${w.name}: ${w.value}`} className={cn(round, w.tone)}>{w.icon}</a>
        : <span key={w.key} role="img" aria-label={`${w.name}: ${none}`} title={`${w.name}: ${none}`} className={cn(round, "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-600")}>{w.icon}</span>)}
    </span>
  );
}

/** The contact column stays in sight at the end of a wide table while the rest scrolls. */
export const contactTd = "sticky end-0 z-[1] border-s border-slate-200 bg-white px-2 py-2 align-middle dark:border-slate-700 dark:bg-slate-900";
export const contactTh = "sticky end-0 z-[2] border-s border-slate-200 bg-slate-50 text-center dark:border-slate-700 dark:bg-slate-800";

/** The message that stands ready for one entry of an account. */
export const entryMessage = (lang: string, x: { name: string; code: string; date: string; no?: string; amount: string; balance?: string }) => [
  `${x.name} (${x.code})`, `${t(lang as never, "ltab.date" as never, "Date")}: ${x.date}`, ...(x.no ? [`${t(lang as never, "ltab.no" as never, "No.")}: ${x.no}`] : []), x.amount,
  ...(x.balance ? [`${t(lang as never, "ltab.balance" as never, "Balance")}: ${x.balance}`] : []), t(lang as never, "ltab.please_check" as never, "Please check your account.")
].join("\n");
