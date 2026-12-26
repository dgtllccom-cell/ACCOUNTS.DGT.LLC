"use client";

/**
 * Stock Lot Ledger — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "LOT").
 * One line per quality lot (goods + brand + size + origin + unit, per branch); "+" opens the lot ledger: every IN / MOVE / OUT in date
 * order with the running balance. Grouping lives in lib/stock-journal/lot-reports.ts. No money, no writes, no stock path.
 */
import React, { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead, RgSub } from "@/components/design/register-cells";
import { buildQualityLots, fmtDay, type Lot, type LotEvent, type PlaceKind } from "@/lib/stock-journal/lot-reports";
import {
  LotTopBar, LotCards, LotCard, LotKpis, LotRows, LotPanel, BranchCell, Chip, StateRow, barInput, lotTable, fmtQty, fmtKg,
  roleLevelOf, roleChipText, useJournalRows, placeLabel, placeTone,
} from "./lot-report-kit";

type LocFilter = "" | PlaceKind | "sold_out";

export function StockLotLedgerView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("slr", langProp);
  const level = roleLevelOf(role);
  const { rows, loading, failed, retry } = useJournalRows(s.lang);
  const lots = useMemo(() => buildQualityLots(rows), [rows]);
  const [search, setSearch] = useState("");
  const [lotKey, setLotKey] = useState("");
  const [loc, setLoc] = useState<LocFilter>("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");

  const needle = search.trim().toLowerCase();
  const shown = lots.filter((l) =>
    (!lotKey || l.key === lotKey)
    && (!loc || (loc === "sold_out" ? l.balance <= 0.0001 : l.where[loc] > 0.0001))
    && (!needle || [l.lotNo, l.goods, l.brand, l.size, l.origin, l.branchName, l.branchCode, l.countryName, ...l.bills,
      ...l.rows.flatMap((r) => [r.blNumber, r.truckOrContainer, r.salesOrderNo ?? "", r.customerName ?? "", r.loadingRecordNo ?? ""])]
      .some((v) => String(v || "").toLowerCase().includes(needle))));

  const tot = useMemo(() => {
    const t = { inQty: 0, outQty: 0, bal: 0, gross: 0, net: 0, bills: 0, open: 0, closed: 0, where: { transit: 0, port: 0, warehouse: 0, store: 0 } as Record<PlaceKind, number> };
    const groups = new Map<string, { qty: number; lots: number; units: Set<string> }>();
    for (const l of shown) {
      t.inQty += l.inQty; t.outQty += l.outQty; t.bal += l.balance; t.gross += l.gross; t.net += l.net; t.bills += l.bills.length;
      if (l.balance > 0.0001) t.open++; else t.closed++;
      (Object.keys(t.where) as PlaceKind[]).forEach((k) => { t.where[k] += l.where[k]; });
      const g = level === "super" ? l.countryName || "—" : level === "country" ? `${l.branchName || "—"}${l.branchCode ? ` (${l.branchCode})` : ""}` : [l.goods, l.brand, l.size].filter(Boolean).join(" · ");
      const cur = groups.get(g) ?? { qty: 0, lots: 0, units: new Set<string>() };
      cur.qty += l.balance; cur.lots++; if (l.unit) cur.units.add(unit(l.unit));
      groups.set(g, cur);
    }
    return { ...t, groups };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, level, s.lang]);
  const units = [...new Set(shown.map((l) => unit(l.unit)).filter(Boolean))].join(" + ");

  const chips = (l: Lot, withSold: boolean) => (
    <>
      {l.where.store > 0 ? <Chip tone="store">{s.t("store", "Store")} {fmtQty(l.where.store)}</Chip> : null}
      {l.where.transit > 0 ? <Chip tone="transit">{s.t("on_the_way", "On the way")} {fmtQty(l.where.transit)}</Chip> : null}
      {l.where.port > 0 ? <Chip tone="port">{s.t("at_port", "At port")} {fmtQty(l.where.port)}</Chip> : null}
      {[...l.places.values()].filter((p) => p.place.kind === "warehouse" && p.qty > 0).map((p) => (
        <Chip key={p.place.key} tone="warehouse">{s.t("warehouse", "Warehouse")} {p.place.name} {fmtQty(p.qty)}</Chip>
      ))}
      {withSold && l.outQty > 0 ? <Chip tone="sold">{s.t("sold", "Sold")} {fmtQty(l.outQty)}</Chip> : null}
    </>
  );
  const status = (l: Lot) => {
    if (l.balance <= 0.0001) return <><b className="block text-[11px] text-slate-500">✔ {s.t("lot_closed", "Fully sold — lot closed")}</b>{s.t("all_sold", "All {n} sold out.").replace("{n}", `${fmtQty(l.inQty)} ${unit(l.unit)}`)}</>;
    const p: string[] = [];
    if (l.where.store) p.push(s.t("msg_store", "{n} ready to sell in store").replace("{n}", fmtQty(l.where.store)));
    if (l.where.transit) p.push(s.t("msg_transit", "{n} on the way").replace("{n}", fmtQty(l.where.transit)));
    if (l.where.port) p.push(s.t("msg_port", "{n} at port, customs / confirm pending").replace("{n}", fmtQty(l.where.port)));
    if (l.where.warehouse) p.push(s.t("msg_wh", "{n} in warehouse").replace("{n}", fmtQty(l.where.warehouse)));
    const sellable = l.where.store + l.where.warehouse > 0;
    return <><b className={cn("block text-[11px]", sellable ? "text-emerald-700" : "text-slate-700")}>● {sellable ? s.t("available_to_sell", "Available to sell") : s.t("not_in_store", "Not yet in store")}</b>{p.join(" · ")}</>;
  };
  const docLabel: Record<LotEvent["doc"], string> = {
    loading: s.t("doc_loading", "Loading"),
    local_purchase: s.t("doc_local_purchase", "Local purchase"),
    receiving: s.t("doc_receiving", "Receiving & customs"),
    confirm: s.t("doc_confirm", "Confirm stock"),
    sale: s.t("doc_sale", "Sale"),
  };
  const docTone: Record<LotEvent["doc"], string> = {
    loading: "bg-sky-100 text-sky-700", local_purchase: "bg-violet-100 text-violet-700", receiving: "bg-slate-100 text-slate-600",
    confirm: "bg-slate-100 text-slate-600", sale: "bg-red-100 text-red-700",
  };
  const COLS = 12;

  return (
    <div dir={s.dir} className="grid gap-3 p-2 text-[13px] sm:p-3" data-testid="stock-lot-ledger">
      <LotTopBar s={s} title={s.t("lot_title", "Stock Lot Ledger")} icon={<Package />} roleChip={roleChipText(s, level, rows)} onRefresh={retry}>
        <input aria-label={s.t("search", "Search")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("lot_search", "Lot no., goods, B/L, bill…")} className={cn(barInput, "w-full sm:w-[210px]")} />
        <select aria-label={s.t("all_lots", "All lots / goods")} value={lotKey} onChange={(e) => setLotKey(e.target.value)} className={cn(barInput, "w-full font-bold sm:w-auto")}>
          <option value="">{s.t("all_lots", "All lots / goods")}</option>
          {lots.map((l) => <option key={l.key} value={l.key}>{l.lotNo} · {l.goods}</option>)}
        </select>
        <select aria-label={s.t("all_locations", "All locations")} value={loc} onChange={(e) => setLoc(e.target.value as LocFilter)} className={cn(barInput, "w-full font-bold sm:w-auto")}>
          <option value="">{s.t("all_locations", "All locations")}</option>
          <option value="store">{s.t("store", "Store")}</option>
          <option value="transit">{s.t("on_the_way", "On the way")}</option>
          <option value="port">{s.t("at_port", "At port")}</option>
          <option value="warehouse">{s.t("warehouse", "Warehouse")}</option>
          <option value="sold_out">{s.t("sold_out", "Sold out")}</option>
        </select>
      </LotTopBar>

      <LotCards>
        <LotCard title={s.t("stock_summary", "Stock summary")} sub={`${shown.length} ${s.t("lots", "lots")}${units ? ` · ${units}` : ""}`} color="#2563eb" testId="slr-card-summary">
          <LotKpis items={[
            { label: s.t("total_in", "Total IN"), value: fmtQty(tot.inQty), color: "#1d4ed8" },
            { label: s.t("out_sold", "OUT (sold)"), value: fmtQty(tot.outQty), color: "#b91c1c" },
            { label: s.t("balance", "Balance"), value: fmtQty(tot.bal), color: "#065f46" },
          ]} />
          <LotRows rows={[
            { label: s.t("lots_open_closed", "Lots open / closed"), value: `${tot.open} / ${tot.closed}` },
            { label: s.t("bal_gross", "Balance gross weight"), value: <span dir="ltr">{fmtKg(tot.gross)} kg</span> },
            { label: s.t("bal_net", "Balance net weight"), value: <span dir="ltr">{fmtKg(tot.net)} kg</span> },
            { label: s.t("bills_in_lots", "Bills in these lots"), value: tot.bills },
          ]} />
        </LotCard>
        <LotCard title={s.t("where_stock", "Where the stock is")} sub={s.t("where_stock_sub", "Balance by location + sold")} color="#7c3aed" testId="slr-card-where">
          <LotRows rows={[
            { label: s.t("store", "Store"), value: fmtQty(tot.where.store), dot: "#059669" },
            { label: s.t("on_the_way", "On the way"), value: fmtQty(tot.where.transit), dot: "#2563eb" },
            { label: s.t("at_port", "At port"), value: fmtQty(tot.where.port), dot: "#d97706" },
            { label: s.t("warehouse", "Warehouse"), value: fmtQty(tot.where.warehouse), dot: "#7c3aed" },
            { label: s.t("sold", "Sold"), value: fmtQty(tot.outQty), dot: "#dc2626" },
          ]} />
        </LotCard>
        <LotCard
          title={level === "super" ? s.t("country_wise", "Country-wise balance") : level === "country" ? s.t("branch_wise", "Branch-wise balance") : s.t("goods_wise", "My store · goods balance")}
          sub={`${shown.length} ${s.t("lots", "lots")}`} color="#0d9488" testId="slr-card-groups">
          <LotRows rows={[...tot.groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([g, v]) => ({
            label: <>{g} <em className="text-[11px] font-bold not-italic text-slate-500">· {v.lots} {s.t("lots", "lots")}</em></>,
            value: <>{fmtQty(v.qty)} <small className="text-[10.5px] font-bold text-slate-500">{[...v.units].join(" + ")}</small></>,
          }))} />
        </LotCard>
      </LotCards>

      <LotPanel title={s.t("stock_lots", "Stock lots")} count={`${shown.length} ${s.t("lots", "lots")}`} hint={s.t("lot_hint", "Press + to open the lot ledger: every IN / OUT entry in date order with running balance")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label="" />
              <RgHead label={s.t("col_lot", "Lot no.")} sub={s.t("col_lot_sub", "first bill · date")} />
              <RgHead label={level === "branch" ? s.t("col_user", "User") : s.t("col_branch", "Branch")}
                sub={level === "branch" ? s.t("col_user_sub", "user code") : level === "country" ? s.t("col_code", "code") : s.t("col_branch_sub", "hover: country · main branch")} />
              <RgHead label={s.t("col_goods", "Goods name")} sub={s.t("col_goods_sub", "Brand · Size / Origin")} />
              <RgHead label={s.t("col_unit", "Qty unit")} />
              <RgHead numeric label={s.t("total_in", "Total IN")} sub={s.t("qty", "qty")} />
              <RgHead numeric label={s.t("col_out", "OUT")} sub={s.t("col_out_sub", "sold / issued")} />
              <RgHead numeric label={s.t("balance", "Balance")} sub={s.t("qty", "qty")} />
              <RgHead numeric label={s.t("col_wt", "Gross / Net")} sub={s.t("col_wt_sub", "balance (kg)")} />
              <RgHead label={s.t("col_where", "Where it is")} sub={s.t("col_where_sub", "balance by location")} />
              <RgHead label={s.t("col_status", "Status")} />
              <RgHead label="⋮" />
            </tr>
          </thead>
          <tbody>
            <StateRow cols={COLS} loading={loading} failed={failed} empty={shown.length === 0} s={s} onRetry={retry} />
            {!loading && !failed && shown.map((l) => {
              const isOpen = open.has(l.key);
              const toggle = () => setOpen((o) => { const n = new Set(o); if (n.has(l.key)) n.delete(l.key); else n.add(l.key); return n; });
              return (
                <Fragment key={l.key}>
                  <tr className="align-middle">
                    <td className={cn(rgTd, "text-center")}>
                      <button type="button" onClick={toggle} aria-expanded={isOpen} aria-label={s.t("open_ledger", "Open lot ledger")}
                        className="h-7 w-7 rounded-md border border-slate-300 bg-white font-black text-blue-700">{isOpen ? "−" : "+"}</button>
                    </td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>
                      <b className="font-mono text-[13px] font-black text-blue-700" dir="ltr">{l.lotNo}</b>
                      <RgSub className="text-slate-700"><span dir="ltr">{fmtDay(l.date)}</span></RgSub>
                      <RgSub>{l.events.length} {s.t("entries", "entries")} · {l.bills.length} {s.t("bills", "bills")}</RgSub>
                    </td>
                    <BranchCell level={level} s={s} code={l.branchCode || l.branchName} name={l.branchName} country={l.countryName} main={l.mainBranchCode} />
                    <td className={cn(rgTd, "whitespace-nowrap")}>
                      <b className="block text-[13px]">{l.goods || "—"}</b>
                      <RgSub>{[l.brand, l.size].filter(Boolean).join(" · ") || "—"}</RgSub>
                      {l.origin ? <RgSub className="text-violet-700">{l.origin}</RgSub> : null}
                    </td>
                    <td className={rgTd}><span className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-px text-[11px] font-black text-slate-700">{unit(l.unit) || "—"}</span></td>
                    <td className={cn(rgTd, rgNum)}><b className="text-[13.5px] text-blue-700" dir="ltr">{fmtQty(l.inQty)}</b></td>
                    <td className={cn(rgTd, rgNum)}><b className={cn("text-[13.5px]", l.outQty ? "text-red-700" : "text-slate-400")} dir="ltr">{l.outQty ? `−${fmtQty(l.outQty)}` : "0"}</b></td>
                    <td className={cn(rgTd, rgNum)}><b className={cn("text-[13.5px]", l.balance ? "text-emerald-800" : "text-slate-400")} dir="ltr">{fmtQty(l.balance)}</b><RgSub>{unit(l.unit)}</RgSub></td>
                    <td className={cn(rgTd, rgNum, "whitespace-nowrap")}>
                      <div><em className="me-1 text-[10.5px] font-extrabold not-italic text-slate-500">{s.t("gross", "Gross")}</em><span dir="ltr">{fmtKg(l.gross)}</span></div>
                      <div><em className="me-1 text-[10.5px] font-extrabold not-italic text-slate-500">{s.t("net", "Net")}</em><span dir="ltr">{fmtKg(l.net)}</span></div>
                    </td>
                    <td className={rgTd}><div className="flex min-w-[200px] max-w-[300px] flex-wrap gap-1">{l.balance > 0 ? chips(l, false) : <Chip tone="sold">{s.t("sold_out", "Sold out")}</Chip>}</div></td>
                    <td className={rgTd}><div className="min-w-[190px] max-w-[280px] whitespace-normal text-[11.5px] leading-snug text-slate-700">{status(l)}</div></td>
                    <td className={cn(rgTd, "text-center")}>
                      <Link href="/dashboard/purchase/stock/journal" title={s.t("open_journal", "Open Stock Journal")} aria-label={s.t("open_journal", "Open Stock Journal")}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50">⋮</Link>
                    </td>
                  </tr>
                  {isOpen ? (
                    <tr className="bg-slate-50">
                      <td className={rgTd} />
                      <td colSpan={COLS - 1} className={cn(rgTd, "p-2.5")}>
                        <LotLedgerTable l={l} s={s} level={level} chips={chips(l, true)} docLabel={docLabel} docTone={docTone} unit={unit} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </LotPanel>
    </div>
  );
}

function LotLedgerTable({ l, s, level, chips, docLabel, docTone, unit }: {
  l: Lot; s: ReturnType<typeof useErpScreen>; level: string; chips: React.ReactNode;
  docLabel: Record<LotEvent["doc"], string>; docTone: Record<LotEvent["doc"], string>; unit: (u: string) => string;
}) {
  const th = "border border-slate-200 bg-slate-100 px-2 py-1.5 text-start text-[11px] font-extrabold whitespace-nowrap";
  const td = "border border-slate-200 px-2 py-1.5 text-start align-middle";
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white">
      <h4 className="m-0 flex flex-wrap items-center gap-2.5 bg-indigo-50 px-2.5 py-2 text-[12.5px] font-black text-blue-950">
        {s.t("lot_ledger", "Lot ledger")} · <span dir="ltr">{l.lotNo}</span>
        <span className="font-bold text-slate-600">· {[l.goods, l.brand, l.size, l.origin, unit(l.unit), level === "branch" ? l.branchName : `${l.branchCode} ${l.branchName}`].filter((x) => String(x || "").trim()).join(" · ")}</span>
        <span className="ms-auto flex flex-wrap gap-1">{chips}</span>
      </h4>
      <div className="overflow-x-auto">
        <table className="w-max min-w-full border-collapse text-[12px]" data-no-cards>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>{s.t("col_date", "Date")}</th>
              <th className={th}>{s.t("col_entry", "Entry no.")}</th>
              <th className={th}>{s.t("col_source", "Source document")}</th>
              <th className={th}>{s.t("col_bl", "B/L no.")}</th>
              <th className={th}>{s.t("col_containers", "Containers")}<small className="block font-semibold text-slate-500">{s.t("col_containers_sub", "one per line")}</small></th>
              <th className={th}>{s.t("col_party", "Party / place")}</th>
              <th className={cn(th, "text-end")}>{s.t("col_in", "IN qty")}</th>
              <th className={cn(th, "text-end")}>{s.t("col_out_qty", "OUT qty")}</th>
              <th className={cn(th, "text-end")}>{s.t("balance", "Balance")}</th>
              <th className={cn(th, "text-end")}>{s.t("col_wt_kg", "Gross / Net (kg)")}</th>
              <th className={th}>{s.t("col_location", "Location / status")}</th>
            </tr>
          </thead>
          <tbody>
            {l.events.map((e, j) => (
              <tr key={e.id} className={e.kind === "sale" ? "bg-red-50/50" : e.kind === "move" ? "bg-slate-50" : undefined}>
                <td className={td}>{j + 1}</td>
                <td className={cn(td, "whitespace-nowrap")} dir="ltr">{fmtDay(e.date)}</td>
                <td className={cn(td, "whitespace-nowrap font-mono font-bold text-violet-700")} dir="ltr">{e.entryNo}</td>
                <td className={td}>
                  <span className={cn("inline-block whitespace-nowrap rounded-md px-1.5 py-px text-[10.5px] font-black", docTone[e.doc])}>{docLabel[e.doc]}</span>
                  <span className="ms-1 whitespace-nowrap font-mono font-extrabold text-blue-950" dir="ltr">{e.billNumber}</span>
                </td>
                <td className={cn(td, "whitespace-nowrap")}>{e.blNumber ? <b className="font-mono" dir="ltr">{e.blNumber}</b> : <span className="text-slate-400">—</span>}</td>
                <td className={cn(td, "whitespace-nowrap")}>
                  {e.containers.length ? (
                    <>
                      {e.containers.map((c, q) => <div key={c} className="font-mono font-bold" dir="ltr"><span className="text-slate-500">{q + 1}.</span> {c}</div>)}
                      <small className="block text-slate-500">{e.containers.length} {s.t("containers", "containers")}</small>
                    </>
                  ) : <span className="text-slate-400">—</span>}
                </td>
                <td className={td}>{e.party || "—"}</td>
                <td className={cn(td, rgNum)}>{e.inQty ? <b className="text-blue-700" dir="ltr">+{fmtQty(e.inQty)}</b> : <span className="text-slate-400">—</span>}</td>
                <td className={cn(td, rgNum)}>{e.outQty ? <b className="text-red-700" dir="ltr">−{fmtQty(e.outQty)}</b> : <span className="text-slate-400">—</span>}</td>
                <td className={cn(td, rgNum)}><b dir="ltr">{fmtQty(e.balance)}</b></td>
                <td className={cn(td, rgNum, "whitespace-nowrap")} dir="ltr">{fmtKg(e.gross)} / {fmtKg(e.net)}</td>
                <td className={cn(td, "whitespace-nowrap")}>
                  {e.kind === "move" ? (
                    <span className="inline-flex items-center gap-1"><span className="text-[11px] font-bold text-slate-600">{fmtQty(e.qty)} {s.t("moved", "moved")}:</span>
                      <Chip tone={placeTone(e.from)}>{placeLabel(s, e.from)}</Chip><span className="inline-block rtl:rotate-180">→</span><Chip tone={placeTone(e.to)}>{placeLabel(s, e.to)}</Chip></span>
                  ) : e.kind === "sale" ? (
                    <span className="inline-flex items-center gap-1"><Chip tone="sold">{s.t("sold", "Sold")}</Chip><span className="text-[11px] font-bold text-slate-600">{s.t("from", "from")} {placeLabel(s, e.from)}</span></span>
                  ) : <Chip tone={placeTone(e.to)}>{placeLabel(s, e.to)}</Chip>}
                </td>
              </tr>
            ))}
            <tr className="bg-amber-100 font-black">
              <td colSpan={7} className={td}>{s.t("total", "Total")} · <span dir="ltr">{l.lotNo}</span> ({l.events.length} {s.t("entries", "entries")})</td>
              <td className={cn(td, rgNum, "text-blue-700")} dir="ltr">+{fmtQty(l.inQty)}</td>
              <td className={cn(td, rgNum, "text-red-700")} dir="ltr">−{fmtQty(l.outQty)}</td>
              <td className={cn(td, rgNum, "text-emerald-800")} dir="ltr">{fmtQty(l.balance)}</td>
              <td className={cn(td, rgNum)} dir="ltr">{fmtKg(l.gross)} / {fmtKg(l.net)}</td>
              <td className={td}>{s.t("balance", "Balance")} {fmtQty(l.balance)} {unit(l.unit)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
