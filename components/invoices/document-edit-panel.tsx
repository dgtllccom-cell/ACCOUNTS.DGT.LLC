"use client";

/** Change the words of ONE print (names, ports, vessel, notes) and keep it as a named copy. The bill itself is never changed. */
import { useCallback, useEffect, useState } from "react";
import { Save, X } from "lucide-react";
import { apiFetch, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { DocumentCopy } from "@/lib/reports/trade-documents/document-copies";
import { applyDocumentEdits, PARTY_EDIT_FIELDS, TRANSPORT_EDIT_FIELDS, type DocumentEdits } from "@/lib/reports/trade-documents/document-edits";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

const LABEL: Record<string, string> = { name: "dname.name", address: "common.address", phone: "tdoc.phone", email: "tdoc.email", taxId: "tdoc.tax_id", blNumber: "tdoc.bl_no", vessel: "tdoc.vessel", voyage: "dname.voyage", portOfLoading: "tdoc.port_loading", portOfDischarge: "tdoc.port_discharge", finalDestination: "tdoc.final_destination", marks: "dname.marks" };
const inputClass = "min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-blue-600";

export function DocumentEditPanel({ base, heading, edits, onEdits, onOpenCopy, onClose, flags, templateId, lang }: {
  base: TradeDocumentInput; heading: string; edits: DocumentEdits; onEdits: (e: DocumentEdits) => void; onOpenCopy: (c: DocumentCopy) => void; onClose: () => void;
  flags: unknown; templateId: string; lang: SupportedLanguage;
}) {
  const tt = (key: string, fb?: string) => t(lang, key as never, fb);
  const now = applyDocumentEdits(base, edits);
  const [copies, setCopies] = useState<DocumentCopy[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    try { setCopies((await apiFetch<{ copies?: DocumentCopy[] }>(`/api/erp/public-document-links?docNo=${encodeURIComponent(base.docNo)}`))?.copies ?? []); } catch { /* the list stays as it was */ }
  }, [base.docNo]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      const { publicUrl: _url, ...doc } = now;
      await apiPost("/api/erp/public-document-links", { copy: true, snapshot: { ...doc, copyName: (name.trim() || heading).slice(0, 80) }, templateId, flags, docNo: base.docNo });
      setName(""); setMessage({ ok: true, text: tt("dname.copy_saved") });
      await load();
    } catch { setMessage({ ok: false, text: tt("dname.copy_failed") }); } finally { setBusy(false); }
  };

  const group = (title: string, children: React.ReactNode) => <fieldset className="grid gap-2 border-0 p-0"><legend className="mb-1 text-sm font-bold text-slate-900">{title}</legend>{children}</fieldset>;
  const box = (key: string, label: string, value: unknown, set: (v: string) => void) => (
    <label key={`${key}|${String(value ?? "")}`} className="grid gap-1 text-xs font-semibold text-slate-700">{label}
      <input dir="auto" data-testid={`edit-${key}`} className={inputClass} defaultValue={String(value ?? "")} onBlur={(e) => { if (e.target.value !== String(value ?? "")) set(e.target.value); }} />
    </label>
  );
  const party = (role: "seller" | "buyer" | "notifyParty", title: string) => group(title, PARTY_EDIT_FIELDS.map((f) => box(`${role}-${f}`, tt(LABEL[f]), now[role]?.[f], (v) => onEdits({ ...edits, [role]: { ...edits[role], [f]: v } }))));

  return (
    <aside data-testid="document-edit-panel" aria-label={tt("dname.edit")} className="flex w-full flex-col gap-5 border-b border-slate-200 bg-slate-50 p-4 text-start print:hidden">
      <div className="flex items-start justify-between gap-2">
        <div><h3 className="text-base font-bold text-slate-900">{tt("dname.edit")}</h3><p className="text-sm text-slate-600">{tt("dname.edit_note")}</p></div>
        <button type="button" onClick={onClose} aria-label={tt("common.close", "Close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-slate-200"><X className="h-5 w-5" /></button>
      </div>
      {box("title", tt("dname.heading"), heading, (v) => onEdits({ ...edits, title: v }))}
      <div className="grid gap-5 md:grid-cols-3">
        {party("seller", tt("tdoc.seller"))}
        {party("buyer", tt("tdoc.buyer"))}
        {party("notifyParty", tt("tdoc.notify_party"))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
        {TRANSPORT_EDIT_FIELDS.map((f) => box(f, tt(LABEL[f]), now.transport?.[f], (v) => onEdits({ ...edits, transport: { ...edits.transport, [f]: v } })))}
        {box("containers", tt("tdoc.containers"), (now.transport?.containers ?? []).join(", "), (v) => onEdits({ ...edits, containers: v }))}
        {box("paymentTerms", tt("tdoc.payment_terms"), now.delivery?.paymentTerms, (v) => onEdits({ ...edits, paymentTerms: v }))}
      </div>
      <label className="grid gap-1 text-xs font-semibold text-slate-700">{tt("tdoc.notes")}
        <textarea dir="auto" data-testid="edit-notes" rows={3} className={`${inputClass} py-2`} defaultValue={now.notes ?? ""} onBlur={(e) => { if (e.target.value !== (now.notes ?? "")) onEdits({ ...edits, notes: e.target.value }); }} />
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input dir="auto" className={inputClass} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("dname.copy_name")} aria-label={tt("dname.copy_name")} />
        <button type="button" data-testid="save-copy" disabled={busy} onClick={() => void save()} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Save className="h-4 w-4" />{tt("dname.save_copy")}</button>
      </div>
      <p role="status" hidden={!message} className={`text-sm font-semibold ${message?.ok ? "text-emerald-800" : "text-rose-700"}`}>{message?.text}</p>
      {copies.length > 0 && group(tt("dname.copies"), (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
          {copies.map((c, i) => (
            <li key={i}><button type="button" data-testid="open-copy" onClick={() => onOpenCopy(c)} className="flex min-h-10 w-full items-center justify-between gap-3 px-3 text-start text-sm hover:bg-blue-50"><b dir="auto" className="truncate text-slate-900">{c.name}</b><bdi className="shrink-0 text-xs text-slate-600">{new Date(c.savedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</bdi></button></li>
          ))}
        </ul>
      ))}
    </aside>
  );
}
