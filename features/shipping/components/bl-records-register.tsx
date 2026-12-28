"use client";

import { BiltyButtons } from "@/features/shipping/components/bilty-fields";
import { biltyOf } from "@/lib/shipping/bilty";
import { DemoChip, DemoTopBar, demoGhostBtn, demoNewBtn, demoSelect } from "@/components/design/demo-kit";
import { IntakeDraftPicker } from "@/features/document-intelligence/components/intake-draft-picker";
import { useCallback, useEffect, useState } from "react";
import { Edit2, Eye, FileDown, Plus, Printer, RefreshCcw, Trash2 } from "lucide-react";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { JournalTable, LevelTabs, soft, useLevel, type Head } from "@/features/clearing-agent/components/journal-table";
import { PaperView } from "@/features/clearing-agent/components/paper-view";
import { goodsWithContainers, routeFromRecord } from "@/lib/shipping/entry-route";
import { openTransportPrint, transportHtml } from "@/lib/reports/transport-entry-print";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import { OrderMenu } from "@/features/clearing-agent/components/order-menu";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import { ENTRY_STATUSES, MODES, byWork, formFromRecord, statusWord, toneOf, type EntryMode, type Tone, type Word } from "@/lib/shipping/transport-entries";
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
export function BlRecordsRegister({ mode = "sea", lang: langProp, initialStatus = "", initialQuery = "", initialEntry = "" }: { mode?: EntryMode; lang?: SupportedLanguage; initialStatus?: string; initialQuery?: string; /** an entry to open at once, from a handover */ initialEntry?: string }) {
  const s = useErpScreen("bler", langProp ?? "en"), lang = s.lang as SupportedLanguage, m = MODES[mode], Icon = MODE_ICONS[mode];
  const _ = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);
  const word = (w: Word) => t(lang, w[0] as never, w[1]).replace(/\s*\*\s*$/, "");

  const [rows, setRows] = useState<EntryRow[]>([]), nav = useErpPageNav(), { levels, level, setLevel } = useLevel(useBranchUserContext().context);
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

  // a handover opens its entry in the form, ready to go on with
  useEffect(() => {
    if (!initialEntry) return;
    let live = true;
    void fetch(`/api/erp/shipping/bl-records?${new URLSearchParams({ mode, id: initialEntry, lang })}`, { cache: "no-store" }).then((x) => x.json()).then((j) => {
      if (!live) return;
      const found = (j?.data?.records ?? []).find((x: EntryRow) => x.id === initialEntry);
      if (found) setOpen({ record: found, readOnly: false });
      else setFailed(t(lang, "tent.err_open", "This entry could not be opened. It may belong to another branch."));
    }).catch(() => null);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEntry]);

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

  const paper = open?.readOnly && open.record ? { lang, mode, form: formFromRecord(open.record), goods: goodsWithContainers(mode, formFromRecord(open.record), (open.record.report_payload?.goodsItems ?? []) as BlGoodsItem[]), route: routeFromRecord(open.record) } : null;
  if (open && !paper) {
    return (
      <div dir={s.dir} className="p-3">
        <BlEntryView
          key={`${open.record?.id ?? "new"}-${open.readOnly}`}
          mode={mode}
          initialRecord={open.record}
          readOnly={false}
          onEdit={() => show(open.record)}
          onBack={back}
        />
      </div>
    );
  }

  const gE = _("com.band_entry", "Entry"), gW = _("com.band_route", "Route and Ports"), gS = _("com.band_status", "Status");
  const heads: Head[] = [{ group: gE, label: word(m.doc.word) }, { group: gE, label: _("tent.order_no", "Order No.") }, { group: gE, label: word(m.carrier.word), width: 105 }, { group: gE, label: word(m.vehicle), width: 105 }, { group: gE, label: _("com.exporter", "Exporter"), sub: _("com.importer", "Importer"), width: 105 },
    { group: gW, label: word(m.from.word), width: 110 }, { group: gW, label: word(m.to.word), width: 110 }, { group: gW, label: _("tent.departure_date", "Departure Date"), sub: _("tent.arrival_date", "Arrival Date") },
    ...(level === "branch" ? [{ group: gS, label: _("bler.col_branch", "Branch"), width: 110 }] : []), { group: gS, label: _("bler.col_status", "Status") }, { group: gS, label: _("common.view", "View") }];
  return (
    <div dir={s.dir} className="mx-auto max-w-[1680px] space-y-3 p-3" data-testid={`entry-register-${mode}`}>
      <DemoTopBar icon={<Icon />} title={word(m.title)} onBack={nav.back} backLabel={_("com.back", "Back")}
        below={<><LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />
          <span className="ms-auto flex flex-wrap items-center gap-1.5"><DemoChip on={!tone} onClick={() => setTone("")}>{_("tent.all", "All")} {byStatus.length}</DemoChip>{TONES.map((x) => (
            <DemoChip key={x.tone} testId={`tone-${x.tone}`} on={tone === x.tone} onClick={() => setTone(tone === x.tone ? "" : x.tone)}>
              <i className={`h-2 w-2 rounded-full ${x.dot}`} />{word(x.word)} {byStatus.filter((r) => toneOf(r.shipment_status) === x.tone).length}
            </DemoChip>))}</span></>}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void load(query); }}>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={word(m.search)} aria-label={word(m.search)}
            className="h-9 w-full rounded-[10px] border-0 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-64" />
        </form>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label={_("bler.col_status", "Status")} className={demoSelect}>
          <option value="">{_("bler.col_status", "Status")}: {_("tent.all", "All")}</option>
          {[...ENTRY_STATUSES, ...otherStatuses].map((x) => <option key={x} value={x}>{word(statusWord(x))}</option>)}
        </select>
        <span className="text-slate-900">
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
        </span>
        <button type="button" className={demoGhostBtn} onClick={() => void load(query)} disabled={loading} aria-label={_("common.refresh", "Refresh")}>
          <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
        <button type="button" data-testid="entry-new" className={demoNewBtn} onClick={() => show(null)}>
          <Plus className="h-3.5 w-3.5" />
          {word(m.newEntry)}
        </button>
      </DemoTopBar>
      {/* Scan / Upload + Continue a reviewed Document Intelligence draft → opens the B/L form pre-filled. */}
      {mode === "sea" ? <div className="flex flex-wrap justify-end gap-1.5 [&_:is(a,button)]:!bg-white [&_:is(a,button)]:!text-slate-900 dark:[&_:is(a,button)]:!bg-slate-900 dark:[&_:is(a,button)]:!text-white"><IntakeDraftPicker targetModule="shipping_bl_records" domain="shipping" lang={lang} onPicked={() => show(null)} /></div> : null}
      {note ? <p role="status" className="m-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{note}</p> : null}
      {failed ? <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{failed}</p> : null}
      {!shown.length ? (failed ? null : <p className="m-0 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">{loading && !rows.length ? _("common.loading", "Loading...") : rows.length || query.trim() ? _("tent.no_match", "No entry matches.") : word(m.empty)}</p>) : null}
      <div hidden={!shown.length && !tone}>
        <JournalTable lang={lang} id="transport-entries" testId="entry-row" title={word(m.title)} heads={heads} rows={shown} keyOf={(r) => r.id} level={level} noBar tone={(r) => toneOf(r.shipment_status)} onOpen={(r) => show(r, true)}
          place={(r) => ({ country: r.country_branches?.name || branchOf(r), branch: branchOf(r) })} menu={(r) => <OrderMenu lang={lang} items={[
            { label: _("common.edit", "Edit"), icon: <Edit2 />, onSelect: () => show(r) }, { label: _("common.delete", "Delete"), icon: <Trash2 />, red: true, disabled: deletingId === r.id, onSelect: () => void remove(r) }]} />}
          cells={(r) => { const [main, second] = vehicleOf(mode, r), p = r.report_payload ?? {}, x = p.transport ?? {}; return [
            <button key="n" type="button" data-print-text dir="ltr" className="whitespace-nowrap font-mono text-[11.5px] font-bold text-blue-800 hover:underline dark:text-blue-300" onClick={(e) => { e.stopPropagation(); show(r, true); }}>{r.bl_number || "-"}</button>,
            p.orderNo ? <span key="o" dir="ltr" className="whitespace-nowrap font-mono text-[11.5px]">{p.orderNo}</span> : "—",
            <b key="c">{r.shipping_line_name || "-"}</b>, <span key="v"><b><bdi>{main}</bdi></b><span className={soft}><bdi>{second}</bdi></span></span>,
            <span key="p"><b>{p.exporter || "—"}</b><span className={soft}>{p.importer || ""}</span></span>, <b key="f">{r.loading_port || "-"}</b>, <b key="t">{r.discharge_port || "-"}</b>, <span key="d" dir="ltr" className="whitespace-nowrap">{r.etd || "-"}<span className={soft}>{r.eta || "-"}</span></span>,
            ...(level === "branch" ? [<b key="b">{branchOf(r)}</b>] : []), <b key="s" className={{ red: "text-rose-700 dark:text-rose-300", yellow: "text-amber-800 dark:text-amber-300", done: "text-emerald-700 dark:text-emerald-300" }[toneOf(r.shipment_status)]}>{word(statusWord(r.shipment_status || "draft"))}</b>,
            <button key="w" type="button" className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-blue-300 px-2 font-bold text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300" onClick={(e) => { e.stopPropagation(); show(r, true); }}><Eye className="h-4 w-4" />{_("common.view", "View")}</button>]; }} />
      </div>
      {paper && open?.record && <PaperView lang={lang} testId="transport-paper" title={word(m.formTitle)} sub={<><span dir="ltr">{paper.form.blNumber}</span>{paper.form.orderNo ? <>, <span dir="ltr">{paper.form.orderNo}</span></> : null}</>} onClose={() => setOpen(null)} mark={JSON.stringify(open.record)} html={() => transportHtml(paper)}
        chip={<span className="whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-bold text-blue-900">{word(statusWord(paper.form.shipmentStatus))}</span>}
        main={<><button type="button" data-testid="paper-print" onClick={() => void openTransportPrint(paper)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-blue-900 hover:bg-blue-50"><Printer className="h-4 w-4" />{_("com.print_word", "Print")}</button>{mode === "road" ? <BiltyButtons lang={lang} bilty={biltyOf(open.record.report_payload?.bilty)} form={paper.form} goods={paper.goods} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-blue-900 hover:bg-blue-50" /> : null}<button type="button" onClick={() => show(open.record)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"><Edit2 className="h-4 w-4" />{_("common.edit", "Edit")}</button></>}
        actions={[{ key: "print", label: _("com.print_word", "Print"), icon: <Printer />, onSelect: () => void openTransportPrint(paper) }, { key: "pdf", label: _("com.pdf_word", "PDF"), icon: <FileDown />, onSelect: () => void openTransportPrint(paper) }]} />}
    </div>
  );
}
