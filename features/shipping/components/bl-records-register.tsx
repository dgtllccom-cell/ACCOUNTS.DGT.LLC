"use client";

import { DemoChip, DemoListBar, DemoTablePanel, DemoTopBar, demoGhostBtn, demoNewBtn, demoSelect } from "@/components/design/demo-kit";
import { IntakeDraftPicker } from "@/features/document-intelligence/components/intake-draft-picker";
import { useCallback, useEffect, useState } from "react";
import { Edit2, Eye, Plus, RefreshCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Th } from "@/components/ui/translated-th";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import { ENTRY_STATUSES, MODES, byWork, statusWord, toneOf, type EntryMode, type Tone, type Word } from "@/lib/shipping/transport-entries";
import { BlEntryView, MODE_ICONS } from "./bl-entry-view";

type EntryRow = {
  id: string;
  bl_number: string | null;
  shipping_line_name: string | null;
  vessel_name: string | null;
  voyage_number: string | null;
  container_number: string | null;
  loading_port: string | null;
  discharge_port: string | null;
  eta: string | null;
  etd: string | null;
  shipment_status: string | null;
  report_payload?: any;
  created_at: string;
  city_branches?: { name?: string; code?: string } | null;
  country_branches?: { name?: string; code?: string } | null;
};

/** The state of the work on the edge of the line: not started red, running yellow, complete plain. */
const EDGE: Record<Tone, string> = {
  red: "[&>td:first-child]:shadow-[inset_4px_0_0_#e11d48] rtl:[&>td:first-child]:shadow-[inset_-4px_0_0_#e11d48]",
  yellow: "[&>td:first-child]:shadow-[inset_4px_0_0_#f59e0b] rtl:[&>td:first-child]:shadow-[inset_-4px_0_0_#f59e0b]",
  done: ""
};
const TONES: Array<{ tone: Tone; word: Word; dot: string }> = [
  { tone: "red", word: ["tent.tone_red", "Not started"], dot: "bg-rose-500" },
  { tone: "yellow", word: ["tent.tone_yellow", "Running"], dot: "bg-amber-400" },
  { tone: "done", word: ["tent.tone_done", "Complete"], dot: "bg-slate-300" }
];

/** What moves the goods: vessel and voyage, truck and driver, flight and pieces, train and wagon. */
export function vehicleOf(mode: EntryMode, r: Pick<EntryRow, "vessel_name" | "voyage_number" | "container_number" | "report_payload">): [string, string] {
  const x = r.report_payload?.transport ?? {};
  const pair = mode === "sea" ? [r.vessel_name, r.voyage_number] : mode === "road" ? [r.container_number, x.driverName] : mode === "air" ? [r.voyage_number, x.pieces] : [r.voyage_number, r.container_number];
  return [String(pair[0] || "-"), String(pair[1] || "-")];
}
const branchOf = (r: EntryRow) => r.city_branches?.name || r.city_branches?.code || r.country_branches?.name || "-";

