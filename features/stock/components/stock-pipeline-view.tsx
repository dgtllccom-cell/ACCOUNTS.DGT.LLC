"use client";

/**
 * Stock — Booked · On the way · Received — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "STP").
 * One line per bill: booked → loaded / not loaded → on the way → received → sold → in hand (received − sold), containers with the
 * quantity below; then two registers: Received (one line per received row) and On the way (one line per transit row). No amounts.
 */
import React, { useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead, RgSub } from "@/components/design/register-cells";
import { TopBarTools } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { toCsv } from "@/lib/reports/center-print";
import { buildBillDetail } from "@/lib/stock-journal/bill-detail";
import { StockPipelineBillDetail } from "./stock-pipeline-bill-detail";
import { buildBillPipelines, buildQualityLots, fmtDay, lotKeyOf, onTheWayRows, receivedRows, rowWeight, type BillPipeline, type LotRow, type Measure } from "@/lib/stock-journal/lot-reports";
import { LotCards, LotCard, LotKpis, LotRows, LotPanel, StateRow, lotTable, fmtQty, fmtKg, roleLevelOf, roleChipText, useJournalRows } from "./lot-report-kit";

const barField = "h-8 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export function StockPipelineView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("slr", langProp);
  const level = roleLevelOf(role);
  const { rows, loading, failed, retry } = useJournalRows(s.lang);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"r" | "t">("r");
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");

  const lotNo = useMemo(() => {
    const m = new Map(buildQualityLots(rows).map((l) => [l.key, l.lotNo]));
    return (r: LotRow) => m.get(lotKeyOf(r)) ?? "";
  }, [rows]);
  const needle = search.trim().toLowerCase();
  const matches = (r: LotRow) => !needle || [r.billNumber, r.blNumber, r.truckOrContainer, r.productName, r.brand, r.size, r.origin, r.salesOrderNo ?? "", r.customerName ?? "", r.loadingRecordNo ?? ""]
    .some((v) => String(v || "").toLowerCase().includes(needle));
  const billIds = useMemo(() => new Set(rows.filter(matches).map((r) => r.sourceId)), [rows, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const scoped = useMemo(() => rows.filter((r) => billIds.has(r.sourceId)), [rows, billIds]);
  const bills = useMemo(() => buildBillPipelines(scoped, lotNo), [scoped, lotNo]);
  const regR = useMemo(() => receivedRows(scoped).filter(matches), [scoped, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const regT = useMemo(() => onTheWayRows(scoped).filter(matches), [scoped, needle]); // eslint-disable-line react-hooks/exhaustive-deps

  const tot = useMemo(() => {
    const cont = (f: (r: LotRow) => boolean) => new Set(scoped.filter((r) => r.stage !== "booking" && Number(r.quantity) > 0 && f(r)).map((r) => `${r.sourceId}|${r.truckOrContainer}`).filter((k) => !k.endsWith("|"))).size;
    const sum = (k: "booked" | "notLoaded") => bills.reduce((a, b) => a + b[k], 0);
    const q = (k: "loaded" | "onTheWay" | "received" | "sold" | "inHand") => bills.reduce((a, b) => a + b[k].qty, 0);
    return {
      booked: sum("booked"), notLoaded: sum("notLoaded"), loaded: q("loaded"), onTheWay: q("onTheWay"), received: q("received"), sold: q("sold"), inHand: q("inHand"),
      cLoaded: cont(() => true), cTransit: cont((r) => r.stage === "transit"), cReceived: cont((r) => r.stage !== "transit"),
      cSold: cont((r) => r.stage === "sold"), cInHand: cont((r) => r.stage !== "transit" && r.stage !== "sold"),
    };
  }, [scoped, bills]);

  // ── 3rd card, role-wise: Super Admin → per country · Country Admin → per branch · Branch → its bills by status ──
  const billMeta = useMemo(() => {
    const m = new Map<string, LotRow>();
    for (const r of scoped) if (!m.has(r.sourceId)) m.set(r.sourceId, r);
    return m;
  }, [scoped]);
  const roleGroups = useMemo(() => {
    const groupOf = (b: BillPipeline) => {
      const r = billMeta.get(b.sourceId);
      if (level === "super") return r?.countryName || "—";
      return `${r?.branchName || "—"}${r?.cityBranchCode ? ` (${r.cityBranchCode})` : ""}`;
    };
    const g = new Map<string, { name: string; bills: number; booked: number; inHand: number }>();
    for (const b of bills) {
      const k = groupOf(b);
      const cur = g.get(k) ?? { name: k, bills: 0, booked: 0, inHand: 0 };
      cur.bills += 1; cur.booked += b.booked; cur.inHand += b.inHand.qty;
      g.set(k, cur);
    }
    return [...g.values()].sort((a, b) => b.bills - a.bills || a.name.localeCompare(b.name));
  }, [bills, billMeta, level]);
  const byStatus = useMemo(() => {
    const c = { notLoaded: 0, onTheWay: 0, inHand: 0, allSold: 0 };
    for (const b of bills) {
      if (b.inHand.qty > 0) c.inHand += 1;
      else if (b.onTheWay.qty > 0) c.onTheWay += 1;
      else if (b.loaded.qty <= 0) c.notLoaded += 1;
      else c.allSold += 1;
    }
    return c;
  }, [bills]);
  const countries = new Set(scoped.map((r) => r.countryName).filter(Boolean)).size;
  const branches = new Set(scoped.map((r) => r.cityBranchCode || r.branchName).filter(Boolean)).size;

  // ── click a bill → the full A4 detail (same rows as the bill's line) ──
  const [openBill, setOpenBill] = useState<string | null>(null);
  const detail = useMemo(() => (openBill ? buildBillDetail(scoped, openBill, lotNo) : null), [openBill, scoped, lotNo]);
  const billOf = openBill ? scoped.find((r) => r.sourceId === openBill) : undefined;

  // ── ⋮ menu: export, refresh, the other stock reports (Print stays the bar's own default item) ──
  const exportCsv = () => {
    const head = [s.t("col_bill", "Bill no."), s.t("col_date", "Date"), s.t("col_lot_short", "Lot"), s.t("col_goods", "Goods name"), s.t("col_goods_sub3", "Size · Brand · Origin"), s.t("col_unit", "Qty unit"),
      s.t("booked", "Booked"), s.t("loaded", "Loaded"), s.t("not_loaded", "Not loaded"), s.t("on_the_way", "On the way"), s.t("received", "Received"), s.t("sold", "Sold"), s.t("in_hand", "In hand")];
    const body = bills.map((b) => [b.billNumber, fmtDay(b.date), b.lotNos.join(", "), b.goods, b.goodsSub, unit(b.unit), fmtQty(b.booked), fmtQty(b.loaded.qty), fmtQty(b.notLoaded),
      fmtQty(b.onTheWay.qty), fmtQty(b.received.qty), fmtQty(b.sold.qty), fmtQty(b.inHand.qty)]);
    const url = URL.createObjectURL(new Blob([toCsv(head, body)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "stock-booked-on-the-way-received.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  useErpPageMenu([
    { key: "csv", label: s.t("export_csv", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: exportCsv, disabled: bills.length === 0 },
    { key: "refresh", label: s.t("refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" aria-hidden />, onSelect: retry },
    { key: "lot-ledger", label: s.t("nav_lot_ledger", "Stock Lot Ledger"), onSelect: () => { window.location.href = "/dashboard/stock/lot-ledger"; }, separatorBefore: true },
    { key: "lot-wh", label: s.t("nav_lot_wh", "Lot × Warehouse balance"), onSelect: () => { window.location.href = "/dashboard/stock/lot-warehouse"; } },
    { key: "journal", label: s.t("open_journal", "Open Stock Journal"), onSelect: () => { window.location.href = "/dashboard/purchase/stock/journal"; } },
  ], { hideDefaults: ["edit", "refresh"] });

  const cell = (m: Measure | number, color: string, u: string, withCont = true) => {
    const qty = typeof m === "number" ? m : m.qty;
    const c = typeof m === "number" ? null : m.containers;
    return (
      <td className={cn(rgTd, rgNum, "whitespace-nowrap")}>
        {withCont && c !== null ? (
          <>
            <b className="block text-[14px]" style={{ color }} dir="ltr">{c} <span className="text-[11px] font-bold text-slate-500">{s.t("cont", "cont.")}</span></b>
            <small className="block text-[11px] text-slate-500" dir="ltr">{fmtQty(qty)} {unit(u)}</small>
          </>
        ) : (
          <>
            <b className="block text-[14px]" style={{ color }} dir="ltr">{fmtQty(qty)}</b>
            <small className="block text-[11px] text-slate-500">{unit(u)}</small>
          </>
        )}
      </td>
    );
  };
  const bar = (b: BillPipeline) => {
    const whole = Math.max(b.booked, b.loaded.qty + b.notLoaded, 0.0001);
    const seg = (q: number, c: string) => (q > 0 ? <i className="inline-block h-2.5 rounded-[3px]" style={{ width: Math.max(4, Math.round((q / whole) * 160)), background: c }} title={fmtQty(q)} /> : null);
    const msg = [
      b.inHand.qty > 0 ? s.t("p_in_hand", "{n} in hand to sell").replace("{n}", fmtQty(b.inHand.qty)) : b.received.qty > 0 ? s.t("p_all_sold", "all received sold") : s.t("p_nothing", "nothing received yet"),
      b.onTheWay.qty > 0 ? s.t("p_on_way", "{n} on the way").replace("{n}", fmtQty(b.onTheWay.qty)) : "",
      b.notLoaded > 0 ? s.t("p_not_loaded", "{n} not loaded").replace("{n}", fmtQty(b.notLoaded)) : "",
    ].filter(Boolean).join(" · ");
    return (
      <td className={rgTd}>
        <div className="flex flex-nowrap items-center gap-[3px]">{seg(b.inHand.qty, "#059669")}{seg(b.sold.qty, "#dc2626")}{seg(b.onTheWay.qty, "#2563eb")}{seg(b.notLoaded, "#cbd5e1")}</div>
        <small className="block text-[11px] text-slate-600">{msg}</small>
      </td>
    );
  };
  const goodsCell = (r: LotRow) => (
    <td className={cn(rgTd, "whitespace-nowrap")}><b className="block">{r.productName || "—"}</b><RgSub>{[r.size, r.brand].filter(Boolean).join(" · ") || "—"}</RgSub></td>
  );
  const regHead = (
    <>
      <RgHead label="#" />
      <RgHead label={s.t("col_bill", "Bill no.")} sub={s.t("col_lot_short", "Lot")} />
      <RgHead label={s.t("col_bl", "B/L no.")} sub={s.t("col_transport", "Transport")} />
      <RgHead label={s.t("col_container", "Container / truck no.")} />
      <RgHead label={s.t("col_goods", "Goods name")} sub={s.t("col_size_brand", "Size · Brand")} />
      <RgHead numeric label={s.t("col_quantity", "Quantity")} sub={s.t("col_unit", "Qty unit")} />
      <RgHead numeric label={s.t("col_gross", "Gross weight")} sub={s.t("col_net_kg", "Net weight (kg)")} />
    </>
  );
  const common = (r: LotRow, i: number) => {
    const w = rowWeight(r, Number(r.quantity) || 0);
    return (
      <>
        <td className={rgTd}>{i + 1}</td>
        <td className={cn(rgTd, "whitespace-nowrap")}><button type="button" onClick={() => setOpenBill(r.sourceId)} title={s.t("stp_click_hint", "click a bill to see its full detail")} className="cursor-pointer font-mono font-bold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900" dir="ltr">{r.systemBillNumber || r.billNumber}</button><RgSub><span dir="ltr">{lotNo(r) || "—"}</span></RgSub></td>
        <td className={cn(rgTd, "whitespace-nowrap")}><b className="font-mono" dir="ltr">{r.blNumber || "—"}</b><RgSub>{r.loadingDetail?.transportMode ? translateValue(s.lang, r.loadingDetail.transportMode) : "—"}</RgSub></td>
        <td className={cn(rgTd, "whitespace-nowrap")}><span className="font-mono font-extrabold" dir="ltr">{r.truckOrContainer || "—"}</span>{r.loadingRecordNo ? <RgSub><span dir="ltr">{r.loadingRecordNo}</span></RgSub> : null}</td>
        {goodsCell(r)}
        <td className={cn(rgTd, rgNum, "whitespace-nowrap")}><b dir="ltr">{fmtQty(Number(r.quantity) || 0)}</b><RgSub>{unit(r.unit)}</RgSub></td>
        <td className={cn(rgTd, rgNum, "whitespace-nowrap")}><b dir="ltr">{fmtKg(w.gross)}</b><RgSub><span dir="ltr">{fmtKg(w.net)}</span></RgSub></td>
      </>
    );
  };
  const pill = (tone: string, text: string) => <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-black", tone)}>{text}</span>;

  return (
    <div dir={s.dir} className="grid gap-3 p-2 text-[13px] sm:p-3" data-testid="stock-pipeline">
      <TopBarTools title={s.t("stp_title", "Stock — Booked · On the way · Received")}>
        <span data-testid="stp-role" className="inline-flex h-8 items-center whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800">● {roleChipText(s, level, rows)}</span>
        <input aria-label={s.t("search", "Search")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("stp_search", "Bill, B/L, container, goods…")} className={cn(barField, "w-full sm:w-[210px]")} />
      </TopBarTools>

      <LotCards>
        <LotCard title={s.t("quantity_title", "Quantity")} sub={`${s.t("all_open_bills", "All open bills")} · ${bills.length} ${s.t("bills", "bills")}${level === "super" ? ` · ${countries} ${s.t("stp_countries_l", "countries")}` : level === "country" ? ` · ${branches} ${s.t("lwh_branches_l", "branches")}` : ""}`} color="#2563eb" testId="stp-card-qty">
          <LotKpis items={[
            { label: s.t("booked", "Booked"), value: fmtQty(tot.booked), color: "#0f172a" },
            { label: s.t("loaded", "Loaded"), value: fmtQty(tot.loaded), color: "#1d4ed8" },
            { label: s.t("not_loaded", "Not loaded"), value: fmtQty(tot.notLoaded), color: "#64748b" },
          ]} />
          <LotRows rows={[{ label: s.t("loaded_containers", "Loaded containers / trucks"), value: tot.cLoaded }]} />
        </LotCard>
        <LotCard title={s.t("where_now", "Loaded containers — where now")} sub={s.t("containers_qty", "containers · quantity")} color="#059669" testId="stp-card-where">
          <LotRows rows={[
            { label: `🚢 ${s.t("on_the_way", "On the way")}`, value: <span dir="ltr">{tot.cTransit} · {fmtQty(tot.onTheWay)}</span> },
            { label: `✅ ${s.t("received", "Received")}`, value: <span dir="ltr">{tot.cReceived} · {fmtQty(tot.received)}</span> },
            { label: `🛒 ${s.t("sold", "Sold")}`, value: <span dir="ltr">{tot.cSold} · {fmtQty(tot.sold)}</span> },
            { label: `🏬 ${s.t("in_hand_long", "In hand (received − sold)")}`, value: <span dir="ltr">{tot.cInHand} · {fmtQty(tot.inHand)}</span> },
          ]} />
        </LotCard>
        <LotCard testId="stp-card-role" color="#7c3aed"
          title={level === "super" ? s.t("stp_c3_super", "Countries covered") : level === "country" ? s.t("stp_c3_country", "Branches covered") : s.t("stp_c3_branch", "My bills by status")}
          sub={level === "branch" ? `${bills.length} ${s.t("bills", "bills")}` : s.t("stp_c3_sub", "bills · booked · in hand")}>
          {level === "branch" ? (
            <LotRows rows={[
              { dot: "#065f46", label: <>🏬 {s.t("stp_st_in_hand", "Goods in hand")}</>, value: <span dir="ltr">{byStatus.inHand}</span> },
              { dot: "#2563eb", label: <>🚢 {s.t("on_the_way", "On the way")}</>, value: <span dir="ltr">{byStatus.onTheWay}</span> },
              { dot: "#94a3b8", label: s.t("stp_st_not_loaded", "Not loaded yet"), value: <span dir="ltr">{byStatus.notLoaded}</span> },
              { dot: "#b91c1c", label: <>🛒 {s.t("stp_st_all_sold", "All sold")}</>, value: <span dir="ltr">{byStatus.allSold}</span> },
            ]} />
          ) : (
            <LotRows rows={roleGroups.length ? roleGroups.map((g) => ({
              label: <span>{g.name} <small className="text-slate-500">· {g.bills} {s.t("bills", "bills")}</small></span>,
              value: <span dir="ltr">{fmtQty(g.booked)} · {fmtQty(g.inHand)}</span>,
            })) : [{ label: s.t("empty", "No stock found."), value: "—" }]} />
          )}
        </LotCard>
      </LotCards>

      <LotPanel title={s.t("by_bill", "Stock by bill — one entry each")} count={`${bills.length} ${s.t("bills", "bills")}`} hint={s.t("stp_click_hint", "click a bill to see its full detail")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label="#" />
              <RgHead label={s.t("col_bill", "Bill no.")} sub={s.t("col_date_lot", "Date · Lot")} />
              <RgHead label={s.t("col_goods", "Goods name")} sub={s.t("col_goods_sub3", "Size · Brand · Origin")} />
              <RgHead numeric label={s.t("booked", "Booked")} />
              <RgHead numeric label={s.t("loaded", "Loaded")} />
              <RgHead numeric label={s.t("not_loaded", "Not loaded")} />
              <RgHead numeric label={s.t("on_the_way", "On the way")} />
              <RgHead numeric label={s.t("received", "Received")} />
              <RgHead numeric label={s.t("sold", "Sold")} />
              <RgHead numeric label={s.t("in_hand", "In hand")} />
              <RgHead label={s.t("progress", "Progress")} sub={s.t("progress_sub", "green in hand · red sold · blue on the way · grey not loaded")} />
            </tr>
          </thead>
          <tbody>
            <StateRow cols={11} loading={loading} failed={failed} empty={bills.length === 0} s={s} onRetry={retry} />
            {!loading && !failed && bills.map((b, i) => (
              <tr key={b.sourceId} className="cursor-pointer align-top hover:bg-indigo-50/60" onClick={() => setOpenBill(b.sourceId)} data-testid="stp-bill-row">
                <td className={rgTd}><b>{String(i + 1).padStart(2, "0")}</b></td>
                <td className={cn(rgTd, "whitespace-nowrap")}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setOpenBill(b.sourceId); }} title={s.t("stp_click_hint", "click a bill to see its full detail")}
                    className="cursor-pointer font-mono font-bold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900" dir="ltr">{b.billNumber}</button>
                  <RgSub><span dir="ltr">{fmtDay(b.date)}{b.lotNos.length ? ` · ${b.lotNos.join(", ")}` : ""}</span></RgSub>
                  <RgSub>{b.sourceType === "local_purchase" ? s.t("local_purchase", "Local purchase") : s.t("purchase_booking", "Purchase booking")}</RgSub>
                </td>
                <td className={cn(rgTd, "whitespace-nowrap")}><b className="block">{b.goods || "—"}</b><RgSub>{b.goodsSub || "—"}</RgSub></td>
                {cell(b.booked, "#0f172a", b.unit, false)}
                {cell(b.loaded, "#1d4ed8", b.unit)}
                {cell(b.notLoaded, "#64748b", b.unit, false)}
                {cell(b.onTheWay, "#2563eb", b.unit)}
                {cell(b.received, "#047857", b.unit)}
                {cell(b.sold, "#b91c1c", b.unit)}
                {cell(b.inHand, "#065f46", b.unit)}
                {bar(b)}
              </tr>
            ))}
          </tbody>
        </table>
      </LotPanel>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2" role="tablist">
        {([["r", `✅ ${s.t("reg_received", "Received register")}`, `${regR.length} ${s.t("lines", "lines")} · ${fmtQty(tot.inHand)} ${s.t("in_hand_l", "in hand")} · ${fmtQty(tot.sold)} ${s.t("sold_l", "sold")}`],
          ["t", `🚢 ${s.t("reg_on_way", "On the way register")}`, `${regT.length} ${s.t("lines", "lines")} · ${s.t("reg_on_way_sub", "loaded, not yet received")}`]] as const).map(([k, title, sub]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("min-w-[220px] flex-1 rounded-lg border p-2 text-center text-[13.5px] font-black", tab === k ? "border-blue-700 bg-blue-700 text-white" : "border-indigo-200 bg-indigo-50 text-blue-950")}>
            {title}<small className="block text-[11px] font-bold opacity-85">{sub}</small>
          </button>
        ))}
      </div>

      {tab === "r" ? (
        <LotPanel title={s.t("reg_received", "Received register")} count={`${regR.length} ${s.t("lines", "lines")}`} testId="stp-received">
          <table className={lotTable} data-no-cards>
            <thead><tr>{regHead}<RgHead label={s.t("col_received_at", "Received at")} sub={s.t("col_date_l", "date")} /><RgHead label={s.t("col_now", "Now")} /></tr></thead>
            <tbody>
              <StateRow cols={9} loading={loading} failed={failed} empty={regR.length === 0} s={s} onRetry={retry} />
              {!loading && !failed && regR.map((r, i) => (
                <tr key={r.id || i} className="align-top">
                  {common(r, i)}
                  <td className={cn(rgTd, "whitespace-nowrap")}>
                    <b>{r.loadingDetail?.receivingPlace || r.warehouseName || "—"}</b>
                    <RgSub>{s.t("received_l", "received")} <span dir="ltr">{fmtDay(r.loadingDetail?.receivedAt || r.confirmedAt || r.date)}</span></RgSub>
                  </td>
                  <td className={rgTd}>
                    {r.stage === "sold" ? (
                      <>{pill("bg-red-100 text-red-700", s.t("sold", "Sold"))}<small className="block whitespace-nowrap text-[11px] text-slate-600"><span dir="ltr">{r.salesOrderNo || r.documentRef || r.transferNo || "—"}</span>{r.customerName ? ` · ${r.customerName}` : ""}</small></>
                    ) : pill("bg-emerald-100 text-emerald-700", s.t("in_hand", "In hand"))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </LotPanel>
      ) : (
        <LotPanel title={s.t("reg_on_way", "On the way register")} count={`${regT.length} ${s.t("lines", "lines")}`} testId="stp-on-way">
          <table className={lotTable} data-no-cards>
            <thead><tr>{regHead}<RgHead label={s.t("col_loading_place", "Loading place")} sub={s.t("col_loading_date", "loading date")} /><RgHead label={s.t("col_receiving_place", "Receiving place")} sub={s.t("col_expected", "expected")} /><RgHead label={s.t("col_status", "Status")} /></tr></thead>
            <tbody>
              <StateRow cols={10} loading={loading} failed={failed} empty={regT.length === 0} s={s} onRetry={retry} />
              {!loading && !failed && regT.map((r, i) => (
                <tr key={r.id || i} className="align-top">
                  {common(r, i)}
                  <td className={cn(rgTd, "whitespace-nowrap")}><b>{r.loadingDetail?.loadingPlace || r.origin || "—"}</b><RgSub>{s.t("loaded_l", "loaded")} <span dir="ltr">{fmtDay(r.loadingDetail?.loadedAt || r.loadingDetail?.departureDate || r.date)}</span></RgSub></td>
                  <td className={cn(rgTd, "whitespace-nowrap")}><b>{r.loadingDetail?.receivingPlace || r.countryName || "—"}</b><RgSub>{s.t("eta", "ETA")} <span dir="ltr">{fmtDay(r.loadingDetail?.arrivalDate)}</span></RgSub></td>
                  <td className={rgTd}>{pill("bg-blue-100 text-blue-700", s.t("on_the_way", "On the way"))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </LotPanel>
      )}

      {detail ? <StockPipelineBillDetail s={s} detail={detail} parties={billOf && { ownName: billOf.purchaseAccountName, ownNo: billOf.purchaseAccountNo, sellerName: billOf.salesAccountName || billOf.supplierName, sellerNo: billOf.salesAccountNo }}
        scope={billOf && { countryId: billOf.countryId, countryBranchId: billOf.countryBranchId, cityBranchId: billOf.cityBranchId }} onClose={() => setOpenBill(null)} /> : null}
    </div>
  );
}
