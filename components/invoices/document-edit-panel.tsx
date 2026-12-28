"use client";

/** Change the words of ONE print (names, ports, vessel, notes) and keep it as a named copy. The bill itself is never changed. */
import { useCallback, useEffect, useState } from "react";
import { Save, X } from "lucide-react";
import { apiFetch, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { DocumentCopy } from "@/lib/reports/trade-documents/document-copies";
import { applyDocumentEdits, MAX_EXTRA_LINES, PARTY_EDIT_FIELDS, TRANSPORT_EDIT_FIELDS, type DocumentEdits } from "@/lib/reports/trade-documents/document-edits";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

const LABEL: Record<string, string> = { name: "dname.name", address: "common.address", phone: "tdoc.phone", email: "tdoc.email", taxId: "tdoc.tax_id", blNumber: "tdoc.bl_no", vessel: "tdoc.vessel", voyage: "dname.voyage", portOfLoading: "tdoc.port_loading", portOfDischarge: "tdoc.port_discharge", finalDestination: "tdoc.final_destination", marks: "dname.marks" };
const ROAD = { blNumber: "tdoc.bilty_no", vessel: "tdoc.truck_no" };
/** the truck's and the plane's own words for the same two boxes */
const OWN_LABEL: Record<string, Record<string, string>> = { air_waybill: { blNumber: "tdoc.awb_no", vessel: "tdoc.flight" }, bilty: ROAD, freight_bilty: ROAD, truck_receipt: ROAD };
const inputClass = "min-h-10 w-full rounded border border-slate-600 bg-slate-900 px-2.5 text-sm text-slate-100 outline-none focus:border-blue-400";

export function DocumentEditPanel({ base, heading, edits, onEdits, onOpenCopy, flags, templateId, lang }: {
  base: TradeDocumentInput; heading: string; edits: DocumentEdits; onEdits: (e: DocumentEdits) => void; onOpenCopy: (c: DocumentCopy) => void; 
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

  const group = (title: string, children: React.ReactNode) => <fieldset className="grid gap-2 border-0 p-0"><legend className="mb-1 text-sm font-bold text-white">{title}</legend>{children}</fieldset>;
  const box = (key: string, label: string, value: unknown, set: (v: string) => void) => (
    <label key={`${key}|${String(value ?? "")}`} className="grid gap-1 text-xs font-semibold text-slate-300">{label}
      <input dir="auto" data-testid={`edit-${key}`} className={inputClass} defaultValue={String(value ?? "")} onBlur={(e) => { if (e.target.value !== String(value ?? "")) set(e.target.value); }} />
    </label>
  );
  const party = (role: "seller" | "buyer" | "notifyParty", title: string) => group(title, PARTY_EDIT_FIELDS.map((f) => box(`${role}-${f}`, tt(LABEL[f]), now[role]?.[f], (v) => onEdits({ ...edits, [role]: { ...edits[role], [f]: v } }))));

  return (
    <div data-testid="document-edit-panel" className="flex w-full flex-col gap-4 text-start">
      <p className="text-xs leading-relaxed text-slate-300">{tt("dname.edit_note")}</p>
      {box("title", tt("dname.heading"), heading, (v) => onEdits({ ...edits, title: v }))}
      <div className="grid gap-4">
        {party("seller", tt("tdoc.seller"))}
        {party("buyer", tt("tdoc.buyer"))}
        {party("notifyParty", tt("tdoc.notify_party"))}
      </div>
      <div className="grid gap-2">
        {TRANSPORT_EDIT_FIELDS.map((f) => box(f, tt(OWN_LABEL[base.docType]?.[f] ?? LABEL[f]), now.transport?.[f], (v) => onEdits({ ...edits, transport: { ...edits.transport, [f]: v } })))}
        {box("containers", tt("tdoc.containers"), (now.transport?.containers ?? []).join(", "), (v) => onEdits({ ...edits, containers: v }))}
        {box("paymentTerms", tt("tdoc.payment_terms"), now.delivery?.paymentTerms, (v) => onEdits({ ...edits, paymentTerms: v }))}
      </div>
      <label className="grid gap-1 text-xs font-semibold text-slate-300">{tt("tdoc.notes")}
        <textarea dir="auto" data-testid="edit-notes" rows={3} className={`${inputClass} py-2`} defaultValue={now.notes ?? ""} onBlur={(e) => { if (e.target.value !== (now.notes ?? "")) onEdits({ ...edits, notes: e.target.value }); }} />
      </label>
      <div className="flex flex-col gap-2">
        <input dir="auto" className={inputClass} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("dname.copy_name")} aria-label={tt("dname.copy_name")} />
        <button type="button" data-testid="save-copy" disabled={busy} onClick={() => void save()} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Save className="h-4 w-4" />{tt("dname.save_copy")}</button>
      </div>
      <p role="status" hidden={!message} className={`text-sm font-semibold ${message?.ok ? "text-emerald-300" : "text-rose-300"}`}>{message?.text}</p>
      {copies.length > 0 && group(tt("dname.copies"), (
        <ul className="divide-y divide-slate-700 rounded-md border border-slate-600">
          {copies.map((c, i) => (
            <li key={i}><button type="button" data-testid="open-copy" onClick={() => onOpenCopy(c)} className="flex min-h-10 w-full items-center justify-between gap-3 px-3 text-start text-sm hover:bg-slate-700"><b dir="auto" className="truncate text-white">{c.name}</b><bdi className="shrink-0 text-xs text-slate-300">{new Date(c.savedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</bdi></button></li>
          ))}
        </ul>
      ))}
    </div>
  );
}

/** Lines of the user's own in the details box of this print, such as "Gate pass no." and its number. */
export function ExtraLines({ lines, onLines, lang }: { lines: Array<{ label: string; value: string }>; onLines: (l: Array<{ label: string; value: string }>) => void; lang: SupportedLanguage }) {
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const w = (k: string) => t(lang, `dname.${k}` as never);
  const ready = label.trim() && value.trim();
  return (
    <form data-testid="extra-lines" className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (!ready) return; onLines([...lines.filter((l) => l.label !== label.trim()), { label: label.trim(), value: value.trim() }]); setLabel(""); setValue(""); }}>
      <h3 className="border-b border-slate-700 pb-1 text-xs font-bold text-blue-300">{w("add_line")}</h3>
      {lines.map((l) => (
        <div key={l.label} className="flex min-h-10 items-center justify-between gap-2 rounded bg-slate-800 ps-3 text-sm text-slate-100"><span className="min-w-0 truncate"><bdi>{l.label}</bdi>: <bdi>{l.value}</bdi></span>
          <button type="button" aria-label={`${t(lang, "ostudio.remove")} ${l.label}`} onClick={() => onLines(lines.filter((x) => x !== l))} className="grid h-10 w-10 shrink-0 place-items-center text-slate-300 hover:text-white"><X className="h-4 w-4" /></button></div>
      ))}
      {lines.length < MAX_EXTRA_LINES && <>
        <input dir="auto" data-testid="line-label" maxLength={60} className={inputClass} placeholder={w("line_label")} aria-label={w("line_label")} value={label} onChange={(e) => setLabel(e.target.value)} />
        <input dir="auto" data-testid="line-value" maxLength={200} className={inputClass} placeholder={w("line_value")} aria-label={w("line_value")} value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" data-testid="line-add" disabled={!ready} className="min-h-10 rounded border border-slate-600 bg-slate-800 text-sm font-bold text-slate-100 hover:border-blue-400 disabled:opacity-50">{t(lang, "ostudio.col_add")}</button>
      </>}
    </form>
  );
}
