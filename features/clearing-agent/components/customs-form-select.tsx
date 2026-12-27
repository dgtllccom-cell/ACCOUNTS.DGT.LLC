"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, Send, X } from "lucide-react";
import { apiPost } from "@/lib/api/client";
import { CUSTOMS_FORMS, customsWorks, type CustomsForm } from "@/lib/clearing/customs-entries";
import { t } from "@/lib/i18n/ui";

export const customsFormName = (lang: string, id: CustomsForm) => { const f = CUSTOMS_FORMS.find((x) => x.id === id)!; return t(lang as never, `com.${f.key}` as never, f.name); };

/** Which of the four customs forms of the Clearing Agent a piece of customs work goes to. */
export function CustomsFormSelect({ lang, value, onChange, bare, disabled, label }: { lang: string; value: CustomsForm; onChange: (form: CustomsForm) => void; bare?: boolean; disabled?: boolean; label?: string }) {
  const name = t(lang as never, "com.cf_goes_to" as never, "Customs Form");
  const select = <select data-testid="customs-form" aria-label={label ?? name} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value as CustomsForm)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{CUSTOMS_FORMS.map((f) => <option key={f.id} value={f.id}>{customsFormName(lang, f.id)}</option>)}</select>;
  return bare ? select : <div><span className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">{name} *</span>{select}</div>;
}

/** Transfer of an order's customs work: every customs place with its office, and the form it goes to. */
export function SendToCustomsForm({ lang, order, onClose, onSent }: { lang: string; order: Record<string, any> & { id: string }; onClose: () => void; onSent: () => Promise<void> | void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), works = customsWorks(order);
  const [pick, setPick] = useState<Record<string, CustomsForm>>({}), [busy, setBusy] = useState(""), [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const send = async (key: string, form: CustomsForm) => {
    setBusy(key); setMessage(null);
    try {
      const done = await apiPost<any>(`/api/erp/clearing-agent/customer-order/${order.id}/office-work`, { action: "customs_form", key, form });
      setMessage(done?.failed ? { ok: false, text: done.failed } : { ok: true, text: tt("cf_sent", "Sent. It is now in {form}.").replace("{form}", customsFormName(lang, form)) });
      await onSent();
    } catch (e: any) { setMessage({ ok: false, text: e?.message || tt("jr_not_saved", "This was not saved. Try again.") }); } finally { setBusy(""); }
  };
  return createPortal(
    <div role="dialog" data-over-paper aria-modal="true" aria-label={tt("cf_send_title", "Send customs work to a form")} data-testid="send-customs" className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-slate-900/50 p-3" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <section className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white text-xs text-slate-900 dark:bg-slate-900 dark:text-white">
        <header className="flex items-center gap-2 bg-blue-900 px-4 py-3 text-white"><Landmark className="h-5 w-5" /><div className="me-auto"><h2 className="m-0 text-sm font-bold">{tt("cf_send_title", "Send customs work to a form")}</h2><p className="m-0 text-blue-200"><span dir="ltr">{order.order_no}</span>{order.customer_name ? `, ${order.customer_name}` : ""}</p></div><button type="button" autoFocus aria-label={tt("close", "Close")} onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-blue-800"><X className="h-4 w-4" /></button></header>
        {message && <p role={message.ok ? "status" : "alert"} className={`m-0 px-4 py-2.5 font-bold ${message.ok ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-200"}`}>{message.text}</p>}
        {!works.length ? <p className="m-0 px-4 py-8 text-center text-slate-600 dark:text-slate-300">{tt("cf_no_office", "No office is chosen for the customs work yet. Choose it in the first step of the order.")}</p> : (
          <ul className="m-0 list-none divide-y divide-slate-200 p-0 dark:divide-slate-800">{works.map((w) => { const form = pick[w.key] ?? w.form, there = w.sent && form === w.form; return (
            <li key={w.key} data-testid="send-customs-row" className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_230px_130px]">
              <div><b>{w.place}</b><span className="mt-0.5 block text-slate-600 dark:text-slate-400">{[w.userName, w.officeName].filter(Boolean).join(", ")}</span></div>
              <CustomsFormSelect lang={lang} bare label={`${tt("cf_goes_to", "Customs Form")}, ${w.place}`} disabled={w.done} value={form} onChange={(v) => setPick({ ...pick, [w.key]: v })} />
              <button type="button" disabled={w.done || there || !!busy} onClick={() => void send(w.key, form)} className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 font-bold ${w.done || there ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60"}`}>{w.done ? tt("ce_cleared", "Cleared") : there ? tt("cf_is_sent", "Sent") : <><Send className="h-4 w-4 rtl:-scale-x-100" />{tt("send", "Send")}</>}</button>
            </li>); })}</ul>)}
      </section>
    </div>, document.body);
}
