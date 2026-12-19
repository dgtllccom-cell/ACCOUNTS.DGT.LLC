"use client";

/**
 * Purchase Status Journal — post-loading live status of every Purchase Booking and Local Purchase bill, all countries and
 * branches (owner design approved 19-Dec-2026).
 *
 * READ-ONLY view over the existing P/S General Transfer Journal lane (`/api/erp/purchases/lane`, scope-limited on the server):
 * every row action opens the existing screen that does the work (transfer, clearance, disposition, stock receiving, tracking),
 * so no stock, bill, posting or ledger entry can be created here. Rows are red / amber / green by the bill's state and flash
 * when the lane records a new update. Light theme: white table, dark text; dark theme: dark board. Both follow the ERP theme.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Filter, MoreVertical, RefreshCw, Search, Truck } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TransferToWarehouseModal, type TransferToWarehouseSource } from "@/components/stock/transfer-to-warehouse-modal";
import { LANE_STATUSES, LANE_STATUS_LABEL, type LaneStatus } from "@/lib/purchases/lane-rules";
import {
  ALERT_KEYS, actionLinks, changedBillKeys, groupBills, laneStatusOf, scopeBills, summarize, viewBills,
  type AlertKey, type BillGroup, type Category, type JournalSource, type LaneRow, type Tone,
} from "@/lib/purchases/status-journal";

type Row = Record<string, any>;
const REFRESH_MS = 60_000;
const FLASH_MS = 2_800;

const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtTime = (t: number) => (t > 0 ? new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

const TONE_ROW: Record<Tone, string> = {
  red: "bg-red-50/70 dark:bg-red-950/25",
  amber: "bg-amber-50/60 dark:bg-amber-950/20",
  green: "bg-white dark:bg-slate-950",
};
const TONE_EDGE: Record<Tone, string> = {
  red: "border-s-4 border-s-red-500",
  amber: "border-s-4 border-s-amber-500",
  green: "border-s-4 border-s-emerald-500",
};
const TONE_DOT: Record<Tone, string> = { red: "bg-red-500", amber: "bg-amber-500", green: "bg-emerald-500" };
const CAT_CHIP: Record<Category, string> = {
  transit: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-900",
  awaiting: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900",
};
const card = "rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950";
const pill = (on: boolean) =>
  `inline-flex min-h-[32px] items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${on
    ? "border-slate-900 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900"
    : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-slate-600"}`;

export function PurchaseStatusJournalView({ lang }: { lang?: string }) {
  const s = useErpScreen("pstj", lang);
  const T = s.t;
  const stLabel = useCallback((st: LaneStatus) => s.tGlobal(`plane.${LANE_STATUS_LABEL[st].key}`, LANE_STATUS_LABEL[st].en), [s]);

  const [rows, setRows] = useState<LaneRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const prevRef = useRef<Map<string, number>>(new Map());

  const [source, setSource] = useState<JournalSource>("purchase_booking");
  const [view, setView] = useState<"open" | Category>("open");
  const [alert, setAlert] = useState<AlertKey | "">("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [transferTarget, setTransferTarget] = useState<TransferToWarehouseSource | null>(null);

  // Scope dropdown (country / main / city from ERP Master Data, search, date range)
  const [scopeOpen, setScopeOpen] = useState(false);
  const [countryId, setCountryId] = useState("");
  const [mainId, setMainId] = useState("");
  const [cityId, setCityId] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [countries, setCountries] = useState<Row[]>([]);
  const [mains, setMains] = useState<Row[]>([]);
  const [cities, setCities] = useState<Row[]>([]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const d = await apiGet<{ rows: LaneRow[] }>("/api/erp/purchases/lane?limit=1000");
      setRows((d.rows ?? []).filter((r) => r.source_type === "purchase_booking" || r.source_type === "local_purchase"));
      setError(null);
      setRefreshedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => { setNow(Date.now()); void load(true); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    apiGet<{ countries: Row[] }>("/api/branch-management/countries").then((r) => setCountries(r.countries ?? [])).catch(() => undefined);
  }, []);
  useEffect(() => {
    setMains([]);
    if (countryId) apiGet<{ countryBranches: Row[] }>(`/api/branch-management/country-branches?countryId=${countryId}`).then((r) => setMains(r.countryBranches ?? [])).catch(() => undefined);
  }, [countryId]);
  useEffect(() => {
    setCities([]);
    if (mainId) apiGet<{ cityBranches: Row[] }>(`/api/branch-management/city-branches?countryBranchId=${mainId}`).then((r) => setCities(r.cityBranches ?? [])).catch(() => undefined);
  }, [mainId]);

  const bills = useMemo(() => groupBills(rows, now), [rows, now]);

  // Live: a bill whose lane update moved since the last refresh flashes once (no motion when the user reduces motion).
  useEffect(() => {
    const changed = changedBillKeys(prevRef.current, bills);
    prevRef.current = new Map(bills.map((b) => [b.key, b.lastUpdate]));
    if (!changed.length) return;
    setFlash(new Set(changed));
    const id = setTimeout(() => setFlash(new Set()), FLASH_MS);
    return () => clearTimeout(id);
  }, [bills]);

  const filter = { source, view, alert, q, countryId, mainBranchId: mainId, cityBranchId: cityId, from, to };
  const scoped = useMemo(() => scopeBills(bills, filter), [bills, source, q, countryId, mainId, cityId, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => viewBills(scoped, { view, alert }), [scoped, view, alert]);
  const sum = useMemo(() => summarize(scoped), [scoped]);
  const openCount = (src: JournalSource) => scopeBills(bills, { ...filter, source: src }).filter((b) => b.category !== "completed").length;

  const countryName = countries.find((c) => String(c.id) === countryId)?.name;
  const mainName = mains.find((m) => String(m.id) === mainId)?.name;
  const cityName = cities.find((c) => String(c.id) === cityId)?.name;
  const scopeText = [countryName ?? T("global", "Global — all countries"), mainName, cityName].filter(Boolean).join(" · ");
  const activeScope = [countryId, mainId, cityId, q, from, to].filter(Boolean).length;
  const resetScope = () => { setCountryId(""); setMainId(""); setCityId(""); setQ(""); setFrom(""); setTo(""); };

  const catLabel: Record<"open" | Category, string> = {
    open: T("view_open", "All open"), transit: T("cat_transit", "In Transit"),
    awaiting: T("cat_awaiting", "Awaiting Action"), completed: T("cat_completed", "Completed"),
  };
  const alertLabel: Record<AlertKey, string> = {
    stale_tracking: T("al_stale", "Missing tracking update"), clearance_overdue: T("al_clearance", "Pending clearance"),
    receiving_overdue: T("al_receiving", "Pending receiving"), transfer_overdue: T("al_transfer", "Overdue transfer"),
    partial: T("al_partial", "Partial receiving"),
  };
  const srcLabel: Record<JournalSource, string> = {
    purchase_booking: s.tGlobal("plane.src_booking", "Purchase Booking"), local_purchase: s.tGlobal("plane.src_local", "Local Purchase"),
  };
  const pct = (n: number) => (sum.total ? `${Math.round((n / sum.total) * 100)}%` : "0%");

  return (
    <div dir={s.dir} className="min-h-screen space-y-3 bg-slate-50 p-3 text-slate-900 dark:bg-[#07090D] dark:text-slate-100 sm:p-4" data-testid="pstj-root">
      <style>{"@keyframes pstjG{from{background-color:rgba(34,197,94,.35)}}@keyframes pstjR{from{background-color:rgba(239,68,68,.4)}}"}</style>

      {/* Header */}
      <header className={`${card} space-y-3 p-3 sm:p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-800"><Truck className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-black sm:text-lg">{T("title", "Purchase Status Journal")}</h1>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(34,197,94,.2)]" aria-hidden />{T("live", "LIVE")}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{T("subtitle", "Every loaded Purchase Booking and Local Purchase bill until it reaches its final destination")} · {T("updated", "Updated")} {fmtTime(refreshedAt)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Popover open={scopeOpen} onOpenChange={setScopeOpen}>
              <PopoverTrigger asChild>
                <button type="button" className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900" data-testid="pstj-scope">
                  <Filter className="h-4 w-4" aria-hidden />
                  <span className="max-w-[260px] truncate">{scopeText}</span>
                  {activeScope > 0 && <span className="rounded-full bg-slate-900 px-1.5 text-[10px] text-white dark:bg-slate-100 dark:text-slate-900">{activeScope}</span>}
                  <ChevronDown className="h-4 w-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[340px] max-w-[92vw] space-y-3 p-4" dir={s.dir}>
                <div className="text-xs font-black uppercase tracking-wide text-slate-500">{T("scope_title", "Country, branch, search and dates")}</div>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{T("country", "Country")}</span>
                  <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900" value={countryId} onChange={(e) => { setCountryId(e.target.value); setMainId(""); setCityId(""); }}>
                    <option value="">{T("global", "Global — all countries")}</option>
                    {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{T("main_branch", "Main branch")}</span>
                  <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900" value={mainId} disabled={!countryId} onChange={(e) => { setMainId(e.target.value); setCityId(""); }}>
                    <option value="">{T("all_main", "All main branches")}</option>
                    {mains.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{T("city_branch", "City branch")}</span>
                  <select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900" value={cityId} disabled={!mainId} onChange={(e) => setCityId(e.target.value)}>
                    <option value="">{T("all_city", "All city branches")}</option>
                    {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{T("search", "Search")}</span>
                  <span className="relative block">
                    <Search className="pointer-events-none absolute start-2 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T("search_ph", "Bill, loading, B/L, container, goods or account")}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white ps-8 pe-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
                  </span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1 text-xs font-semibold"><span>{T("date_from", "From date")}</span>
                    <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
                  <label className="block space-y-1 text-xs font-semibold"><span>{T("date_to", "To date")}</span>
                    <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
                </div>
                <div className="flex justify-between gap-2 pt-1">
                  <button type="button" onClick={resetScope} className="min-h-[36px] rounded-md border border-slate-300 px-3 text-xs font-bold dark:border-slate-700">{T("reset", "Reset")}</button>
                  <button type="button" onClick={() => setScopeOpen(false)} className="min-h-[36px] rounded-md bg-slate-900 px-4 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900">{T("apply", "Show")}</button>
                </div>
              </PopoverContent>
            </Popover>
            <button type="button" onClick={() => { setNow(Date.now()); void load(); }} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900">
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />{T("refresh", "Refresh")}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          {(["purchase_booking", "local_purchase"] as JournalSource[]).map((src) => (
            <button key={src} type="button" aria-pressed={source === src} className={pill(source === src)} onClick={() => { setSource(src); setView("open"); setAlert(""); setOpen(new Set()); }}>
              {srcLabel[src]}<span className="rounded-full bg-black/10 px-1.5 text-[10px] dark:bg-white/15">{openCount(src)}</span>
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden />
          {(["open", "transit", "awaiting", "completed"] as const).map((v) => {
            const n = v === "open" ? sum.byCategory.transit + sum.byCategory.awaiting : sum.byCategory[v];
            return (
              <button key={v} type="button" aria-pressed={view === v && !alert} className={pill(view === v && !alert)} onClick={() => { setView(v); setAlert(""); }}>
                {catLabel[v]}<span className="rounded-full bg-black/10 px-1.5 text-[10px] dark:bg-white/15">{n}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Alerts */}
      <section aria-label={T("alerts", "Alerts")} className={`${card} flex flex-wrap items-center gap-2 px-3 py-2`}>
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{T("alerts", "Alerts")}</span>
        {ALERT_KEYS.map((a) => {
          const n = sum.byAlert[a];
          const on = alert === a;
          return (
            <button key={a} type="button" aria-pressed={on} onClick={() => setAlert(on ? "" : a)}
              className={`inline-flex min-h-[30px] items-center gap-2 rounded-full border px-3 text-[11px] font-bold ${on ? "border-red-600 bg-red-600 text-white"
                : n ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                : "border-slate-200 text-slate-400 dark:border-slate-800 dark:text-slate-500"}`}>
              {alertLabel[a]}<span className={`rounded-full px-1.5 text-[10px] ${n ? "bg-red-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-800"}`}>{n}</span>
            </button>
          );
        })}
      </section>

      {/* Summary panels */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <section className={`${card} p-3`}>
          <h2 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{T("summary", "Purchase status summary")}</h2>
          <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
            <div className="text-[10px] font-bold uppercase text-slate-500">{T("total_bills", "Total bills")}</div>
            <div className="text-2xl font-black tabular-nums">{sum.total}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">{T("qty", "Qty")} {fmt(sum.quantity)} · {T("gross", "Gross")} {fmt(sum.grossWeight, 2)} · {T("net", "Net")} {fmt(sum.netWeight, 2)} kg</div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(["transit", "awaiting", "completed"] as Category[]).map((c) => (
              <button key={c} type="button" onClick={() => { setView(c); setAlert(""); }} className={`rounded-lg p-2 text-start ring-1 ${CAT_CHIP[c]}`}>
                <div className="text-[10px] font-black uppercase">{catLabel[c]}</div>
                <div className="text-xl font-black tabular-nums">{sum.byCategory[c]}</div>
                <div className="text-[10px] opacity-80">{sum.loadsByCategory[c]} {T("loads", "loads")}</div>
              </button>
            ))}
          </div>
        </section>
        <section className={`${card} p-3`}>
          <h2 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{T("movement", "Movement status")}</h2>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {LANE_STATUSES.map((st, i) => (
              <li key={st} className="flex items-center gap-2 py-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded bg-slate-900 text-[10px] font-bold text-white dark:bg-slate-700">{i + 1}</span>
                <span className="flex-1">{stLabel(st)}</span>
                <span className="w-8 text-end font-black tabular-nums">{sum.byStatus[st]}</span>
                <span className="w-10 text-end tabular-nums text-slate-500">{pct(sum.byStatus[st])}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={`${card} p-3 md:col-span-2 xl:col-span-1`}>
          <h2 className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{T("by_country", "Country wise status")}</h2>
          <table className="w-full text-xs">
            <thead><tr className="text-[10px] uppercase text-slate-500">
              <th className="py-1 text-start">{T("country", "Country")}</th><th className="text-end">{T("bills", "Bills")}</th>
              <th className="text-end">{T("net_kg", "Net kg")}</th><th className="text-end">{T("open", "Open")}</th><th className="text-end">{T("done", "Done")}</th>
            </tr></thead>
            <tbody>
              {sum.countries.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1.5 font-semibold">{c.name}</td><td className="text-end tabular-nums">{c.bills}</td>
                  <td className="text-end tabular-nums">{fmt(c.net)}</td>
                  <td className="text-end font-bold tabular-nums text-amber-600 dark:text-amber-400">{c.open}</td>
                  <td className="text-end font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{c.done}</td>
                </tr>
              ))}
              {!sum.countries.length && <tr><td colSpan={5} className="py-3 text-center text-slate-500">{T("empty", "No bills in this view.")}</td></tr>}
            </tbody>
          </table>
          <p className="mt-2 text-[10px] text-slate-500">{T("owner_note", "Each bill counts under its own country and branch, wherever the goods are.")}</p>
        </section>
      </div>

      {/* Journal table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
          <h2 className="text-sm font-black">{srcLabel[source]} — {alert ? alertLabel[alert] : catLabel[view]} <span className="text-slate-500">({shown.length})</span></h2>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${TONE_DOT.green}`} />{T("legend_green", "Moving / done")}</span>
            <span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${TONE_DOT.amber}`} />{T("legend_amber", "Step waiting")}</span>
            <span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${TONE_DOT.red}`} />{T("legend_red", "Late or stuck")}</span>
          </div>
        </div>
        {error && <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{T("load_error", "Could not load the journal.")} {error}</div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[2200px] text-[12px]">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-600 dark:bg-slate-900 dark:text-slate-400">
              <tr>
                {[
                  ["c_bill", "Purchase bill no."], ["c_date", "Date"], ["c_transfer", "Transfer / loading no."], ["c_pacc", "Purchase account"],
                  ["c_sacc", "Sales account"], ["c_bl", "B/L no."], ["c_goods", "Goods"], ["c_cont", "Containers"], ["c_qty", "Quantity"],
                  ["c_weight", "Gross / net weight"], ["c_mode", "Mode"], ["c_location", "Current location"], ["c_agent", "Clearing agent / responsible"],
                  ["c_next", "Next destination"], ["c_update", "Last tracking update"], ["c_status", "Current status"],
                ].map(([k, fb]) => <th key={k} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-black">{T(k, fb)}</th>)}
                <th scope="col" className="sticky end-0 bg-slate-50 px-2 py-2 dark:bg-slate-900"><span className="sr-only">{T("actions", "Actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => (
                <BillRows key={b.key} b={b} expanded={open.has(b.key)} flash={flash.has(b.key)} T={T} stLabel={stLabel}
                  catLabel={catLabel} alertLabel={alertLabel}
                  onTransferWarehouse={() => {
                    const firstLoad = b.loads[0] ?? {};
                    const srcId = String(firstLoad.id || firstLoad.loading_record_id || firstLoad.purchase_order_id || firstLoad.local_purchase_id || "");
                    if (!srcId) return;
                    setTransferTarget({
                      sourceType: "purchase_journal",
                      sourceId: srcId,
                      purchaseOrderId: firstLoad.purchase_order_id ? String(firstLoad.purchase_order_id) : null,
                      localPurchaseId: firstLoad.local_purchase_id ? String(firstLoad.local_purchase_id) : null,
                      purchaseBillNo: b.billNo || "",
                      blNo: b.blNumbers.join(", "),
                      containerNo: String(firstLoad.container_number || firstLoad.truck_number || ""),
                      goodsId: firstLoad.goods_id ? String(firstLoad.goods_id) : null,
                      goodsName: b.goods || "",
                      quantity: b.quantity > 0 ? b.quantity : 1,
                      unit: b.unit || "UNIT",
                      grossWeightKg: b.grossWeight || null,
                      netWeightKg: b.netWeight || null,
                    });
                  }}
                  onToggle={() => setOpen((prev) => { const n = new Set(prev); if (n.has(b.key)) n.delete(b.key); else n.add(b.key); return n; })} />
              ))}
            </tbody>
            {shown.length > 0 && (
              <tfoot className="bg-slate-50 font-black dark:bg-slate-900">
                <tr>
                  <td className="px-3 py-2">{T("total", "Total")} ({shown.length})</td><td /><td /><td /><td /><td /><td />
                  <td className="px-3 py-2 text-end tabular-nums">{shown.reduce((a, b) => a + b.loads.length, 0)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{fmt(shown.reduce((a, b) => a + b.quantity, 0))}</td>
                  <td className="px-3 py-2 text-end tabular-nums" dir="ltr"><div>{fmt(shown.reduce((a, b) => a + b.grossWeight, 0), 2)}</div><div className="text-[11px] font-semibold text-slate-500">{fmt(shown.reduce((a, b) => a + b.netWeight, 0), 2)}</div></td>
                  <td /><td /><td /><td /><td /><td /><td className="sticky end-0 bg-slate-50 dark:bg-slate-900" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {!loading && shown.length === 0 && <p className="px-3 py-8 text-center text-sm text-slate-500">{T("empty", "No bills in this view.")}</p>}
        {loading && rows.length === 0 && <p className="px-3 py-8 text-center text-sm text-slate-500">{T("loading", "Loading…")}</p>}
      </section>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{T("footnote", "Read-only view of the P/S General Transfer Journal. Every action opens the existing screen that does the work, so no stock, bill or ledger entry is created twice. Refreshes every minute.")}</p>
      <TransferToWarehouseModal
        open={Boolean(transferTarget)}
        source={transferTarget}
        onClose={() => setTransferTarget(null)}
        onSubmitted={() => {
          setTransferTarget(null);
          void load(true);
        }}
      />
    </div>
  );
}

function BillRows({ b, expanded, flash, T, stLabel, catLabel, alertLabel, onToggle, onTransferWarehouse }: {
  b: BillGroup; expanded: boolean; flash: boolean; T: (k: string, fb: string) => string; stLabel: (s: LaneStatus) => string;
  catLabel: Record<"open" | Category, string>; alertLabel: Record<AlertKey, string>; onToggle: () => void; onTransferWarehouse: () => void;
}) {
  const links = actionLinks(b);
  const done = b.category === "completed";
  const flashCls = flash ? (b.tone === "red" ? "motion-safe:[animation:pstjR_2.6s_ease-out]" : "motion-safe:[animation:pstjG_2.6s_ease-out]") : "";
  const cell = `px-3 py-2.5 align-top ${TONE_ROW[b.tone]} ${flashCls}`;
  const status = b.partial ? T("st_partial", "Partially received") : stLabel(b.status);
  const items: { label: string; href?: string; onClick?: () => void; off?: boolean }[] = [
    { label: T("a_details", "View bill details"), href: links.details },
    { label: T("a_tracking", "Live tracking"), href: links.tracking },
    { label: T("a_agent", "Transfer to clearing agent"), href: links.transfer, off: done },
    { label: T("a_warehouse", "Transfer to warehouse"), onClick: onTransferWarehouse, off: done },
    { label: T("a_export", "Transfer to export"), href: links.disposition, off: done },
    { label: T("a_local", "Transfer to local market"), href: links.disposition, off: done },
    { label: T("a_branch", "Transfer to another branch"), href: links.transfer, off: done },
    { label: T("a_receive", "Confirm receiving"), href: links.receiving, off: done },
    { label: T("a_history", "Movement history"), href: links.history },
  ];
  return (
    <>
      <tr className="border-t border-slate-100 dark:border-slate-800/80" data-testid="pstj-row" data-tone={b.tone}>
        <td className={`${cell} ${TONE_EDGE[b.tone]}`}>
          <div className="flex items-start gap-2">
            <button type="button" onClick={onToggle} aria-expanded={expanded} aria-label={T("toggle", "Show containers")}
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-300 dark:border-slate-700">
              {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />}
            </button>
            <div>
              <button type="button" onClick={onToggle} className="font-mono font-black text-blue-700 hover:underline dark:text-blue-400">{b.billNo}</button>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{b.ownerLabel}</div>
              {b.partial && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">{b.completedLoads}/{b.loads.length} {T("received", "received")}</span>}
            </div>
          </div>
        </td>
        <td className={`${cell} whitespace-nowrap tabular-nums`}>{b.date}</td>
        <td className={`${cell} font-mono text-[11px]`}>{b.loadingNos.join(", ")}</td>
        <td className={`${cell} max-w-[200px] font-semibold`}>{b.purchaseAccount || "—"}</td>
        <td className={`${cell} max-w-[200px]`}>{b.salesAccount || "—"}</td>
        <td className={`${cell} font-mono text-[11px]`}>{b.blNumbers.join(", ") || "—"}</td>
        <td className={`${cell} font-bold`}>{b.goods || "—"}</td>
        <td className={`${cell} text-end font-bold tabular-nums`}>{b.loads.length}</td>
        <td className={`${cell} whitespace-nowrap text-end font-bold tabular-nums`} dir="ltr">{fmt(b.quantity)} {b.unit}</td>
        <td className={`${cell} text-end tabular-nums`} dir="ltr"><div className="font-bold">{fmt(b.grossWeight, 2)}</div><div className="text-[11px] text-slate-500">{fmt(b.netWeight, 2)}</div></td>
        <td className={cell}>{b.modes.join(", ") || "—"}</td>
        <td className={`${cell} min-w-[170px]`}>
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500"><span className={`h-2 w-2 rounded-full ${TONE_DOT[b.tone]}`} />{b.countryName}</div>
          <div>{b.location || "—"}</div>
        </td>
        <td className={`${cell} min-w-[150px]`}>{b.responsible || "—"}</td>
        <td className={`${cell} min-w-[150px]`}>{b.next || "—"}</td>
        <td className={`${cell} whitespace-nowrap tabular-nums ${b.alerts.includes("stale_tracking") ? "font-bold text-red-600 dark:text-red-400" : ""}`}>{fmtTime(b.lastUpdate)}</td>
        <td className={`${cell} min-w-[170px]`}>
          <div className="flex flex-col items-start gap-1">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ring-1 ${CAT_CHIP[b.category]}`}>{status}</span>
            <span className="text-[10px] text-slate-500">{catLabel[b.category]}</span>
            {b.alerts.map((a) => <span key={a} className="rounded-full bg-red-100 px-2 text-[10px] font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">{alertLabel[a]}</span>)}
          </div>
        </td>
        <td className={`sticky end-0 border-s border-slate-100 px-2 py-2.5 align-top dark:border-slate-800 ${TONE_ROW[b.tone]}`}>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label={`${T("actions", "Actions")} ${b.billNo}`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border ${b.category === "awaiting" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 dark:border-slate-700"}`}>
                <MoreVertical className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-1">
              <div className="px-3 pb-1 pt-2 font-mono text-[11px] font-black">{b.billNo}</div>
              {items.map((it) => it.off
                ? <span key={it.label} className="block cursor-not-allowed rounded px-3 py-2 text-xs text-slate-400">{it.label}</span>
                : it.onClick
                  ? <button key={it.label} type="button" onClick={it.onClick} className="block w-full cursor-pointer rounded px-3 py-2 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">{it.label}</button>
                  : <Link key={it.label} href={it.href || "#"} className="block rounded px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">{it.label}</Link>)}
            </PopoverContent>
          </Popover>
        </td>
      </tr>
      {expanded && b.loads.map((l, i) => {
        const st = laneStatusOf(l);
        const doneLoad = st === "completed";
        return (
          <tr key={String(l.id)} className="bg-slate-50/80 text-[11px] dark:bg-slate-900/60" data-testid="pstj-load">
            <td className="border-s-4 border-s-blue-500 px-3 py-2 ps-6"><span className="me-2 text-slate-500">{i + 1}</span><span className="font-mono font-bold">{l.container_number || l.truck_number || "—"}</span></td>
            <td className="px-3 py-2 tabular-nums">{String(l.loading_date || "").slice(0, 10)}</td>
            <td className="px-3 py-2 font-mono">{l.loading_record_no || "—"}</td>
            <td /><td />
            <td className="px-3 py-2 font-mono">{l.bl_number || "—"}</td>
            <td className="px-3 py-2">{l.goods_name || "—"}</td>
            <td className="px-3 py-2 text-end">1</td>
            <td className="px-3 py-2 text-end font-bold tabular-nums" dir="ltr">{fmt(Number(l.loaded_quantity) || 0)} {l.unit || ""}</td>
            <td className="px-3 py-2 text-end tabular-nums" dir="ltr"><div>{fmt(Number(l.gross_weight) || 0, 2)}</div><div className="text-slate-500">{fmt(Number(l.net_weight) || 0, 2)}</div></td>
            <td className="px-3 py-2">{l.transport_mode || "—"}</td>
            <td className="px-3 py-2">{l.current_location || l.origin_text || "—"}</td>
            <td className="px-3 py-2">{l.owner_agent_name || l.owner_user_name || "—"}</td>
            <td className="px-3 py-2">{l.expected_location || l.destination_text || "—"}</td>
            <td className="px-3 py-2 tabular-nums">{fmtTime(Date.parse(String(l.updated_at || l.created_at || "")))}</td>
            <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${CAT_CHIP[doneLoad ? "completed" : st === "loaded" || st === "in_transit" ? "transit" : "awaiting"]}`}>{stLabel(st)}</span></td>
            <td className="sticky end-0 bg-slate-50 dark:bg-slate-900" />
          </tr>
        );
      })}
    </>
  );
}
