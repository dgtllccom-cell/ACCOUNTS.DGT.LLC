"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, Loader2, Paperclip, X } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { ACCEPT, checkFile } from "@/lib/whatsapp/files";
import type { DirectoryRow } from "@/lib/whatsapp/directory";
import { ownWhatsAppLink } from "@/lib/whatsapp/in-app-chat";
import { sendProblem } from "../utils/send-problem";
import { sendBroadcast, type BroadcastResult } from "../api";

const BATCH = 10;

/** Sends one message, and optionally one file, to many people at once. Each person gets it in their own chat. */
export function BroadcastDialog({ open, onClose, onSent, recipientRows }: { open: boolean; onClose: () => void; onSent: () => void; recipientRows?: DirectoryRow[] }) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [rows, setRows] = useState<DirectoryRow[] | null>(null);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(0);
  const [results, setResults] = useState<BroadcastResult[] | null>(null);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || rows || recipientRows) return;
    fetch(`/api/erp/whatsapp/directory?lang=${lang}`)
      .then((r) => r.json())
      .then((res) => (res?.ok ? setRows(res.data.rows) : setFailedToLoad(true)))
      .catch(() => setFailedToLoad(true));
  }, [open, rows, lang, recipientRows]);

  const allRows = recipientRows ?? rows;

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (allRows ?? []).filter((r) => !needle || [...r.numbers, ...r.names].join(" ").toLowerCase().includes(needle));
  }, [allRows, search]);

  if (!open) return null;
  // Scoped account recipients are one row per distinct phone; general broadcast retains its existing rows.
  const key = (r: DirectoryRow) => r.numbers[0];
  const toggle = (k: string) => setPicked((prev) => { const next = new Set(prev); if (!next.delete(k)) next.add(k); return next; });
  // Only an account-scoped send includes the primary saved ERP account number by default.
  // Owner/company choices remain optional; direct individual chats are unaffected.
  const required = new Set((recipientRows ?? []).filter((r) => r.primaryAccount).map(key));
  const selected = new Set([...required, ...picked]);
  const allShown = shown.length > 0 && shown.every((r) => selected.has(key(r)));

  function choose(f: File | undefined) {
    if (!f) return;
    const checked = checkFile(f.name, f.size);
    if (!checked.ok) {
      setProblem(checked.code === "FILE_SIZE" ? tt("wa.file_big", "This file is too large. Pictures up to 5 MB, documents up to 16 MB.") : tt("wa.file_type", "This file type is not supported. Use a picture (JPG, PNG), PDF, Word, Excel, PowerPoint, TXT or CSV."));
      return;
    }
    setProblem(null);
    setFile(f);
  }

  async function send() {
    const numbers = [...selected];
    setSending(true);
    setProblem(null);
    setDone(0);
    const all: BroadcastResult[] = [];
    try {
      for (let i = 0; i < numbers.length; i += BATCH) {
        const { results: part } = await sendBroadcast(numbers.slice(i, i + BATCH), text.trim(), file, numbers.slice(i, i + BATCH).map(nameOf));
        all.push(...part);
        setDone(Math.min(numbers.length, i + BATCH));
      }
    } catch (err) {
      setProblem((err as { code?: string })?.code === "NO_ACCOUNT"
        ? tt("wai.no_number", "No WhatsApp Business number is connected yet, so messages cannot be sent. Open WhatsApp Setup → Connect Account.")
        : tt("wa.bc_failed", "Sending failed."));
    }
    setSending(false);
    // nothing went out: stay here with the message and the people chosen, and say why
    if (!all.length) return;
    setResults(all);
    onSent();
  }

  function close() {
    if (sending) return;
    setPicked(new Set());
    setText("");
    setFile(null);
    setResults(null);
    setOpened(new Set());
    setProblem(null);
    onClose();
  }

  const okCount = results?.filter((r) => r.ok).length ?? 0;
  const reason = (r: BroadcastResult) => { const known = sendProblem(r.error, r.code); return known ? tt(...known) : r.error; };
  const nameOf = (phone: string) => allRows?.find((r) => r.numbers[0] === phone)?.names[0] ?? phone;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{tt("wa.bc_title", "Send to many")}</h2>
          <button type="button" onClick={close} disabled={sending} className="rounded-md p-1 hover:bg-accent" title={tt("common.close", "Close")}><X className="h-4 w-4" /></button>
        </div>

        {results ? (
          <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
            <p className="font-semibold">
              {okCount} / {results.length} {tt("wa.bc_sent", "sent")}
            </p>
            {problem && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem}</p>}
            {results.filter((r) => !r.ok).map((r) => (
              <div key={r.phone} className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <p className="font-medium">{nameOf(r.phone)} <span dir="ltr">{r.phone}</span></p>
                <p>{reason(r)}</p>
                {r.code !== "CHAT_ELSEWHERE" && (
                  <a
                    data-whatsapp-outside
                    href={ownWhatsAppLink(r.phone, text.trim())}
                    target="erp-own-whatsapp"
                    onClick={() => setOpened((prev) => new Set(prev).add(r.phone))}
                    className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${opened.has(r.phone) ? "border border-emerald-600 text-emerald-700 dark:text-emerald-400" : "bg-[#25D366] text-white"}`}
                  >
                    {opened.has(r.phone) ? <Check className="h-3.5 w-3.5" /> : <ExternalLink className="h-3.5 w-3.5" />}
                    {tt("wa.free_own", "Send free from my WhatsApp")}
                  </a>
                )}
              </div>
            ))}
            {file && results.some((r) => !r.ok) && <p className="text-xs text-muted-foreground">{tt("wa.free_file", "Attach the file yourself in WhatsApp.")}</p>}
            <button type="button" onClick={close} className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{tt("common.close", "Close")}</button>
          </div>
        ) : (
          <>
            <div className="space-y-2 border-b border-border p-3">
              <input
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tt("wa.dir_search", "Search name or number")}
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={allShown} disabled={sending} onChange={() => setPicked((prev) => { const next = new Set(prev); shown.forEach((r) => { if (!required.has(key(r))) { if (allShown) next.delete(key(r)); else next.add(key(r)); } }); return next; })} />
                {tt("wa.bc_all", "Select all")} <span className="text-muted-foreground" dir="ltr">({selected.size})</span>
              </label>
            </div>
            <div className="min-h-[140px] flex-1 space-y-2 overflow-y-auto p-3">
              {failedToLoad && <p className="p-3 text-sm text-destructive">{tt("wa.dir_failed", "The list could not be loaded.")}</p>}
              {!allRows && !failedToLoad && <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
              {shown.map((r) => (
                <label key={key(r)} className={`flex min-h-16 items-center gap-3 rounded-xl border px-3 py-2 text-sm ${required.has(key(r)) ? "border-emerald-500 bg-emerald-500/10" : selected.has(key(r)) ? "cursor-pointer border-emerald-500/60 bg-emerald-500/5" : "cursor-pointer border-border bg-card hover:bg-accent"}`}>
                  <input type="checkbox" checked={selected.has(key(r))} disabled={sending || required.has(key(r))} onChange={() => toggle(key(r))} />
                  <span className="min-w-0 flex-1 break-words">{r.names.join(", ")}{required.has(key(r)) && <span className="ms-1 text-xs font-medium text-emerald-600" aria-label={tt("wa.dir_account", "Account")}> · {tt("wa.dir_account", "Account")}</span>}<span className="mt-0.5 block break-all text-xs text-muted-foreground tabular-nums" dir="ltr">{key(r)}</span></span>
                </label>
              ))}
            </div>
            <div className="space-y-2 border-t border-border p-3">
              {file && (
                <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-1.5 text-xs">
                  <span className="truncate">{file.name}</span>
                  <button type="button" onClick={() => setFile(null)}><X className="h-3.5 w-3.5" /></button>
                </div>
              )}
              <textarea
                className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={tt("wa.bc_message", "Write the message…")}
              />
              <p className="text-[11px] text-muted-foreground">
                {tt("wa.free_rule", "Only free messages go from here: to people who wrote to you in the last 24 hours. For the others a green button opens your own WhatsApp with the message ready.")}
              </p>
              {problem && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{problem}</p>}
              <div className="flex items-center gap-2">
                <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
                <button type="button" onClick={() => fileInput.current?.click()} disabled={sending} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50">
                  <Paperclip className="h-4 w-4" />
                  {tt("wa.attach", "Attach")}
                </button>
                <button
                  type="button"
                  onClick={send}
                  disabled={sending || selected.size === 0 || (!text.trim() && !file)}
                  className="ms-auto inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {sending ? `${done} / ${selected.size}` : `${tt("wa.bc_send", "Send")} (${selected.size})`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
