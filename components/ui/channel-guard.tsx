"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { typedMatches } from "@/lib/channels/typed-confirmation";

/** The only way to remove a WhatsApp number or a mailbox: read the warning and type the number / address. */
export function RemoveChannelDialog({ value, onCancel, onRemove }: { value: string; onCancel: () => void; onRemove: (typed: string) => Promise<void> | void }) {
  const s = useErpScreen("guard");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = typedMatches(value, typed);
  return (
    <div dir={s.dir} role="alertdialog" aria-modal="true" className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4">
      <form
        className="w-full max-w-md space-y-4 rounded-2xl border-2 border-rose-500 bg-white p-5 text-start shadow-2xl dark:bg-slate-950"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ready || busy) return;
          setBusy(true);
          try { await onRemove(typed); } finally { setBusy(false); }
        }}
      >
        <p className="flex items-center gap-2 text-base font-black text-rose-700 dark:text-rose-400"><AlertTriangle className="h-5 w-5 shrink-0" />{s.t("remove_title", "Do you really want to remove it?")}</p>
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{s.t("remove_warning", "Messages on it will stop at once, in every branch that uses it. It is not erased: the Super Admin can bring it back.")}</p>
        <label className="block space-y-1.5 text-sm">
          <span>{s.t("type_to_confirm", "To remove it, type this exactly:")}</span>
          <b dir="ltr" className="block select-all text-start text-base">{value}</b>
          <input autoFocus dir="ltr" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-400" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus={false} onClick={onCancel} className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white dark:bg-slate-100 dark:text-slate-900">{s.t("keep", "No, keep it")}</button>
          <button type="submit" disabled={!ready || busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-rose-500 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-40 dark:text-rose-400">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}{s.t("remove", "Yes, remove it")}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Removed numbers / mailboxes, each with one button to bring it back. */
export function RemovedChannels({ rows, onBringBack }: { rows: { id: string; value: string; name: string }[]; onBringBack: (id: string) => Promise<void> | void }) {
  const s = useErpScreen("guard");
  const [busy, setBusy] = useState<string | null>(null);
  if (!rows.length) return null;
  return (
    <section dir={s.dir} data-testid="removed-channels" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
      <p className="text-sm font-bold text-amber-900 dark:text-amber-200">{s.t("removed_list", "Removed, can be brought back")}</p>
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm dark:bg-slate-950">
          <span className="min-w-0"><b dir="ltr">{row.value}</b>{row.name && row.name !== row.value ? <span className="text-muted-foreground"> · {row.name}</span> : null}</span>
          <button type="button" disabled={busy !== null} onClick={async () => { setBusy(row.id); try { await onBringBack(row.id); } finally { setBusy(null); } }} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
            {busy === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}{s.t("bring_back", "Bring back")}
          </button>
        </div>
      ))}
    </section>
  );
}