/** The register of one way of transport. The four Shipping Line entries are this one component with another `mode`. */
export function BlRecordsRegister({ mode = "sea", lang: langProp, initialStatus = "", initialQuery = "" }: { mode?: EntryMode; lang?: SupportedLanguage; initialStatus?: string; initialQuery?: string }) {
  const s = useErpScreen("bler", langProp ?? "en"), lang = s.lang as SupportedLanguage, m = MODES[mode], Icon = MODE_ICONS[mode];
  const _ = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);
  const word = (w: Word) => t(lang, w[0] as never, w[1]).replace(/\s*\*\s*$/, "");

  const [rows, setRows] = useState<EntryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [tone, setTone] = useState<Tone | "">("");
  const [open, setOpen] = useState<{ record: EntryRow | null; readOnly: boolean } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const read = useCallback(async (q: string): Promise<EntryRow[]> => {
    const params = new URLSearchParams({ mode, limit: "300", lang });
    if (q.trim()) params.set("q", q.trim());
    const res = await fetch(`/api/erp/shipping/bl-records?${params.toString()}`, { cache: "no-store" });
    const json = await res.json();
    // the API answers 200 with a setup message when the table itself could not be read
    if (!res.ok || !json?.ok || json.data?.setupRequired) throw new Error(json?.error?.message || json?.data?.setupMessage || "");
    return Array.isArray(json.data?.records) ? json.data.records : [];
  }, [mode, lang]);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      setRows(await read(q));
      setFailed("");
    } catch (error) {
      setFailed([t(lang, "tent.err_read", "The entries could not be read. Press Refresh."), error instanceof Error ? error.message : ""].filter(Boolean).join(" "));
    } finally {
      setLoading(false);
    }
  }, [read, lang]);

  useEffect(() => {
    void load(initialQuery);
  }, [load, initialQuery]);

  const byStatus = rows.filter((r) => !statusFilter || (r.shipment_status || "").toLowerCase() === statusFilter.toLowerCase());
  const shown = byWork(byStatus.filter((r) => !tone || toneOf(r.shipment_status) === tone));
  const otherStatuses = [...new Set(rows.map((r) => r.shipment_status || "").concat(statusFilter))].filter((x) => x && !(ENTRY_STATUSES as readonly string[]).includes(x));

  async function remove(r: EntryRow) {
    if (!confirm(_("tent.confirm_delete", "Delete entry {no}?").replace("{no}", r.bl_number ?? ""))) return;
    setDeletingId(r.id);
    setNote("");
    try {
      const res = await fetch(`/api/erp/shipping/bl-records?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error?.message || "");
      await load(query);
    } catch (error) {
      setFailed((error instanceof Error && error.message) || _("tent.err_delete", "The entry was not deleted. Try again."));
    } finally {
      setDeletingId(null);
    }
  }

  function show(record: EntryRow | null, readOnly = false) {
    setNote("");
    setOpen({ record, readOnly });
  }
  function back() {
    setOpen(null);
    void load(query);
  }

  if (open) {
    return (
      <div dir={s.dir} className="p-3">
        <BlEntryView
          key={`${open.record?.id ?? "new"}-${open.readOnly}`}
          mode={mode}
          initialRecord={open.record}
          readOnly={open.readOnly}
          onEdit={() => show(open.record)}
          onSaved={(message) => { setNote(message); back(); }}
          onBack={back}
        />
      </div>
    );
  }

  const act = "h-7 px-2 text-xs font-semibold";
  const arrow = s.isRtl ? "←" : "→";
  return (
    <div dir={s.dir} className="mx-auto max-w-[1680px] space-y-3 p-3" data-testid={`entry-register-${mode}`}>
      <DemoTopBar icon={<Icon />} title={word(m.title)}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void load(query); }}>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={word(m.search)} aria-label={word(m.search)}
            className="h-8 w-full rounded-[9px] border-0 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-64" />
        </form>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label={_("bler.col_status", "Status")} className={demoSelect}>
          <option value="">{_("tent.all", "All")}</option>
          {[...ENTRY_STATUSES, ...otherStatuses].map((x) => <option key={x} value={x}>{word(statusWord(x))}</option>)}
        </select>
        <button type="button" className={demoGhostBtn} onClick={() => void load(query)} disabled={loading} aria-label={_("common.refresh", "Refresh")}>
          <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
        <JournalPrintButton
          title={word(m.title)}
          columns={[
            { key: "bl_number", label: word(m.doc.word), align: "center" },
            { key: (r) => String((r as any).report_payload?.orderNo ?? ""), label: _("tent.order_no", "Order No."), align: "center" },
            { key: "shipping_line_name", label: word(m.carrier.word) },
            { key: (r) => vehicleOf(mode, r as unknown as EntryRow).join(" / "), label: word(m.vehicle) },
            { key: (r) => `${(r as any).loading_port ?? ""} -> ${(r as any).discharge_port ?? ""}`, label: _("bler.col_route", "Route") },
            { key: "etd", label: _("tent.departure_date", "Departure Date"), align: "center", format: "date" },
            { key: "eta", label: _("tent.arrival_date", "Arrival Date"), align: "center", format: "date" },
            { key: (r) => word(statusWord(String((r as any).shipment_status ?? ""))), label: _("bler.col_status", "Status"), align: "center" },
            { key: (r) => branchOf(r as unknown as EntryRow), label: _("bler.col_branch", "Branch") }
          ]}
          rows={shown as unknown as Record<string, unknown>[]}
          filters={[...(query.trim() ? [{ label: _("common.search", "Search"), value: query.trim() }] : []), ...(statusFilter ? [{ label: _("bler.col_status", "Status"), value: word(statusWord(statusFilter)) }] : [])]}
          orientation="landscape"
        />
        {/* Scan / Upload + Continue a reviewed Document Intelligence draft → opens the B/L form pre-filled. */}
        {mode === "sea" ? <IntakeDraftPicker targetModule="shipping_bl_records" domain="shipping" lang={lang} onPicked={() => show(null)} /> : null}
        <button type="button" data-testid="entry-new" className={demoNewBtn} onClick={() => show(null)}>
          <Plus className="h-3.5 w-3.5" />
          {word(m.newEntry)}
        </button>
      </DemoTopBar>
      {note ? <p role="status" className="m-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{note}</p> : null}
      {failed ? <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{failed}</p> : null}
      <DemoTablePanel>
        <DemoListBar title={word(m.title)} count={shown.length}>
          {TONES.map((x) => (
            <DemoChip key={x.tone} testId={`tone-${x.tone}`} on={tone === x.tone} onClick={() => setTone(tone === x.tone ? "" : x.tone)}>
              <i className={`h-2 w-2 rounded-full ${x.dot}`} />{word(x.word)} {byStatus.filter((r) => toneOf(r.shipment_status) === x.tone).length}
            </DemoChip>
          ))}
        </DemoListBar>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] text-start text-xs text-slate-900 dark:text-slate-100">
            <thead className="border-b bg-muted/50">
              <tr>
                {[word(m.doc.word), word(m.carrier.word), word(m.vehicle), _("bler.col_route", "Route"), _("tent.dates", "Departure / Arrival"), _("bler.col_status", "Status"), _("bler.col_branch", "Branch")].map((h) => (
                  <Th key={h} className="px-3 py-2 !text-start font-black uppercase">{h}</Th>
                ))}
                <Th className="px-3 py-2 !text-end font-black uppercase">{_("common.actions", "Actions")}</Th>
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length ? (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">{_("common.loading", "Loading...")}</td></tr>
              ) : shown.length === 0 ? (
                failed ? null : <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">{rows.length || query.trim() ? _("tent.no_match", "No entry matches.") : word(m.empty)}</td></tr>
              ) : (
                shown.map((r) => {
                  const [main, second] = vehicleOf(mode, r), orderNo = r.report_payload?.orderNo;
                  return (
                    <tr key={r.id} data-testid="entry-row" data-tone={toneOf(r.shipment_status)} className={`border-b transition hover:bg-muted/30 ${EDGE[toneOf(r.shipment_status)]}`}>
                      <td className="px-3 py-2">
                        <button type="button" dir="ltr" className="font-mono font-semibold text-cyan-700 hover:underline dark:text-cyan-300" onClick={() => show(r, true)}>{r.bl_number || "-"}</button>
                        {orderNo ? <span className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-400">{_("tent.order_no", "Order No.")} <span dir="ltr">{orderNo}</span></span> : null}
                      </td>
                      <td className="px-3 py-2">{r.shipping_line_name || "-"}</td>
                      <td className="px-3 py-2"><bdi>{main}</bdi> / <bdi>{second}</bdi></td>
                      <td className="px-3 py-2">{r.loading_port || "-"} {arrow} {r.discharge_port || "-"}</td>
                      <td className="px-3 py-2 tabular-nums"><span dir="ltr">{r.etd || "-"}</span> / <span dir="ltr">{r.eta || "-"}</span></td>
                      <td className="px-3 py-2">
                        <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{word(statusWord(r.shipment_status || "draft"))}</span>
                      </td>
                      <td className="px-3 py-2">{branchOf(r)}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button type="button" size="sm" variant="ghost" className={`${act} text-slate-700 dark:text-slate-300`} onClick={() => show(r, true)}><Eye className="me-1 h-3 w-3" />{_("common.view", "View")}</Button>
                          <Button type="button" size="sm" variant="ghost" className={`${act} text-cyan-700 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-950/40`} onClick={() => show(r)}><Edit2 className="me-1 h-3 w-3" />{_("common.edit", "Edit")}</Button>
                          <Button type="button" size="sm" variant="ghost" className={`${act} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40`} onClick={() => void remove(r)} disabled={deletingId === r.id}><Trash2 className="me-1 h-3 w-3" />{_("common.delete", "Delete")}</Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>
    </div>
  );
}
