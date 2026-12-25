"use client";

/**
 * Settings → Bill Reports (owner-approved demo design, Dec 2026).
 * One thin top bar · three flat cards · one packet per report type (Loading, Receiving, Payment, Goods, Final).
 * Every kept text can be edited ✏ or deleted 🗑; a new text is added inside its own packet. Each packet shows the
 * newest 10 texts and "Show all" opens the rest — nothing is dropped. The texts are reused on Purchase Booking,
 * Sales Booking, Local Purchase and Local Sales bills (the ✎ picker on each bill).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { BILL_REPORT_KINDS, type BillReportEntry, type BillReportKind } from "@/lib/reports/bill-report-library";
import { fetchBillReportLibrary } from "@/components/reports/bill-report-library-picker";
import { cn } from "@/lib/utils";
import { DemoTopBar } from "@/components/design/demo-kit";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { KpiCards3 } from "@/components/ui/kpi-cards3";

const KIND_COLOR: Record<BillReportKind, string> = {
  loading: "#2563eb",
  receiving: "#0284c7",
  payment: "#7c3aed",
  goods: "#059669",
  final: "#ea580c",
};
const KIND_ICON: Record<BillReportKind, string> = { loading: "🚚", receiving: "📥", payment: "💳", goods: "📦", final: "📝" };
const SHOWN = 10;
const LINKED = ["Purchase Booking", "Sales Booking", "Local Purchase", "Local Sales"] as const;

export function BillReportLibraryManager() {
  const s = useErpScreen("brl");
  const nav = useErpPageNav();
  const [entries, setEntries] = useState<BillReportEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Partial<Record<BillReportKind, string>>>({});
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [expanded, setExpanded] = useState<Partial<Record<BillReportKind, boolean>>>({});
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const kindLabel = (k: BillReportKind) =>
    k === "loading" ? s.t("kind_loading", "Loading Report")
      : k === "receiving" ? s.t("kind_receiving", "Receiving Report")
        : k === "payment" ? s.t("kind_payment", "Payment Report")
          : k === "goods" ? s.t("kind_goods", "Goods Report")
            : s.t("kind_final", "Final Report");
  const kindSub = (k: BillReportKind) =>
    k === "loading" ? s.t("sub_loading", "Loading, transit and shipping details")
      : k === "receiving" ? s.t("sub_receiving", "Receiving and customs at the destination")
        : k === "payment" ? s.t("sub_payment", "Advance, balance and payment terms")
          : k === "goods" ? s.t("sub_goods", "Quantity, weight and quality notes")
            : s.t("sub_final", "Final booking / contract remarks");

  const reload = useCallback(async () => {
    setLoading(true);
    try { setEntries(await fetchBillReportLibrary()); } finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const call = async (method: "POST" | "PATCH" | "DELETE", body?: unknown, id?: string) => {
    const url = method === "DELETE" ? `/api/erp/settings/bill-report-library?id=${encodeURIComponent(id || "")}` : "/api/erp/settings/bill-report-library";
    const res = await fetch(url, { method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) throw new Error(json?.error?.message || s.t("save_failed", "Could not save. Please try again."));
    return json;
  };

  const add = async (kind: BillReportKind) => {
    const text = (drafts[kind] || "").trim();
    if (!text) return;
    setBusy(true); setNotice(null);
    try {
      const json = await call("POST", { kind, text });
      setNotice({ ok: true, text: json?.data?.added ? s.t("added", "Saved.") : s.t("already", "This text is already saved.") });
      setDrafts((d) => ({ ...d, [kind]: "" }));
      await reload();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : s.t("save_failed", "Could not save. Please try again.") });
    } finally { setBusy(false); }
  };

  const saveEdit = async () => {
    if (!editing || !editing.text.trim()) return;
    setBusy(true); setNotice(null);
    try {
      await call("PATCH", { id: editing.id, text: editing.text });
      setNotice({ ok: true, text: s.t("updated", "Changes saved.") });
      setEditing(null);
      await reload();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : s.t("save_failed", "Could not save. Please try again.") });
    } finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm(s.t("confirm_remove", "Remove this saved text?"))) return;
    setBusy(true); setNotice(null);
    try { await call("DELETE", undefined, id); await reload(); }
    catch (e) { setNotice({ ok: false, text: e instanceof Error ? e.message : s.t("remove_failed", "Could not remove.") }); }
    finally { setBusy(false); }
  };

  const match = (e: BillReportEntry) => !q.trim() || `${e.text} ${e.createdByName ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
  const byKind = useMemo(() => {
    const m = {} as Record<BillReportKind, BillReportEntry[]>;
    BILL_REPORT_KINDS.forEach((k) => { m[k] = entries.filter((e) => e.kind === k); });
    return m;
  }, [entries]);
  const byUser = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => { const k = e.createdByName || "—"; m.set(k, (m.get(k) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [entries]);

  return (
    <section dir={s.dir} className="w-full space-y-3 p-2 sm:p-4" data-testid="brl-page">
      {/* One thin blue top bar (demo kit): icon · title · search · Back */}
      <DemoTopBar
        title={s.t("title_short", "Bill Reports")}
        icon={<FileText />}
        search={q}
        onSearch={setQ}
        searchPlaceholder={s.t("search_texts", "Search report texts…")}
        onBack={nav.back}
        backLabel={s.tGlobal("pa.back", "Back")}
        testId="brl-top"
      />

      <p className="px-0.5 text-[11.5px] text-slate-500">{s.t("how", "How it works: write or save a report on any bill → it is kept here → on another bill press ✎ and pick it.")}</p>

      <KpiCards3
        cards={[
          { title: s.t("saved_texts", "Saved report texts"), sub: s.t("in_packets", "In 5 packets"), value: entries.length, rows: BILL_REPORT_KINDS.map((k) => [kindLabel(k), byKind[k].length] as [string, number]) },
          { title: s.t("linked_bills", "Linked bills"), sub: s.t("linked_sub", "Every packet opens from the ✎ button on these bills"), value: LINKED.length, rows: LINKED.map((b) => [s.t(`linked_${b.toLowerCase().replace(/ /g, "_")}`, b), `✓ ${s.t("linked", "Linked")}`] as [string, string]) },
          { title: s.t("saved_by_card", "Saved by"), sub: s.t("saved_by_sub", "User-wise"), value: byUser.length, rows: byUser.length ? byUser : [["—", 0]] }
        ]}
      />

      {notice ? <p role="status" className={cn("px-0.5 text-[11.5px] font-semibold", notice.ok ? "text-emerald-700" : "text-rose-600")}>{notice.text}</p> : null}

      {loading ? (
        <p className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading…")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {BILL_REPORT_KINDS.map((k) => {
            const all = byKind[k].filter(match);
            const list = expanded[k] ? all : all.slice(0, SHOWN);
            return (
              <section key={k} data-testid={`brl-packet-${k}`} className="flex flex-col rounded-xl border border-slate-200 border-t-4 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950" style={{ borderTopColor: KIND_COLOR[k] }}>
                <header className="flex items-start gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-50 text-base dark:bg-slate-900" aria-hidden>{KIND_ICON[k]}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[12.5px] font-extrabold text-slate-900 dark:text-slate-100">{kindLabel(k)}</h3>
                    <p className="text-[10.5px] text-slate-500">{kindSub(k)}</p>
                  </div>
                  <em className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] font-bold not-italic text-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">{byKind[k].length}</em>
                </header>
                <ol className="mt-2 flex-1 divide-y divide-slate-100 dark:divide-slate-800">
                  {list.length === 0 ? <li className="py-3 text-center text-[11px] text-slate-400">{s.t("empty", "No saved texts yet. A text is kept here when you save a report.")}</li> : null}
                  {list.map((e, i) => (
                    <li key={e.id} className="flex items-start gap-2 py-2" data-testid="brl-row">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-slate-100 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800" dir="ltr">{i + 1}</span>
                      {editing?.id === e.id ? (
                        <div className="min-w-0 flex-1">
                          <textarea rows={3} value={editing.text} onChange={(ev) => setEditing({ id: e.id, text: ev.target.value })} maxLength={5000} autoFocus
                            className="w-full resize-y rounded-lg border border-blue-300 bg-white p-2 text-xs outline-none focus:border-blue-500 dark:border-blue-800 dark:bg-slate-900" data-testid="brl-edit-text" />
                          <div className="mt-1 flex justify-end gap-1.5">
                            <button type="button" onClick={() => setEditing(null)} className="h-7 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200">{s.t("cancel", "Cancel")}</button>
                            <button type="button" onClick={saveEdit} disabled={busy || !editing.text.trim()} className="h-7 rounded-lg bg-blue-600 px-2.5 text-[11px] font-bold text-white disabled:opacity-50" data-testid="brl-edit-save">{s.t("save", "Save")}</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-200">{e.text}</p>
                            <small className="text-[10.5px] text-slate-400">{e.createdByName || "—"} · <span dir="ltr">{e.createdAt.slice(0, 10)}</span></small>
                          </div>
                          <span className="flex shrink-0 gap-1">
                            <button type="button" onClick={() => setEditing({ id: e.id, text: e.text })} disabled={busy} title={s.t("edit", "Edit")} aria-label={s.t("edit", "Edit")} data-testid="brl-edit"
                              className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"><Pencil className="h-3 w-3" /></button>
                            <button type="button" onClick={() => remove(e.id)} disabled={busy} title={s.t("remove", "Remove")} aria-label={s.t("remove", "Remove")}
                              className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-slate-700"><Trash2 className="h-3 w-3" /></button>
                          </span>
                        </>
                      )}
                    </li>
                  ))}
                </ol>
                {all.length > SHOWN ? (
                  <button type="button" onClick={() => setExpanded((x) => ({ ...x, [k]: !x[k] }))} className="mt-1 text-start text-[11px] font-bold text-blue-700 hover:underline dark:text-blue-300">
                    {expanded[k] ? s.t("show_less", "Show newest 10") : `${s.t("show_all", "Show all")} (${all.length})`}
                  </button>
                ) : null}
                <div className="mt-2 flex gap-1.5">
                  <input value={drafts[k] || ""} onChange={(ev) => setDrafts((d) => ({ ...d, [k]: ev.target.value }))} onKeyDown={(ev) => { if (ev.key === "Enter") void add(k); }}
                    placeholder={s.t("new_text_ph", "New report text…")} maxLength={5000} data-testid={`brl-new-${k}`}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800" />
                  <button type="button" onClick={() => add(k)} disabled={busy || !(drafts[k] || "").trim()} data-testid={`brl-add-${k}`}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold text-white disabled:opacity-50" style={{ background: KIND_COLOR[k] }}>
                    {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} {s.t("add", "Add")}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
