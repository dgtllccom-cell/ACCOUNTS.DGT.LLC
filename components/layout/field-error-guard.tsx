"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { clearFieldErrors, markFieldsFor, markInvalid, recheckFields, toneOf, type MessageTone } from "@/lib/ui/field-errors";

type Note = { id: number; text: string; tone: MessageTone };
const LOOK = { error: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100", good: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100", note: "border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" };

/**
 * Mounted once in the dashboard frame. The browser's grey message window is replaced by a message on the page, and the
 * field the message is about turns red (lib/ui/field-errors.ts). Works for every form without changing the form.
 */
export function FieldErrorGuard() {
  const s = useErpScreen("common");
  const [notes, setNotes] = useState<Note[]>([]);
  const next = useRef(1);

  useEffect(() => {
    const native = window.alert;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => { const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
    const show = (message?: unknown) => {
      const text = String(message ?? "").trim();
      if (!text) return;
      const field = markFieldsFor(text);
      const note: Note = { id: next.current++, text, tone: field ? "error" : toneOf(text) };
      setNotes((list) => [...list.filter((n) => n.text !== text), note].slice(-3));
      later(() => setNotes((list) => list.filter((n) => n.id !== note.id)), note.tone === "error" ? 12000 : 7000);
    };
    window.alert = show;
    const recheck = () => later(recheckFields, 60);
    const invalid = (e: Event) => { if (e.target instanceof HTMLElement) markInvalid(e.target); };
    const events = ["input", "change", "click"] as const;
    events.forEach((e) => document.addEventListener(e, recheck, true));
    document.addEventListener("invalid", invalid, true);
    // forms that write their own error on the page (role="alert") get the red field too
    const seen = new WeakSet<Element>();
    const observer = new MutationObserver((changes) => {
      for (const c of changes) for (const n of Array.from(c.addedNodes)) {
        if (!(n instanceof Element)) continue;
        const el = n.matches("[role=alert]") ? n : n.querySelector("[role=alert]");
        if (!el || seen.has(el) || el.closest("[data-field-toast]")) continue;
        seen.add(el);
        later(() => { const text = el.textContent?.trim() ?? ""; if (text && text.length < 300) markFieldsFor(text); }, 0);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (window.alert === show) window.alert = native;
      events.forEach((e) => document.removeEventListener(e, recheck, true));
      document.removeEventListener("invalid", invalid, true);
      observer.disconnect(); timers.forEach((id) => window.clearTimeout(id)); clearFieldErrors();
    };
  }, []);

  return (
    <div data-field-toast="" dir={s.dir} className="pointer-events-none fixed inset-x-0 top-3 z-[400] flex flex-col items-center gap-2 px-3 print:hidden">
      {notes.map((n) => {
        const Icon = n.tone === "error" ? CircleAlert : n.tone === "good" ? CheckCircle2 : Info;
        return (
          <div key={n.id} role={n.tone === "error" ? "alert" : "status"} className={`pointer-events-auto flex w-full max-w-xl items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-xl ${LOOK[n.tone]}`}>
            <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 whitespace-pre-line break-words">{n.text}</p>
            <button type="button" aria-label={s.t("close", "Close")} onClick={() => setNotes((list) => list.filter((x) => x.id !== n.id))} className="-me-1.5 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-black/10"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        );
      })}
    </div>
  );
}
