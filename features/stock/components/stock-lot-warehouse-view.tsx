"use client";

/**
 * Lot × Warehouse balance — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "LWH"; tidy 27-Dec-2026).
 * One thin top bar (the global ERP bar: Back → title → role chip → search / place → ⋮ → ✕), 3 role-wise cards with this page's own
 * figures, the matrix (quality lots × places: On the way, each port, each warehouse, the store, with Total IN, Sold, Lot balance).
 * A status dropdown (All · Confirmed · Loading · On the way · In warehouse · Sold) narrows the rows behind the table and cards.
 * Clicking a lot (or any number, or the Entries cell) opens the full-screen lot document (./lot-warehouse-panel.tsx, an A4 page built by
 * lib/stock-journal/lot-print.ts — the same HTML prints / saves as PDF through printStore), focused on a place or on the sales when one was
 * clicked; the lines always add up (lib/stock-journal/lot-cell-detail.ts). The document always tells the WHOLE lot, whatever the status
 * filter. The page's Print button prints the lot × place table on A4 landscape.
 */
import React, { useCallback, useMemo, useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead } from "@/components/design/register-cells";
import { TopBarTools } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { toCsv } from "@/lib/reports/center-print";
import { printStore } from "@/lib/store/print-store";
import { buildLotTableHtml, billSerialsTitle, type LotDocFocus } from "@/lib/stock-journal/lot-print";
import { buildQualityLots, fmtDay, placeColumns, type Lot, type Place } from "@/lib/stock-journal/lot-reports";
import { filterRowsByStatus, lotBills, lotRefs, saleEntries, summarizeLots, STATUS_FILTERS, type CellColumn, type StatusFilter } from "@/lib/stock-journal/lot-cell-detail";
import { LotWarehousePanel } from "./lot-warehouse-panel";
import { LotCards, LotCard, LotKpis, LotRows, LotPanel, StateRow, lotTable, fmtQty, roleLevelOf, roleChipText, useJournalRows, placeLabel } from "./lot-report-kit";

const ICON: Record<Place["kind"], string> = { transit: "🚢", port: "⚓", warehouse: "🏬", store: "🏪" };
/** compact cells for the matrix (owner 27-Dec: Lot / Goods cells smaller) */
const cTd = "px-1.5 py-1 text-[11.5px]";
const barField = "h-8 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const colKey = (c: CellColumn) => (c.kind === "place" ? `place:${c.placeKey}` : c.kind);

