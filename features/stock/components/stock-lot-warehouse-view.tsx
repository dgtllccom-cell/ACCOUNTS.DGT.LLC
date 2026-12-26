"use client";

/**
 * Lot × Warehouse balance — READ-ONLY report on the canonical Stock Journal rows (owner demo 26-Dec-2026, "LWH").
 * Matrix: quality lots × places (On the way, each receiving port, each warehouse, the store) with Total IN, Sold and the lot balance.
 * Clicking a cell lists that lot's entries in that place (IN / MOVE / SALE, running balance); below, the lot's full movement list.
 * A MOVE is the same row changing place (receipt at the port, Confirm Stock into a warehouse / the store) — read, never invented.
 */
import React, { useMemo, useState } from "react";
import { Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead } from "@/components/design/register-cells";
import { buildQualityLots, fmtDay, ledger, placeColumns, type Lot, type Place } from "@/lib/stock-journal/lot-reports";
import { LotTopBar, LotPanel, StateRow, barInput, lotTable, fmtQty, roleLevelOf, roleChipText, useJournalRows, placeLabel } from "./lot-report-kit";

const ICON: Record<Place["kind"], string> = { transit: "🚢", port: "⚓", warehouse: "🏬", store: "🏪" };

export function StockLotWarehouseView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("slr", langProp);
  const level = roleLevelOf(role);
  const { rows, loading, failed, retry } = useJournalRows(s.lang);
  const lots = useMemo(() => buildQualityLots(rows), [rows]);
  const [search, setSearch] = useState("");
  const [placeKey, setPlaceKey] = useState("");
  const [sel, setSel] = useState<{ lot: string; place: string } | null>(null);
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");

  const needle = search.trim().toLowerCase();
  const allPlaces = useMemo(() => placeColumns(lots), [lots]);
  const shown = lots.filter((l) => (!placeKey || (l.places.get(placeKey)?.qty ?? 0) > 0)
    && (!needle || [l.lotNo, l.goods, l.brand, l.size, l.origin, ...l.bills].some((v) => String(v || "").toLowerCase().includes(needle))));
  const places = placeKey ? allPlaces.filter((p) => p.key === placeKey) : allPlaces;
  const pname = (p: Place | null | undefined) => (p ? `${ICON[p.kind]} ${placeLabel(s, p)}` : "—");

  // the selected cell (default: the first lot's first place that holds stock)
  const active = useMemo(() => {
    const pick = sel && shown.find((l) => l.key === sel.lot);
    if (pick) return { lot: pick, place: allPlaces.find((p) => p.key === sel!.place) ?? null };
    const l = shown[0];
    if (!l) return null;
    const p = places.find((x) => (l.places.get(x.key)?.qty ?? 0) > 0) ?? null;
    return { lot: l, place: p };
  }, [sel, shown, places, allPlaces]);

  const kindLabel = { in: s.t("k_in", "IN"), move: s.t("k_move", "MOVE"), sale: s.t("k_sale", "SALE") };
  const kindTone = { in: "text-emerald-700", move: "text-violet-700", sale: "text-red-700" };
  const docText = { loading: s.t("doc_loading", "Loading"), local_purchase: s.t("doc_local_purchase", "Local purchase"), receiving: s.t("doc_receiving", "Receiving & customs"), confirm: s.t("doc_confirm", "Confirm stock"), sale: s.t("doc_sale", "Sale") };

  const ledgerPanel = (lot: Lot, place: Place | null) => {
    const evs = ledger(lot.events, place?.key);
    return (
      <LotPanel title={`${lot.lotNo} · ${place ? pname(place) : s.t("all_places_l", "all places")}`} count={`${evs.length} ${s.t("entries", "entries")}`}
        hint={place ? s.t("place_hint", "only what came into / went out of this place") : s.t("all_hint", "every movement of the lot; a MOVE changes the place, not the total")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label="#" /><RgHead label={s.t("col_date", "Date")} /><RgHead label={s.t("col_entry_s", "Entry")} /><RgHead label={s.t("col_kind", "Kind")} />
              <RgHead label={s.t("col_what", "What happened")} /><RgHead label={s.t("col_from_to", "From → to")} />
              <RgHead numeric label={s.t("k_in", "IN")} /><RgHead numeric label={s.t("col_out", "OUT")} /><RgHead numeric label={s.t("balance", "Balance")} />
            </tr>
          </thead>
          <tbody>
            {evs.length === 0 ? <tr><td colSpan={9} className={cn(rgTd, "py-6 text-center text-slate-500")}>{s.t("empty", "No stock found.")}</td></tr> : evs.map((e, i) => (
              <tr key={e.id}>
                <td className={rgTd}>{i + 1}</td>
                <td className={cn(rgTd, "whitespace-nowrap")} dir="ltr">{fmtDay(e.date)}</td>
                <td className={cn(rgTd, "whitespace-nowrap font-mono font-bold text-violet-700")} dir="ltr">{e.entryNo}</td>
                <td className={cn(rgTd, "font-black", kindTone[e.kind])}>{kindLabel[e.kind]}</td>
                <td className={cn(rgTd, "whitespace-nowrap")}>
                  {docText[e.doc]} · <span dir="ltr">{e.billNumber}</span>
                  {e.blNumber ? <> · {s.t("bl_short", "B/L")} <span dir="ltr">{e.blNumber}</span></> : null}
                  {e.containers.length ? <> · {e.containers.length} {s.t("containers", "containers")}</> : null}
                  {e.kind === "sale" && e.party ? <> · {e.party}</> : null}
                </td>
                <td className={cn(rgTd, "whitespace-nowrap")}>{e.from ? pname(e.from) : "—"} <span className="inline-block rtl:rotate-180">→</span> {e.to ? pname(e.to) : s.t("customer", "customer")}</td>
                <td className={cn(rgTd, rgNum)}>{e.inQty ? <b className="text-emerald-700" dir="ltr">+{fmtQty(e.inQty)}</b> : "—"}</td>
                <td className={cn(rgTd, rgNum)}>{e.outQty ? <b className="text-red-700" dir="ltr">−{fmtQty(e.outQty)}</b> : "—"}</td>
                <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(e.balance)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </LotPanel>
    );
  };

  const rules = [
    ["#047857", s.t("r1_t", "1 · IN"), s.t("r1", "Every loading or local purchase adds quantity to a lot at a place (on the way, port, a warehouse, the store).")],
    ["#6d28d9", s.t("r2_t", "2 · MOVE"), s.t("r2", "Receipt at the port and Confirm Stock take it out of one place and put it in another. The lot total stays the same.")],
    ["#b91c1c", s.t("r3_t", "3 · SALE"), s.t("r3", "Every sale is taken OUT of the lot at the place it left from.")],
    ["#1d4ed8", s.t("r4_t", "4 · BALANCE"), s.t("r4", "Balance of a lot in a place = IN − OUT of that place. Sum of all places = what the lot still has.")],
  ] as const;

  return (
    <div dir={s.dir} className="grid gap-3 p-2 text-[13px] sm:p-3" data-testid="stock-lot-warehouse">
      <LotTopBar s={s} title={s.t("lwh_title", "Lot × Warehouse balance")} icon={<Warehouse />} roleChip={roleChipText(s, level, rows)} onRefresh={retry}>
        <input aria-label={s.t("search", "Search")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("lwh_search", "Lot, goods…")} className={cn(barInput, "w-full sm:w-[200px]")} />
        <select aria-label={s.t("all_places", "All places")} value={placeKey} onChange={(e) => { setPlaceKey(e.target.value); setSel(null); }} className={cn(barInput, "w-full font-bold sm:w-auto")}>
          <option value="">{s.t("all_places", "All places")}</option>
          {allPlaces.map((p) => <option key={p.key} value={p.key}>{pname(p)}</option>)}
        </select>
      </LotTopBar>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {rules.map(([c, t, d]) => (
          <div key={t} className="rounded-lg border border-slate-200 border-s-4 bg-white px-3 py-2 text-[12.5px] text-slate-700" style={{ borderInlineStartColor: c }}>
            <b className="block" style={{ color: c }}>{t}</b>{d}
          </div>
        ))}
      </div>

      <LotPanel title={s.t("matrix_title", "How much of each lot is in each place")} count={`${shown.length} ${s.t("lots", "lots")}`} hint={s.t("matrix_hint", "click a number to see its entries")}>
        <table className={lotTable} data-no-cards>
          <thead>
            <tr>
              <RgHead label={s.t("col_lot_short", "Lot")} />
              <RgHead label={s.t("col_goods_short", "Goods")} sub={s.t("col_goods_sub3", "Size · Brand · Origin")} />
              <RgHead label={s.t("col_unit", "Qty unit")} />
              <RgHead numeric label={s.t("total_in", "Total IN")} />
              <RgHead numeric label={s.t("sold", "Sold")} />
              {places.map((p) => <RgHead key={p.key} numeric label={pname(p)} />)}
              <RgHead numeric label={s.t("lot_balance", "Lot balance")} />
            </tr>
          </thead>
          <tbody>
            <StateRow cols={6 + places.length} loading={loading} failed={failed} empty={shown.length === 0} s={s} onRetry={retry} />
            {!loading && !failed && shown.map((l) => (
              <tr key={l.key}>
                <td className={cn(rgTd, "whitespace-nowrap")}><b className="font-mono text-blue-700" dir="ltr">{l.lotNo}</b></td>
                <td className={cn(rgTd, "whitespace-nowrap")}><b className="block">{l.goods || "—"}</b><small className="block text-[10.5px] text-slate-500">{[l.size, l.brand, l.origin].filter(Boolean).join(" · ") || "—"}</small></td>
                <td className={rgTd}><b>{unit(l.unit) || "—"}</b></td>
                <td className={cn(rgTd, rgNum)}><b className="text-emerald-700" dir="ltr">{fmtQty(l.inQty)}</b></td>
                <td className={cn(rgTd, rgNum)}><b className="text-red-700" dir="ltr">{fmtQty(l.outQty)}</b></td>
                {places.map((p) => {
                  const v = l.places.get(p.key)?.qty ?? 0;
                  const on = active?.lot.key === l.key && active?.place?.key === p.key;
                  return (
                    <td key={p.key} className={cn(rgTd, rgNum, "cursor-pointer p-0", on && "bg-indigo-200")}>
                      <button type="button" onClick={() => setSel({ lot: l.key, place: p.key })} aria-pressed={on} className="block h-full w-full px-2 py-1.5 text-end">
                        {v ? <b className="text-[14px]" dir="ltr">{fmtQty(v)}</b> : <span className="text-slate-300">0</span>}
                      </button>
                    </td>
                  );
                })}
                <td className={cn(rgTd, rgNum)}><b className="text-[15px]" dir="ltr">{fmtQty(l.balance)}</b></td>
              </tr>
            ))}
            {!loading && !failed && shown.length > 0 ? (
              <tr className="bg-slate-100 font-black">
                <td colSpan={5} className={rgTd}>{s.t("total_each_place", "Total in each place")}</td>
                {places.map((p) => <td key={p.key} className={cn(rgTd, rgNum)} dir="ltr">{fmtQty(shown.reduce((a, l) => a + (l.places.get(p.key)?.qty ?? 0), 0))}</td>)}
                <td className={cn(rgTd, rgNum)} dir="ltr">{fmtQty(shown.reduce((a, l) => a + l.balance, 0))}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </LotPanel>

      {active?.place ? ledgerPanel(active.lot, active.place) : null}
      {active ? ledgerPanel(active.lot, null) : null}
    </div>
  );
}
