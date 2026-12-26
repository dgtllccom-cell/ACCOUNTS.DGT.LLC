"use client";

/**
 * Stock — Booked · On the way · Received — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "STP").
 * One line per bill: booked → loaded / not loaded → on the way → received → sold → in hand (received − sold), containers with the
 * quantity below; then two registers: Received (one line per received row) and On the way (one line per transit row). No amounts.
 */
import React, { useMemo, useState } from "react";
import { Ship } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead, RgSub } from "@/components/design/register-cells";
import { buildBillPipelines, buildQualityLots, fmtDay, lotKeyOf, onTheWayRows, receivedRows, rowWeight, type BillPipeline, type LotRow, type Measure } from "@/lib/stock-journal/lot-reports";
import { LotTopBar, LotCards, LotCard, LotKpis, LotRows, LotPanel, StateRow, barInput, lotTable, fmtQty, fmtKg, roleLevelOf, roleChipText, useJournalRows } from "./lot-report-kit";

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
  const example = bills.find((b) => b.loaded.qty > 0 && b.notLoaded > 0) ?? bills[0];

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
        <td className={cn(rgTd, "whitespace-nowrap")}><b className="font-mono text-blue-700" dir="ltr">{r.systemBillNumber || r.billNumber}</b><RgSub><span dir="ltr">{lotNo(r) || "—"}</span></RgSub></td>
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
      <LotTopBar s={s} title={s.t("stp_title", "Stock — Booked · On the way · Received")} icon={<Ship />} roleChip={roleChipText(s, level, rows)} onRefresh={retry}>
        <input aria-label={s.t("search", "Search")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("stp_search", "Bill, B/L, container, goods…")} className={cn(barInput, "w-full sm:w-[210px]")} />
      </LotTopBar>

      <LotCards>
        <LotCard title={s.t("quantity_title", "Quantity")} sub={`${s.t("all_open_bills", "All open bills")} · ${bills.length} ${s.t("bills", "bills")}`} color="#2563eb" testId="stp-card-qty">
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
        <LotCard title={example ? `${s.t("example", "Example")} — ${example.billNumber}` : s.t("example", "Example")} sub={example ? `${fmtQty(example.booked)} ${unit(example.unit)} ${s.t("booked_l", "booked")}` : undefined} color="#7c3aed" testId="stp-card-example">
          {example ? (
            <LotRows rows={[
              { label: <span dir="ltr">{s.t("booked", "Booked")} {fmtQty(example.booked)} → {s.t("loaded", "Loaded")} {fmtQty(example.loaded.qty)}</span>, value: `${fmtQty(example.notLoaded)} ${s.t("not_loaded_l", "not loaded")}` },
              { label: <span dir="ltr">{s.t("loaded", "Loaded")} {fmtQty(example.loaded.qty)} → {s.t("received", "Received")} {fmtQty(example.received.qty)}</span>, value: `${fmtQty(example.onTheWay.qty)} ${s.t("on_the_way_l", "on the way")}` },
              { label: <span dir="ltr">{s.t("received", "Received")} {fmtQty(example.received.qty)} → {s.t("sold", "Sold")} {fmtQty(example.sold.qty)}</span>, value: `${fmtQty(example.inHand.qty)} ${s.t("in_hand_l", "in hand")}` },
            ]} />
          ) : <p className="m-0 text-[12px] text-slate-500">{s.t("empty", "No stock found.")}</p>}
        </LotCard>
      </LotCards>

      <LotPanel title={s.t("by_bill", "Stock by bill — one entry each")} count={`${bills.length} ${s.t("bills", "bills")}`} hint={s.t("by_bill_hint", "containers, with quantity below · no amounts")}>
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
              <tr key={b.sourceId} className="align-top">
                <td className={rgTd}><b>{String(i + 1).padStart(2, "0")}</b></td>
                <td className={cn(rgTd, "whitespace-nowrap")}>
                  <b className="font-mono text-blue-700" dir="ltr">{b.billNumber}</b>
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
    </div>
  );
}
