"use client";

/**
 * Lot × Warehouse balance — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "LWH"; tidy 27-Dec-2026).
 * One thin top bar (the global ERP bar: Back → title → role chip → search / place → ⋮ → ✕), 3 role-wise cards with this page's own
 * figures, the matrix (quality lots × places: On the way, each port, each warehouse, the store, with Total IN, Sold, Lot balance).
 * Clicking ANY number opens the lines behind it below (lib/stock-journal/lot-cell-detail.ts): how the goods came (loading, B/L,
 * containers, receiving, confirm stock, local purchase) and how they went out (moved on / sold), with a running balance that always
 * ends at the clicked number; received goods and goods not yet arrived are marked. Below that, every movement of the lot.
 */
import React, { useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead } from "@/components/design/register-cells";
import { TopBarTools } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { toCsv } from "@/lib/reports/center-print";
import { buildQualityLots, fmtDay, placeColumns, type Lot, type Place } from "@/lib/stock-journal/lot-reports";
import { cellDetail, summarizeLots, type CellColumn, type CellLine, type LineStatus } from "@/lib/stock-journal/lot-cell-detail";
import { LotCards, LotCard, LotKpis, LotRows, LotPanel, Chip, StateRow, lotTable, fmtQty, roleLevelOf, roleChipText, useJournalRows, placeLabel } from "./lot-report-kit";

const ICON: Record<Place["kind"], string> = { transit: "🚢", port: "⚓", warehouse: "🏬", store: "🏪" };
/** compact cells for the matrix (owner 27-Dec: Lot / Goods cells smaller) */
const cTd = "px-1.5 py-1 text-[11.5px]";
const barField = "h-8 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const colKey = (c: CellColumn) => (c.kind === "place" ? `place:${c.placeKey}` : c.kind);