export function StockLotWarehouseView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("slr", langProp);
  const level = roleLevelOf(role);
  const { rows, loading, failed, retry } = useJournalRows(s.lang);
  const [status, setStatus] = useState<StatusFilter>("all");
  // the panel always tells the whole lot; the table and cards follow the status filter
  const allLots = useMemo(() => buildQualityLots(rows), [rows]);
  const lots = useMemo(() => (status === "all" ? allLots : buildQualityLots(filterRowsByStatus(rows, status))), [rows, allLots, status]);
  const [search, setSearch] = useState("");
  const [placeKey, setPlaceKey] = useState("");
  const [sel, setSel] = useState<{ lot: string; col: CellColumn } | null>(null);
  const [panel, setPanel] = useState<{ lot: string; focus: LotDocFocus } | null>(null);
  const openPanel = (l: Lot, col: CellColumn | { kind: "entries" }) => {
    if (col.kind !== "entries") setSel({ lot: l.key, col });
    setPanel({ lot: l.key, focus: col.kind === "place" ? { kind: "place", placeKey: col.placeKey } : col.kind === "sold" || col.kind === "entries" ? { kind: "sales" } : { kind: "lot" } });
  };
  const closePanel = useCallback(() => setPanel(null), []);
  const focusPanel = useCallback((f: LotDocFocus) => setPanel((p) => (p ? { ...p, focus: f } : p)), []);
  const panelLot = panel ? allLots.find((l) => l.key === panel.lot) ?? null : null;
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");

  const needle = search.trim().toLowerCase();
  const allPlaces = useMemo(() => placeColumns(lots), [lots]);
  const shown = lots.filter((l) => (!placeKey || (l.places.get(placeKey)?.qty ?? 0) > 0)
    && (!needle || [l.lotNo, ...lotRefs(l), l.goods, l.brand, l.size, l.origin, ...l.bills].some((v) => String(v || "").toLowerCase().includes(needle))));
  const places = placeKey ? allPlaces.filter((p) => p.key === placeKey) : allPlaces;
  const pname = (p: Place | null | undefined) => (p ? `${ICON[p.kind]} ${placeLabel(s, p)}` : "—");
  const sub3 = (l: Lot) => [l.size, l.brand, l.origin].filter(Boolean).join(" · ") || "—";

  const active = sel ? { lot: { key: sel.lot }, col: sel.col } : null;
  const statusText: Record<StatusFilter, string> = {
    all: s.t("st_all", "All statuses"), confirmed: s.t("st_confirmed", "Confirmed (received)"), loading: s.t("st_loading", "Loading (not shipped)"),
    on_the_way: s.t("on_the_way", "On the way"), warehouse: s.t("st_in_wh", "In warehouse"), sold: s.t("sold", "Sold"),
  };
  const typeText = (t: string) => (t === "local_purchase" ? s.t("local_purchase", "Local purchase") : s.t("purchase_booking", "Purchase booking"));

  // ── the 3 page cards (this page's own figures, role-wise) ──
  const sum = useMemo(() => summarizeLots(shown), [shown]);
  const where = useMemo(() => shown.reduce((a, l) => ({ port: a.port + l.where.port, warehouse: a.warehouse + l.where.warehouse, store: a.store + l.where.store }), { port: 0, warehouse: 0, store: 0 }), [shown]);
  const third = useMemo(() => {
    if (level === "super") return summarizeLots(shown, { groupOf: (l) => l.countryName || "—", subOf: (l) => [l.branchCode || l.branchName] });
    if (level === "country") return summarizeLots(shown, { groupOf: (l) => `${l.branchName || "—"}${l.branchCode ? ` (${l.branchCode})` : ""}`, subOf: (l) => [...l.places.values()].filter((x) => x.qty > 0 && x.place.kind === "warehouse").map((x) => x.place.key) });
    return summarizeLots(shown, { byPlace: (p) => pname(p) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, level, s.lang]);
  const countries = new Set(shown.map((l) => l.countryName).filter(Boolean)).size;
  const branches = new Set(shown.map((l) => l.branchCode || l.branchName).filter(Boolean)).size;
  const warehouses = allPlaces.filter((p) => p.kind === "warehouse" && shown.some((l) => (l.places.get(p.key)?.qty ?? 0) > 0)).length;

  // ── the table as plain cells: CSV export and Print use the same columns as the screen ──
  const tableData = () => {
    const head = [s.t("col_purchase_date", "Purchase no. · date"), s.t("col_bill_type", "Bill type"), s.t("col_lot_short", "Lot"), s.t("col_goods", "Goods name"),
      s.t("col_goods_sub3", "Size · Brand · Origin"), s.t("col_unit", "Qty unit"), s.t("total_in", "Total IN"), s.t("sold", "Sold"), s.t("col_entries", "Entries"),
      ...places.map((p) => placeLabel(s, p)), s.t("lot_balance", "Lot balance")];
    const body = shown.map((l) => {
      const bills = lotBills(l);
      return [bills.map((b) => `${fmtDay(b.date)}\n${b.billNumber}`).join("\n"), [...new Set(bills.map((b) => typeText(b.sourceType)))].join("\n"),
        lotRefs(l).join("\n"), l.goods || "—", sub3(l), unit(l.unit) || "—", fmtQty(l.inQty), fmtQty(l.outQty),
        saleEntries(l).map((e) => e.entryNo).join("\n") || "—", ...places.map((p) => fmtQty(l.places.get(p.key)?.qty ?? 0)), fmtQty(l.balance)];
    });
    const totals = [s.t("total_each_place", "Total in each place"), "", "", "", "", "", fmtQty(sum.inQty), fmtQty(sum.outQty), "",
      ...places.map((p) => fmtQty(shown.reduce((a, l) => a + (l.places.get(p.key)?.qty ?? 0), 0))), fmtQty(sum.balance)];
    const numeric = [6, 7, ...places.map((_, i) => 9 + i), 9 + places.length];
    const widths = [9, 7, 8, 10, 11, 6, 6, 6, 8, ...places.map(() => 6), 7];
    return { head, body, totals, numeric, widths };
  };
  const printTable = () => {
    const d = tableData();
    const filters = [roleChipText(s, level, rows), `${s.t("col_status", "Status")}: ${statusText[status]}`,
      placeKey ? `${s.t("all_places", "All places")}: ${placeLabel(s, allPlaces.find((p) => p.key === placeKey))}` : "", search ? `${s.t("search", "Search")}: ${search}` : "",
      `${shown.length} ${s.t("lots", "lots")}`].filter(Boolean);
    const html = buildLotTableHtml({ t: s.t, lang: s.lang, dir: s.dir, title: s.t("lwh_title", "Lot × Warehouse balance"), filters,
      printedAt: new Date().toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }), ...d });
    printStore.openPrint(html, s.t("lwh_title", "Lot × Warehouse balance"), { lang: s.lang, templateKey: "inventory:lot-warehouse" });
  };
  const exportCsv = () => {
    const d = tableData();
    const flat = (v: string) => v.split("\n").join(" | ");
    const url = URL.createObjectURL(new Blob([toCsv(d.head, [...d.body, d.totals].map((r) => r.map(flat)))], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "lot-warehouse-balance.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  useErpPageMenu([
    { key: "print-table", label: s.t("print", "Print"), icon: <Printer className="h-4 w-4" aria-hidden />, onSelect: printTable, disabled: shown.length === 0 },
    { key: "csv", label: s.t("export_csv", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: exportCsv, disabled: shown.length === 0 },
    { key: "refresh", label: s.t("refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" aria-hidden />, onSelect: retry },
    { key: "lot-ledger", label: s.t("nav_lot_ledger", "Stock Lot Ledger"), onSelect: () => { window.location.href = "/dashboard/stock/lot-ledger"; }, separatorBefore: true },
    { key: "pipeline", label: s.t("nav_pipeline", "Booked · On the way · Received"), onSelect: () => { window.location.href = "/dashboard/stock/pipeline"; } },
    { key: "journal", label: s.t("open_journal", "Open Stock Journal"), onSelect: () => { window.location.href = "/dashboard/purchase/stock/journal"; } },
  ], { hideDefaults: ["edit", "refresh", "print", "pdf"] });

  const numCell = (l: Lot, col: CellColumn, v: number, tone: string, big = false) => {
    const on = active?.lot.key === l.key && colKey(active.col) === colKey(col);
    return (
      <td className={cn(rgTd, rgNum, "p-0", on && "bg-indigo-200")}>
        <button type="button" onClick={(e) => { e.stopPropagation(); openPanel(l, col); }} aria-pressed={on} title={s.t("lwh_click_hint", "click a lot or a number to open its full detail")}
          className="block h-full w-full cursor-pointer px-1.5 py-1 text-end hover:bg-indigo-50">
          {v ? <b className={cn(big ? "text-[13px]" : "text-[12.5px]", tone)} dir="ltr">{fmtQty(v)}</b> : <span className="text-slate-300" dir="ltr">0</span>}
        </button>
      </td>
    );
  };

  return (
    <div dir={s.dir} className="grid gap-3 p-2 text-[13px] sm:p-3" data-testid="stock-lot-warehouse">
      <TopBarTools title={s.t("lwh_title", "Lot × Warehouse balance")}>
        <span data-testid="lwh-role" className="inline-flex h-8 items-center whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800">● {roleChipText(s, level, rows)}</span>
        <input aria-label={s.t("search", "Search")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("lwh_search", "Lot, goods…")} className={cn(barField, "w-full sm:w-[190px]")} />
        <select aria-label={s.t("all_places", "All places")} value={placeKey} onChange={(e) => { setPlaceKey(e.target.value); setSel(null); }} className={cn(barField, "w-full font-bold sm:w-auto")}>
          <option value="">{s.t("all_places", "All places")}</option>
          {allPlaces.map((p) => <option key={p.key} value={p.key}>{pname(p)}</option>)}
        </select>
        <select aria-label={s.t("col_status", "Status")} data-testid="lwh-status" value={status} onChange={(e) => { setStatus(e.target.value as StatusFilter); setSel(null); }} className={cn(barField, "w-full font-bold sm:w-auto")}>
          {STATUS_FILTERS.map((f) => <option key={f} value={f}>{statusText[f]}</option>)}
        </select>
        <button type="button" onClick={printTable} disabled={shown.length === 0} data-testid="lwh-print"
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />{s.t("print", "Print")}
        </button>
      </TopBarTools>

      <LotCards>
        <LotCard testId="lwh-card-lots" color="#2563eb" title={s.t("lwh_c1_t", "Lots in this view")}
          sub={s.t("lwh_c1_s", "{n} lots · {p} places").replace("{n}", String(sum.lots)).replace("{p}", String(sum.places))}>
          <LotKpis items={[
            { label: s.t("total_in", "Total IN"), value: fmtQty(sum.inQty), color: "#047857" },
            { label: s.t("sold", "Sold"), value: fmtQty(sum.outQty), color: "#b91c1c" },
            { label: s.t("balance", "Balance"), value: fmtQty(sum.balance), color: "#1d4ed8" },
          ]} />
          <LotRows rows={level === "super" ? [
            { label: s.t("lwh_countries", "Countries"), value: <span dir="ltr">{countries}</span> },
            { label: s.t("lwh_branches", "Branches"), value: <span dir="ltr">{branches}</span> },
          ] : [
            { label: level === "country" ? s.t("lwh_branches", "Branches") : s.t("lwh_warehouses", "Warehouses"), value: <span dir="ltr">{level === "country" ? branches : warehouses}</span> },
          ]} />
        </LotCard>
        <LotCard testId="lwh-card-arrived" color="#7c3aed" title={s.t("lwh_c2_t", "Received vs not yet arrived")} sub={s.t("lwh_c2_s", "balance by where the goods are")}>
          <LotRows rows={[
            { dot: "#047857", label: <b>{s.t("st_received", "Received · confirmed")}</b>, value: <b className="text-emerald-700" dir="ltr">{fmtQty(sum.received)}</b> },
            { dot: "#d97706", label: <>⚓ {s.t("at_port", "At port")}</>, value: <span dir="ltr">{fmtQty(where.port)}</span> },
            { dot: "#7c3aed", label: <>🏬 {s.t("warehouse", "Warehouse")}</>, value: <span dir="ltr">{fmtQty(where.warehouse)}</span> },
            { dot: "#059669", label: <>🏪 {s.t("store", "Store")}</>, value: <span dir="ltr">{fmtQty(where.store)}</span> },
            { dot: "#1d4ed8", label: <b>🚢 {s.t("st_on_way", "Not yet arrived")}</b>, value: <b className="text-blue-700" dir="ltr">{fmtQty(sum.onTheWay)}</b> },
          ]} />
        </LotCard>
        <LotCard testId="lwh-card-role" color="#0891b2"
          title={level === "super" ? s.t("lwh_c3_super", "Countries & branches covered") : level === "country" ? s.t("lwh_c3_country", "Branches & warehouses") : s.t("lwh_c3_branch", "My warehouses")}
          sub={level === "super" ? s.t("lwh_c3_sub_super", "balance by country · branches · lots") : level === "country" ? s.t("lwh_c3_sub_country", "balance by branch · warehouses · lots") : s.t("lwh_c3_sub_branch", "balance in each place · lots")}>
          <LotRows rows={third.groups.length ? third.groups.map((g) => ({
            label: <span>{g.name} <small className="text-slate-500">· {level === "super" ? `${g.sub} ${s.t("lwh_branches_l", "branches")} · ` : level === "country" ? `${g.sub} ${s.t("lwh_warehouses_l", "warehouses")} · ` : ""}{g.lots} {s.t("lots", "lots")}</small></span>,
            value: <span dir="ltr">{fmtQty(g.balance)}</span>,
          })) : [{ label: s.t("empty", "No stock found."), value: "—" }]} />
        </LotCard>
      </LotCards>

      <LotPanel title={s.t("matrix_title", "How much of each lot is in each place")} count={`${shown.length} ${s.t("lots", "lots")}`} hint={s.t("lwh_click_hint", "click a lot or a number to open its full detail")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label={s.t("col_purchase_date", "Purchase no. · date")} sub={s.t("col_purchase_sub", "date · bill serial (hover: 4 serials)")} />
              <RgHead label={s.t("col_bill_type", "Bill type")} />
              <RgHead label={s.t("col_lot_short", "Lot")} />
              <RgHead label={s.t("col_goods", "Goods name")} />
              <RgHead label={s.t("col_goods_sub3", "Size · Brand · Origin")} />
              <RgHead label={s.t("col_unit", "Qty unit")} />
              <RgHead numeric label={s.t("total_in", "Total IN")} />
              <RgHead numeric label={s.t("sold", "Sold")} />
              <RgHead label={s.t("col_entries", "Entries")} sub={s.t("col_entries_sub", "sale entry serials")} />
              {places.map((p) => <RgHead key={p.key} numeric label={pname(p)} />)}
              <RgHead numeric label={s.t("lot_balance", "Lot balance")} />
            </tr>
          </thead>
          <tbody>
            <StateRow cols={10 + places.length} loading={loading} failed={failed} empty={shown.length === 0} s={s} onRetry={retry} />
            {!loading && !failed && shown.map((l) => (
              <tr key={l.key} onClick={() => openPanel(l, { kind: "balance" })} className="cursor-pointer hover:bg-indigo-50/60" data-testid="lwh-row">
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>{(() => {
                  const bills = lotBills(l);
                  const f = bills[0];
                  return f ? (
                    <span title={bills.map((b) => billSerialsTitle(s.t, b)).join("\n\n")} className="cursor-help" data-testid="lwh-bill">
                      <span className="block text-[10.5px] text-slate-500" dir="ltr">{fmtDay(f.date)}</span>
                      <b className="font-mono" dir="ltr">{f.billNumber}</b>
                      {bills.length > 1 ? <span className="ms-1 rounded-full bg-slate-200 px-1.5 text-[10px] font-bold text-slate-700" dir="ltr">+{bills.length - 1}</span> : null}
                    </span>
                  ) : "—";
                })()}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>{[...new Set(lotBills(l).map((b) => typeText(b.sourceType)))].map((x) => <span key={x} className="block">{x}</span>)}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); openPanel(l, { kind: "balance" }); }} className="font-mono font-bold text-blue-700 hover:underline" dir="ltr">{lotRefs(l).join(" · ")}</button>
                </td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap font-bold")}>{l.goods || "—"}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap text-slate-600")}>{sub3(l)}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>{unit(l.unit) || "—"}</td>
                {numCell(l, { kind: "in" }, l.inQty, "text-emerald-700")}
                {numCell(l, { kind: "sold" }, l.outQty, "text-red-700")}
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>{(() => {
                  const es = saleEntries(l);
                  return es.length ? (
                    <button type="button" onClick={(e) => { e.stopPropagation(); openPanel(l, { kind: "entries" }); }} className="text-start hover:underline" data-testid="lwh-entries"
                      title={es.map((e) => `${e.entryNo} · ${fmtDay(e.date)} · ${fmtQty(e.qty)}${e.party ? ` · ${e.party}` : ""}`).join("\n")}>
                      <b className="text-red-700" dir="ltr">{es.length}</b>
                      {es.map((e) => <span key={`${e.entryNo}-${e.date}`} className="block font-mono text-[10.5px] text-violet-700" dir="ltr">{e.entryNo}</span>)}
                    </button>
                  ) : <span className="text-slate-300">—</span>;
                })()}</td>
                {places.map((p) => <React.Fragment key={p.key}>{numCell(l, { kind: "place", placeKey: p.key }, l.places.get(p.key)?.qty ?? 0, p.kind === "transit" ? "text-blue-700" : "text-slate-900")}</React.Fragment>)}
                {numCell(l, { kind: "balance" }, l.balance, "text-slate-900", true)}
              </tr>
            ))}
            {!loading && !failed && shown.length > 0 ? (
              <tr className="bg-slate-100 font-black">
                <td colSpan={6} className={cn(rgTd, cTd)}>{s.t("total_each_place", "Total in each place")}</td>
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.inQty)}</td>
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.outQty)}</td>
                <td className={cn(rgTd, cTd)} />
                {places.map((p) => <td key={p.key} className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(shown.reduce((a, l) => a + (l.places.get(p.key)?.qty ?? 0), 0))}</td>)}
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.balance)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </LotPanel>

      {panelLot ? (
        <LotWarehousePanel s={s} lot={panelLot} focus={panel!.focus} pname={pname} unit={unit} scope={roleChipText(s, level, rows)}
          onFocus={focusPanel} onClose={closePanel} />
      ) : null}
    </div>
  );
}
