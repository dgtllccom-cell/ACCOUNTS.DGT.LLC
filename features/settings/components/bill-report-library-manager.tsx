"use client";

/** Settings → Bill Report Details: the shared Loading / Payment / Goods / Final report texts used on every bill. */

import React, { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, Plus, Trash2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { BILL_REPORT_KINDS, type BillReportEntry, type BillReportKind } from "@/lib/reports/bill-report-library";
import { fetchBillReportLibrary } from "@/components/reports/bill-report-library-picker";
import { cn } from "@/lib/utils";
import { ListBar } from "@/components/ui/list-bar";

const KIND_STYLE: Record<BillReportKind, string> = {
  loading: "bg-blue-600",
  receiving: "bg-sky-600",
  payment: "bg-violet-600",
  goods: "bg-emerald-600",
  final: "bg-orange-500",
};

export function BillReportLibraryManager() {
  const s = useErpScreen("brl");
  const [kind, setKind] = useState<BillReportKind>("loading");
  const [entries, setEntries] = useState<BillReportEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const kindLabel = (k: BillReportKind) =>
    k === "loading" ? s.t("kind_loading", "Loading Report")
      : k === "receiving" ? s.t("kind_receiving", "Receiving Report")
      : k === "payment" ? s.t("kind_payment", "Payment Report")
        : k === "goods" ? s.t("kind_goods", "Goods Report")
          : s.t("kind_final", "Final Report");

  const reload = useCallback(async () => {
    setLoading(true);
    try { setEntries(await fetchBillReportLibrary()); } finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    setBusy(true); setNotice(null);
    try {
      const res = await fetch("/api/erp/settings/bill-report-library", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error?.message || s.t("save_failed", "Could not save. Please try again."));
      setNotice({ ok: true, text: json?.data?.added ? s.t("added", "Saved.") : s.t("already", "This text is already saved.") });
      setDraft("");
      await reload();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : s.t("save_failed", "Could not save. Please try again.") });
    } finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm(s.t("confirm_remove", "Remove this saved text?"))) return;
    setBusy(true); setNotice(null);
    try {
      const res = await fetch(`/api/erp/settings/bill-report-library?id=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) throw new Error(json?.error?.message || s.t("remove_failed", "Could not remove."));
      await reload();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : s.t("remove_failed", "Could not remove.") });
    } finally { setBusy(false); }
  };

  const list = entries.filter((e) => e.kind === kind);
  const shown = list.filter((e) => !q.trim() || `${e.text} ${e.createdByName ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <section dir={s.dir} className="mx-auto w-full max-w-5xl space-y-3 p-2 sm:p-4">
      <header className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-blue-50 dark:bg-blue-950/40"><FileText className="h-5 w-5 text-blue-600" /></div>
        <div>
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">{s.t("title", "Bill Report Details")}</h1>
          <p className="text-[11px] text-slate-500">{s.t("subtitle", "Loading, Payment, Goods and Final report texts — reused on Purchase Booking, Sales Booking, Local Purchase and Local Sales bills.")}</p>
        </div>
      </header>

      <nav className="flex flex-wrap gap-1.5">
        {BILL_REPORT_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} data-testid={`brl-tab-${k}`}
            className={cn("h-8 rounded-full border px-3.5 text-xs font-semibold transition",
              kind === k ? cn("border-transparent text-white shadow-sm", KIND_STYLE[k]) : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200")}>
            {kindLabel(k)} <span className="ms-1 opacity-70" dir="ltr">({entries.filter((e) => e.kind === k).length})</span>
          </button>
        ))}
      </nav>

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <label htmlFor="brl-new" className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">{s.t("new_text", "New text")} — {kindLabel(kind)}</label>
        <textarea id="brl-new" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={5000}
          className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs outline-none focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        <div className="mt-2 flex items-center justify-between gap-2">
          {notice ? <p role="status" className={cn("text-[11px] font-semibold", notice.ok ? "text-emerald-700" : "text-rose-600")}>{notice.text}</p> : <span />}
          <button type="button" onClick={add} disabled={busy || !draft.trim()} data-testid="brl-add"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} {s.t("add", "Add")}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <ListBar
          title={s.t("list_title", "Bill Report Details")}
          count={shown.length}
          countLabel={s.t("records", "records")}
          search={q}
          onSearch={(v) => { setQ(v); setPage(1); }}
          searchPlaceholder={s.t("search", "Search…")}
          pager={{ page, pageSize, onPageChange: setPage, onPageSizeChange: (n) => { setPageSize(n); setPage(1); } }}
        />
        {loading ? (
          <p className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading…")}</p>
        ) : shown.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">{s.t("empty", "No saved texts yet. A text is kept here when you save a report.")}</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className={cn("px-3 py-2", s.textStart)}>#<span className="block text-[10px] font-medium text-slate-400">{s.t("col_text", "Text")}</span></th>
                <th className={cn("w-40 px-3 py-2", s.textStart)}>{s.t("col_saved_by", "Saved by")}</th>
                <th className="w-12 px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.slice((page - 1) * pageSize, page * pageSize).map((e, i) => (
                <tr key={e.id} className="align-top">
                  <td className="px-3 py-2">
                    <b className="block font-mono text-slate-700 dark:text-slate-200" dir="ltr">{(page - 1) * pageSize + i + 1}</b>
                    <span className="block whitespace-pre-line leading-relaxed text-slate-600 dark:text-slate-300">{e.text}</span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-500">{e.createdByName || "—"}<span className="block" dir="ltr">{e.createdAt.slice(0, 10)}</span></td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => remove(e.id)} disabled={busy} aria-label={s.t("remove", "Remove")} title={s.t("remove", "Remove")}
                      className="grid h-7 w-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