export function StockLotWarehouseView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("slr", langProp);
  const level = roleLevelOf(role);
  const { rows, loading, failed, retry } = useJournalRows(s.lang);
  const lots = useMemo(() => buildQualityLots(rows), [rows]);
  const [search, setSearch] = useState("");
  const [placeKey, setPlaceKey] = useState("");
  const [sel, setSel] = useState<{ lot: string; col: CellColumn } | null>(null);
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");

  const needle = search.trim().toLowerCase();
  const allPlaces = useMemo(() => placeColumns(lots), [lots]);
  const shown = lots.filter((l) => (!placeKey || (l.places.get(placeKey)?.qty ?? 0) > 0)
    && (!needle || [l.lotNo, l.goods, l.brand, l.size, l.origin, ...l.bills].some((v) => String(v || "").toLowerCase().includes(needle))));
  const places = placeKey ? allPlaces.filter((p) => p.key === placeKey) : allPlaces;
  const pname = (p: Place | null | undefined) => (p ? `${ICON[p.kind]} ${placeLabel(s, p)}` : "—");
  const sub3 = (l: Lot) => [l.size, l.brand, l.origin].filter(Boolean).join(" · ") || "—";

  // the selected number (default: the first lot's first place that holds stock)
  const active = useMemo(() => {
    const pick = sel && shown.find((l) => l.key === sel.lot);
    if (pick) return { lot: pick, col: sel!.col };
    const l = shown[0];
    if (!l) return null;
    const p = places.find((x) => (l.places.get(x.key)?.qty ?? 0) > 0);
    return { lot: l, col: (p ? { kind: "place", placeKey: p.key } : { kind: "balance" }) as CellColumn };
  }, [sel, shown, places]);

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

  // ── ⋮ menu: export, refresh, the other stock reports (print stays the bar's own default item) ──
  const exportCsv = () => {
    const head = [s.t("col_lot_short", "Lot"), s.t("col_goods", "Goods name"), s.t("col_goods_sub3", "Size · Brand · Origin"), s.t("col_unit", "Qty unit"),
      s.t("total_in", "Total IN"), s.t("sold", "Sold"), ...places.map((p) => placeLabel(s, p)), s.t("lot_balance", "Lot balance")];
    const body = shown.map((l) => [l.lotNo, l.goods, sub3(l), unit(l.unit), fmtQty(l.inQty), fmtQty(l.outQty), ...places.map((p) => fmtQty(l.places.get(p.key)?.qty ?? 0)), fmtQty(l.balance)]);
    const url = URL.createObjectURL(new Blob([toCsv(head, body)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "lot-warehouse-balance.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  useErpPageMenu([
    { key: "csv", label: s.t("export_csv", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: exportCsv, disabled: shown.length === 0 },
    { key: "refresh", label: s.t("refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" aria-hidden />, onSelect: retry },
    { key: "lot-ledger", label: s.t("nav_lot_ledger", "Stock Lot Ledger"), onSelect: () => { window.location.href = "/dashboard/stock/lot-ledger"; }, separatorBefore: true },
    { key: "pipeline", label: s.t("nav_pipeline", "Booked · On the way · Received"), onSelect: () => { window.location.href = "/dashboard/stock/pipeline"; } },
    { key: "journal", label: s.t("open_journal", "Open Stock Journal"), onSelect: () => { window.location.href = "/dashboard/purchase/stock/journal"; } },
  ], { hideDefaults: ["edit", "refresh"] });

  const kindLabel = { in: s.t("k_in", "IN"), move: s.t("k_move", "MOVE"), sale: s.t("k_sale", "SALE") };
  const kindTone = { in: "text-emerald-700", move: "text-violet-700", sale: "text-red-700" };
  const docText = { loading: s.t("doc_loading", "Loading"), local_purchase: s.t("doc_local_purchase", "Local purchase"), receiving: s.t("doc_receiving", "Receiving & customs"), confirm: s.t("doc_confirm", "Confirm stock"), sale: s.t("doc_sale", "Sale") };
  const statusChip = (st: LineStatus, pending: number) => {
    if (st === "received") return <Chip tone="store">{s.t("st_received", "Received · confirmed")}</Chip>;
    if (st === "on_the_way") return <Chip tone="transit">{s.t("st_on_way", "Not yet arrived")}</Chip>;
    if (st === "part") return <Chip tone="port">{s.t("st_part", "Part arrived · {n} on the way").replace("{n}", fmtQty(pending))}</Chip>;
    return <Chip tone="sold">{s.t("sold", "Sold")}</Chip>;
  };
  const colName = (c: CellColumn) => c.kind === "place" ? pname(allPlaces.find((p) => p.key === c.placeKey)) : c.kind === "in" ? s.t("total_in", "Total IN") : c.kind === "sold" ? s.t("sold", "Sold") : s.t("lot_balance", "Lot balance");

  const linesTable = (lines: CellLine[], runLabel: string) => (
    <table className={lotTable} data-no-cards>
      <thead>
        <tr>
          <RgHead label="#" /><RgHead label={s.t("col_date", "Date")} /><RgHead label={s.t("col_entry", "Entry no.")} /><RgHead label={s.t("col_kind", "Kind")} />
          <RgHead label={s.t("col_source", "Source document")} /><RgHead label={s.t("col_status", "Status")} /><RgHead label={s.t("col_bl", "B/L no.")} />
          <RgHead label={s.t("col_container_nos", "Container no.")} /><RgHead label={s.t("col_from_to", "From → to")} /><RgHead label={s.t("col_customer_where", "Supplier / customer / where")} />
          <RgHead numeric label={s.t("k_in", "IN")} /><RgHead numeric label={s.t("col_out", "OUT")} /><RgHead numeric label={runLabel} />
        </tr>
      </thead>
      <tbody>
        {lines.length === 0 ? <tr><td colSpan={13} className={cn(rgTd, "py-6 text-center text-slate-500")}>{s.t("empty", "No stock found.")}</td></tr> : lines.map((e, i) => (
          <tr key={e.id} className={e.status === "on_the_way" || e.status === "part" ? "bg-blue-50/50" : undefined}>
            <td className={rgTd}>{i + 1}</td>
            <td className={cn(rgTd, "whitespace-nowrap")} dir="ltr">{fmtDay(e.date)}</td>
            <td className={cn(rgTd, "whitespace-nowrap font-mono font-bold text-violet-700")} dir="ltr">{e.entryNo}</td>
            <td className={cn(rgTd, "font-black", kindTone[e.kind])}>{kindLabel[e.kind]}</td>
            <td className={cn(rgTd, "whitespace-nowrap")}>{docText[e.doc]} · <span dir="ltr">{e.billNumber}</span>{e.loadingNo && e.loadingNo !== e.entryNo ? <> · <span dir="ltr">{e.loadingNo}</span></> : null}</td>
            <td className={cn(rgTd, "whitespace-nowrap")}>{statusChip(e.status, e.pending)}</td>
            <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{e.blNumber || "—"}</td>
            <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{e.containers.length ? e.containers.map((c) => <span key={c} className="block">{c}</span>) : "—"}</td>
            <td className={cn(rgTd, "whitespace-nowrap")}>{e.from ? pname(e.from) : "—"} <span className="inline-block rtl:rotate-180">→</span> {e.to ? pname(e.to) : s.t("customer", "customer")}</td>
            <td className={cn(rgTd, "whitespace-nowrap")}>{e.party || "—"}</td>
            <td className={cn(rgTd, rgNum)}>{e.inQty ? <b className="text-emerald-700" dir="ltr">+{fmtQty(e.inQty)}</b> : "—"}</td>
            <td className={cn(rgTd, rgNum)}>{e.outQty ? <b className="text-red-700" dir="ltr">−{fmtQty(e.outQty)}</b> : "—"}</td>
            <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(e.balance)}</b></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const detailPanel = (lot: Lot, col: CellColumn) => {
    const d = cellDetail(lot, col);
    const hint = col.kind === "place" ? s.t("det_place_hint", "how the goods came into this place and how they went out — the balance equals the number you clicked")
      : col.kind === "in" ? s.t("det_in_hint", "every loading / local purchase that brought goods into the lot")
        : col.kind === "sold" ? s.t("det_sold_hint", "every sale / issue taken out of the lot")
          : s.t("all_hint", "every movement of the lot; a MOVE changes the place, not the total");
    const runLabel = col.kind === "in" || col.kind === "sold" ? s.t("running_total", "Running total") : s.t("balance", "Balance");
    const count = s.t("det_sum", "{n} entries · IN {a} · OUT {b} · = {c}").replace("{n}", String(d.lines.length)).replace("{a}", fmtQty(d.inTotal)).replace("{b}", fmtQty(d.outTotal)).replace("{c}", fmtQty(d.expected));
    return (
      <LotPanel testId="lwh-cell-detail" title={`${lot.lotNo} · ${lot.goods || "—"} · ${colName(col)}`} count={count} hint={d.fromRows ? `${hint} · ${s.t("det_rows_note", "shown from the stock rows behind this number")}` : hint}>
        {linesTable(d.lines, runLabel)}
      </LotPanel>
    );
  };

  const allPanel = (lot: Lot) => {
    const lines = cellDetail(lot, { kind: "balance" }).lines;
    return (
      <LotPanel title={`${lot.lotNo} · ${s.t("all_places_l", "all places")}`} count={`${lines.length} ${s.t("entries", "entries")}`} hint={s.t("all_hint", "every movement of the lot; a MOVE changes the place, not the total")}>
        {linesTable(lines, s.t("balance", "Balance"))}
      </LotPanel>
    );
  };

  const numCell = (l: Lot, col: CellColumn, v: number, tone: string, big = false) => {
    const on = active?.lot.key === l.key && colKey(active.col) === colKey(col);
    return (
      <td className={cn(rgTd, rgNum, "p-0", on && "bg-indigo-200")}>
        <button type="button" onClick={() => setSel({ lot: l.key, col })} aria-pressed={on} title={s.t("matrix_hint", "click a number to see its entries")}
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

      <LotPanel title={s.t("matrix_title", "How much of each lot is in each place")} count={`${shown.length} ${s.t("lots", "lots")}`} hint={s.t("matrix_hint", "click a number to see its entries")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label={s.t("col_lot_short", "Lot")} />
              <RgHead label={s.t("col_goods", "Goods name")} />
              <RgHead label={s.t("col_goods_sub3", "Size · Brand · Origin")} />
              <RgHead label={s.t("col_unit", "Qty unit")} />
              <RgHead numeric label={s.t("total_in", "Total IN")} />
              <RgHead numeric label={s.t("sold", "Sold")} />
              {places.map((p) => <RgHead key={p.key} numeric label={pname(p)} />)}
              <RgHead numeric label={s.t("lot_balance", "Lot balance")} />
            </tr>
          </thead>
          <tbody>
            <StateRow cols={7 + places.length} loading={loading} failed={failed} empty={shown.length === 0} s={s} onRetry={retry} />
            {!loading && !failed && shown.map((l) => (
              <tr key={l.key}>
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}><b className="font-mono text-blue-700" dir="ltr">{l.lotNo}</b></td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap font-bold")}>{l.goods || "—"}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap text-slate-600")}>{sub3(l)}</td>
                <td className={cn(rgTd, cTd, "whitespace-nowrap")}>{unit(l.unit) || "—"}</td>
                {numCell(l, { kind: "in" }, l.inQty, "text-emerald-700")}
                {numCell(l, { kind: "sold" }, l.outQty, "text-red-700")}
                {places.map((p) => <React.Fragment key={p.key}>{numCell(l, { kind: "place", placeKey: p.key }, l.places.get(p.key)?.qty ?? 0, p.kind === "transit" ? "text-blue-700" : "text-slate-900")}</React.Fragment>)}
                {numCell(l, { kind: "balance" }, l.balance, "text-slate-900", true)}
              </tr>
            ))}
            {!loading && !failed && shown.length > 0 ? (
              <tr className="bg-slate-100 font-black">
                <td colSpan={4} className={cn(rgTd, cTd)}>{s.t("total_each_place", "Total in each place")}</td>
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.inQty)}</td>
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.outQty)}</td>
                {places.map((p) => <td key={p.key} className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(shown.reduce((a, l) => a + (l.places.get(p.key)?.qty ?? 0), 0))}</td>)}
                <td className={cn(rgTd, cTd, rgNum)} dir="ltr">{fmtQty(sum.balance)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </LotPanel>

      {active ? detailPanel(active.lot, active.col) : null}
      {active && active.col.kind !== "balance" ? allPanel(active.lot) : null}
    </div>
  );
}
